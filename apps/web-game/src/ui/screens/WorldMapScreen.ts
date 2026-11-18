import { buildingEra } from '../../game/art/building-style';
import { el, formatDuration, formatNumber } from '../dom';
import { showToast } from '../components/Toast';
import { artFrame, goodArt, personArt } from '../art';
import { appendCampInfo } from '../components/camp-info';
import { worldApi } from '../../services/api/world-api';
import { armyApi } from '../../services/api/army-api';
import { marchApi, type IncomingMarch, type March, type HeroRules, MarchRules, type PlunderRules, type WorldCity } from '../../services/api/march-api';
import { heroApi, type Hero } from '../../services/api/hero-api';
import { religionApi, type ReligionOverview, type WorldTemple } from '../../services/api/religion-api';
import { tradeApi, type TradeOverview, type TradePlace } from '../../services/api/trade-api';
import { guildApi, type OutpostInfo, type SiegeCityInfo, type SiegeOverview, type ZoneInfo, type ZonesOverview } from '../../services/api/guild-api';
import { progressionApi } from '../../services/api/progression-api';
import { ApiRequestError } from '../../services/api/api-client';
import { eventBus } from '../../app/event-bus';
import { UNIT_LABELS, RESOURCE_LABELS, BUILDING_LABELS, type ResourceCode } from '../../types/game.types';
import { iconMarkup, type IconName } from '../icons';
import type { ArmyUnitEntry, NPCEnemySummary, NPCListResponse } from '../../types/api.types';
import { locale, placeName, t } from '../../i18n';
import { npcLevelLabel } from '../components/npc-label';
import { appendCampDetail } from '../components/camp-info';
import { guildFlag } from '../components/guild-crest';
import { bindDialog } from '../components/dialog';
import { TERRITORY_COLORS, territoryPixels } from '../components/territory-map';
import { WorldTargetFinder } from '../components/world-target-finder';
import { WorldAtlas, type AtlasEntry } from '../components/world-atlas';
import { marchForm, sendMarch, type MarchContext, type MarchTarget } from '../components/march-form';
import { tileFraction, fractionTile, worldDistance, type WorldPoint } from '../../game/map/world-coordinates';
import { Minimap, type MinimapData } from '../components/minimap';
import { WorldDetailMap, type DetailEntity, type DetailField } from '../components/world-detail-map';
import { playerApi } from '../../services/api/player-api';
import { resourceApi } from '../../services/api/resource-api';
import { WorldRoster, type WorldRosterData } from '../components/world-roster';
import { biomeName, biomeOf } from '../../game/map/world-biomes';

/**
 * The world terrain uses normalized generated art. Borders and country colours are
 * drawn here from an id map rather than baked into the picture, so a region can change owner.
 */
const WORLD_URL = '/assets/world/';
const MIN_ZOOM = 1;
const MAX_ZOOM = 20;
/** Close enough to see the land around a city: its mines and mobs appear. */
const REGION_ZOOM = 6;
/** Where the Region button and "go home" put the camera. */
const REGION_FOCUS_ZOOM = 14;
const REGION_LABEL_ZOOM = 1.8;
const CITY_ZOOM = 2.2;
const CITY_NAME_ZOOM = 5;
const GRID_ZOOM = 6;
const FOCUS_ZOOM = 3.5;
const SAVED_PLACES_KEY = 'civ.savedPlaces.v3';
const REGION_ICONS: Record<ResourceCode, IconName> = { WOOD: 'resource-wood', STONE: 'resource-stone', FOOD: 'resource-food', GOLD: 'resource-gold' };

interface Region {
  mapId?: string;
  code: number;
  name: string;
  /** Id of the named province this region was cut from. */
  province: string;
  owner: string;
}

interface Province {
  mapId?: string;
  id: string;
  name: string;
  owner: string;
  group: string;
  x: number;
  y: number;
}

/** The sheet's compass rose and ribbon, in sepia ink. */
/** A gilt crown on a shield: the capital badge, tinted with the country's own colour. */
const CAPITAL_SVG = `<svg viewBox="0 0 32 36" xmlns="http://www.w3.org/2000/svg">
  <path d="M3 3h26v16c0 8-7 13-13 15C10 32 3 27 3 19Z" fill="var(--civ-color, #8a1c10)" stroke="#1a120a" stroke-width="2"/>
  <path d="M7 22 6 11l6 5 4-8 4 8 6-5-1 11Z" fill="#ffd978" stroke="#3c2710" stroke-width="1.4" stroke-linejoin="round"/>
  <circle cx="16" cy="8" r="1.6" fill="#fff1a8"/><circle cx="6" cy="10" r="1.3" fill="#fff1a8"/><circle cx="26" cy="10" r="1.3" fill="#fff1a8"/>
</svg>`;
const COMPASS_SVG = `<svg viewBox="-60 -60 120 120" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="#4d3517">
  <circle r="46" stroke-width="1.4"/><circle r="40" stroke-width="0.6"/><circle r="17" stroke-width="0.8"/>
  <path d="M0-56 7-7 56 0 7 7 0 56-7 7-56 0-7-7Z" fill="#7a5a33" stroke-width="0.9"/>
  <path d="M0-56V0H-7ZM56 0H0V-7ZM0 56V0H7ZM-56 0H0V7Z" fill="#3c2710" stroke="none"/>
  <path d="M-29-29-5 0 0-5ZM29-29 0-5 5 0ZM29 29 5 0 0 5ZM-29 29 0 5-5 0Z" fill="#a0814f" stroke-width="0.5"/>
</svg>`;

interface WorldData {
  width: number;
  height: number;
  grid: { width: number; height: number };
  regions: Region[];
  provinces: Province[];
  cities: Array<{ name: string; owner: string; capital: boolean; x: number; y: number }>;
  labels: Array<{ name: string; owner: string; rotate: number; x: number; y: number }>;
}

const OWNERS: Record<string, { name: string; color: [number, number, number] }> = Object.fromEntries(
  Object.entries({ ROME: t('La Mã'), EGYPT: t('Ai Cập'), PERSIA: t('Ba Tư'), ZHONGGUO: t('Trung Hoa'),
    CONTESTED: t('Vùng tranh chấp'), WILD: t('Vùng hoang') }).map(([code, name]) => [code, { name, color: TERRITORY_COLORS[code] }]),
);

const OWNER_NOTES: Record<string, string> = {
  CONTESTED: t('Chưa thuộc về ai, các nước có thể tranh giành vùng này.'),
  WILD: t('Nằm ngoài lãnh thổ của bốn nước.'),
};

export type MapScope = 'world';

export interface WorldMapOptions {
  sharedChrome?: boolean;
  /** World never changes into a private Region as the camera moves. */
  focus?: MapScope;
  /** The player asked to go into their own city. */
  onEnterCity?: () => void;
  onOpenRegion?: () => void;
  onManage?: (panel: 'heroes' | 'trade' | 'religion' | 'army' | 'quests' | 'items' | 'guild', itemId?: string) => void;
}

export class WorldMapScreen {
  readonly element: HTMLElement;
  private onClose: () => void;
  private disposed = false;
  private refreshing = false;
  private refreshAgain = false;
  private coreReady = false;
  private heading = el('h2', { text: t('Bản Đồ Thế Giới') });
  private minimap = new Minimap({ label: t('Bản đồ nhỏ thế giới'), showTitle: false, onNavigate: (point) => {
    if (!this.world) return;
    this.goTo(Math.min(this.world.grid.width - 1, point.x * this.world.grid.width), Math.min(this.world.grid.height - 1, point.y * this.world.grid.height), this.zoom);
  } });
  private targetFinder = new WorldTargetFinder(() => {
    const point = this.detailCenter ?? this.me;
    return point && this.world ? { ...point, ...this.world.grid } : null;
  }, camp => {
    if (!this.camps.some(c => c.id === camp.id)) this.camps.push(camp);
    this.focusCamp(camp.id);
    this.sidebar.scrollTop = 0;
    this.details.querySelector<HTMLElement>('h3')?.focus({ preventScroll: true });
  });
  private minimapBox = el('details', { className: 'world-minimap' });
  private loadState = el('div', { className: 'world-load-state', attrs: { role: 'status', 'aria-live': 'polite' } });
  private loadMessage = el('span', { text: t('Đang tải bản đồ và lực lượng…') });
  private retry = el('button', { className: 'small-btn', text: t('Thử lại') });
  private stage = el('div', { className: 'world-stage' });
  private layer = el('div', { className: 'world-layer' });
  private tint = document.createElement('canvas');
  private tooltip = el('div', { className: 'world-tooltip' });
  private details = el('div', { className: 'world-details' });
  private sidebar = el('aside', { className: 'world-sidebar' });
  private mapMode: 'political' | 'terrain' = 'political';
  private detailMap = new WorldDetailMap();
  private roster = new WorldRoster();
  private detailCenter: { x: number; y: number } | null = null;
  private preferredPresentation: 'detail' | 'atlas' = 'detail';
  private territoryView: 'all' | 'mine' | 'country' = 'all';
  private compass = el('nav', { className: 'world-detail-compass', attrs: { 'aria-label': t('La bàn') } });
  private overviewButton = el('button', { className: 'small-btn world-overview-button', text: t('Toàn thế giới'), attrs: { type: 'button', 'aria-pressed': 'false' } });
  private homeName = t('Thành của bạn');
  private worldResources = el('div', { className: 'world-hud-resources', attrs: { 'aria-label': t('Tài nguyên') } });
  private worldAge = el('span', { className: 'world-hud-age' });
  private focusedOwner: string | null = null;
  private baseOwners = new Map<number, string>();
  private atlas = new WorldAtlas();
  private borderDetail = 0;
  private zoomReadout = el('output', { className: 'world-zoom', attrs: { 'aria-label': t('Mức phóng to') } });
  private resizeObserver = new ResizeObserver(() => this.applyTransform());
  private ids: Uint8ClampedArray | null = null;
  private idWidth = 0;
  private idHeight = 0;
  private world: WorldData | null = null;
  private regions = new Map<number, Region>();
  private hovered = 0;
  private pinned = 0;
  private zoom = 1;
  private panX = 0;
  private panY = 0;
  private ownCiv = document.body.getAttribute('data-civ');
  private homeGuildName: string | null = null;
  private camps: NPCEnemySummary[] = [];
  /** Armies camped on a tile of the map, waiting to be recalled. */
  private camped: March[] = [];
  private lairStatus: NPCListResponse['lairs'] = null;
  private me: { x: number; y: number } | null = null;
  private rules: MarchRules | null = null;
  private heroRules: HeroRules | null = null;
  private regionHeroIds = new Set<string>();
  private heroes: Hero[] = [];
  private pickedHeroes = new Set<string>();
  private marches: March[] = [];
  private incoming: IncomingMarch[] = [];
  private plunderRules: PlunderRules | null = null;
  private selectedCity: WorldCity | null = null;
  private army: ArmyUnitEntry[] = [];
  private sendAmounts = new Map<string, number>();
  private cities: WorldCity[] = [];
  private cityLayer = el('div', { className: 'world-cities' });
  private marchLines = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  private marchDots = el('div', { className: 'world-march-dots' });
  private readout = el('span', { className: 'world-readout', text: '—' });
  private cityTimer: number | null = null;
  private tickHandle: number;
  private unsubscribe: () => void;
  private pendingFocus: string | null = null;
  private pendingPoint: { x: number; y: number } | null = null;
  private pendingWarRoom = false;
  private warRoomButton: HTMLElement | null = null;
  private warTab = 'targets';
  private releaseFocus: () => void = () => {};
  private campLayer = el('div', { className: 'world-camps' });
  private selectedCamp: string | null = null;
  private selectedOutpost: string | null = null;
  private selectedTemple: string | null = null;
  private selectedPlace: string | null = null;
  private sieges: SiegeOverview | null = null;
  private religion: ReligionOverview | null = null;
  private trade: TradeOverview | null = null;
  private pinnedTile: { x: number; y: number } | null = null;
  private pinnedRegion: Region | null = null;
  private zones: ZoneInfo[] = [];
  private outposts: OutpostInfo[] = [];
  private zonesMeta: Pick<ZonesOverview, 'outpostCost' | 'declareGold' | 'prepSeconds'> = { outpostCost: 0, declareGold: 0, prepSeconds: 0 };
  /** When each declared war is fought, so its countdown runs between polls. */
  private warStarts = new Map<string, number>();
  private warMarches: March[] = [];
  /** The zone whose declaration is waiting on a second click. */
  private confirmingZone: string | null = null;
  private launchPoints: { x: number; y: number }[] = [];
  private ageOrder: string[] = [];
  private currentAge = 0;
  private campTimer: number | null = null;
  private options: WorldMapOptions;
  private scope: MapScope | null = null;
  private dockMediaCleanup = () => {};
  private intelObserver = new MutationObserver(() => { if (this.details.classList.contains('visible')) this.element.classList.add('intel-open'); });
  private onKey = (event: KeyboardEvent) => {
    if (event.defaultPrevented || document.querySelector('.side-panel.visible')) return;
    if (event.key === 'Escape') this.onClose();
  };

  constructor(onClose: () => void, options: WorldMapOptions = {}) {
    this.onClose = onClose;
    this.options = options;
    this.element = el('div', { className: 'world-map-overlay world-command-view', attrs: { 'data-panel': 'world-map' } });
    const header = el('div', { className: 'world-header' });
    const heading = this.heading;
    header.appendChild(heading);
    const close = el('button', { className: 'side-panel-close', text: '✕', attrs: { 'aria-label': t('Đóng') } });
    close.addEventListener('click', () => this.onClose());
    header.appendChild(close);
    const hud = el('div', { className: 'world-hud' }); hud.append(this.worldResources, this.worldAge);
    this.element.append(hud, header);
    if (!options.sharedChrome) this.releaseFocus = bindDialog(this.element, this.element, heading, () => this.onClose());
    else { this.element.setAttribute('role', 'region'); this.element.setAttribute('aria-label', t('Bản Đồ Thế Giới')); }

    const terrain = el('img', { className: 'world-terrain', attrs: { src: `${WORLD_URL}terrain-realistic.webp`, alt: t('Bản đồ thế giới'), draggable: 'false' } });
    this.tint.className = 'world-tint';
    this.layer.append(terrain, this.tint);
    this.stage.appendChild(this.detailMap.element);
    this.stage.appendChild(this.layer);
    this.stage.appendChild(this.tooltip);
    for (const [key, text, label, dx, dy] of [
      ['north','N',t('Bắc'),0,-2], ['west','W',t('Tây'),-2,0], ['home','⌂',t('Thành của tôi'),0,0], ['east','E',t('Đông'),2,0], ['south','S',t('Nam'),0,2],
    ] as const) {
      const button = el('button', { text, attrs: { 'data-direction': key, 'aria-label': label, title: label } });
      button.addEventListener('click', () => { if(key==='home') this.focusHome(); else { const p=this.detailCenter??this.me; if(p)this.goTo(p.x+dx,p.y+dy,Math.max(this.zoom,REGION_ZOOM)); } });
      this.compass.appendChild(button);
    }
    this.stage.appendChild(this.compass);
    this.stage.tabIndex = 0;
    this.stage.setAttribute('role', 'group');
    this.stage.setAttribute('aria-label', t('Bản đồ: kéo để di chuyển, dùng phím mũi tên hoặc nút phóng to'));
    const dismissIntel = el('button', { className: 'small-btn world-dismiss-intel', text: t('Đóng bảng thông tin') });
    dismissIntel.onclick = () => { this.element.classList.remove('intel-open'); this.pinnedTile = null; this.pin(null); this.details.classList.remove('visible'); this.targetFinder.element.open = false; this.atlas.element.open = false; this.updateDetailData(); this.updateMinimap(); this.stage.focus(); };
    this.sidebar.append(dismissIntel, this.details);
    this.intelObserver.observe(this.details, { attributes: true, attributeFilter: ['class'] });
    const workspace = el('div', { className: 'world-workspace' });
    workspace.append(this.stage, this.sidebar);
    const dock = el('footer', { className: 'world-command-dock' });
    const navigation = el('div', { className: 'world-scene-host' });
    const commands = el('div', { className: 'world-dock-commands' });
    const dockMenu = el('details', { className: 'world-dock-menu' });
    const media = matchMedia('(min-width: 601px)'); dockMenu.open = media.matches;
    const syncMenu = () => { dockMenu.open = media.matches; }; media.addEventListener('change', syncMenu);
    this.dockMediaCleanup = () => media.removeEventListener('change', syncMenu);
    this.element.addEventListener('pointerdown', event => { if (!media.matches && !(event.target as HTMLElement).closest('.world-dock-menu')) dockMenu.open = false; });
    dockMenu.append(el('summary', { text: t('Chức năng bản đồ') }), this.buildTools());
    const quick = el('nav', { className: 'world-mobile-quick', attrs: { 'aria-label': t('Thao tác bản đồ') } });
    const mobileHome = el('button', { className: 'small-btn', text: t('Về thành') }); mobileHome.onclick = () => this.focusHome();
    const mobileFind = el('button', { className: 'small-btn', text: t('Tìm mục tiêu') }); mobileFind.onclick = () => this.openFinder();
    const mobileFaith = el('button', { className: 'small-btn', text: t('Bản đồ truyền giáo'), attrs: { 'aria-pressed': 'true', 'data-mobile-faith': 'true' } });
    quick.append(mobileFind);
    const atlasControls = el('nav', { className: 'world-atlas-actions', attrs: { 'aria-label': t('Bản đồ thế giới') } });
    const atlasButton = el('button', { className: 'small-btn', text: t('Tìm địa điểm'), attrs: { type: 'button' } });
    atlasButton.onclick = () => {
      this.pinnedTile = null;
      this.pin(null);
      this.targetFinder.element.open = false;
      this.element.classList.add('intel-open', 'atlas-open');
      this.atlas.open();
    };
    this.overviewButton.onclick = () => {
      if (this.detailActive) this.resetView();
      else this.showWorld();
    };
    atlasControls.append(this.overviewButton, atlasButton);
    commands.append(quick, dockMenu);
    const actions = el('nav', { className: 'world-dock-actions', attrs: { 'aria-label': t('Chức năng game') } });
    for (const [key, label] of [['army', 'Quân đội'], ['quests', 'Nhiệm vụ'], ['items', 'Túi đồ'], ['guild', 'Bang hội']] as const) {
      const button = el('button', { className: 'small-btn', text: t(label) });
      button.onclick = () => this.options.onManage?.(key); actions.append(button);
    }
    const faith = el('button', { className: 'small-btn world-faith-toggle', text: t('Bản đồ truyền giáo'), attrs: { 'aria-pressed': 'true' } });
    faith.onclick = () => { const input = this.sidebar.querySelector<HTMLInputElement>('[data-map-layer="influence"]'); if (input) { input.checked = !input.checked; input.dispatchEvent(new Event('change')); faith.setAttribute('aria-pressed', String(input.checked)); mobileFaith.setAttribute('aria-pressed', String(input.checked)); } };
    mobileFaith.onclick = () => faith.click();
    dockMenu.append(actions); commands.append(this.loadState);
    dock.append(this.minimapBox, navigation, commands);
    this.element.append(dock);
    const people = el('details', { className: 'world-people' }); people.open = matchMedia('(min-width: 901px)').matches;
    people.append(el('summary', { text: t('Nhân vật') }), this.roster.element);
    const manage = el('div', { className: 'world-people-manage' });
    for (const [key, label] of [['heroes', 'Anh hùng'], ['religion', 'Giáo sĩ'], ['trade', 'Thương nhân']] as const) {
      const button = el('button', { className: 'small-btn', text: t('Quản lý {0}', t(label)) }); button.onclick = () => this.options.onManage?.(key); manage.append(button);
    }
    people.append(manage); this.element.append(people);
    this.retry.hidden = true;
    this.retry.addEventListener('click', () => { if (this.world) void this.refreshCamps(); else void this.load(); });
    this.loadState.append(this.loadMessage, this.retry);

    this.tickHandle = window.setInterval(() => this.tickMarches(), 1000);
    const stopProgress = eventBus.on('progress:changed', () => void this.refreshCamps());
    const stopHeroes = eventBus.on('heroes:changed', () => void this.refreshCamps());
    this.unsubscribe = () => { stopProgress(); stopHeroes(); };
    this.element.appendChild(workspace);
    this.element.dataset.mapMode = this.mapMode;
    this.minimapBox.open = true;
    this.minimapBox.append(el('summary', { text: t('Bản đồ nhỏ thế giới') }), this.minimap.element);
    this.sidebar.append(this.targetFinder.element);
    this.sidebar.append(this.buildLayers(), this.atlas.element);
    this.resizeObserver.observe(this.stage);
    window.addEventListener('keydown', this.onKey);
    this.bindPanAndZoom();
    void this.load();
  }

  private async load() {
    try {
      const [world, ids] = await Promise.all([
        fetch(`${WORLD_URL}world.json`).then((response) => response.json() as Promise<WorldData>),
        this.loadIds(),
      ]);
      if (this.disposed) return;
      for (const place of [...world.regions, ...world.cities, ...world.labels]) place.name = placeName(place.name);
      for (const province of world.provinces) {
        province.name = placeName(province.name);
        province.group = placeName(province.group);
      }
      this.world = world;
      this.ids = ids;
      world.regions.forEach((region) => { this.regions.set(region.code, region); this.baseOwners.set(region.code, region.owner); });
      this.paintTint();
      this.addMarkers(world);
      this.addLegend(world);
      const grid = el('div', { className: 'world-grid' });
      grid.style.backgroundSize = `${100 / world.grid.width}% ${100 / world.grid.height}%`;
      this.layer.insertBefore(grid, this.tint.nextSibling);
      this.marchLines.setAttribute('class', 'world-march-lines');
      this.layer.append(this.marchLines, this.cityLayer, this.campLayer, this.marchDots);
      this.applyTransform();
      await this.refreshCamps();
      if (this.pendingPoint) this.navigateTo(this.pendingPoint);
      else if (this.pendingFocus) this.focusCamp(this.pendingFocus);
      else if (this.me) this.goTo(this.me.x, this.me.y, REGION_FOCUS_ZOOM);
      if (this.pendingWarRoom) { this.pendingWarRoom = false; void this.showWarRoom(); }
    } catch {
      if (this.disposed) return;
      this.loadMessage.textContent = t('Không thể tải bản đồ thế giới');
      this.retry.hidden = false;
    }
  }

  private loadIds(): Promise<Uint8ClampedArray> {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => {
        this.idWidth = image.naturalWidth;
        this.idHeight = image.naturalHeight;
        const canvas = document.createElement('canvas');
        canvas.width = this.idWidth;
        canvas.height = this.idHeight;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) return reject(new Error('no canvas'));
        context.drawImage(image, 0, 0);
        resolve(context.getImageData(0, 0, this.idWidth, this.idHeight).data);
      };
      image.onerror = reject;
      image.src = `${WORLD_URL}regions.png`;
    });
  }

  /** Country colours and borders. Borders between countries are heavier than those inside one. */
  private paintTint() {
    const ids = this.ids;
    if (!ids) return;
    const width = this.idWidth;
    const height = this.idHeight;
    this.tint.width = width;
    this.tint.height = height;
    const context = this.tint.getContext('2d');
    if (!context) return;
    const output = context.createImageData(width, height);
    output.data.set(territoryPixels(ids, width, height, this.regions.values(), {
      mode: this.mapMode, hovered: this.hovered, pinned: this.pinned, focusedOwner: this.focusedOwner,
      provinceBorders: true, plotBorders: this.zoom >= GRID_ZOOM,
    }));
    context.putImageData(output, 0, 0);
  }

  private addMarkers(world: WorldData) {
    const place = (node: HTMLElement, x: number, y: number) => {
      node.style.left = `${x * 100}%`;
      node.style.top = `${y * 100}%`;
      this.layer.appendChild(node);
    };
    const ornament = (className: string, svg: string, x: number, y: number) => {
      const node = el('div', { className, html: svg });
      node.style.left = `${x * 100}%`;
      node.style.top = `${y * 100}%`;
      this.layer.insertBefore(node, this.tint);
    };
    ornament('world-compass', COMPASS_SVG, 0.88, 0.82);
    // A name already printed once (as a region, country or earlier city) is not printed again.
    const norm = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const printed = new Set<string>();
    const once = (name: string) => { const key = norm(name); if (printed.has(key)) return false; printed.add(key); return true; };
    for (const province of world.provinces) {
      if (province.mapId) place(el('div', { className: 'world-region-code', text: province.mapId }), province.x, province.y);
      if (once(province.name)) place(el('div', { className: 'world-region-label', text: province.name }), province.x, province.y);
    }
    for (const label of world.labels) {
      const node = el('div', { className: `world-country${label.owner === this.ownCiv ? ' own' : ''}`, text: OWNERS[label.owner]?.name ?? label.name });
      node.style.setProperty('--label-turn', `${label.rotate}deg`);
      place(node, label.x, label.y);
    }
    for (const city of world.cities) {
      const marker = el('div', { className: `world-city${city.capital ? ' capital' : ''}` });
      if (city.capital) {
        const badge = el('span', { className: 'world-capital-badge', html: CAPITAL_SVG, attrs: { title: t('Thủ đô'), 'aria-label': t('Thủ đô') } });
        badge.style.setProperty('--civ-color', `rgb(${(OWNERS[city.owner] ?? OWNERS.WILD).color.join(',')})`);
        marker.appendChild(badge);
        const civ = city.owner.toLowerCase();
        marker.appendChild(el('img', { attrs: { src: `/assets/civilizations/${civ}/rendered/empire/town-hall.png`, alt: city.name, draggable: 'false' } }));
      } else {
        marker.appendChild(el('span', { className: 'world-city-dot' }));
      }
      if (once(city.name)) marker.appendChild(el('span', { className: 'world-city-name', text: city.name }));
      place(marker, city.x, city.y);
    }
  }

  private addLegend(world: WorldData) {
    const previous = this.sidebar.querySelector<HTMLDetailsElement>('.world-legend');
    const focused = previous?.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.owner : null;
    const legend = el('details', { className: 'world-legend' });
    legend.open = previous?.open ?? false;
    previous?.remove();
    legend.appendChild(el('summary', { text: t('Lãnh thổ & ký hiệu') }));
    for (const [code, owner] of Object.entries(OWNERS)) {
      const count = new Set(world.regions.filter((region) => region.owner === code).map(region => region.province)).size;
      const row = el('button', { className: `world-legend-row world-owner-button${code === this.ownCiv ? ' own' : ''}`, attrs: { 'aria-pressed': String(this.focusedOwner === code), 'data-owner': code, 'aria-label': t('Xem lãnh thổ {0}', owner.name) } });
      row.addEventListener('click', () => this.focusTerritory(code));
      const swatch = el('span', { className: 'world-swatch' });
      swatch.style.background = code === 'WILD' ? 'transparent' : `rgb(${owner.color.join(',')})`;
      row.appendChild(swatch);
      row.appendChild(el('span', { text: code === this.ownCiv ? t('{0} (nước bạn)', owner.name) : owner.name }));
      row.appendChild(el('span', { className: 'world-legend-count', text: t('{0} tỉnh', formatNumber(count)) }));
      legend.appendChild(row);
    }
    this.sidebar.insertBefore(legend, this.sidebar.querySelector('.world-layer-controls'));
    if (focused) legend.querySelector<HTMLElement>(`[data-owner="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  }

  private buildLayers() {
    const layers = el('details', { className: 'world-layer-controls' });
    layers.appendChild(el('summary', { text: t('Lớp hiển thị') }));
    for (const [key, name] of [
      ['cities', t('Thành phố')], ['zones', t('Vùng tranh chấp')], ['camps', t('Trại & Hang')], ['outposts', t('Tiền đồn')],
      ['temples', t('Đền')], ['influence', t('Vùng ảnh hưởng đền')], ['trade', t('Giao thương')],
      ['marches', t('Đường hành quân')], ['labels', t('Tên địa điểm')],
    ]) {
      const label = el('label');
      const input = el('input', { attrs: { type: 'checkbox', 'data-map-layer': key } });
      input.checked = true;
      this.element.classList.toggle(`hide-${key}`, !input.checked);
      input.addEventListener('change', () => { this.element.classList.toggle(`hide-${key}`, !input.checked); this.updateMinimap(); this.updateDetailData(); if (key === 'influence') document.querySelectorAll('.world-faith-toggle, [data-mobile-faith]').forEach(button => button.setAttribute('aria-pressed', String(input.checked))); });
      label.append(input, el('span', { text: name })); layers.appendChild(label);
    }
    return layers;
  }

  private provinceOwner(id: string) {
    return [...this.regions.values()].find(region => region.province === id)?.owner ?? 'WILD';
  }

  private ownerAtTile(x: number, y: number) {
    if (!this.ids || !this.world) return 'WILD';
    const [fx, fy] = this.tileToFraction(x + .5, y + .5);
    const px = Math.floor(fx * this.idWidth), py = Math.floor(fy * this.idHeight);
    if (px < 0 || py < 0 || px >= this.idWidth || py >= this.idHeight) return 'WILD';
    return this.regions.get(this.ids[(py * this.idWidth + px) * 4])?.owner ?? 'WILD';
  }

  /** Clicking land zooms into the province's central city, like the city action in the roster. */
  private centerOnProvince(region: Region) {
    const province = this.world?.provinces.find((candidate) => candidate.id === region.province);
    if (!this.world || !province) return;
    this.goTo(province.x * this.world.grid.width, province.y * this.world.grid.height, Math.max(this.zoom, REGION_FOCUS_ZOOM));
  }

  private focusTerritory(code: string) {
    if (!this.world) return;
    this.focusedOwner = this.focusedOwner === code ? null : code;
    this.sidebar.querySelectorAll<HTMLElement>('.world-owner-button').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.owner === this.focusedOwner)));
    if (!this.focusedOwner) { this.paintTint(); return; }
    const provinces = this.world.provinces.filter(province => this.provinceOwner(province.id) === code);
    if (provinces.length) {
      const x = provinces.reduce((sum, province) => sum + province.x, 0) / provinces.length;
      const y = provinces.reduce((sum, province) => sum + province.y, 0) / provinces.length;
      this.goTo(x * this.world.grid.width, y * this.world.grid.height, this.stage.clientWidth < 620 ? 3.5 : 1.8);
    }
    this.paintTint();
  }

  private refreshAtlas() {
    if (!this.world) return;
    const entries: AtlasEntry[] = [];
    const add = (entry: AtlasEntry) => {
      entry.distance = this.me ? Math.hypot(entry.x-this.me.x, entry.y-this.me.y) : undefined;
      const select = entry.select;
      entry.select = () => {
        this.closeAtlas();
        this.focusedOwner = null;
        this.sidebar.querySelectorAll('.world-owner-button').forEach(button => button.setAttribute('aria-pressed', 'false'));
        const input = this.sidebar.querySelector<HTMLInputElement>(`input[data-map-layer="${entry.kind}"]`);
        if (input) { input.checked = true; this.element.classList.remove(`hide-${entry.kind}`); }
        this.goTo(entry.x, entry.y, REGION_FOCUS_ZOOM); this.paintTint(); select();
        if (!this.details.querySelector('.world-focus-marker')) this.details.querySelector('h3')?.scrollIntoView({ block: 'nearest' });
      };
      entries.push(entry);
    };
    for (const province of this.world.provinces) {
      const zone = this.zones.find(zone => zone.code === province.id);
      const region = [...this.regions.values()].find(region => region.province === province.id);
      if (!region) continue;
      const x = zone?.x ?? Math.floor(province.x * this.world.grid.width);
      const y = zone?.y ?? Math.floor(province.y * this.world.grid.height);
      add({ key: `province-${province.id}`, name: `${province.mapId ? province.mapId + ' · ' : ''}${province.name}`, kind: zone ? 'zones' : 'territories', owner: region.owner, x, y,
        note: [biomeName(biomeOf(region.mapId)), zone?.war ? t('Có tuyên chiến') : zone?.owner?.guildName].filter(Boolean).join(' · '), war: Boolean(zone?.war),
        select: () => { this.pinnedTile = { x, y }; this.pin(region); } });
    }
    for (const city of this.sieges?.cities ?? []) add({ key: `siege-${city.code}`, name: city.name, kind: 'cities', owner: city.holder.civilization,
      x: city.x, y: city.y, war: Boolean(city.war), note: `${city.label}${city.holder.guildName ? ` · ${city.holder.guildName}` : ''}${city.war ? ` · ${t('Có tuyên chiến')}` : ''}`,
      select: () => this.showSiegeCity(city) });
    for (const city of this.cities) add({ key: `player-${city.id}`, name: city.name, kind: 'cities', owner: city.civilization ?? 'WILD',
      x: city.x, y: city.y, note: city.username, select: () => this.showCity(city) });
    for (const camp of this.camps) if (camp.x !== null && camp.y !== null) add({ key: `camp-${camp.id}`, name: camp.name,
      kind: 'camps', owner: this.ownerAtTile(camp.x, camp.y), x: camp.x, y: camp.y, note: npcLevelLabel(camp), select: () => this.focusCamp(camp.id) });
    for (const temple of this.religion?.world ?? []) add({ key: `temple-${temple.id}`, name: t('Đền của {0}', temple.owner), kind: 'temples',
      owner: temple.civilization ?? 'WILD', x: temple.x, y: temple.y, select: () => this.showTemple(temple) });
    for (const place of this.trade?.places ?? []) {
      const goods = place.goods.map(code => this.trade?.goods.find(good => good.code === code)?.name ?? code);
      const kind = place.kind === 'CITY' ? t('Thành nổi tiếng') : t('Làng buôn');
      add({ key: `trade-${place.code}`, name: place.name, kind: 'trade', owner: this.ownerAtTile(place.x, place.y),
        x: place.x, y: place.y, note: [kind, ...goods].join(' · '), search: place.goods.join(' '), select: () => this.showPlace(place) });
    }
    for (const outpost of this.outposts) add({ key: `outpost-${outpost.id}`, name: outpost.name, kind: 'outposts', owner: outpost.civilization ?? 'WILD',
      x: outpost.x, y: outpost.y, note: outpost.owner, select: () => this.showOutpost(outpost) });
    for (const place of this.savedPlaces()) add({ key: `saved-${place.x}-${place.y}`, name: place.name, kind: 'saved', owner: this.ownerAtTile(place.x, place.y),
      x: place.x, y: place.y, select: () => { this.pinnedTile = { x: place.x, y: place.y }; } });
    this.atlas.setEntries(entries);
  }

  private showSiegeCity(city: SiegeCityInfo) {
    this.pin(null);
    this.selectedPlace = city.code;
    this.details.replaceChildren(el('h3', { text: city.name }));
    this.details.classList.add('visible');
    this.appendSiege(city);
  }

  private regionAt(clientX: number, clientY: number): Region | null {
    if (!this.ids) return null;
    if(this.detailActive){const p=this.tileAt(clientX,clientY);return p?this.regionOnTile(p.x,p.y):null;}
    const rect = this.layer.getBoundingClientRect();
    const x = Math.floor(((clientX - rect.left) / rect.width) * this.idWidth);
    const y = Math.floor(((clientY - rect.top) / rect.height) * this.idHeight);
    if (x < 0 || y < 0 || x >= this.idWidth || y >= this.idHeight) return null;
    return this.regions.get(this.ids[(y * this.idWidth + x) * 4]) ?? null;
  }

  private bindPanAndZoom() {
    let dragging = false;
    let moved = 0;
    let lastX = 0;
    let lastY = 0;
    let objectPress = false;
    this.stage.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.button !== 0 || (event.target as HTMLElement).closest('.world-detail-compass, .world-details, .world-legend, .world-tools')) return;
      objectPress = Boolean((event.target as HTMLElement).closest('.world-detail-object, .world-camp, .world-zone, .world-player, .world-outpost, .world-place, .world-temple'));
      dragging = true;
      moved = 0;
      lastX = event.clientX;
      lastY = event.clientY;
      if (!objectPress) this.stage.setPointerCapture(event.pointerId);
    });
    this.stage.addEventListener('pointermove', (event) => {
      if (dragging) {
        moved += Math.abs(event.clientX - lastX) + Math.abs(event.clientY - lastY);
        if (objectPress && moved < 6) return;
        if (!this.stage.hasPointerCapture(event.pointerId)) this.stage.setPointerCapture(event.pointerId);
        if(this.detailActive) this.detailCenter = this.detailMap.drag(event.clientX-lastX,event.clientY-lastY);
        else { this.panX += event.clientX - lastX; this.panY += event.clientY - lastY; }
        lastX = event.clientX;
        lastY = event.clientY;
        this.applyTransform();
        return;
      }
      this.hover(event.clientX, event.clientY);
      this.showCoordinates(event.clientX, event.clientY);
    });
    this.stage.addEventListener('pointerup', (event) => {
      if (!dragging) return;
      dragging = false;
      if (this.stage.hasPointerCapture(event.pointerId)) this.stage.releasePointerCapture(event.pointerId);
      if (moved < 6 && !objectPress) {
        this.pinnedTile = this.tileAt(event.clientX, event.clientY);
        const region = this.regionAt(event.clientX, event.clientY);
        this.pin(region);
        if (region) this.centerOnProvince(region);
      }
    });
    this.stage.addEventListener('pointerleave', () => this.hover(-1, -1));
    this.stage.addEventListener('wheel', (event) => {
      event.preventDefault();
      const rect = this.stage.getBoundingClientRect();
      const next = Math.min(MAX_ZOOM, Math.max(this.detailActive ? REGION_ZOOM : MIN_ZOOM, this.zoom * Math.exp(-event.deltaY * 0.0014)));
      if (this.detailActive && next >= REGION_ZOOM) {
        const cursor = {x:event.clientX-rect.left,y:event.clientY-rect.top};
        const before=this.detailMap.screenPoint(cursor);this.zoom=next;this.applyTransform();
        const after=this.detailMap.screenPoint(cursor),center=this.detailCenter!;
        this.detailCenter={x:center.x+before.x-after.x,y:center.y+before.y-after.y};this.applyTransform();return;
      }
      // Keep the point under the cursor where it is.
      const cx = event.clientX - rect.left - rect.width / 2;
      const cy = event.clientY - rect.top - rect.height / 2;
      this.panX = cx - ((cx - this.panX) * next) / this.zoom;
      this.panY = cy - ((cy - this.panY) * next) / this.zoom;
      this.zoom = next;
      this.applyTransform();
    }, { passive: false });
    window.addEventListener('resize', this.onResize);
    this.stage.addEventListener('keydown', (event) => {
      if (event.target !== this.stage) return;
      const shifts: Record<string, [number, number]> = { ArrowLeft: [80, 0], ArrowRight: [-80, 0], ArrowUp: [0, 80], ArrowDown: [0, -80], a: [80, 0], d: [-80, 0], w: [0, 80], s: [0, -80] };
      if (shifts[event.key]) {
        event.preventDefault();
        if(this.detailActive) this.detailCenter=this.detailMap.drag(...shifts[event.key]);
        else { this.panX += shifts[event.key][0]; this.panY += shifts[event.key][1]; }
        this.applyTransform();
      } else if (['+', '=', '-'].includes(event.key)) {
        event.preventDefault(); this.changeZoom(event.key === '-' ? 1 / 1.4 : 1.4);
      } else if (event.key === 'Home') { event.preventDefault(); this.focusHome(); }
    });
    this.stage.addEventListener('pointercancel', () => { dragging = false; });
  }

  private onResize = () => this.applyTransform();

  /** Same grid and camera rectangle as the full-size map; no separate map coordinates. */
  private minimapStamp = '';
  private updateMinimap() {
    if (!this.world) return;
    const { width, height } = this.world.grid;
    const mapWidth = this.layer.offsetWidth * this.zoom, mapHeight = this.layer.offsetHeight * this.zoom;
    if (!mapWidth || !mapHeight) return;
    const rect = this.stage.getBoundingClientRect();
    const markers: MinimapData['markers'] = [];
    const shown = (layer: string) => !this.element.classList.contains(`hide-${layer}`);
    if (this.me) markers.push({ ...this.me, color: '#fff1a8', label: t('Thành của bạn') });
    const target = this.camps.find(c => c.id === this.selectedCamp);
    if (target?.x != null && target?.y != null) markers.push({ x: target.x, y: target.y, color: '#ffad63', label: target.name });
    if (shown('cities')) for (const city of this.cities) markers.push({ x: city.x, y: city.y, color: '#a6d2ed', label: city.name });
    if (!this.detailActive && shown('trade')) for (const place of this.trade?.places ?? []) {
      markers.push({ x: place.x, y: place.y, color: place.kind === 'CITY' ? '#f5cc81' : '#dfaa73', label: place.name });
    }
    if (shown('temples')) for (const temple of this.religion?.world ?? []) markers.push({ x: temple.x, y: temple.y, color: '#d7b7ee', label: t('Đền của {0}', temple.owner) });
    if (shown('outposts')) for (const outpost of this.outposts) markers.push({ x: outpost.x, y: outpost.y, color: '#e9bd76', label: outpost.name });

    let viewport: MinimapData['viewport'] = { x: (0.5 - (this.panX + rect.width / 2) / mapWidth) * width, y: (0.5 - (this.panY + rect.height / 2) / mapHeight) * height,
      width: rect.width / mapWidth * width, height: rect.height / mapHeight * height };
    if(this.detailActive) viewport=this.detailMap.bounds;
    const stamp = JSON.stringify(markers);
    if (stamp === this.minimapStamp) this.minimap.setViewport(viewport);
    else { this.minimapStamp = stamp; this.minimap.setData({ width, height, backgroundUrl: `${WORLD_URL}territories-overview.webp`, markers, viewport }); }
  }

  private get detailActive(){return this.preferredPresentation==='detail'&&this.zoom>=REGION_ZOOM;}
  private regionOnTile(x:number,y:number):Region|null{
    if(!this.world||!this.ids||x<0||y<0||x>=this.world.grid.width||y>=this.world.grid.height)return null;
    const px=Math.floor((x+.5)/this.world.grid.width*this.idWidth),py=Math.floor((y+.5)/this.world.grid.height*this.idHeight);
    return this.regions.get(this.ids[(py*this.idWidth+px)*4])??null;
  }

  /** Fits the sheet to the stage, then clamps panning so its edge can't leave the screen. */
  private applyTransform() {
    const rect = this.stage.getBoundingClientRect();
    const aspect = (this.world?.width ?? 2400) / (this.world?.height ?? 1240);
    const detail=this.detailActive;
    // The whole sheet in view at rest, as a map on a table.
    const baseWidth = Math.min(rect.width, rect.height * aspect);
    const baseHeight = baseWidth / aspect;
    this.layer.style.width = `${baseWidth}px`;
    this.layer.style.height = `${baseHeight}px`;
    const limitX = Math.max(0, (baseWidth * this.zoom - rect.width) / 2);
    const limitY = Math.max(0, (baseHeight * this.zoom - rect.height) / 2);
    if(detail){
      const center=this.detailCenter??this.me??{x:200,y:103};this.detailCenter={x:Math.max(0,Math.min((this.world?.grid.width??400)-1,center.x)),y:Math.max(0,Math.min((this.world?.grid.height??206)-1,center.y))};
      this.panX=-((this.detailCenter.x+.5)/(this.world?.grid.width??400)-.5)*baseWidth*this.zoom;
      this.panY=-((this.detailCenter.y+.5)/(this.world?.grid.height??206)-.5)*baseHeight*this.zoom;
      this.detailMap.setView(this.detailCenter,this.zoom/REGION_FOCUS_ZOOM,rect.width,rect.height);
    }else{
      this.panX = Math.max(-limitX, Math.min(limitX, this.panX)); this.panY = Math.max(-limitY, Math.min(limitY, this.panY));
    }
    this.detailMap.element.hidden=!detail;this.compass.hidden=!detail;
    const overview = String(!detail);
    if (this.overviewButton.getAttribute('aria-pressed') !== overview) {
      this.overviewButton.textContent = detail ? t('Toàn thế giới') : t('Về bản đồ chi tiết');
      this.overviewButton.setAttribute('aria-pressed', overview);
    }
    this.stage.dataset.presentation=detail?'detail':'atlas';this.element.dataset.presentation=detail?'detail':'atlas';
    this.layer.style.transform = `translate(-50%, -50%) translate(${this.panX}px, ${this.panY}px) scale(${this.zoom})`;
    this.layer.style.setProperty('--map-zoom', String(this.zoom));
    this.layer.classList.toggle('show-regions', this.zoom >= (rect.width < 620 ? CITY_NAME_ZOOM : REGION_LABEL_ZOOM));
    this.layer.classList.toggle('show-region-codes', !detail && this.zoom < REGION_LABEL_ZOOM);
    this.layer.classList.toggle('show-grid', this.zoom >= GRID_ZOOM);
    this.layer.classList.toggle('show-region', this.zoom >= REGION_ZOOM);
    const scope: MapScope = 'world';
    this.element.dataset.scope = scope;
    const center = this.detailCenter ?? this.me;
    this.stage.dataset.location = center ? `${Math.round(center.x)}:${Math.round(center.y)}` : '—';
    this.heading.textContent = t('Bản Đồ Thế Giới');
    if (scope !== this.scope) {
      this.scope = scope;
    }
    this.layer.classList.toggle('show-city-names', this.zoom >= CITY_NAME_ZOOM);
    this.layer.classList.toggle('map-detailed', baseWidth * this.zoom >= 760);
    this.zoomReadout.textContent = `${Math.round((detail ? this.zoom / REGION_FOCUS_ZOOM : this.zoom) * 100)}%`;
    const borderDetail = this.zoom >= GRID_ZOOM ? 2 : this.zoom >= REGION_LABEL_ZOOM ? 1 : 0;
    if (borderDetail !== this.borderDetail) { this.borderDetail = borderDetail; this.paintTint(); }

    this.scheduleCityLoad();
    this.updateMinimap();
  }

  private hover(clientX: number, clientY: number) {
    const region = this.regionAt(clientX, clientY);
    const code = region?.code ?? 0;
    if (region) {
      const rect = this.stage.getBoundingClientRect();
      this.tooltip.textContent = `${region.mapId ? region.mapId + ' · ' : ''}${region.name} · ${OWNERS[region.owner].name}`;
      this.tooltip.style.left = `${Math.max(0, Math.min(clientX - rect.left + 14, rect.width - this.tooltip.offsetWidth - 8))}px`;
      this.tooltip.style.top = `${Math.max(0, Math.min(clientY - rect.top + 14, rect.height - 40))}px`;
    }
    this.tooltip.classList.toggle('visible', Boolean(region));
    if (code !== this.hovered) {
      this.hovered = code;
      this.paintTint();
    }
  }

  /** Camps come from the server: they hold cooldowns, and the player's Age colours them. */
  private async refreshCamps() {
    if (this.disposed) return;
    if (this.refreshing) { this.refreshAgain = true; return; }
    this.refreshing = true;
    this.retry.disabled = true;
    const failures: string[] = [];
    const optional = async <T>(request: Promise<T>, label: string): Promise<T | null> => {
      try { return await request; } catch { failures.push(label); return null; }
    };
    try {
      const [core, zones, religion, trade, sieges, profile, resources] = await Promise.all([
        Promise.all([worldApi.listNpcs(), progressionApi.getState(), armyApi.getAll(), marchApi.overview(), heroApi.overview()]),
        optional(guildApi.zones(), t('Vùng tranh chấp')), optional(religionApi.overview(), t('Tôn giáo')),
        optional(tradeApi.overview(), t('Giao thương')), optional(guildApi.sieges(), t('Công thành')), optional(playerApi.getOverview(), t('Chủ thành')), optional(resourceApi.getAll(),t('Tài nguyên')),
      ]);
      if (this.disposed) return;
      const [{ enemies, lairs, total }, state, army, overview, heroes] = core;
      this.coreReady = true;
      if (profile) {
        this.homeName = profile.cityName;
        this.homeGuildName = profile.guild?.name ?? null;
      }
      this.worldAge.textContent=`${state.age.name} · ${formatNumber(state.glory)} ${t('Vinh quang')}`;
      if(resources){this.worldResources.replaceChildren();for(const resource of resources.resources){const code=resource.resourceCode as ResourceCode;const chip=el('span',{className:'world-resource',attrs:{title:RESOURCE_LABELS[code]??code}});chip.append(el('span',{className:'icon',html:iconMarkup(REGION_ICONS[code])}),el('strong',{text:formatNumber(resource.amount)}));this.worldResources.appendChild(chip);}}
      this.camps = enemies;
      this.lairStatus = lairs;
      this.ageOrder = state.ages.map((age) => age.code);
      this.currentAge = state.age.index;
      this.army = army.units.filter((unit) => unit.quantity > 0);
      this.me = overview.me;
      this.rules = overview.params;
      this.heroRules = overview.heroRules;
      this.heroes = heroes.heroes;
      this.regionHeroIds = new Set(overview.marches.filter(m => m.coordinateSpace?.startsWith('REGION') && m.status !== 'DONE').flatMap(m => m.heroIds));
      this.launchPoints = overview.launchPoints;
      if (zones) this.applyZones(zones);
      if (religion) this.religion = religion;
      if (trade) this.trade = trade;
      if (sieges) { this.sieges = sieges; queueMicrotask(() => this.updateWarBadge()); }
      this.marches = overview.marches.filter((march) => (!march.coordinateSpace || march.coordinateSpace === 'WORLD') && march.status !== 'DONE' && march.status !== 'RALLIED');
      this.camped = overview.marches.filter((march) => march.kind === 'ENCAMP' && march.status === 'RALLIED');
      this.warMarches = overview.marches.filter((march) => march.zoneWarId && (march.status === 'MARCHING' || march.status === 'RALLIED'));
      this.incoming = overview.incoming;
      this.plunderRules = overview.plunder;
      this.drawCamps();
      this.drawMarches();
      this.drawCities();
      this.updateDetailData();
      this.applyTransform();
      if (this.selectedCamp) this.showCamp(this.selectedCamp);
      else if (this.selectedCity) await this.reopenCity(this.selectedCity);
      else if (this.selectedOutpost) this.reopenOutpost();
      else if (this.selectedTemple) this.reopenTemple();
      else if (this.selectedPlace && !(document.activeElement instanceof HTMLInputElement)) this.reopenPlace();
      else if (this.pinnedRegion && !(document.activeElement instanceof HTMLInputElement)) this.pin(this.pinnedRegion);
      else this.reopenZone();
      this.loadMessage.textContent = failures.length ? t('Chưa cập nhật được: {0}. Dữ liệu đã tải vẫn được giữ.', failures.join(', ')) : '';
      this.retry.hidden = failures.length === 0;
      if (failures.length) this.refreshAgain = false;
    } catch (error) {
      if (this.disposed) return;
      this.coreReady = false;
      this.loadMessage.textContent = error instanceof ApiRequestError ? error.message : t('Không thể tải lực lượng. Hãy thử lại.');
      this.retry.hidden = false;
      this.refreshAgain = false;
    } finally {
      this.refreshing = false;
      this.retry.disabled = false;
    }
    if (this.disposed) return;
    if (this.refreshAgain) { this.refreshAgain = false; void this.refreshCamps(); return; }
    if (this.campTimer !== null) window.clearTimeout(this.campTimer);
    // Marches report through the progress tracker's event; only cooldowns need polling here.
    this.campTimer = this.camps.some((camp) => camp.cooldownRemainingSeconds > 0) || this.zones.some((zone) => zone.war) || this.sieges?.cities.some((city) => city.war) || this.religion?.temples.some((temple) => temple.worshipSeconds > 0) || this.trade?.merchants.some((merchant) => merchant.travelling)
      ? window.setTimeout(() => void this.refreshCamps(), 5000)
      : null;
  }

  private drawCamps() {
    this.updateDetailData();
    this.updateMinimap();
    this.campLayer.innerHTML = '';
    // Camps are no longer drawn as numbered triangles; they show as units on the detailed map and in the lists.
  }

  private showCamp(id: string) {
    const camp = this.camps.find((candidate) => candidate.id === id);
    if (!camp) return;
    this.selectedCity = null;
    this.selectedOutpost = null;
    this.selectedTemple = null;
    this.selectedPlace = null;
    if (this.selectedCamp !== id) {
      this.selectedCamp = id;
      this.drawCamps();
    }
    this.details.innerHTML = '';
    this.details.classList.add('visible');
    this.details.appendChild(el('span', { className: 'world-focus-marker', attrs: { 'aria-hidden': 'true' } }));
    const head = el('div', { className: 'camp-head' });
    const titles = el('div', { className: 'camp-titles' });
    titles.appendChild(el('h3', { text: camp.name, attrs: { tabindex: '-1' } }));
    const region = this.world?.provinces.find((candidate) => candidate.id === camp.region);
    const facts = [npcLevelLabel(camp), region?.name, `${camp.x}:${camp.y}`, t('{0} ô · {1} mỗi chiều', (camp.distance ?? 0).toFixed(1), formatDuration(camp.secondsOneWay ?? 0))].filter(Boolean);
    if (camp.kind === 'LAIR' && this.lairStatus) facts.push(t('hôm nay {0}/{1}', this.lairStatus.usedToday, this.lairStatus.dailyLimit));
    titles.appendChild(el('p', { className: 'camp-facts', text: facts.join(' · ') }));
    const tools = el('div', { className: 'camp-tools' });
    this.appendSaveButton(`${camp.name} (${npcLevelLabel(camp)})`, camp.x ?? 0, camp.y ?? 0, tools);
    head.append(titles, tools);
    this.details.appendChild(head);
    this.sidebar.scrollTop = 0;
    this.updateDetailData();
    appendCampDetail(this.details, camp);
    // Lairs share one cooldown, so one on the way blocks the rest.
    const targets = new Set(this.marches.filter((march) => march.status === 'MARCHING').map((march) => march.npcEnemyId));
    const underway = camp.kind === 'LAIR'
      ? this.camps.some((other) => other.kind === 'LAIR' && targets.has(other.id))
      : targets.has(camp.id);
    const spent = camp.kind === 'LAIR' && this.lairStatus !== null && this.lairStatus.usedToday >= this.lairStatus.dailyLimit;
    this.appendMarchForm({
      distance: camp.distance ?? 0,
      secondsOneWay: camp.secondsOneWay ?? 0,
      cooldownSeconds: camp.cooldownRemainingSeconds,
      cooldownLabel: t('Tập hợp lại'),
      forLair: camp.kind === 'LAIR',
      autoFormation: true,
      underway,
      spent,
      recommended: camp.recommended?.quantity,
      verb: t('Hành quân'),
      send: (units, heroIds) => marchApi.send(camp.id, units, heroIds),
    });
  }

  /** Choose who goes; time and food update as the numbers change, and the order goes to the server. */
  private appendMarchForm(target: MarchTarget, host: HTMLElement = this.details) {
    const ctx: MarchContext = { army: this.army, heroes: this.heroes, rules: this.rules, heroRules: this.heroRules, pickedHeroes: this.pickedHeroes, sendAmounts: this.sendAmounts };
    if (!this.coreReady) target = { ...target, blocked: t('Tải lại lực lượng trước khi xuất quân') };
    host.appendChild(marchForm(ctx, target, (button) => {
      button.disabled = true;
      void sendMarch(ctx, target.send).then(() => this.refreshCamps());
    }));
  }

  /** Puts a marker on the centre of a world tile. */
  private placeAtTile(node: HTMLElement, x: number, y: number) {
    const [fx, fy] = this.tileToFraction(x + 0.5, y + 0.5);
    node.style.left = `${fx * 100}%`;
    node.style.top = `${fy * 100}%`;
  }

  private tileToFraction(x: number, y: number): [number, number] {
    const grid = this.world?.grid ?? { width: 400, height: 206 };
    return tileFraction({ x, y }, grid);
  }

  private tileAt(clientX: number, clientY: number): { x: number; y: number } | null {
    if (!this.world || !this.idWidth) return null;
    if(this.detailActive){ const r=this.stage.getBoundingClientRect(),p=this.detailMap.screenPoint({x:clientX-r.left,y:clientY-r.top}); return p.x>=0&&p.y>=0&&p.x<(this.world?.grid.width??400)&&p.y<(this.world?.grid.height??206)?{x:Math.min((this.world?.grid.width??400)-1,Math.round(p.x)),y:Math.min((this.world?.grid.height??206)-1,Math.round(p.y))}:null; }
    const rect = this.layer.getBoundingClientRect();
    const fx = (clientX - rect.left) / rect.width;
    const fy = (clientY - rect.top) / rect.height;
    if (fx < 0 || fy < 0 || fx >= 1 || fy >= 1) return null;
    return fractionTile(fx, fy, this.world.grid);
  }

  private showCoordinates(clientX: number, clientY: number) {
    const tile = this.tileAt(clientX, clientY);
    this.readout.textContent = tile ? `${tile.x}:${tile.y}` : '—';
  }

  private buildTools(): HTMLElement {
    const tools = el('div', { className: 'world-tools' });
    const advanced = el('details', { className: 'world-advanced-tools' });
    advanced.append(el('summary', { text: t('Bộ lọc & tọa độ') }));
    this.element.addEventListener('pointerdown', event => { if (!(event.target as HTMLElement).closest('.world-advanced-tools')) advanced.open = false; });
    const advancedBody = el('div', { className: 'world-advanced-body' });
    advanced.append(advancedBody);

    const influence=el('div',{className:'world-detail-territory',attrs:{role:'group','aria-label':t('Lọc lãnh thổ')}});
    for(const [key,label] of [['all',t('Mọi lãnh thổ')],['mine',t('Của tôi')],['country',t('Cùng quốc gia')]] as const){const button=el('button',{className:'small-btn',text:label,attrs:{'aria-pressed':String(key===this.territoryView)}});button.onclick=()=>{this.territoryView=key;for(const b of influence.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b===button));this.updateDetailData();};influence.appendChild(button);}
    advancedBody.appendChild(influence);
    const mode = el('div', { className: 'world-mode', attrs: { role: 'group', 'aria-label': t('Chế độ bản đồ') } });
    for (const [key, name] of [['political', t('Lãnh thổ')], ['terrain', t('Địa hình')]] as const) {
      const button = el('button', { className: 'small-btn', text: name, attrs: { 'aria-pressed': String(this.mapMode === key) } });
      button.addEventListener('click', () => {
        this.mapMode = key; this.element.dataset.mapMode = key;
        for (const child of mode.querySelectorAll('button')) child.setAttribute('aria-pressed', String(child === button));
        this.paintTint();this.updateDetailData();
      });
      mode.appendChild(button);
    }
    advancedBody.append(mode, this.readout);
    const home = el('button', { className: 'small-btn', text: t('Thành của tôi') });
    home.addEventListener('click', () => this.focusHome());

    const x = el('input', { attrs: { type: 'number', min: '0', placeholder: 'x', 'aria-label': t('Tọa độ x') } }) as HTMLInputElement;
    const y = el('input', { attrs: { type: 'number', min: '0', placeholder: 'y', 'aria-label': t('Tọa độ y') } }) as HTMLInputElement;
    const room = el('button', { className: 'small-btn', text: t('Phòng Chiến Tranh') });
    this.warRoomButton = room;
    room.addEventListener('click', () => this.openWarRoom());
    tools.appendChild(room);
    const go = el('button', { className: 'small-btn', text: t('Đi đến') });
    go.addEventListener('click', () => {
      const tx = Number(x.value), ty = Number(y.value);
      if (!this.world || x.value === '' || y.value === '' || !Number.isInteger(tx) || !Number.isInteger(ty) || tx < 0 || ty < 0 || tx >= this.world.grid.width || ty >= this.world.grid.height) {
        this.readout.textContent = t('Tọa độ ngoài bản đồ');
        return;
      }
      this.goTo(tx, ty, Math.max(this.zoom, GRID_ZOOM));
    });
    const coordinates = el('form', { className: 'world-coordinate-form' });
    coordinates.append(x, y, go);
    go.type = 'button';
    coordinates.onsubmit = event => { event.preventDefault(); go.click(); };
    for (const input of [x, y]) input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); go.click(); } });
    advancedBody.append(coordinates);

    const zoomTools = el('div', { className: 'world-zoom-tools' });
    for (const [label, text, action] of [
      [t('Thu nhỏ'), '−', () => this.changeZoom(1 / 1.4)],
      [t('Phóng to'), '+', () => this.changeZoom(1.4)],
    ] as const) {
      const button = el('button', { className: 'small-btn', text, attrs: { 'aria-label': label } });
      button.addEventListener('click', action); zoomTools.appendChild(button);
    }
    zoomTools.appendChild(this.zoomReadout);
    advancedBody.append(home, zoomTools);
    return tools;
  }

  private changeZoom(factor: number) {
    const previous=this.zoom;this.zoom = Math.max(this.detailActive ? REGION_ZOOM : MIN_ZOOM, Math.min(MAX_ZOOM, this.zoom * factor));
    this.panX*=this.zoom/previous;this.panY*=this.zoom/previous;
    this.applyTransform();
  }

  private resetView() {
    this.preferredPresentation='atlas';
    this.focusedOwner = null;
    this.sidebar.querySelectorAll('.world-owner-button').forEach(button => button.setAttribute('aria-pressed', 'false'));
    this.zoom = MIN_ZOOM; this.panX = 0; this.panY = 0; this.applyTransform(); this.paintTint();
  }

  get chrome() { return { minimap: this.minimap.element, tools: this.element.querySelector<HTMLElement>('.world-dock-commands')!, people: this.element.querySelector<HTMLDetailsElement>('.world-people')! }; }

  private cameraKey() { return this.me ? `civ.worldCamera.v3.${this.ownCiv}.${this.me.x}:${this.me.y}` : null; }

  private restoreCamera() {
    const key = this.cameraKey();
    if (!key || !this.world) return false;
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null');
      if (!saved || ![saved.x, saved.y, saved.zoom].every(Number.isFinite) || saved.x < 0 || saved.y < 0 || saved.x >= this.world.grid.width || saved.y >= this.world.grid.height || saved.zoom < MIN_ZOOM || saved.zoom > MAX_ZOOM || !['detail', 'atlas'].includes(saved.presentation)) return false;
      this.goTo(saved.x, saved.y, saved.presentation === 'detail' ? Math.max(REGION_ZOOM, saved.zoom) : saved.zoom);
      if (saved.presentation === 'atlas') this.resetView();
      return true;
    } catch { return false; }
  }

  /** Center the shared World on the city entrance. */
  focusHome() {
    const home = this.me;
    this.options.focus = 'world';this.preferredPresentation='detail';
    if (home) this.goTo(home.x, home.y, Math.max(this.zoom, REGION_FOCUS_ZOOM));
  }

  /** Opens a real world coordinate from another part of the HUD. */
  navigateTo(point: { x: number; y: number }) {
    if (!this.world || !this.coreReady) { this.pendingPoint = point; return; }
    this.pendingPoint = null;
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
    this.goTo(Math.max(0, Math.min(this.world.grid.width - 1, point.x)), Math.max(0, Math.min(this.world.grid.height - 1, point.y)), REGION_FOCUS_ZOOM);
  }

  openWarRoom() {
    if (!this.world || !this.coreReady) { this.pendingWarRoom = true; return; }
    void this.showWarRoom();
  }

  /** Opens the target finder in the side panel. */
  openFinder() { this.closeAtlas(); this.element.classList.add('intel-open'); this.targetFinder.open(); }

  private closeAtlas() {
    this.element.classList.remove('atlas-open');
    this.atlas.element.open = false;
  }

  /** The whole atlas at once: what the "Whole world" tool does. */
  showAtlas() { this.resetView(); }

  /** The World button: out of the city gate onto the detailed map around the player's city. */
  showWorld() {
    this.options.focus = 'world';this.preferredPresentation='detail';
    const point=this.me??this.detailCenter;if(point)this.goTo(point.x,point.y,Math.max(this.zoom,REGION_FOCUS_ZOOM));
  }

  /** Centres a tile on screen. */
  private goTo(x: number, y: number, zoom: number) {
    this.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
    this.detailCenter={x,y};if(zoom>=REGION_ZOOM)this.preferredPresentation='detail';
    const [fx, fy] = this.tileToFraction(x + 0.5, y + 0.5);
    this.panX = -(fx - 0.5) * this.layer.offsetWidth * this.zoom;
    this.panY = -(fy - 0.5) * this.layer.offsetHeight * this.zoom;
    this.applyTransform();
  }

  focusCamp(id: string) {
    const camp = this.camps.find((candidate) => candidate.id === id);
    if (!camp || camp.x === null || camp.y === null) {
      this.pendingFocus = id;
      return;
    }
    this.pendingFocus = null;
    this.goTo(camp.x, camp.y, REGION_FOCUS_ZOOM);
    this.showCamp(id);
  }

  /** The wiki's War Room: nearby cities to raid, and the coordinates you've kept. */
  private async showWarRoom() {
    this.selectedCamp = null;
    this.selectedCity = null;
    this.selectedOutpost = null;
    this.selectedTemple = null;
    this.selectedPlace = null;
    this.confirmingZone = null;
    this.drawCamps();
    this.details.innerHTML = '';
    this.details.classList.add('visible');
    this.details.appendChild(el('h3', { text: t('Phòng Chiến Tranh') }));
    const navigation = el('div', { className: 'world-war-tabs', attrs: { role: 'group', 'aria-label': t('Loại chiến dịch') } });
    const joinable = { sieges: (this.sieges?.cities ?? []).filter((city) => city.war?.mySide).length, zones: this.zones.filter((zone) => zone.war?.mySide).length } as Record<string, number>;
    for (const [key, name] of [['targets', t('Cướp phá')], ['camps', t('Trại & Hang')], ['sieges', t('Công thành')], ['zones', t('Vùng tranh chấp')]]) {
      const button = el('button', { className: 'small-btn', text: name, attrs: { 'aria-pressed': String(this.warTab === key) } });
      if (joinable[key]) button.appendChild(el('span', { className: 'hud-badge', text: String(joinable[key]), attrs: { title: t('Chiến sự cần quân của bạn') } }));
      button.addEventListener('click', () => { this.warTab = key; void this.showWarRoom(); });
      navigation.appendChild(button);
    }
    this.details.appendChild(navigation);
    const locate = (label: string, note: string, action: () => void) => {
      const button = el('button', { className: 'world-room-row' });
      button.append(el('strong', { text: label }), el('span', { text: note }));
      button.addEventListener('click', action); this.details.appendChild(button);
    };
    if (this.warTab === 'camps') {
      for (const camp of this.camps) if (camp.x !== null && camp.y !== null) locate(`${camp.name} · ${npcLevelLabel(camp)}`, `${camp.x}:${camp.y}`, () => this.focusCamp(camp.id));
      return;
    }
    if (this.warTab === 'sieges') {
      const cities = [...(this.sieges?.cities ?? [])].sort((a, b) => Number(Boolean(b.war?.mySide)) - Number(Boolean(a.war?.mySide)) || Number(Boolean(b.war)) - Number(Boolean(a.war)));
      for (const city of cities) {
        const note = city.war ? `${city.war.mySide === 'ATTACK' ? t('Nước bạn đang công thành') : city.war.mySide === 'DEFEND' ? t('Nước bạn đang giữ thành') : t('Đang bị vây')} · ${formatDuration(city.war.startsInSeconds)}` : `${city.x}:${city.y}`;
        locate(city.name, note, () => { this.navigateTo(city); this.showSiegeCity(city); });
      }
      if (!this.sieges?.cities.length) this.details.appendChild(el('p', { text: t('Chưa có dữ liệu công thành.') }));
      return;
    }
    if (this.warTab === 'zones') {
      for (const zone of this.rankedZones()) this.details.appendChild(this.zoneRow(zone));
      if (!this.zones.length) this.details.appendChild(el('p', { text: t('Chưa có dữ liệu vùng tranh chấp.') }));
      return;
    }
    try {
      const { targets } = await marchApi.targets();
      if (this.disposed || this.warTab !== 'targets' || !this.details.querySelector('.world-war-tabs')) return;
      if (targets.length === 0) this.details.appendChild(el('p', { text: t('Chưa có thành nào khác trên bản đồ.') }));
      for (const target of targets) {
        const row = el('button', { className: `world-room-row ${target.activity.toLowerCase()}`, attrs: target.block ? { title: target.block } : {} });
        if (target.block) row.classList.add('blocked');
        const owner = OWNERS[target.civilization ?? 'WILD'].name;
        row.appendChild(el('span', { className: 'world-room-name', text: target.username }));
        row.appendChild(el('span', { text: t('{0} · cấp {1} · {2} ô', owner, target.level, formatNumber(target.distance)) }));
        row.addEventListener('click', () => {
          this.goTo(target.x, target.y, Math.max(this.zoom, FOCUS_ZOOM));
          this.showCity(target);
        });
        this.details.appendChild(row);
      }
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : t('Không thể tải Phòng Chiến Tranh'), 'error');
    }
    const saved = this.savedPlaces();
    if (saved.length) this.details.appendChild(el('h3', { className: 'world-room-title', text: t('Tọa độ đã lưu') }));
    for (const place of saved) {
      const row = el('div', { className: 'world-saved-row' });
      const go = el('button', { className: 'world-saved-go', text: `${place.name} (${place.x}:${place.y})` });
      go.addEventListener('click', () => this.goTo(place.x, place.y, Math.max(this.zoom, FOCUS_ZOOM)));
      const remove = el('button', { className: 'side-panel-close', text: '✕', attrs: { 'aria-label': t('Xóa {0}', place.name) } });
      remove.addEventListener('click', () => {
        this.writeSavedPlaces(this.savedPlaces().filter((other) => other.x !== place.x || other.y !== place.y));
        void this.showWarRoom();
      });
      row.append(go, remove);
      this.details.appendChild(row);
    }
  }

  /** A per-viewer convenience, so it lives in the browser and an empty list is always fine. */
  private savedPlaces(): Array<{ name: string; x: number; y: number }> {
    try {
      const places = JSON.parse(localStorage.getItem(SAVED_PLACES_KEY) ?? '[]');
      if(!Array.isArray(places))return [];
      if(this.world?.grid.width===3200 && localStorage.getItem('civ.worldRevision')!=='2') {
        for(const p of places){p.x*=8;p.y*=8;}
        localStorage.setItem(SAVED_PLACES_KEY,JSON.stringify(places));localStorage.setItem('civ.worldRevision','2');
      }
      return places.filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y));
    } catch {
      return [];
    }
  }

  private writeSavedPlaces(places: Array<{ name: string; x: number; y: number }>) {
    try {
      localStorage.setItem(SAVED_PLACES_KEY, JSON.stringify(places));
    } catch {
      showToast(t('Không lưu được tọa độ trên trình duyệt này'), 'error');
    }
  }

  private appendSaveButton(name: string, x: number, y: number, host: HTMLElement = this.details) {
    const known = this.savedPlaces().some((place) => place.x === x && place.y === y);
    const compact = host !== this.details;
    const label = (saved: boolean) => compact ? (saved ? '★' : '☆') : saved ? t('Đã lưu tọa độ') : t('Lưu tọa độ');
    const save = el('button', { className: 'small-btn world-save', text: label(known), attrs: compact ? { 'aria-label': t('Lưu tọa độ'), title: known ? t('Đã lưu tọa độ') : t('Lưu tọa độ'), type: 'button' } : {} }) as HTMLButtonElement;
    save.disabled = known;
    save.addEventListener('click', () => {
      this.writeSavedPlaces([...this.savedPlaces(), { name, x, y }]);
      save.disabled = true;
      save.textContent = label(true);
    });
    host.appendChild(save);
  }

  private drawMarches() {
    this.marchLines.innerHTML = '';
    this.marchDots.innerHTML = '';
    for (const raid of this.incoming) {
      const [x0, y0] = this.tileToFraction(raid.from.x + 0.5, raid.from.y + 0.5);
      const [x1, y1] = this.tileToFraction(raid.to.x + 0.5, raid.to.y + 0.5);
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', `${x0 * 100}%`);
      line.setAttribute('y1', `${y0 * 100}%`);
      line.setAttribute('x2', `${x1 * 100}%`);
      line.setAttribute('y2', `${y1 * 100}%`);
      line.setAttribute('class', 'incoming');
      this.marchLines.appendChild(line);
      this.marchDots.appendChild(el('div', { className: 'world-march-dot incoming', attrs: { 'data-raid': raid.id } }));
    }
    for (const march of this.marches) {
      const [x0, y0] = this.tileToFraction(march.from.x + 0.5, march.from.y + 0.5);
      const [x1, y1] = this.tileToFraction(march.to.x + 0.5, march.to.y + 0.5);
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', `${x0 * 100}%`);
      line.setAttribute('y1', `${y0 * 100}%`);
      line.setAttribute('x2', `${x1 * 100}%`);
      line.setAttribute('y2', `${y1 * 100}%`);
      line.setAttribute('class', march.status === 'RETURNING' ? 'returning' : 'outbound');
      this.marchLines.appendChild(line);
      const dot = el('div', { className: `world-march-dot ${march.status === 'RETURNING' ? 'returning' : 'outbound'}`, attrs: { 'data-march': march.id } });
      this.marchDots.appendChild(dot);
    }
    this.tickMarches();
  }

  /** Moves each army along its line, and asks for fresh state when one reaches the end. */
  private tickMarches() {
    this.detailMap.tick();
    for (const node of this.details.querySelectorAll<HTMLElement>('[data-war-countdown]')) {
      const remaining = this.warRemaining(node.dataset.warCountdown!);
      node.textContent = remaining ? formatDuration(remaining) : t('Đang giao tranh…');
    }
    for (const bar of this.details.querySelectorAll<HTMLElement>('[data-war-progress]')) {
      const prep = Number(bar.dataset.prep) || 1;
      bar.style.width = `${Math.round(Math.max(0, Math.min(1, 1 - this.warRemaining(bar.dataset.warProgress!) / prep)) * 100)}%`;
    }
    for (const raid of this.incoming) {
      const dot = this.marchDots.querySelector<HTMLElement>(`[data-raid="${raid.id}"]`);
      if (!dot) continue;
      const start = new Date(raid.departedAt).getTime();
      const end = new Date(raid.arrivesAt).getTime();
      const progress = Math.max(0, Math.min(1, (Date.now() - start) / Math.max(1, end - start)));
      this.placeAtTile(dot, raid.from.x + (raid.to.x - raid.from.x) * progress, raid.from.y + (raid.to.y - raid.from.y) * progress);
      dot.textContent = formatDuration(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
    }
    for (const march of this.marches) {
      const dot = this.marchDots.querySelector<HTMLElement>(`[data-march="${march.id}"]`);
      if (!dot) continue;
      const outbound = march.status === 'MARCHING';
      const start = new Date(outbound ? march.departedAt : march.arrivesAt).getTime();
      const end = new Date(outbound ? march.arrivesAt : (march.returnsAt ?? march.arrivesAt)).getTime();
      const progress = Math.max(0, Math.min(1, (Date.now() - start) / Math.max(1, end - start)));
      const a = outbound ? march.from : march.to;
      const b = outbound ? march.to : march.from;
      this.placeAtTile(dot, a.x + (b.x - a.x) * progress, a.y + (b.y - a.y) * progress);
      dot.textContent = formatDuration(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
    }
  }

  /** Only cities in view are asked for; zooming and panning settle before the request goes out. */
  private scheduleCityLoad() {
    if (this.disposed) return;
    if (this.cityTimer !== null) window.clearTimeout(this.cityTimer);
    this.cityTimer = window.setTimeout(() => void this.loadCities(), 300);
  }

  private cityRequest = 0;
  private async loadCities() {
    const request = ++this.cityRequest;
    if (this.disposed || !this.world) return;
    if (this.zoom < CITY_ZOOM) {
      this.cities = [];
      this.drawCities();
      return;
    }
    const rect = this.stage.getBoundingClientRect();
    const a = this.tileAt(Math.max(rect.left, this.layer.getBoundingClientRect().left + 1), Math.max(rect.top, this.layer.getBoundingClientRect().top + 1));
    const b = this.tileAt(Math.min(rect.right, this.layer.getBoundingClientRect().right - 1), Math.min(rect.bottom, this.layer.getBoundingClientRect().bottom - 1));
    if ((!a || !b) && !this.detailActive) return;
    const bounds=this.detailActive?this.detailMap.bounds:null;
    try {
      const [x0,y0,x1,y1] = [bounds?Math.max(0,bounds.x):a!.x, bounds?Math.max(0,bounds.y):a!.y, bounds?Math.min(this.world.grid.width-1,bounds.x+bounds.width):b!.x, bounds?Math.min(this.world.grid.height-1,bounds.y+bounds.height):b!.y];
      const [{ cities }, npcs] = await Promise.all([marchApi.cities(x0,y0,x1,y1), worldApi.listNpcs(undefined,undefined,{x0,y0,x1,y1})]);
      if (this.disposed || request !== this.cityRequest) return;
      this.cities = cities;
      const selected = this.camps.find(c=>c.id===this.selectedCamp);
      this.camps = npcs.enemies;
      if(selected && !this.camps.some(c=>c.id===selected.id))this.camps.push(selected);
      this.drawCamps(); this.drawCities(); this.updateDetailData(); this.updateMinimap();
    } catch {
      // Cities are decoration until the next pan; a failed fetch needn't interrupt the player.
    }
  }

  /** Asks again so the panel's raid state follows what just happened, then redraws it. */
  private async reopenCity(city: WorldCity) {
    const { cities } = await marchApi.cities(city.x, city.y, city.x, city.y);
    const fresh = cities.find((candidate) => candidate.id === city.id);
    if (fresh && this.selectedCity?.id === fresh.id) this.showCity(fresh);
  }

  private drawCities() {
    this.cityLayer.innerHTML = '';
    if (this.me) {
      const home = el('button', { className: 'world-player own', attrs: { title: t('Thành của bạn') } });
      home.appendChild(el('span', { className: 'world-player-name', text: t('Thành của bạn ({0}:{1})', this.me.x, this.me.y) }));
      home.addEventListener('click', () => this.showHome());
      this.placeAtTile(home, this.me.x, this.me.y);
      this.cityLayer.appendChild(home);
    }
    for (const city of this.cities) {
      if (this.me && city.x === this.me.x && city.y === this.me.y) continue;
      const owner = OWNERS[city.civilization ?? 'WILD'];
      const marker = el('button', { className: `world-player ${city.activity.toLowerCase()}`, attrs: { title: `${city.name} (${city.x}:${city.y})` } });
      marker.style.setProperty('--civ-color', `rgb(${owner.color.join(',')})`);
      marker.appendChild(el('span', { className: 'world-player-name', text: city.username }));
      marker.addEventListener('click', () => this.showCity(city));
      this.placeAtTile(marker, city.x, city.y);
      this.cityLayer.appendChild(marker);
    }
    this.drawOutposts();
    this.drawZones();
    this.drawPlaces();
    this.drawTemples();
    this.refreshAtlas();
    this.updateMinimap();
    this.updateDetailData();
  }

  private showCity(city: WorldCity) {
    this.selectedCity = city;
    this.selectedOutpost = null;
    this.selectedTemple = null;
    this.selectedPlace = null;
    this.pinnedRegion = null;
    this.selectedCamp = null;
    this.drawCamps();
    this.details.innerHTML = '';
    this.details.classList.add('visible');
    const activity = { ACTIVE: t('Hoạt động trong 2 ngày qua'), AWAY: t('Vắng 3 đến 6 ngày'), INACTIVE: t('Vắng từ 7 ngày trở lên') }[city.activity];
    this.details.appendChild(el('h3', { text: city.name }));
    this.details.appendChild(el('p', { text: t('Tọa độ: {0}:{1}', city.x, city.y) }));
    this.details.appendChild(el('p', { text: t('Chủ thành: {0} · cấp {1}', city.username, city.level) }));
    this.details.appendChild(el('p', { text: t('Nước: {0}', OWNERS[city.civilization ?? 'WILD'].name) }));
    this.details.appendChild(el('p', { className: `world-activity ${city.activity.toLowerCase()}`, text: activity }));
    this.appendSaveButton(city.username, city.x, city.y);
    if (city.block) {
      this.details.appendChild(el('p', { className: 'unit-subtitle', text: city.block }));
      return;
    }
    const rules = this.plunderRules;
    if (rules) {
      this.details.appendChild(el('p', { className: 'unit-subtitle', text: t('Mỗi lính mang được {0} tài nguyên. {1}% tài nguyên của thành được bảo vệ. Quân ở nhà sẽ phòng thủ.', formatNumber(rules.carry_per_unit), Math.round(rules.protected_share * 100)) }));
    }
    const distance = this.distanceTo(city.x, city.y);
    this.appendMarchForm({
      distance,
      secondsOneWay: this.secondsFor(distance),
      cooldownSeconds: city.cooldownSeconds,
      cooldownLabel: t('Vừa cướp xong'),
      underway: this.marches.some((march) => march.status === 'MARCHING' && march.targetCityId === city.id),
      spent: false,
      verb: t('Cướp phá'),
      send: (units, heroIds) => marchApi.plunder(city.id, units, heroIds),
    });
  }

  /** Armies set out from home or the nearest outpost, whichever is closer. */
  private distanceTo(x: number, y: number) {
    return (this.launchPoints.length ? this.launchPoints : this.me ? [this.me] : []).reduce((best, point) => Math.min(best, worldDistance(point, { x, y })), Infinity);
  }

  private secondsFor(distance: number) {
    return this.rules ? Math.ceil(Math.max(this.rules.min_seconds, distance * this.rules.seconds_per_tile)) : 0;
  }

  /** Zones change hands, so the map's colours follow the server rather than the shipped map data. */
  private applyZones(data: ZonesOverview) {
    this.zones = data.zones;
    queueMicrotask(() => this.updateWarBadge());
    this.outposts = data.outposts;
    this.zonesMeta = { outpostCost: data.outpostCost, declareGold: data.declareGold, prepSeconds: data.prepSeconds };
    this.warStarts = new Map(data.zones.flatMap((zone) => (zone.war ? [[zone.war.id, Date.now() + zone.war.startsInSeconds * 1000] as const] : [])));
    let changed = false;
    this.regions.forEach((region) => {
      const zone = data.zones.find((candidate) => candidate.code === region.province);
      const owner = zone ? zone.owner?.civilization ?? 'CONTESTED' : this.baseOwners.get(region.code) ?? 'WILD';
      if (region.owner !== owner) {
        region.owner = owner;
        changed = true;
      }
    });
    if (changed) {
      this.paintTint();
      if (this.world) this.addLegend(this.world);
    }
  }

  /** A badge on the War Room button counts the wars waiting for this nation's troops. */
  private updateWarBadge() {
    const button = this.warRoomButton;
    if (!button) return;
    const count = this.zones.filter((zone) => zone.war?.mySide).length + (this.sieges?.cities ?? []).filter((city) => city.war?.mySide).length;
    button.querySelector('.hud-badge')?.remove();
    if (count) button.appendChild(el('span', { className: 'hud-badge', text: String(count), attrs: { title: t('Chiến sự cần quân của bạn') } }));
  }

  private async zoneAction(button: HTMLButtonElement, action: () => Promise<unknown>, success: string) {
    button.disabled = true;
    try {
      await action();
      showToast(success, 'success');
      eventBus.emit('progress:refresh', undefined);
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : t('Không thể thực hiện'), 'error');
      button.disabled = false;
    }
    await this.refreshCamps();
  }

  /** Wars the player can join first, then what can be declared, nearest first within each. */
  private rankedZones() {
    const rank = (zone: ZoneInfo) => (zone.war?.mySide ? 0 : !zone.war && !zone.declareBlock ? 1 : zone.war ? 2 : 3);
    return [...this.zones].sort((a, b) => rank(a) - rank(b) || this.distanceTo(a.x, a.y) - this.distanceTo(b.x, b.y));
  }

  private zoneRow(zone: ZoneInfo) {
    const row = el('button', { className: `world-room-row world-zone-row${zone.war?.mySide ? ' joinable' : zone.war ? ' at-war' : zone.declareBlock ? '' : ' ready'}` });
    row.appendChild(el('span', { className: 'world-room-name', text: zone.name }));
    const owner = zone.owner ? zone.owner.guildName : t('Trung lập');
    row.appendChild(el('span', { text: t('{0} · độ khó {1}/3 · {2} ô', owner, zone.difficulty, formatNumber(Math.round(this.distanceTo(zone.x, zone.y)))) }));
    const status = el('span', { className: 'world-zone-status' });
    if (zone.war) {
      status.append(`${zone.war.mySide === 'ATTACK' ? t('Nước bạn đang tấn công') : zone.war.mySide === 'DEFEND' ? t('Nước bạn đang phòng thủ') : t('Có tuyên chiến')} · `, this.warCountdown(zone.war.id));
    } else status.textContent = zone.declareBlock ? zone.declareBlock : t('Có thể tuyên chiến');
    row.appendChild(status);
    row.addEventListener('click', () => this.showZone(zone, true));
    return row;
  }

  private showZone(zone: ZoneInfo, fromWarRoom = false) {
    if (fromWarRoom) this.navigateTo(zone);
    this.pin(null);
    this.confirmingZone = null;
    this.details.classList.add('visible');
    this.details.appendChild(el('span', { className: 'world-focus-marker', attrs: { 'aria-hidden': 'true' } }));
    if (fromWarRoom) {
      const back = el('button', { className: 'small-btn world-back', text: t('‹ Danh sách vùng') });
      back.addEventListener('click', () => { this.warTab = 'zones'; void this.showWarRoom(); });
      this.details.appendChild(back);
    }
    this.appendZoneHeader(zone);
    this.appendZone(zone);
  }

  private warRemaining(id: string) {
    return Math.max(0, Math.ceil(((this.warStarts.get(id) ?? Date.now()) - Date.now()) / 1000));
  }

  private warCountdown(id: string) {
    const remaining = this.warRemaining(id);
    return el('time', { text: remaining ? formatDuration(remaining) : t('Đang giao tranh…'), attrs: { 'data-war-countdown': id } });
  }

  /** Onto the field of a war being fought now: to command an army there, or only to watch. */
  private watchButton(warId: string) {
    const button = el('button', { className: 'small-btn primary world-watch', text: t('Xem trận đánh'), attrs: { type: 'button' } });
    button.addEventListener('click', () => eventBus.emit('live:watch', { warId }));
    return button;
  }

  private appendZone(zone: ZoneInfo) {
    const box = el('div', { className: 'world-zone-panel', attrs: { 'data-zone-panel': zone.code } });
    this.details.appendChild(box);
    this.renderZone(box, zone);
  }

  /** Polling only redraws the panel when something changed, so a half-filled army form survives. */
  private reopenZone() {
    const box = this.details.querySelector<HTMLElement>('[data-zone-panel]');
    const zone = this.zones.find((candidate) => candidate.code === box?.dataset.zonePanel);
    if (box && zone && box.dataset.zoneState !== this.zoneState(zone)) this.renderZone(box, zone);
  }

  private zoneState(zone: ZoneInfo) {
    return JSON.stringify([zone.owner?.guildId, zone.war?.id, zone.war?.mySide, zone.war ? this.warRemaining(zone.war.id) === 0 : null, zone.declareBlock, zone.outpostBlock, this.confirmingZone === zone.code,
      this.warMarches.filter((march) => march.zoneWarId === zone.war?.id).map((march) => [march.id, march.status]), this.army.length, this.heroes.map((hero) => hero.busy)]);
  }

  private renderZone(box: HTMLElement, zone: ZoneInfo) { this.fillZone(box, zone); }

  /** Declaring doesn't check distance, so say whether the player's own army could make it in time. */
  private arrivalNote(x: number, y: number, prepSeconds: number): { text: string; late: boolean } {
    const travel = this.secondsFor(this.distanceTo(x, y));
    const late = travel > prepSeconds;
    return {
      late,
      text: late
        ? t('Quân từ thành bạn mất {0} để đến nơi, nhưng thời gian chuẩn bị chỉ {1}. Bạn sẽ không kịp; cần thành viên ở gần hơn, nếu không chiến sự bị huỷ và vàng không hoàn lại.', formatDuration(travel), formatDuration(prepSeconds))
        : t('Quân từ thành bạn mất {0} để đến nơi, trong thời gian chuẩn bị {1}.', formatDuration(travel), formatDuration(prepSeconds)),
    };
  }

  /** Name, holder, place and route on one line, with the save-star in the corner. */
  private appendZoneHeader(zone: ZoneInfo) {
    const distance = this.distanceTo(zone.x, zone.y);
    const head = el('div', { className: 'camp-head' });
    const identity = el('div', { className: 'camp-id' });
    const titles = el('div', { className: 'camp-titles' });
    titles.appendChild(el('h3', { text: zone.name }));
    if (zone.owner) identity.appendChild(guildFlag(zone.owner.guildName, 'medium'));
    identity.appendChild(titles);
    const holder = zone.owner ? `${zone.owner.guildName} · ${OWNERS[zone.owner.civilization]?.name ?? ''}` : t('Trung lập');
    titles.appendChild(el('p', { className: 'camp-facts', text: [holder, `${zone.x}:${zone.y}`, t('{0} ô · {1}', formatNumber(Math.round(distance)), formatDuration(this.secondsFor(distance)))].join(' · ') }));
    const tools = el('div', { className: 'camp-tools' });
    this.appendSaveButton(zone.name, zone.x, zone.y, tools);
    head.append(identity, tools);
    this.details.appendChild(head);
  }

  private fillZone(box: HTMLElement, zone: ZoneInfo) {
    box.dataset.zoneState = this.zoneState(zone);
    box.replaceChildren();
    const add = (text: string, className = 'unit-subtitle') => box.appendChild(el('p', { className, text }));
    const distance = this.distanceTo(zone.x, zone.y);
    const seconds = this.secondsFor(distance);
    const soldiers = (units: Record<string, number>) => Object.values(units).reduce((sum, quantity) => sum + quantity, 0);
    const war = zone.war;
    const remaining = war ? this.warRemaining(war.id) : 0;
    const mine = zone.owner?.civilization === this.ownCiv;

    if (mine || war) {
      const badges = el('div', { className: 'zone-badges' });
      if (mine) badges.appendChild(el('span', { className: 'zone-badge', text: t('Thuộc nước bạn') }));
      if (war) badges.appendChild(el('span', { className: 'zone-badge danger', text: t('Chiến sự') }));
      box.appendChild(badges);
    }

    if (war) {
      const prep = Math.max(1, this.zonesMeta.prepSeconds);
      const timeline = el('div', { className: 'march-timeline' });
      const track = el('div', { className: 'march-timeline-track' });
      const fill = el('span', { attrs: { 'data-war-progress': war.id, 'data-prep': String(prep) } });
      fill.style.width = `${Math.round(Math.max(0, Math.min(1, 1 - remaining / prep)) * 100)}%`;
      track.appendChild(fill);
      const labels = el('div', { className: 'march-timeline-labels' });
      labels.append(el('span', { text: t('{0} tuyên chiến', war.attackerGuild) }), el('span', { text: t('Giao tranh') }));
      timeline.append(track, labels);
      box.appendChild(timeline);
      const countdown = el('p', { className: 'march-countdown' });
      countdown.appendChild(this.warCountdown(war.id));
      box.appendChild(countdown);
    }

    const tiles = el('div', { className: 'zone-tiles' });
    const tile = (label: string, value: string, note: string) => {
      const cell = el('div', { className: 'zone-tile' });
      cell.append(el('span', { text: label }), el('strong', { text: value }), el('span', { text: note }));
      tiles.appendChild(cell);
    };
    tile(t('Quân giữ vùng'), formatNumber(soldiers(zone.garrison)), t('độ khó {0}/3', zone.difficulty));
    tile(t('Quân của bạn'), formatNumber(this.army.reduce((sum, unit) => sum + unit.quantity, 0)), t('trong thành'));
    box.appendChild(tiles);

    if (war) {
      if (!war.mySide) {
        add(t('Nước bạn không phải bên tấn công hay bên giữ vùng này nên không thể gửi quân.'));
        if (!remaining) box.appendChild(this.watchButton(war.id));
        return;
      }
      const sent = this.warMarches.filter((entry) => entry.zoneWarId === war.id);
      const late = seconds > remaining;
      const banner = el('p', { className: `world-zone-banner ${sent.length ? 'ok' : remaining && !late ? 'urgent' : ''}` });
      banner.textContent = sent.length
        ? t('Đã gửi quân. Bạn có thể gửi thêm trước giờ giao tranh.')
        : !remaining ? t('Giao tranh đang diễn ra, không thể gửi thêm quân.')
        : late ? t('Không kịp: quân mất {0} để đến nơi nhưng giao tranh sau {1}.', formatDuration(seconds), formatDuration(remaining))
        : t('Bạn chưa gửi quân! Quân đi mất {0}, hãy xuất quân ngay.', formatDuration(seconds));
      box.appendChild(banner);
      for (const march of sent) {
        box.appendChild(el('p', { className: 'world-zone-sent', text: march.status === 'RALLIED'
          ? t('Quân của bạn đã tập kết: {0} lính', formatNumber(soldiers(march.units)))
          : t('Quân của bạn đang trên đường: {0} lính', formatNumber(soldiers(march.units))) }));
      }
      if (!remaining) { box.appendChild(this.watchButton(war.id)); return; }
      this.appendMarchForm({
        distance, secondsOneWay: seconds, cooldownSeconds: 0, cooldownLabel: '', underway: false, spent: false, autoFormation: true,
        blocked: late ? t('Không kịp đến nơi') : undefined,
        deadlineSeconds: () => this.warRemaining(war.id),
        verb: war.mySide === 'ATTACK' ? t('Tham chiến') : t('Tiếp viện'),
        send: (units, heroIds) => marchApi.rally(war.id, units, heroIds),
      }, box);
      return;
    }

    // No war: one rule line (the detail is a tooltip), then a single main action pinned at the bottom.
    const hint = el('p', { className: 'zone-hint' });
    hint.append(mine
      ? t('Vùng thuộc nước bạn. Khi bị tuyên chiến, mở lại bảng này để gửi quân phòng thủ.')
      : t('Sau khi tuyên chiến, quân cả nước có {0} để đến nơi. Không ai đến thì chiến sự bị huỷ.', formatDuration(this.zonesMeta.prepSeconds)));
    box.appendChild(hint);
    if (!mine) {
      const arrival = this.arrivalNote(zone.x, zone.y, this.zonesMeta.prepSeconds);
      box.appendChild(el('p', { className: arrival.late ? 'world-zone-warning' : 'zone-hint', text: arrival.text }));
    }
    if (zone.declareBlock) box.appendChild(el('p', { className: 'world-zone-warning', text: zone.declareBlock }));

    const actions = el('div', { className: 'march-actions zone-actions' });
    const menu = el('div', { className: 'zone-menu' });
    menu.hidden = true;
    if (!zone.outpostBlock) {
      const build = el('button', { className: 'small-btn', text: t('Dựng tiền đồn · {0} vàng', formatNumber(this.zonesMeta.outpostCost)), attrs: { type: 'button' } }) as HTMLButtonElement;
      build.addEventListener('click', () => void this.zoneAction(build, () => guildApi.buildOutpost(zone.code), t('Đã dựng tiền đồn')));
      menu.appendChild(build);
    } else if (zone.owner) menu.appendChild(el('p', { className: 'unit-subtitle', text: t('Tiền đồn: {0}', zone.outpostBlock) }));

    if (this.confirmingZone === zone.code && !zone.declareBlock) {
      actions.appendChild(el('p', { className: 'world-zone-warning', text: t('Trừ {0} vàng ngân khố và không hoàn lại. Xác nhận tuyên chiến với {1}?', formatNumber(this.zonesMeta.declareGold), zone.name) }));
      const row = el('div', { className: 'world-zone-confirm' });
      const confirm = el('button', { className: 'small-btn primary world-attack', text: t('Xác nhận tuyên chiến') }) as HTMLButtonElement;
      confirm.addEventListener('click', () => { this.confirmingZone = null; void this.zoneAction(confirm, () => guildApi.declare(zone.code), t('Đã tuyên chiến với {0}', zone.name)); });
      const cancel = el('button', { className: 'small-btn', text: t('Hủy') });
      cancel.addEventListener('click', () => { this.confirmingZone = null; this.renderZone(box, zone); });
      row.append(confirm, cancel);
      actions.appendChild(row);
      queueMicrotask(() => confirm.focus());
    } else {
      const row = el('div', { className: 'zone-main-row' });
      const declare = el('button', { className: 'small-btn primary world-attack', text: t('Tuyên chiến · {0} vàng', formatNumber(this.zonesMeta.declareGold)), attrs: { type: 'button' } }) as HTMLButtonElement;
      declare.disabled = Boolean(zone.declareBlock);
      declare.addEventListener('click', () => { this.confirmingZone = zone.code; this.renderZone(box, zone); });
      const more = el('button', { className: 'small-btn zone-more', text: '⋯', attrs: { type: 'button', 'aria-label': t('Thêm hành động'), title: t('Thêm hành động') } });
      more.addEventListener('click', () => { menu.hidden = !menu.hidden; });
      row.append(declare, more);
      actions.append(menu, row);
    }
    box.appendChild(actions);
  }

  private reopenOutpost() {
    const outpost = this.outposts.find((candidate) => candidate.id === this.selectedOutpost);
    if (!outpost) {
      this.selectedOutpost = null;
      this.details.classList.remove('visible');
      return;
    }
    // Soldiers being typed into the garrison form shouldn't vanish on a refresh.
    if (!(document.activeElement instanceof HTMLInputElement)) this.showOutpost(outpost);
  }

  private drawOutposts() {
    for (const outpost of this.outposts) {
      const owner = OWNERS[outpost.civilization ?? 'WILD'];
      const marker = el('button', { className: `world-outpost${outpost.mine ? ' own' : ''}`, attrs: { title: t('Tiền đồn {0} ({1}:{2})', outpost.name, outpost.x, outpost.y) } });
      marker.style.setProperty('--civ-color', `rgb(${owner.color.join(',')})`);
      marker.addEventListener('click', () => this.showOutpost(outpost));
      this.placeAtTile(marker, outpost.x, outpost.y);
      this.cityLayer.appendChild(marker);
    }
  }

  private drawZones() {
    for (const zone of this.zones) {
      const owner = zone.owner?.civilization ?? 'CONTESTED';
      const marker = el('button', { className: `world-zone${zone.war ? ' at-war' : ''}`,
        text: zone.war ? '!' : '', attrs: { 'aria-label': `${zone.name} · ${OWNERS[owner]?.name ?? owner}`, title: `${zone.name} · ${zone.owner?.guildName ?? t('Vùng tranh chấp')}${zone.war ? ` · ${t('Có tuyên chiến')}` : ''}` } });
      marker.style.setProperty('--civ-color', `rgb(${(OWNERS[owner] ?? OWNERS.WILD).color.join(',')})`);
      marker.addEventListener('click', () => {
        const region = [...this.regions.values()].find(region => region.province === zone.code);
        this.pinnedTile = { x: zone.x, y: zone.y }; this.pin(region ?? null);
      });
      this.placeAtTile(marker, zone.x, zone.y); this.cityLayer.appendChild(marker);
    }
  }

  /** Famous cities are already on the map's art; these markers are what makes them, and villages, clickable. */
  private drawPlaces() {
    for (const city of this.sieges?.cities ?? []) {
      if (this.trade?.places.some(place => place.code === city.code)) continue;
      const marker = el('button', { className: `world-place siege-city ${city.size.toLowerCase()}${city.war ? ' besieged' : ''}`, attrs: { title: `${city.name} · ${OWNERS[city.holder.civilization]?.name ?? ''}` } });
      marker.style.setProperty('--civ-color', `rgb(${(OWNERS[city.holder.civilization] ?? OWNERS.WILD).color.join(',')})`);
      marker.addEventListener('click', () => this.showSiegeCity(city));
      this.placeAtTile(marker, city.x, city.y); this.cityLayer.appendChild(marker);
    }
    for (const place of this.trade?.places ?? []) {
      const siege = this.sieges?.cities.find((city) => city.code === place.code);
      const marker = el('button', { className: `world-place ${place.kind.toLowerCase()}`, attrs: { title: place.name } });
      if (siege) {
        // A city flies its holder's colours; a guild's flag and a siege under way show on the marker.
        const holder = OWNERS[siege.holder.civilization];
        marker.classList.add('siege-city', siege.size.toLowerCase());
        marker.classList.toggle('taken', Boolean(siege.holder.guildId));
        marker.classList.toggle('besieged', Boolean(siege.war));
        if (holder) marker.style.setProperty('--civ-color', `rgb(${holder.color.join(',')})`);
        marker.title = `${place.name} · ${siege.label}${siege.holder.guildName ? ` · ${siege.holder.guildName}` : ''}${siege.war ? t(' · đang bị vây') : ''}`;
      }
      marker.addEventListener('click', () => this.showPlace(place));
      this.placeAtTile(marker, place.x, place.y);
      this.cityLayer.appendChild(marker);
    }
  }

  private reopenPlace() {
    const place = this.trade?.places.find((candidate) => candidate.code === this.selectedPlace);
    if (place) this.showPlace(place);
    else { const city = this.sieges?.cities.find(city => city.code === this.selectedPlace); if (city) this.showSiegeCity(city); }
  }

  private showPlace(place: TradePlace) {
    this.pin(null);
    this.selectedPlace = place.code;
    this.details.innerHTML = '';
    this.details.classList.add('visible');
    this.details.appendChild(el('h3', { text: place.name }));
    this.details.appendChild(el('p', { text: t('{0} · Tọa độ {1}:{2}', place.kind === 'CITY' ? t('Thành nổi tiếng: mua và bán hàng') : t('Làng: chỉ mua được hàng'), place.x, place.y) }));
    const siege = this.sieges?.cities.find((city) => city.code === place.code);
    if (siege) this.appendSiege(siege);
    for (const code of place.goods) {
      const good = this.trade?.goods.find((candidate) => candidate.code === code);
      if (!good) continue;
      const row = el('div', { className: 'art-slot-name' });
      row.appendChild(artFrame(goodArt(code), { size: 'small' }));
      row.appendChild(el('span', { className: 'unit-subtitle', text: t('{0}: {1} vàng, nặng {2}', good.name, formatNumber(good.price), good.weight) }));
      this.details.appendChild(row);
    }
    const here = (this.trade?.merchants ?? []).filter((merchant) => merchant.location === place.code);
    if (here.length) this.details.appendChild(el('p', { text: t('Thương nhân của bạn ở đây: {0}', here.map((merchant) => merchant.name).join(', ')) }));
    this.details.appendChild(el('p', { className: 'unit-subtitle', text: t('Điều khiển thương nhân ở bảng Thương nhân.') }));
  }

  /**
   * A famous city or capital under the wiki's siege rules: who holds it, what defends it, and the
   * declare or rally controls. Siege engines batter the towers and then the centre while the
   * other troops fight the defenders; the city falls with its centre or its last defender.
   */
  private appendSiege(city: SiegeCityInfo) {
    const add = (text: string, className = '') => this.details.appendChild(el('p', { className, text }));
    const holder = OWNERS[city.holder.civilization];
    const card = el('div', { className: 'siege-card' });
    if (holder) card.style.setProperty('--civ-color', `rgb(${holder.color.join(',')})`);
    const head = el('div', { className: 'siege-head' });
    head.appendChild(el('span', { className: `siege-badge ${city.size.toLowerCase()}`, text: city.label }));
    if (city.holder.guildName) {
      const holderBox = el('div', { className: 'siege-holder-box' });
      const names = el('div');
      names.append(el('strong', { className: 'siege-holder', text: city.holder.guildName }), el('span', { className: 'siege-holder-sub', text: t('Bang giữ thành · {0}', holder?.name ?? '') }));
      holderBox.append(guildFlag(city.holder.guildName, 'medium'), names);
      head.appendChild(holderBox);
    } else head.appendChild(el('span', { className: 'siege-holder', text: t('Thuộc {0}', holder?.name ?? '') }));
    card.appendChild(head);
    const troops = Object.values(city.garrison).reduce((sum, quantity) => sum + quantity, 0);
    const stats = el('div', { className: 'siege-stats' });
    for (const [label, value] of [
      [t('Quân trấn thủ'), formatNumber(troops)],
      [t('Tháp tên'), `${city.towers.count} × ${formatNumber(city.towers.hp)} HP`],
      [t('Trung tâm'), `${formatNumber(city.centerHp)} HP`],
      [t('Cống nạp'), t('{0} vàng/giờ', formatNumber(city.treasuryPerHour))],
    ]) {
      const cell = el('div', { className: 'siege-stat' });
      cell.appendChild(el('span', { className: 'siege-stat-label', text: label }));
      cell.appendChild(el('strong', { text: value }));
      stats.appendChild(cell);
    }
    card.appendChild(stats);
    if (city.last?.siege) {
      const last = city.last.siege;
      const gauge = (label: string, left: number, full: number) => {
        const row = el('div', { className: 'siege-gauge' });
        row.appendChild(el('span', { className: 'siege-stat-label', text: label }));
        const track = el('span', { className: 'siege-track' });
        const fill = el('span', { className: 'siege-fill' });
        fill.style.width = `${full > 0 ? (left / full) * 100 : 0}%`;
        track.appendChild(fill);
        row.appendChild(track);
        return row;
      };
      card.appendChild(el('p', { className: 'unit-subtitle', text: t('Trận gần nhất: {0} {1}', city.last.attackerGuild, city.last.result === 'WON' ? t('chiếm được thành') : t('bị đẩy lui')) }));
      if (last.walls) {
        card.appendChild(gauge(t('Tường còn {0}/{1}', last.walls - (last.breaches ?? 0), last.walls), last.walls - (last.breaches ?? 0), last.walls));
        if (last.gateDown) card.appendChild(el('p', { className: 'unit-subtitle', text: t('Cổng thành đã bị phá') }));
      }
      card.appendChild(gauge(t('Tháp còn {0}/{1}', last.towersLeft, last.towers), last.towersLeft, last.towers));
      card.appendChild(gauge(t('Trung tâm còn {0}', formatNumber(last.centerLeft)), last.centerLeft, last.centerHp));
    }
    this.details.appendChild(card);

    if (city.war) {
      const war = city.war;
      add(t('{0} ({1}) vây thành. Giao tranh sau {2}.', war.attackerGuild, OWNERS[war.attackerCiv]?.name ?? '', formatDuration(war.startsInSeconds)));
      if (!war.mySide) return;
      const distance = this.distanceTo(city.x, city.y);
      const seconds = this.secondsFor(distance);
      add(war.mySide === 'ATTACK'
        ? t('Nước bạn công thành: máy công thành phá tháp rồi trung tâm, quân khác phải hộ tống, mất hộ tống thì mất máy.')
        : t('Nước bạn giữ thành: gửi quân đến giữ trước giờ giao tranh.'), 'unit-subtitle');
      if (war.startsInSeconds <= 0) this.details.appendChild(this.watchButton(war.id));
      this.appendMarchForm({
        distance,
        secondsOneWay: seconds,
        cooldownSeconds: 0,
        cooldownLabel: '',
        blocked: seconds > war.startsInSeconds ? t('Không kịp đến nơi') : undefined,
        underway: false,
        spent: false,
        verb: war.mySide === 'ATTACK' ? t('Công thành') : t('Giữ thành'),
        send: (units, heroIds) => marchApi.rally(war.id, units, heroIds),
      });
      return;
    }
    if (city.holder.guildName && city.holder.guildName === this.homeGuildName) {
      // The guild's own city: nothing to declare, so show the defender's side of it instead.
      const status = el('div', { className: 'siege-defender' });
      status.append(
        el('strong', { text: t('Thành của bang bạn') }),
        el('span', { text: t('Cống nạp {0} vàng/giờ vào ngân khố bang.', formatNumber(city.treasuryPerHour)) }),
        el('span', { text: t('Chưa có bang nào công thành. Khi bị tuyên chiến, mở lại bảng này để gửi quân phòng thủ.') }),
      );
      this.details.appendChild(status);
      return;
    }
    if (city.declareBlock) {
      add(t('Chưa thể công thành: {0}.', city.declareBlock), 'world-zone-warning');
      return;
    }
    const rules = this.sieges!.rules;
    add(t('Sau khi tuyên chiến, quân cả nước có {0} để đến nơi. Cần máy công thành từ Xưởng Công Thành; không ai đến thì chiến sự bị huỷ.', formatDuration(rules.prepSeconds)), 'unit-subtitle');
    const arrival = this.arrivalNote(city.x, city.y, rules.prepSeconds);
    add(arrival.text, arrival.late ? 'world-zone-warning' : 'unit-subtitle');
    const slot = el('div', { className: 'world-zone-confirm-slot' });
    const askDeclare = () => {
      slot.replaceChildren();
      const declare = el('button', { className: 'small-btn primary world-attack', text: t('Tuyên chiến công thành · {0} vàng ngân khố', formatNumber(rules.declareGold)) });
      declare.addEventListener('click', () => {
        slot.replaceChildren(el('p', { className: 'world-zone-warning', text: t('Trừ {0} vàng ngân khố và không hoàn lại. Xác nhận công thành {1}?', formatNumber(rules.declareGold), city.name) }));
        const actions = el('div', { className: 'world-zone-confirm' });
        const confirm = el('button', { className: 'small-btn primary world-attack', text: t('Xác nhận công thành') }) as HTMLButtonElement;
        confirm.addEventListener('click', () => void this.zoneAction(confirm, () => guildApi.declareSiege(city.code), t('Đã tuyên chiến với {0}. Giao tranh sau {1}', city.name, formatDuration(rules.prepSeconds))));
        const cancel = el('button', { className: 'small-btn', text: t('Hủy') });
        cancel.addEventListener('click', askDeclare);
        actions.append(confirm, cancel);
        slot.appendChild(actions);
        confirm.focus();
      });
      slot.appendChild(declare);
    };
    askDeclare();
    this.details.appendChild(slot);
  }

  /** Each temple's land as a diamond. Where rival temples overlap the server decides who holds each tile. */
  private drawTemples() {
    const grid = this.world?.grid.width ?? 400;
    for (const temple of this.religion?.world ?? []) {
      const owner = OWNERS[temple.civilization ?? 'WILD'];
      if (temple.radius > 0) {
        const area = el('div', { className: `world-temple-area${temple.mine ? ' own' : ''}` });
        area.style.setProperty('--civ-color', `rgb(${owner.color.join(',')})`);
        area.style.width = `${(((temple.radius * 2 + 1) / Math.SQRT2) / grid) * 100}%`;
        this.placeAtTile(area, temple.x, temple.y);
        this.cityLayer.appendChild(area);
      }
      if (temple.isHome) continue;
      const marker = el('button', { className: `world-temple${temple.mine ? ' own' : ''}`, attrs: { title: t('Đền của {0} ({1}:{2})', temple.owner, temple.x, temple.y) } });
      marker.style.setProperty('--civ-color', `rgb(${owner.color.join(',')})`);
      marker.addEventListener('click', () => this.showTemple(temple));
      this.placeAtTile(marker, temple.x, temple.y);
      this.cityLayer.appendChild(marker);
    }
  }

  private reopenTemple() {
    const temple = this.religion?.world.find((candidate) => candidate.id === this.selectedTemple);
    if (temple) this.showTemple(temple);
    else {
      this.selectedTemple = null;
      this.selectedPlace = null;
      this.details.classList.remove('visible');
    }
  }

  private showTemple(temple: WorldTemple) {
    this.pin(null);
    this.selectedTemple = temple.id;
    this.details.innerHTML = '';
    this.details.classList.add('visible');
    const add = (text: string, subtle = false) => this.details.appendChild(el('p', { className: subtle ? 'unit-subtitle' : '', text }));
    if (temple.mine) this.details.appendChild(el('span', { className: 'world-focus-marker', attrs: { 'aria-hidden': 'true' } }));
    this.details.appendChild(el('h3', { text: temple.mine ? t('Đền của bạn') : t('Đền của {0}', temple.owner) }));
    add(t('Tọa độ: {0}:{1} · Nước: {2}', temple.x, temple.y, OWNERS[temple.civilization ?? 'WILD'].name));
    add(t('Linh lực: {0} · Tầm: {1} ô', formatNumber(temple.spirit), temple.radius));
    if (temple.mine) {
      this.appendOwnTemple(temple);
      return;
    }
    if (temple.defameBlock) add(t('Phỉ báng: {0}.', temple.defameBlock), true);
    else {
      const free = this.religion?.missionaries.filter((missionary) => !missionary.templeId && missionary.busySeconds === 0) ?? [];
      if (free.length === 0) add(t('Phỉ báng: cần một giáo sĩ rảnh.'), true);
      for (const missionary of free) {
        const go = el('button', { className: 'small-btn world-attack', text: t('Phỉ báng: {0}', missionary.name) }) as HTMLButtonElement;
        go.addEventListener('click', () => void this.zoneAction(go, () => religionApi.defame(temple.id, missionary.id), t('Giáo sĩ đã lên đường')));
        this.details.appendChild(go);
      }
    }
    if (temple.destroyBlock) add(t('Phá đền: {0}.', temple.destroyBlock), true);
    else {
      const destroy = el('button', { className: 'small-btn world-attack', text: t('Phá đền') }) as HTMLButtonElement;
      destroy.addEventListener('click', () => void this.zoneAction(destroy, () => religionApi.destroy(temple.id), t('Đã phá đền')));
      this.details.appendChild(destroy);
    }
  }

  /** Managing one of your own temples on the spot: worship, its missionary, and tearing it down. */
  private appendOwnTemple(world: WorldTemple) {
    const religion = this.religion;
    const own = religion?.temples.find((candidate) => candidate.id === world.id);
    if (!religion || !own) { this.details.appendChild(el('p', { className: 'unit-subtitle', text: t('Làm lễ và đổi giáo sĩ ở bảng Tôn giáo.') })); return; }
    const add = (text: string, subtle = false) => this.details.appendChild(el('p', { className: subtle ? 'unit-subtitle' : '', text }));
    add(own.worshipSeconds > 0 ? t('Đang làm lễ {0}: còn {1}', religion.worship[own.worshipType ?? '']?.name ?? '', formatDuration(own.worshipSeconds)) : t('Không làm lễ'));
    add(t('Tầm ảnh hưởng: {0}/{1} ô', own.radius, own.influence));
    if (own.defamedBy) add(t('Bị {0} phỉ báng lúc {1}', own.defamedBy, new Date(own.defamedAt ?? '').toLocaleString(locale())), true);

    this.details.appendChild(el('h4', { className: 'world-room-title', text: t('Làm lễ') }));
    const worship = el('div', { className: 'item-targets' });
    for (const [code, rule] of Object.entries(religion.worship).sort(([, a], [, b]) => a.gold - b.gold)) {
      const button = el('button', { className: 'small-btn', text: t('{0} · {1} vàng · +{2} linh lực/giờ', rule.name, formatNumber(rule.gold), formatNumber(rule.spirit_per_hour)) }) as HTMLButtonElement;
      button.disabled = own.worshipSeconds > 0;
      button.addEventListener('click', () => void this.zoneAction(button, () => religionApi.worship(own.id, code), t('Đã bắt đầu làm lễ')));
      worship.appendChild(button);
    }
    this.details.appendChild(worship);

    this.details.appendChild(el('h4', { className: 'world-room-title', text: t('Giáo sĩ') }));
    const select = el('select', { attrs: { 'aria-label': t('Giáo sĩ') } }) as HTMLSelectElement;
    select.appendChild(el('option', { text: t('Không có'), attrs: { value: '' } }));
    for (const missionary of religion.missionaries) {
      if (missionary.templeId !== own.id && (missionary.templeId || missionary.busySeconds > 0)) continue;
      const option = el('option', { text: `${missionary.name} Lv.${missionary.level}`, attrs: { value: missionary.id } }) as HTMLOptionElement;
      option.selected = missionary.templeId === own.id;
      select.appendChild(option);
    }
    select.addEventListener('change', () => {
      select.disabled = true;
      void religionApi.assign(own.id, select.value || null)
        .then(() => showToast(t('Đã đổi giáo sĩ'), 'success'))
        .catch((error) => showToast(error instanceof ApiRequestError ? error.message : t('Không thể thực hiện'), 'error'))
        .finally(() => void this.refreshCamps());
    });
    this.details.appendChild(select);

    if (!own.isHome) {
      const destroy = el('button', { className: 'small-btn world-attack', text: t('Phá đền') }) as HTMLButtonElement;
      let armed = false;
      destroy.addEventListener('click', () => {
        if (!armed) { armed = true; destroy.textContent = t('Bấm lần nữa để xác nhận'); return; }
        void this.zoneAction(destroy, () => religionApi.destroy(own.id), t('Đã phá đền'));
      });
      this.details.appendChild(destroy);
    }
  }

  /** Temples go on land already held; the server decides whether this tile is, so the button just offers. */
  private appendBuildTemple(tile: { x: number; y: number }) {
    const religion = this.religion;
    if (!religion || religion.level === 0) return;
    const free = religion.missionaries.filter((missionary) => !missionary.templeId && missionary.busySeconds === 0);
    if (free.length === 0 || religion.templeCount >= religion.templeLimit) return;
    // Only on green ground: the tiles inside the influence of a temple of yours.
    const near = religion.world.some((temple) => temple.mine && Math.abs(temple.x - tile.x) + Math.abs(temple.y - tile.y) <= temple.radius);
    if (!near) return;
    const build = el('button', { className: 'small-btn world-attack', text: t('Xây đền ở {0}:{1} · {2} vàng', tile.x, tile.y, formatNumber(religion.templeGold)) }) as HTMLButtonElement;
    build.addEventListener('click', () => void this.zoneAction(build, () => religionApi.build(tile.x, tile.y, free[0].id), t('Đã xây đền')));
    this.details.appendChild(build);
  }

  private showOutpost(outpost: OutpostInfo) {
    this.selectedOutpost = outpost.id;
    this.selectedCity = null;
    this.selectedCamp = null;
    this.pinnedRegion = null;
    this.drawCamps();
    this.details.innerHTML = '';
    this.details.classList.add('visible');
    const add = (text: string, subtle = false) => this.details.appendChild(el('p', { className: subtle ? 'unit-subtitle' : '', text }));
    this.details.appendChild(el('h3', { text: t('Tiền đồn {0}', outpost.name) }));
    add(t('Tọa độ: {0}:{1} · Nước: {2}', outpost.x, outpost.y, OWNERS[outpost.civilization ?? 'WILD'].name));
    add(t('Chủ: {0} · Trung thành: {1}/100', outpost.owner, outpost.loyalty));
    const warZone = this.zones.find((candidate) => candidate.code === outpost.zoneCode && candidate.war);
    if (warZone?.war) {
      const banner = el('div', { className: 'world-zone-banner urgent' });
      banner.append(`${t('{0} tuyên chiến vùng này. Giao tranh sau ', warZone.war.attackerGuild)}`, this.warCountdown(warZone.war.id));
      this.details.appendChild(banner);
      if (warZone.war.mySide) {
        const rally = el('button', { className: 'small-btn primary world-attack', text: warZone.war.mySide === 'DEFEND' ? t('Gửi quân phòng thủ vùng') : t('Tham chiến') });
        rally.addEventListener('click', () => this.showZone(warZone));
        this.details.appendChild(rally);
      }
    }
    if (outpost.mine) {
      this.appendOwnOutpost(outpost);
      return;
    }
    if (outpost.attackBlock) {
      add(outpost.attackBlock, true);
      return;
    }
    add(t('Mỗi trận thắng làm giảm trung thành. Khi về 0, thắng thêm một trận để chiếm tiền đồn.'), true);
    const distance = this.distanceTo(outpost.x, outpost.y);
    this.appendMarchForm({
      distance,
      secondsOneWay: this.secondsFor(distance),
      cooldownSeconds: 0,
      cooldownLabel: '',
      underway: this.marches.some((march) => march.status === 'MARCHING' && march.campName === t('Tiền đồn {0}', outpost.name)),
      spent: false,
      verb: t('Tấn công'),
      send: (units, heroIds) => marchApi.attackOutpost(outpost.id, units, heroIds),
    });
  }

  private appendOwnOutpost(outpost: OutpostInfo) {
    const stored = Object.entries(outpost.stored ?? {}).filter(([, amount]) => amount > 0);
    this.details.appendChild(el('p', { text: stored.length ? t('Chờ thu: {0}', stored.map(([code, amount]) => `${RESOURCE_LABELS[code as ResourceCode] ?? code} ${formatNumber(amount)}`).join(', ')) : t('Chưa có gì để thu') }));
    const collect = el('button', { className: 'small-btn world-attack', text: t('Thu hoạch') }) as HTMLButtonElement;
    collect.disabled = stored.length === 0;
    collect.addEventListener('click', () => void this.zoneAction(collect, () => guildApi.collect(outpost.id), t('Đã thu tài nguyên')));
    this.details.appendChild(collect);
    if (outpost.loyalty < 100) {
      const points = Math.min(10, 100 - outpost.loyalty);
      const reinforce = el('button', { className: 'small-btn world-attack', text: t('+{0} trung thành · {1} vàng', points, formatNumber(points * outpost.reinforceGoldPerPoint)) }) as HTMLButtonElement;
      reinforce.addEventListener('click', () => void this.zoneAction(reinforce, () => guildApi.reinforce(outpost.id, points), t('Đã tăng trung thành')));
      this.details.appendChild(reinforce);
    }

    const garrison = outpost.garrison ?? {};
    const codes = [...new Set([...this.army.map((unit) => unit.unitCode), ...Object.keys(garrison).filter((code) => garrison[code] > 0)])];
    this.details.appendChild(el('p', { className: 'unit-subtitle', text: t('Quân đồn trú giữ tiền đồn khi bị đánh. Lính ở đây không phòng thủ thành chính.') }));
    const amounts = new Map<string, HTMLInputElement>();
    const form = el('div', { className: 'world-march-form' });
    for (const code of codes) {
      const home = this.army.find((unit) => unit.unitCode === code)?.quantity ?? 0;
      const row = el('label', { className: 'world-march-row' });
      row.appendChild(el('span', { text: t('{0} (thành {1} · đồn {2})', UNIT_LABELS[code] ?? code, formatNumber(home), formatNumber(garrison[code] ?? 0)) }));
      const input = el('input', { attrs: { type: 'number', min: '0', value: '0' } }) as HTMLInputElement;
      amounts.set(code, input);
      row.appendChild(input);
      form.appendChild(row);
    }
    const chosen = () => Object.fromEntries([...amounts].map(([code, input]) => [code, Math.floor(Number(input.value) || 0)]).filter(([, quantity]) => (quantity as number) > 0));
    const move = (label: string, action: (units: Record<string, number>) => Promise<unknown>, done: string) => {
      const button = el('button', { className: 'small-btn world-attack', text: label }) as HTMLButtonElement;
      button.addEventListener('click', () => {
        const units = chosen() as Record<string, number>;
        if (Object.keys(units).length === 0) return showToast(t('Hãy nhập số lính'), 'error');
        (document.activeElement as HTMLElement | null)?.blur();
        void this.zoneAction(button, () => action(units), done);
      });
      form.appendChild(button);
    };
    move(t('Đưa vào đồn'), (units) => guildApi.station(outpost.id, units), t('Quân đã vào đồn'));
    move(t('Gọi về thành'), (units) => guildApi.recall(outpost.id, units), t('Quân đã về thành'));
    this.details.appendChild(form);
  }

  private pin(region: Region | null) {
    this.closeAtlas();
    this.tooltip.classList.remove('visible');
    this.pinnedRegion = region;
    this.selectedCamp = null;
    this.selectedCity = null;
    this.selectedOutpost = null;
    this.selectedTemple = null;
    this.selectedPlace = null;
    this.drawCamps();
    this.pinned = region?.code ?? 0;
    this.paintTint();
    this.details.innerHTML = '';
    this.details.classList.toggle('visible', Boolean(region));
    if (!region) return;
    const campedHere = this.pinnedTile ? this.camped.filter((march) => march.to.x === this.pinnedTile!.x && march.to.y === this.pinnedTile!.y) : [];
    if (campedHere.length) { this.showCamped(campedHere); return; }
    const owner = OWNERS[region.owner];
    this.details.appendChild(el('span', { className: 'world-focus-marker', attrs: { 'aria-hidden': 'true' } }));
    const zone = this.zones.find((candidate) => candidate.code === region.province);
    if (zone) {
      // A contested zone gets the compact war panel; the generic land facts would only crowd it.
      this.appendZoneHeader(zone);
      this.appendZone(zone);
      if (this.pinnedTile) { this.appendBuildTemple(this.pinnedTile); this.appendEncamp(this.pinnedTile); }
      return;
    }
    this.details.appendChild(el('h3', { text: region.name }));
    const tile = this.pinnedTile;
    if (tile) {
      const facts = el('dl', { className: 'world-zone-facts' });
      const add = (label: string, value: string) => { const pair = el('div'); pair.append(el('dt', { text: label }), el('dd', { text: value })); facts.appendChild(pair); };
      add(t('Tọa độ'), `${tile.x}:${tile.y}`);
      const distance = this.distanceTo(tile.x, tile.y);
      if (Number.isFinite(distance)) add(t('Đường đi từ thành'), this.rules ? t('{0} ô · {1}', formatNumber(Math.round(distance)), formatDuration(this.secondsFor(distance))) : t('{0} ô', formatNumber(Math.round(distance))));
      this.details.appendChild(facts);
    }
    const province = this.world?.provinces.find((candidate) => candidate.id === region.province);
    if (province) this.details.appendChild(el('p', { text: t('Tỉnh: {0} · {1}', province.name, province.group) }));
    this.details.appendChild(el('p', { text: t('Địa hình: {0}', biomeName(biomeOf(region.mapId))) }));
    this.details.appendChild(el('p', { text: t('Thuộc về: {0}{1}', owner.name, region.owner === this.ownCiv ? t(' (nước bạn)') : '') }));
    const note = OWNER_NOTES[region.owner];
    if (note) this.details.appendChild(el('p', { className: 'unit-subtitle', text: note }));
    const capital = this.world?.cities.filter((city) => city.owner === region.owner && city.capital)[0];
    if (capital) this.details.appendChild(el('p', { text: t('Thủ đô của nước này: {0}', capital.name) }));
    if (this.pinnedTile) {
      this.appendBuildTemple(this.pinnedTile);
      this.appendSaveButton(region.name, this.pinnedTile.x, this.pinnedTile.y);
      this.appendEncamp(this.pinnedTile);
    }
  }

  /** The army camped on a tile: who leads it, what it is made of, and its recall. */
  private showCamped(armies: March[]) {
    const tile = armies[0].to;
    this.details.appendChild(el('span', { className: 'world-focus-marker', attrs: { 'aria-hidden': 'true' } }));
    this.details.appendChild(el('h3', { text: t('Quân đóng tại {0}:{1}', tile.x, tile.y) }));
    for (const march of armies) {
      for (const hero of this.heroes.filter((candidate) => march.heroIds.includes(candidate.id))) {
        const row = el('div', { className: 'world-camped-hero' });
        row.appendChild(artFrame(personArt('hero', hero.name, hero.gender, hero.isMain), { size: 'small', portrait: true, rarity: hero.rarity }));
        const info = el('div');
        info.appendChild(el('strong', { className: `rarity-${hero.rarity.toLowerCase()}`, text: `${hero.name} · Lv.${hero.level}` }));
        info.appendChild(el('p', { className: 'unit-subtitle', text: t('Sức chỉ huy: {0} lính', formatNumber(hero.capacity)) }));
        row.appendChild(info);
        this.details.appendChild(row);
      }
      const facts = el('dl', { className: 'world-zone-facts' });
      let heads = 0;
      for (const [code, quantity] of Object.entries(march.units)) {
        if (quantity <= 0) continue;
        heads += quantity;
        const pair = el('div'); pair.append(el('dt', { text: UNIT_LABELS[code] ?? code }), el('dd', { text: formatNumber(quantity) })); facts.appendChild(pair);
      }
      const total = el('div'); total.append(el('dt', { text: t('Tổng quân') }), el('dd', { text: formatNumber(heads) })); facts.appendChild(total);
      this.details.appendChild(facts);
      const recall = el('button', { className: 'small-btn primary world-attack', text: t('Gọi quân về thành · {0}', formatDuration(march.secondsOneWay)) }) as HTMLButtonElement;
      recall.addEventListener('click', () => void this.zoneAction(recall, () => marchApi.recall(march.id), t('Quân đang trên đường về')));
      this.details.appendChild(recall);
    }
  }

  /** Camp an army on this tile, or call back the one already there. */
  private appendEncamp(tile: { x: number; y: number }) {
    const here = this.camped.filter((march) => march.to.x === tile.x && march.to.y === tile.y);
    // With an army already camped here, the tile offers only its recall.
    if (here.length) return;
    const distance = this.distanceTo(tile.x, tile.y);
    if (!Number.isFinite(distance) || distance === 0) return;
    this.appendMarchForm({
      distance,
      secondsOneWay: this.secondsFor(distance),
      cooldownSeconds: 0,
      cooldownLabel: '',
      autoFormation: true,
      underway: false,
      spent: false,
      verb: t('Hành quân đến {0}:{1}', tile.x, tile.y),
      send: (units, heroIds) => marchApi.encamp(tile.x, tile.y, units, heroIds),
    });
  }

  private agentLocation(kind: 'heroes'|'trade'|'religion', id:string) {
    const home=this.me??{x:200,y:103};
    if(kind==='heroes') {
      const march=this.marches.find(m=>m.heroIds.includes(id));
      if(!march)return home;
      const returning=march.status==='RETURNING',start=Date.parse(returning?march.arrivesAt:march.departedAt),end=Date.parse(returning?(march.returnsAt??march.arrivesAt):march.arrivesAt),f=Math.max(0,Math.min(1,(Date.now()-start)/Math.max(1,end-start))),a=returning?march.to:march.from,b=returning?march.from:march.to;
      return {x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f};
    }
    if(kind==='religion'){const missionary=this.religion?.missionaries.find(m=>m.id===id),temple=this.religion?.temples.find(t=>t.id===missionary?.templeId);return temple?{x:temple.x,y:temple.y}:home;}
    const merchant=this.trade?.merchants.find(m=>m.id===id);if(!merchant)return home;
    if(!merchant.travelling)return {x:merchant.x,y:merchant.y};
    const trip=merchant.travelling,to=this.trade?.places.find(p=>p.code===trip.to)??home,f=Math.max(0,Math.min(1,(Date.now()-Date.parse(trip.departedAt))/Math.max(1,Date.parse(trip.arrivesAt)-Date.parse(trip.departedAt))));
    return {x:trip.from.x+(to.x-trip.from.x)*f,y:trip.from.y+(to.y-trip.from.y)*f};
  }

  private showAgent(kind:'heroes'|'trade'|'religion',id:string) {
    if(kind==='heroes' && this.regionHeroIds.has(id) && this.options.onOpenRegion){this.options.onOpenRegion();return;}
    this.pin(null);this.details.classList.add('visible');
    const agent=kind==='heroes'?this.heroes.find(h=>h.id===id):kind==='trade'?this.trade?.merchants.find(m=>m.id===id):this.religion?.missionaries.find(m=>m.id===id);
    if(!agent)return;
    const top = el('div', { className: 'art-top' });
    const role = kind === 'heroes' ? 'hero' : kind === 'trade' ? 'merchant' : 'missionary';
    top.appendChild(artFrame(personArt(role, agent.name, agent.gender, 'isMain' in agent && agent.isMain), { portrait: true, rarity: agent.rarity }));
    const info = el('div', { className: 'art-top-info' });
    info.append(el('h3', { className: `agent-name rarity-${agent.rarity.toLowerCase()}`, text: agent.name }), el('p', { text: t('Cấp {0}', agent.level) }));
    top.appendChild(info);
    this.details.appendChild(top);
    const p=this.agentLocation(kind,id);this.details.appendChild(el('p',{text:t('Tọa độ: {0}:{1}',Math.round(p.x),Math.round(p.y))}));
    if(kind==='heroes'){const hero=this.heroes.find(h=>h.id===id)!;this.details.appendChild(el('p',{text:t('Sức chỉ huy: {0} lính',formatNumber(hero.capacity))}));this.details.appendChild(el('p',{text:hero.busy?t('Đang hành quân'):hero.woundedSeconds>0?t('Đang hồi phục'):t('Sẵn sàng')}));}
    if(kind==='trade'){const m=this.trade!.merchants.find(m=>m.id===id)!;this.details.appendChild(el('p',{text:`${t('Vàng')}: ${formatNumber(m.gold)} · ${t('Hàng hóa')}: ${m.load}/${m.capacity}`}));}
    if(this.options.onManage){const open=el('button',{className:'small-btn primary',text:t('Mở quản lý')});open.onclick=()=>this.options.onManage?.(kind);this.details.appendChild(open);}
  }

  private updateDetailData() {
    if(!this.world||!this.ids||this.disposed)return;
    const entities:DetailEntity[]=[],home=this.me,shown=(layer:string)=>!this.element.classList.contains(`hide-${layer}`);
    const isHome = (point: WorldPoint) => home?.x === point.x && home?.y === point.y;
    const relation=(civ:string|null|undefined)=>civ===this.ownCiv?'country' as const:'other' as const;
    const animal=(composition:Record<string,number>)=>Object.keys(composition).some(k=>k.includes('ELEPHANT'))?'elephant':Object.keys(composition).some(k=>k.includes('BOAR'))?'boar':Object.keys(composition).some(k=>k.includes('WOLF'))?'wolf':'barbarian';
    if(home)entities.push({id:'home',...home,name:this.homeName,guildName:this.homeGuildName,kind:'city',buildingCode:'TOWN_HALL',era:buildingEra(this.ageOrder[this.currentAge]),civilization:this.ownCiv,relation:'own',onSelect:()=>this.showHome()});
    if(shown('cities')) for(const city of this.cities)if(!home||city.x!==home.x||city.y!==home.y)entities.push({...city,id:`city-${city.id}`,kind:'city',buildingCode:'TOWN_HALL',era:buildingEra(city.age),civilization:city.civilization,relation:relation(city.civilization),selected:city.id===this.selectedCity?.id,onSelect:()=>this.showCity(city)});
    if(shown('camps')) for(const camp of this.camps)if(camp.x!==null&&camp.y!==null)entities.push({id:`camp-${camp.id}`,x:camp.x,y:camp.y,name:camp.name,level:camp.level,kind:camp.kind==='LAIR'?'lair':'camp',actor:animal(camp.composition),relation:'neutral',muted:camp.cooldownRemainingSeconds>0,selected:camp.id===this.selectedCamp,onSelect:()=>this.showCamp(camp.id)});
    if(shown('temples'))for(const temple of this.religion?.world??[])if(!temple.isHome)entities.push({...temple,id:`temple-${temple.id}`,name:t('Đền của {0}',temple.owner),kind:'temple',relation:temple.mine?'own':relation(temple.civilization),civilization:temple.civilization,selected:temple.id===this.selectedTemple,onSelect:()=>this.showTemple(temple)});
    if(shown('outposts'))for(const p of this.outposts)entities.push({...p,id:`outpost-${p.id}`,name:p.name,kind:'outpost',civilization:p.civilization,relation:relation(p.civilization),onSelect:()=>this.showOutpost(p)});
    const siegeCities = new Set((this.sieges?.cities ?? []).map(city => city.code));
    if (shown('trade')) for (const place of this.trade?.places ?? []) {
      if (isHome(place) || shown('cities') && siegeCities.has(place.code)) continue;
      const village = place.kind === 'VILLAGE';
      entities.push({
        id: `trade-${place.code}`, ...place, kind: village ? 'trade' : 'city',
        civilization: this.regionOnTile(place.x, place.y)?.owner, village, relation: 'neutral',
        selected: this.selectedPlace === place.code, onSelect: () => this.showPlace(place),
      });
    }
    if (shown('cities')) for (const city of this.sieges?.cities ?? []) {
      const place = shown('trade') ? this.trade?.places.find(entry => entry.code === city.code) : undefined;
      entities.push({
        id: `siege-${city.code}`, ...city, kind: 'city', guildName: city.holder.guildName,
        relation: relation(city.holder.civilization), civilization: city.holder.civilization,
        selected: this.selectedPlace === city.code, onSelect: () => place ? this.showPlace(place) : this.showSiegeCity(city),
      });
    }
    if(shown('zones'))for(const zone of this.zones)entities.push({id:`zone-${zone.code}`,...zone,kind:'zone',civilization:zone.owner?.civilization,relation:relation(zone.owner?.civilization),onSelect:()=>this.showZone(zone)});
    if(shown('marches')){
      for (const march of this.marches) {
        const returning = march.status === 'RETURNING';
        const hero = this.heroes.find(h => march.heroIds.includes(h.id));
        entities.push({
          id: `march-${march.id}`, ...march.from, name: hero?.name ?? march.campName,
          rarity: hero?.rarity, kind: 'army', actor: 'commander', relation: 'own',
          move: {
            from: returning ? march.to : march.from, to: returning ? march.from : march.to,
            startsAt: Date.parse(returning ? march.arrivesAt : march.departedAt),
            endsAt: Date.parse(returning ? march.returnsAt ?? march.arrivesAt : march.arrivesAt),
            hideAtArrival: returning && isHome(march.from),
          },
          onSelect: () => hero ? this.showAgent('heroes', hero.id) : this.showWarRoom(),
        });
      }
      for(const camp of this.camped){const hero=this.heroes.find(h=>camp.heroIds.includes(h.id)),tile={x:camp.to.x,y:camp.to.y};entities.push({id:`camped-${camp.id}`,...tile,name:hero?.name??camp.campName,rarity:hero?.rarity,kind:'army',actor:'commander',relation:'own',selected:this.pinnedTile?.x===tile.x&&this.pinnedTile?.y===tile.y,onSelect:()=>{const region=this.regionOnTile(tile.x,tile.y);this.pinnedTile=tile;if(region)this.pin(region);else this.pin(null);}});}
      for(const raid of this.incoming)entities.push({id:`incoming-${raid.id}`,x:raid.from.x,y:raid.from.y,name:t('Quân địch đang tới'),kind:'army',relation:'other',move:{from:raid.from,to:raid.to,startsAt:Date.parse(raid.departedAt),endsAt:Date.parse(raid.arrivesAt)},onSelect:()=>{this.pin(null);this.details.classList.add('visible');this.details.append(el('h3',{text:t('Quân địch đang tới')}),el('p',{text:`${raid.from.x}:${raid.from.y} → ${raid.to.x}:${raid.to.y}`}));}});
    }
    const roster:WorldRosterData={cities:[],heroes:[],missionaries:[],merchants:[]};
    if(home)roster.cities.push({id:'home',name:this.homeName,subtitle:`${home.x}:${home.y}`,portrait:null,onSelect:()=>{this.focusHome();this.showHome();}});
    const openAgent = (kind: 'heroes' | 'trade' | 'religion', id: string, locate = false) => {
      if (this.options.onManage) {
        this.pin(null);
        this.details.classList.remove('visible');
        this.options.onManage(kind, id);
      } else {
        if (locate) this.navigateTo(this.agentLocation(kind, id));
        this.showAgent(kind, id);
      }
    };
    for (const hero of this.heroes) {
      roster.heroes.push({
        id: hero.id, name: hero.name, rarity: hero.rarity,
        subtitle: `Lv.${hero.level} · ${hero.busy ? t('Đang hành quân') : t('Sẵn sàng')}`,
        portrait: personArt('hero', hero.name, hero.gender, hero.isMain),
        onSelect: () => openAgent('heroes', hero.id, true),
      });
    }
    for (const merchant of this.trade?.merchants ?? []) {
      const trip = merchant.travelling;
      const place = this.trade?.places.find(p => p.code === (trip?.to ?? merchant.location));
      const to = trip ? place ?? home ?? this.trade?.home : undefined;
      const move = trip && to ? {
        from: trip.from, to, startsAt: Date.parse(trip.departedAt), endsAt: Date.parse(trip.arrivesAt),
        hideAtArrival: trip.to === 'HOME' || place?.kind === 'CITY' || isHome(to),
      } : undefined;
      const atOutdoorStop = merchant.location !== null && place?.kind !== 'CITY' && !isHome(merchant);
      if (move || (!trip && atOutdoorStop)) {
        entities.push({
          id: `merchant-${merchant.id}`, x: merchant.x, y: merchant.y, name: merchant.name,
          level: merchant.level, rarity: merchant.rarity, kind: 'merchant', relation: 'own', move,
          onSelect: () => openAgent('trade', merchant.id),
        });
      }
      roster.merchants.push({
        id: merchant.id, name: merchant.name, rarity: merchant.rarity,
        subtitle: `Lv.${merchant.level} · ${trip ? t('Đang đến') : merchant.locationName ?? t('Thành của bạn')}`,
        portrait: personArt('merchant', merchant.name, merchant.gender),
        onSelect: () => openAgent('trade', merchant.id, true),
      });
    }
    for (const missionary of this.religion?.missionaries ?? []) {
      const temple = this.religion?.temples.find(candidate => candidate.id === missionary.templeId);
      if (temple && !temple.isHome && !isHome(temple)) {
        entities.push({
          id: `missionary-${missionary.id}`, x: temple.x, y: temple.y, name: missionary.name,
          level: missionary.level, rarity: missionary.rarity, kind: 'missionary', relation: 'own',
          onSelect: () => openAgent('religion', missionary.id),
        });
      }
      roster.missionaries.push({
        id: missionary.id, name: missionary.name, rarity: missionary.rarity,
        subtitle: `Lv.${missionary.level} · ${missionary.busySeconds > 0 ? t('Đang làm nhiệm vụ') : t('Sẵn sàng')}`,
        portrait: personArt('missionary', missionary.name, missionary.gender),
        onSelect: () => openAgent('religion', missionary.id, true),
      });
    }
    const fields:DetailField[]=(this.religion?.world??[]).map(f=>({...f,owner:f.owner,relation:f.mine?'own':relation(f.civilization)}));
    const selected = this.camps.find(c => c.id === this.selectedCamp);
    const route = home && selected?.x != null && selected?.y != null ? { from: home, to: { x: selected.x, y: selected.y } } : undefined;
    this.detailMap.setData({
      size: this.world.grid, entities, fields, route, civilization: this.ownCiv ?? 'ROME',
      labels: shown('labels'), influence: shown('influence'), political: this.mapMode === 'political', territory: this.territoryView,
      tile: (x, y) => {
        const region = this.regionOnTile(x, y);
        return { land: Boolean(region), owner: region?.owner ?? 'WILD', biome: biomeOf(region?.mapId) };
      },
    });
    this.roster.setData(roster);
  }

  /** The player's own city: its mines at a glance, and the way in. */
  private showHome() {
    this.pin(null);
    this.details.innerHTML = '';
    this.details.classList.add('visible');
    this.details.appendChild(el('span', { className: 'world-focus-marker', attrs: { 'aria-hidden': 'true' } }));
    this.details.appendChild(el('h3', { text: this.homeName || t('Thành của bạn') }));
    const facts = el('dl', { className: 'world-zone-facts' });
    const add = (label: string, value: string) => { const pair = el('div'); pair.append(el('dt', { text: label }), el('dd', { text: value })); facts.appendChild(pair); };
    if (this.me) {
      add(t('Tọa độ'), `${this.me.x}:${this.me.y}`);
      const region = this.regionOnTile(this.me.x, this.me.y);
      const province = region ? this.world?.provinces.find((candidate) => candidate.id === region.province) : null;
      if (province) add(t('Vùng'), province.name);
    }
    if (this.ownCiv) add(t('Nước'), OWNERS[this.ownCiv]?.name ?? this.ownCiv);
    add(t('Quân trong thành'), formatNumber(this.army.reduce((sum, unit) => sum + unit.quantity, 0)));
    add(t('Anh hùng'), `${this.heroes.filter((hero) => !hero.busy).length}/${this.heroes.length} ${t('sẵn sàng')}`);
    this.details.appendChild(facts);
    const enter = el('button', { className: 'small-btn primary world-enter-city', text: t('Vào thành') });
    enter.addEventListener('click', () => (this.options.onEnterCity ?? this.onClose)());
    const actions = el('div', { className: 'world-home-actions' });
    actions.appendChild(enter);
    if (this.options.onOpenRegion) {
      const region = el('button', { className: 'small-btn', text: t('Vào ngoại thành') });
      region.onclick = this.options.onOpenRegion; actions.appendChild(region);
    }
    this.details.appendChild(actions);
  }

  destroy() {
    const key = this.cameraKey(), point = this.detailCenter ?? this.me;
    if (key && point && this.world) {
      try { sessionStorage.setItem(key, JSON.stringify({ ...point, zoom: this.zoom, presentation: this.detailActive ? 'detail' : 'atlas' })); } catch { /* Camera memory is optional when browser storage is unavailable. */ }
    }
    this.disposed = true;
    this.dockMediaCleanup();
    this.intelObserver.disconnect();
    this.targetFinder.destroy();
    this.detailMap.destroy();
    this.roster.destroy();
    this.minimap.destroy();
    this.resizeObserver.disconnect();
    this.releaseFocus();
    if (this.campTimer !== null) window.clearTimeout(this.campTimer);
    if (this.cityTimer !== null) window.clearTimeout(this.cityTimer);
    window.clearInterval(this.tickHandle);
    this.unsubscribe();
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('resize', this.onResize);
    this.element.remove();
  }
}
