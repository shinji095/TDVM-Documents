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
import { UNIT_LABELS, RESOURCE_LABELS, type ResourceCode } from '../../types/game.types';
import type { ArmyUnitEntry, NPCEnemySummary, NPCListResponse } from '../../types/api.types';
import { placeName, t } from '../../i18n';
import { bindDialog } from '../components/dialog';
import { TERRITORY_COLORS, territoryPixels } from '../components/territory-map';
import { WorldAtlas, type AtlasEntry } from '../components/world-atlas';

/**
 * The world terrain uses normalized generated art. Borders and country colours are
 * drawn here from an id map rather than baked into the picture, so a region can change owner.
 */
const WORLD_URL = '/assets/world/';
const MIN_ZOOM = 1;
const MAX_ZOOM = 10;
const REGION_LABEL_ZOOM = 1.8;
const CITY_ZOOM = 2.2;
const CITY_NAME_ZOOM = 5;
const GRID_ZOOM = 6;
const FOCUS_ZOOM = 3.5;
const SAVED_PLACES_KEY = 'civ.savedPlaces';

interface Region {
  code: number;
  name: string;
  /** Id of the named province this region was cut from. */
  province: string;
  owner: string;
}

interface Province {
  id: string;
  name: string;
  owner: string;
  group: string;
  x: number;
  y: number;
}

/** The sheet's compass rose and ribbon, in sepia ink. */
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

export class WorldMapScreen {
  readonly element: HTMLElement;
  private onClose: () => void;
  private stage = el('div', { className: 'world-stage' });
  private layer = el('div', { className: 'world-layer' });
  private tint = document.createElement('canvas');
  private tooltip = el('div', { className: 'world-tooltip' });
  private details = el('div', { className: 'world-details' });
  private sidebar = el('aside', { className: 'world-sidebar' });
  private mapMode: 'political' | 'terrain' = 'political';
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
  private camps: NPCEnemySummary[] = [];
  private lairStatus: NPCListResponse['lairs'] = null;
  private me: { x: number; y: number } | null = null;
  private rules: MarchRules | null = null;
  private heroRules: HeroRules | null = null;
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
  private zonesMeta: Pick<ZonesOverview, 'outpostCost' | 'declareGold'> = { outpostCost: 0, declareGold: 0 };
  private launchPoints: { x: number; y: number }[] = [];
  private ageOrder: string[] = [];
  private currentAge = 0;
  private campTimer: number | null = null;
  private onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') this.onClose();
  };

  constructor(onClose: () => void) {
    this.onClose = onClose;
    this.element = el('div', { className: 'world-map-overlay', attrs: { 'data-panel': 'world-map' } });
    const header = el('div', { className: 'world-header' });
    const heading = el('h2', { text: t('Bản Đồ Thế Giới') });
    header.appendChild(heading);
    const close = el('button', { className: 'side-panel-close', text: '✕', attrs: { 'aria-label': t('Đóng') } });
    close.addEventListener('click', () => this.onClose());
    header.appendChild(close);
    this.element.appendChild(header);
    this.releaseFocus = bindDialog(this.element, this.element, heading, () => this.onClose());

    const terrain = el('img', { className: 'world-terrain', attrs: { src: `${WORLD_URL}terrain-realistic.webp`, alt: t('Bản đồ thế giới'), draggable: 'false' } });
    this.tint.className = 'world-tint';
    this.layer.append(terrain, this.tint);
    this.stage.appendChild(this.layer);
    this.stage.appendChild(this.tooltip);
    this.stage.tabIndex = 0;
    this.stage.setAttribute('role', 'group');
    this.stage.setAttribute('aria-label', t('Bản đồ: kéo để di chuyển, dùng phím mũi tên hoặc nút phóng to'));
    this.sidebar.appendChild(this.details);
    const workspace = el('div', { className: 'world-workspace' });
    workspace.append(this.stage, this.sidebar);
    this.element.appendChild(this.buildTools());
    this.tickHandle = window.setInterval(() => this.tickMarches(), 1000);
    this.unsubscribe = eventBus.on('progress:changed', () => void this.refreshCamps());
    this.element.appendChild(workspace);
    this.element.dataset.mapMode = this.mapMode;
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
      grid.style.backgroundSize = `${100 / world.grid.width}% ${100 / (this.idHeight / (this.idWidth / world.grid.width))}%`;
      this.layer.insertBefore(grid, this.tint.nextSibling);
      this.marchLines.setAttribute('class', 'world-march-lines');
      this.layer.append(this.marchLines, this.cityLayer, this.campLayer, this.marchDots);
      this.applyTransform();
      await this.refreshCamps();
      if (this.pendingFocus) this.focusCamp(this.pendingFocus);
      else if (this.stage.clientWidth < 620 && this.me) this.goTo(this.me.x, this.me.y, FOCUS_ZOOM);
    } catch {
      showToast(t('Không thể tải bản đồ thế giới'), 'error');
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
      provinceBorders: this.zoom >= REGION_LABEL_ZOOM, plotBorders: this.zoom >= GRID_ZOOM,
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
    ornament('world-compass', COMPASS_SVG, 0.115, 0.78);
    for (const province of world.provinces) {
      place(el('div', { className: 'world-region-label', text: province.name }), province.x, province.y);
    }
    for (const label of world.labels) {
      const node = el('div', { className: `world-country${label.owner === this.ownCiv ? ' own' : ''}`, text: OWNERS[label.owner]?.name ?? label.name });
      node.style.setProperty('--label-turn', `${label.rotate}deg`);
      place(node, label.x, label.y);
    }
    for (const city of world.cities) {
      const marker = el('div', { className: `world-city${city.capital ? ' capital' : ''}` });
      if (city.capital) {
        const civ = city.owner.toLowerCase();
        marker.appendChild(el('img', { attrs: { src: `/assets/civilizations/${civ}/rendered/empire/town-hall.png`, alt: city.name, draggable: 'false' } }));
      } else {
        marker.appendChild(el('span', { className: 'world-city-dot' }));
      }
      marker.appendChild(el('span', { className: 'world-city-name', text: city.name }));
      place(marker, city.x, city.y);
    }
  }

  private addLegend(world: WorldData) {
    const previous = this.sidebar.querySelector<HTMLDetailsElement>('.world-legend');
    const focused = previous?.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.owner : null;
    const legend = el('details', { className: 'world-legend' });
    legend.open = previous?.open ?? matchMedia('(min-width: 901px)').matches;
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
    for (const [danger, label] of [['easy', t('Trại dễ (thời kỳ trước)')], ['even', t('Trại vừa sức')], ['hard', t('Trại khó (thời kỳ sau)')], ['lair', t('Hang boss (phóng to để thấy)')]]) {
      const row = el('div', { className: 'world-legend-row' });
      row.appendChild(el('span', { className: `world-camp-key ${danger}` }));
      row.appendChild(el('span', { text: label }));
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
      input.checked = key !== 'camps';
      this.element.classList.toggle(`hide-${key}`, !input.checked);
      input.addEventListener('change', () => this.element.classList.toggle(`hide-${key}`, !input.checked));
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

  private focusTerritory(code: string) {
    if (!this.world) return;
    this.focusedOwner = this.focusedOwner === code ? null : code;
    this.sidebar.querySelectorAll<HTMLElement>('.world-owner-button').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.owner === this.focusedOwner)));
    if (!this.focusedOwner) { this.paintTint(); return; }
    const provinces = this.world.provinces.filter(province => this.provinceOwner(province.id) === code);
    if (provinces.length) {
      const x = provinces.reduce((sum, province) => sum + province.x, 0) / provinces.length;
      const y = provinces.reduce((sum, province) => sum + province.y, 0) / provinces.length;
      this.goTo(x * this.world.grid.width, y * this.idHeight / (this.idWidth / this.world.grid.width), this.stage.clientWidth < 620 ? 3.5 : 1.8);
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
        this.focusedOwner = null;
        this.sidebar.querySelectorAll('.world-owner-button').forEach(button => button.setAttribute('aria-pressed', 'false'));
        const input = this.sidebar.querySelector<HTMLInputElement>(`input[data-map-layer="${entry.kind}"]`);
        if (input) { input.checked = true; this.element.classList.remove(`hide-${entry.kind}`); }
        this.goTo(entry.x, entry.y, FOCUS_ZOOM); this.paintTint(); select();
      };
      entries.push(entry);
    };
    for (const province of this.world.provinces) {
      const zone = this.zones.find(zone => zone.code === province.id);
      const region = [...this.regions.values()].find(region => region.province === province.id);
      if (!region) continue;
      const x = zone?.x ?? Math.floor(province.x * this.world.grid.width);
      const y = zone?.y ?? Math.floor(province.y * this.idHeight / (this.idWidth / this.world.grid.width));
      add({ key: `province-${province.id}`, name: province.name, kind: zone ? 'zones' : 'territories', owner: region.owner, x, y,
        note: zone?.war ? t('Có tuyên chiến') : zone?.owner?.guildName, war: Boolean(zone?.war),
        select: () => { this.pinnedTile = { x, y }; this.pin(region); } });
    }
    for (const city of this.sieges?.cities ?? []) add({ key: `siege-${city.code}`, name: city.name, kind: 'cities', owner: city.holder.civilization,
      x: city.x, y: city.y, war: Boolean(city.war), note: `${city.label}${city.holder.guildName ? ` · ${city.holder.guildName}` : ''}${city.war ? ` · ${t('Có tuyên chiến')}` : ''}`,
      select: () => this.showSiegeCity(city) });
    for (const city of this.cities) add({ key: `player-${city.id}`, name: city.name, kind: 'cities', owner: city.civilization ?? 'WILD',
      x: city.x, y: city.y, note: city.username, select: () => this.showCity(city) });
    for (const camp of this.camps) if (camp.x !== null && camp.y !== null) add({ key: `camp-${camp.id}`, name: camp.name,
      kind: 'camps', owner: this.ownerAtTile(camp.x, camp.y), x: camp.x, y: camp.y, note: t('Cấp {0}', camp.level), select: () => this.focusCamp(camp.id) });
    for (const temple of this.religion?.world ?? []) add({ key: `temple-${temple.id}`, name: t('Đền của {0}', temple.owner), kind: 'temples',
      owner: temple.civilization ?? 'WILD', x: temple.x, y: temple.y, select: () => this.showTemple(temple) });
    for (const place of this.trade?.places ?? []) add({ key: `trade-${place.code}`, name: place.name, kind: 'trade', owner: this.ownerAtTile(place.x, place.y),
      x: place.x, y: place.y, select: () => this.showPlace(place) });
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
    this.stage.addEventListener('pointerdown', (event) => {
      // Capturing the pointer would swallow clicks on camps and on the panels floating above.
      if ((event.target as HTMLElement).closest('.world-camp, .world-zone, .world-player, .world-outpost, .world-place, .world-temple, .world-details, .world-legend, .world-tools')) return;
      dragging = true;
      moved = 0;
      lastX = event.clientX;
      lastY = event.clientY;
      this.stage.setPointerCapture(event.pointerId);
    });
    this.stage.addEventListener('pointermove', (event) => {
      if (dragging) {
        moved += Math.abs(event.clientX - lastX) + Math.abs(event.clientY - lastY);
        this.panX += event.clientX - lastX;
        this.panY += event.clientY - lastY;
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
      if (moved < 6) {
        this.pinnedTile = this.tileAt(event.clientX, event.clientY);
        this.pin(this.regionAt(event.clientX, event.clientY));
      }
    });
    this.stage.addEventListener('pointerleave', () => this.hover(-1, -1));
    this.stage.addEventListener('wheel', (event) => {
      event.preventDefault();
      const rect = this.stage.getBoundingClientRect();
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, this.zoom * Math.exp(-event.deltaY * 0.0014)));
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
      const shifts: Record<string, [number, number]> = { ArrowLeft: [80, 0], ArrowRight: [-80, 0], ArrowUp: [0, 80], ArrowDown: [0, -80] };
      if (shifts[event.key]) {
        event.preventDefault();
        this.panX += shifts[event.key][0]; this.panY += shifts[event.key][1]; this.applyTransform();
      } else if (['+', '=', '-'].includes(event.key)) {
        event.preventDefault(); this.changeZoom(event.key === '-' ? 1 / 1.4 : 1.4);
      } else if (event.key === 'Home') { event.preventDefault(); this.resetView(); }
    });
    this.stage.addEventListener('pointercancel', () => { dragging = false; });
  }

  private onResize = () => this.applyTransform();

  /** Fits the sheet to the stage, then clamps panning so its edge can't leave the screen. */
  private applyTransform() {
    const rect = this.stage.getBoundingClientRect();
    const aspect = (this.world?.width ?? 2400) / (this.world?.height ?? 1240);
    // The whole sheet in view at rest, as a map on a table.
    const baseWidth = Math.min(rect.width, rect.height * aspect);
    const baseHeight = baseWidth / aspect;
    this.layer.style.width = `${baseWidth}px`;
    this.layer.style.height = `${baseHeight}px`;
    const limitX = Math.max(0, (baseWidth * this.zoom - rect.width) / 2);
    const limitY = Math.max(0, (baseHeight * this.zoom - rect.height) / 2);
    this.panX = Math.max(-limitX, Math.min(limitX, this.panX));
    this.panY = Math.max(-limitY, Math.min(limitY, this.panY));
    this.layer.style.transform = `translate(-50%, -50%) translate(${this.panX}px, ${this.panY}px) scale(${this.zoom})`;
    this.layer.style.setProperty('--map-zoom', String(this.zoom));
    this.layer.classList.toggle('show-regions', this.zoom >= (rect.width < 620 ? CITY_NAME_ZOOM : REGION_LABEL_ZOOM));
    this.layer.classList.toggle('show-grid', this.zoom >= GRID_ZOOM);
    this.layer.classList.toggle('show-city-names', this.zoom >= CITY_NAME_ZOOM);
    this.layer.classList.toggle('map-detailed', baseWidth * this.zoom >= 760);
    this.zoomReadout.textContent = `${Math.round(this.zoom * 100)}%`;
    const borderDetail = this.zoom >= GRID_ZOOM ? 2 : this.zoom >= REGION_LABEL_ZOOM ? 1 : 0;
    if (borderDetail !== this.borderDetail) { this.borderDetail = borderDetail; this.paintTint(); }

    this.scheduleCityLoad();
  }

  private hover(clientX: number, clientY: number) {
    const region = this.regionAt(clientX, clientY);
    const code = region?.code ?? 0;
    if (region) {
      const rect = this.stage.getBoundingClientRect();
      this.tooltip.textContent = `${region.name} · ${OWNERS[region.owner].name}`;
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
    try {
      const [{ enemies, lairs }, state, army, overview, heroes, zones, religion, trade, sieges] = await Promise.all([worldApi.listNpcs(), progressionApi.getState(), armyApi.getAll(), marchApi.overview(), heroApi.overview(), guildApi.zones(), religionApi.overview(), tradeApi.overview(), guildApi.sieges()]);
      this.camps = enemies;
      this.lairStatus = lairs;
      this.ageOrder = state.ages.map((age) => age.code);
      this.currentAge = state.age.index;
      this.army = army.units.filter((unit) => unit.quantity > 0);
      this.me = overview.me;
      this.rules = overview.params;
      this.heroRules = overview.heroRules;
      this.heroes = heroes.heroes;
      this.launchPoints = overview.launchPoints;
      this.applyZones(zones);
      this.religion = religion;
      this.trade = trade;
      this.sieges = sieges;
      this.marches = overview.marches.filter((march) => march.status !== 'DONE' && march.status !== 'RALLIED');
      this.incoming = overview.incoming;
      this.plunderRules = overview.plunder;
      this.drawCamps();
      this.drawMarches();
      this.drawCities();
      if (this.selectedCamp) this.showCamp(this.selectedCamp);
      else if (this.selectedCity) await this.reopenCity(this.selectedCity);
      else if (this.selectedOutpost) this.reopenOutpost();
      else if (this.selectedTemple) this.reopenTemple();
      else if (this.selectedPlace && !(document.activeElement instanceof HTMLInputElement)) this.reopenPlace();
      else if (this.pinnedRegion && !(document.activeElement instanceof HTMLInputElement)) this.pin(this.pinnedRegion);
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : t('Không thể tải các trại'), 'error');
    }
    if (this.campTimer !== null) window.clearTimeout(this.campTimer);
    // Marches report through the progress tracker's event; only cooldowns need polling here.
    this.campTimer = this.camps.some((camp) => camp.cooldownRemainingSeconds > 0) || this.zones.some((zone) => zone.war) || this.sieges?.cities.some((city) => city.war) || this.religion?.temples.some((temple) => temple.worshipSeconds > 0) || this.trade?.merchants.some((merchant) => merchant.travelling)
      ? window.setTimeout(() => void this.refreshCamps(), 5000)
      : null;
  }

  private drawCamps() {
    this.campLayer.innerHTML = '';
    for (const camp of this.camps) {
      if (camp.x === null || camp.y === null) continue;
      {
        const step = this.ageOrder.indexOf(camp.age) - this.currentAge;
        const danger = step > 0 ? 'hard' : step < 0 ? 'easy' : 'even';
        const cooling = camp.cooldownRemainingSeconds > 0;
        const marker = el('button', {
          className: `world-camp ${danger}${camp.kind === 'LAIR' ? ' lair' : ''}${cooling ? ' cooling' : ''}${camp.id === this.selectedCamp ? ' selected' : ''}`,
          text: String(camp.level),
          attrs: { title: `${camp.name} (Lv.${camp.level})` },
        });
        this.placeAtTile(marker, camp.x, camp.y);
        marker.addEventListener('click', () => this.showCamp(camp.id));
        this.campLayer.appendChild(marker);
      }
    }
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
    this.details.appendChild(el('h3', { text: `${camp.name} (Lv.${camp.level})` }));
    const region = this.world?.provinces.find((candidate) => candidate.id === camp.region);
    if (region) this.details.appendChild(el('p', { text: t('Vùng: {0}', region.name) }));
    this.details.appendChild(el('p', { text: t('Tọa độ: {0}:{1}', camp.x, camp.y) }));
    if (camp.kind === 'LAIR' && this.lairStatus) {
      this.details.appendChild(el('p', { text: t('Hang boss · hôm nay đã đánh {0}/{1}', this.lairStatus.usedToday, this.lairStatus.dailyLimit) }));
    }
    appendCampInfo(this.details, camp);
    this.appendSaveButton(`${camp.name} (Lv.${camp.level})`, camp.x ?? 0, camp.y ?? 0);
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
      underway,
      spent,
      verb: t('Hành quân'),
      send: (units, heroIds) => marchApi.send(camp.id, units, heroIds),
    });
  }

  /** Choose who goes; time and food update as the numbers change, and the order goes to the server. */
  private appendMarchForm(target: { distance: number; secondsOneWay: number; cooldownSeconds: number; cooldownLabel: string; forLair?: boolean; blocked?: string; underway: boolean; spent: boolean; verb: string; send: (units: Record<string, number>, heroIds: string[]) => Promise<unknown> }) {
    const { cooldownSeconds, underway, spent } = target;
    const cooling = cooldownSeconds > 0;
    const form = el('div', { className: 'world-march-form' });
    if (this.army.length === 0) form.appendChild(el('p', { className: 'unit-subtitle', text: t('Không có lính trong thành để gửi đi.') }));
    const summary = el('p', { className: 'world-march-summary' });
    const send = el('button', { className: 'small-btn primary world-attack', text: target.verb }) as HTMLButtonElement;

    // Why a hero can't go on this march, if they can't.
    const unavailable = (hero: Hero) => {
      if (hero.busy) return t('đang đi đánh');
      if (hero.woundedSeconds > 0) return t('bị thương {0}', formatDuration(hero.woundedSeconds));
      if (target.forLair && hero.lairRestSeconds > 0) return t('nghỉ {0}', formatDuration(hero.lairRestSeconds));
      return null;
    };
    for (const id of [...this.pickedHeroes]) {
      const hero = this.heroes.find((candidate) => candidate.id === id);
      if (!hero || unavailable(hero)) this.pickedHeroes.delete(id);
    }
    if (this.pickedHeroes.size === 0) {
      const free = this.heroes.find((hero) => !unavailable(hero));
      if (free) this.pickedHeroes.add(free.id);
    }

    const update = () => {
      const heads = this.army.reduce((sum, unit) => sum + (this.sendAmounts.get(unit.unitCode) ?? 0), 0);
      const leaders = this.heroes.filter((hero) => this.pickedHeroes.has(hero.id));
      const capacity = leaders.reduce((sum, hero) => sum + hero.capacity, 0);
      const discount = Math.min(this.heroRules?.max_food_discount ?? 0, leaders.reduce((sum, hero) => sum + hero.foodDiscount, 0));
      const food = this.rules ? Math.ceil(heads * target.distance * 2 * this.rules.food_per_unit_tile * (1 - discount)) : 0;
      const maxFood = (this.rules?.max_food ?? 0) * leaders.length;
      const tooMuch = leaders.length > 0 && food > maxFood;
      const tooMany = heads > capacity;
      summary.textContent = t('{0}/{1} lính · {2} mỗi chiều · {3} lương thực', formatNumber(heads), formatNumber(capacity), formatDuration(target.secondsOneWay), formatNumber(food))
        + (tooMuch ? t(' (tối đa {0})', formatNumber(maxFood)) : '')
        + (leaders.length === 0 ? t(' · cần anh hùng dẫn quân') : tooMany ? t(' · quá sức chỉ huy') : '');
      summary.classList.toggle('over', tooMuch || tooMany || leaders.length === 0);
      send.disabled = heads === 0 || leaders.length === 0 || tooMany || tooMuch || cooling || underway || spent || Boolean(target.blocked);
    };

    const picker = el('div', { className: 'hero-picker' });
    for (const hero of this.heroes) {
      const reason = unavailable(hero);
      const chip = el('button', {
        className: `hero-pick rarity-${hero.rarity.toLowerCase()}${this.pickedHeroes.has(hero.id) ? ' picked' : ''}`,
        text: `${hero.name} Lv.${hero.level}${reason ? ` (${reason})` : t(' · {0} lính', formatNumber(hero.capacity))}`,
      }) as HTMLButtonElement;
      chip.disabled = reason !== null;
      chip.prepend(artFrame(personArt('hero', hero.name, hero.isMain), { size: 'tiny', portrait: true, rarity: hero.rarity }));
      chip.addEventListener('click', () => {
        if (this.pickedHeroes.has(hero.id)) this.pickedHeroes.delete(hero.id);
        else if (this.pickedHeroes.size < (this.heroRules?.max_per_march ?? 3)) this.pickedHeroes.add(hero.id);
        else return showToast(t('Mỗi đạo quân có tối đa {0} anh hùng', this.heroRules?.max_per_march), 'error');
        chip.classList.toggle('picked', this.pickedHeroes.has(hero.id));
        update();
      });
      picker.appendChild(chip);
    }
    form.appendChild(picker);

    // Takes as many soldiers as the chosen heroes can lead, the first units listed first.
    const inputs = new Map<string, HTMLInputElement>();
    const fill = () => {
      const leaders = this.heroes.filter((hero) => this.pickedHeroes.has(hero.id));
      // Heroes with troops assigned bring those, as far as the city has them.
      const planned = new Map<string, number>();
      for (const hero of leaders) for (const [code, quantity] of Object.entries(hero.troops ?? {})) planned.set(code, (planned.get(code) ?? 0) + quantity);
      if (planned.size > 0) {
        for (const unit of this.army) {
          const amount = Math.min(unit.quantity, planned.get(unit.unitCode) ?? 0);
          this.sendAmounts.set(unit.unitCode, amount);
          const input = inputs.get(unit.unitCode);
          if (input) input.value = String(amount);
        }
        return;
      }
      let room = leaders.reduce((sum, hero) => sum + hero.capacity, 0);
      for (const unit of this.army) {
        const amount = Math.min(unit.quantity, room);
        room -= amount;
        this.sendAmounts.set(unit.unitCode, amount);
        const input = inputs.get(unit.unitCode);
        if (input) input.value = String(amount);
      }
    };
    if (this.sendAmounts.size === 0) fill();

    if (this.army.length > 0) {
      const fillButton = el('button', { className: 'small-btn hero-fill', text: t('Lấy quân theo biên chế') });
      fillButton.addEventListener('click', () => {
        fill();
        update();
      });
      form.appendChild(fillButton);
    }

    for (const unit of this.army) {
      if (!this.sendAmounts.has(unit.unitCode)) this.sendAmounts.set(unit.unitCode, 0);
      const amount = Math.min(this.sendAmounts.get(unit.unitCode) ?? 0, unit.quantity);
      this.sendAmounts.set(unit.unitCode, amount);
      const row = el('label', { className: 'world-march-row' });
      row.appendChild(el('span', { text: `${UNIT_LABELS[unit.unitCode] ?? unit.name} (${formatNumber(unit.quantity)})` }));
      const input = el('input', { attrs: { type: 'number', min: '0', max: String(unit.quantity), value: String(amount) } }) as HTMLInputElement;
      input.addEventListener('input', () => {
        const value = Math.floor(Number(input.value) || 0);
        this.sendAmounts.set(unit.unitCode, Math.max(0, Math.min(unit.quantity, value)));
        update();
      });
      inputs.set(unit.unitCode, input);
      row.appendChild(input);
      form.appendChild(row);
    }
    form.appendChild(summary);
    if (target.blocked) send.textContent = target.blocked;
    else if (spent) send.textContent = t('Hôm nay đã đánh đủ');
    else if (cooling) send.textContent = `${target.cooldownLabel}: ${formatDuration(cooldownSeconds)}`;
    else if (underway) send.textContent = t('Quân đang trên đường');
    send.addEventListener('click', () => void this.sendMarch(target.send, send));
    form.appendChild(send);
    this.details.appendChild(form);
    update();
  }

  private async sendMarch(order: (units: Record<string, number>, heroIds: string[]) => Promise<unknown>, button: HTMLButtonElement) {
    button.disabled = true;
    const units = Object.fromEntries([...this.sendAmounts].filter(([, quantity]) => quantity > 0));
    try {
      await order(units, [...this.pickedHeroes]);
      showToast(t('Quân đã lên đường!'), 'success');
      this.sendAmounts.clear();
      this.pickedHeroes.clear();
      eventBus.emit('progress:refresh', undefined);
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : t('Không thể hành quân'), 'error');
    }
    await this.refreshCamps();
  }

  /** Puts a marker on the centre of a world tile. */
  private placeAtTile(node: HTMLElement, x: number, y: number) {
    const [fx, fy] = this.tileToFraction(x + 0.5, y + 0.5);
    node.style.left = `${fx * 100}%`;
    node.style.top = `${fy * 100}%`;
  }

  private tileToFraction(x: number, y: number): [number, number] {
    const grid = this.world?.grid ?? { width: 400, height: 206 };
    const cell = this.idWidth / grid.width;
    return [x / grid.width, (y * cell) / this.idHeight];
  }

  private tileAt(clientX: number, clientY: number): { x: number; y: number } | null {
    if (!this.world || !this.idWidth) return null;
    const rect = this.layer.getBoundingClientRect();
    const fx = (clientX - rect.left) / rect.width;
    const fy = (clientY - rect.top) / rect.height;
    if (fx < 0 || fy < 0 || fx >= 1 || fy >= 1) return null;
    const cell = this.idWidth / this.world.grid.width;
    return { x: Math.floor(fx * this.world.grid.width), y: Math.floor((fy * this.idHeight) / cell) };
  }

  private showCoordinates(clientX: number, clientY: number) {
    const tile = this.tileAt(clientX, clientY);
    this.readout.textContent = tile ? `${tile.x}:${tile.y}` : '—';
  }

  private buildTools(): HTMLElement {
    const tools = el('div', { className: 'world-tools' });
    const mode = el('div', { className: 'world-mode', attrs: { role: 'group', 'aria-label': t('Chế độ bản đồ') } });
    for (const [key, name] of [['political', t('Lãnh thổ')], ['terrain', t('Địa hình')]] as const) {
      const button = el('button', { className: 'small-btn', text: name, attrs: { 'aria-pressed': String(this.mapMode === key) } });
      button.addEventListener('click', () => {
        this.mapMode = key; this.element.dataset.mapMode = key;
        for (const child of mode.querySelectorAll('button')) child.setAttribute('aria-pressed', String(child === button));
        this.paintTint();
      });
      mode.appendChild(button);
    }
    tools.append(mode, this.readout);
    const home = el('button', { className: 'small-btn', text: t('Thành của tôi') });
    home.addEventListener('click', () => {
      if (this.me) this.goTo(this.me.x, this.me.y, Math.max(this.zoom, FOCUS_ZOOM));
    });
    tools.appendChild(home);
    const x = el('input', { attrs: { type: 'number', min: '0', placeholder: 'x', 'aria-label': t('Tọa độ x') } }) as HTMLInputElement;
    const y = el('input', { attrs: { type: 'number', min: '0', placeholder: 'y', 'aria-label': t('Tọa độ y') } }) as HTMLInputElement;
    const room = el('button', { className: 'small-btn', text: t('Phòng Chiến Tranh') });
    room.addEventListener('click', () => void this.showWarRoom());
    tools.appendChild(room);
    const go = el('button', { className: 'small-btn', text: t('Đi đến') });
    go.addEventListener('click', () => {
      if (x.value !== '' && y.value !== '') this.goTo(Number(x.value), Number(y.value), Math.max(this.zoom, GRID_ZOOM));
    });
    tools.append(x, y, go);
    const zoomTools = el('div', { className: 'world-zoom-tools' });
    for (const [label, text, action] of [
      [t('Thu nhỏ'), '−', () => this.changeZoom(1 / 1.4)],
      [t('Phóng to'), '+', () => this.changeZoom(1.4)],
      [t('Xem toàn bản đồ'), t('Toàn cảnh'), () => this.resetView()],
    ] as const) {
      const button = el('button', { className: 'small-btn', text, attrs: { 'aria-label': label } });
      button.addEventListener('click', action); zoomTools.appendChild(button);
    }
    zoomTools.appendChild(this.zoomReadout);
    tools.appendChild(zoomTools);
    return tools;
  }

  private changeZoom(factor: number) {
    this.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.zoom * factor));
    this.applyTransform();
  }

  private resetView() {
    this.focusedOwner = null;
    this.sidebar.querySelectorAll('.world-owner-button').forEach(button => button.setAttribute('aria-pressed', 'false'));
    this.zoom = MIN_ZOOM; this.panX = 0; this.panY = 0; this.applyTransform(); this.paintTint();
  }

  /** Centres a tile on screen. */
  private goTo(x: number, y: number, zoom: number) {
    this.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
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
    this.goTo(camp.x, camp.y, FOCUS_ZOOM);
    this.showCamp(id);
  }

  /** The wiki's War Room: nearby cities to raid, and the coordinates you've kept. */
  private async showWarRoom() {
    this.selectedCamp = null;
    this.selectedCity = null;
    this.selectedOutpost = null;
    this.selectedTemple = null;
    this.selectedPlace = null;
    this.drawCamps();
    this.details.innerHTML = '';
    this.details.classList.add('visible');
    this.details.appendChild(el('h3', { text: t('Phòng Chiến Tranh') }));
    try {
      const { targets } = await marchApi.targets();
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
      return JSON.parse(localStorage.getItem(SAVED_PLACES_KEY) ?? '[]');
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

  private appendSaveButton(name: string, x: number, y: number) {
    const known = this.savedPlaces().some((place) => place.x === x && place.y === y);
    const save = el('button', { className: 'small-btn world-save', text: known ? t('Đã lưu tọa độ') : t('Lưu tọa độ') }) as HTMLButtonElement;
    save.disabled = known;
    save.addEventListener('click', () => {
      this.writeSavedPlaces([...this.savedPlaces(), { name, x, y }]);
      save.disabled = true;
      save.textContent = t('Đã lưu tọa độ');
    });
    this.details.appendChild(save);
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
    if (this.cityTimer !== null) window.clearTimeout(this.cityTimer);
    this.cityTimer = window.setTimeout(() => void this.loadCities(), 300);
  }

  private async loadCities() {
    if (!this.world) return;
    if (this.zoom < CITY_ZOOM) {
      this.cities = [];
      this.drawCities();
      return;
    }
    const rect = this.stage.getBoundingClientRect();
    const a = this.tileAt(Math.max(rect.left, this.layer.getBoundingClientRect().left + 1), Math.max(rect.top, this.layer.getBoundingClientRect().top + 1));
    const b = this.tileAt(Math.min(rect.right, this.layer.getBoundingClientRect().right - 1), Math.min(rect.bottom, this.layer.getBoundingClientRect().bottom - 1));
    if (!a || !b) return;
    try {
      this.cities = (await marchApi.cities(a.x, a.y, b.x, b.y)).cities;
      this.drawCities();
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
    return this.launchPoints.reduce((best, point) => Math.min(best, Math.hypot(x - point.x, y - point.y)), Infinity);
  }

  private secondsFor(distance: number) {
    return this.rules ? Math.ceil(Math.max(this.rules.min_seconds, distance * this.rules.seconds_per_tile)) : 0;
  }

  /** Zones change hands, so the map's colours follow the server rather than the shipped map data. */
  private applyZones(data: ZonesOverview) {
    this.zones = data.zones;
    this.outposts = data.outposts;
    this.zonesMeta = { outpostCost: data.outpostCost, declareGold: data.declareGold };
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

  private async zoneAction(button: HTMLButtonElement, action: () => Promise<unknown>, success: string) {
    button.disabled = true;
    try {
      await action();
      showToast(success, 'success');
      eventBus.emit('progress:refresh', undefined);
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : t('Không thể thực hiện'), 'error');
    }
    await this.refreshCamps();
  }

  private appendZone(zone: ZoneInfo) {
    const add = (text: string, subtle = false) => this.details.appendChild(el('p', { className: subtle ? 'unit-subtitle' : '', text }));
    const troops = Object.values(zone.garrison).reduce((sum, quantity) => sum + quantity, 0);
    add(zone.owner ? t('Bang giữ vùng: {0}', zone.owner.guildName) : t('Trung lập, chưa bang nào giữ'));
    add(t('Quân giữ vùng: {0} lính · độ khó {1}/3 · tọa độ {2}:{3}', formatNumber(troops), zone.difficulty, zone.x, zone.y));
    if (zone.war) {
      add(t('{0} ({1}) tuyên chiến. Giao tranh sau {2}.', zone.war.attackerGuild, OWNERS[zone.war.attackerCiv]?.name ?? '', formatDuration(zone.war.startsInSeconds)));
      if (zone.war.mySide) {
        const distance = this.distanceTo(zone.x, zone.y);
        const seconds = this.secondsFor(distance);
        const war = zone.war;
        add(war.mySide === 'ATTACK' ? t('Nước bạn đang tấn công: quân phải đến trước giờ giao tranh.') : t('Nước bạn đang giữ vùng này: gửi quân đến tiếp viện trước giờ giao tranh.'), true);
        this.appendMarchForm({
          distance,
          secondsOneWay: seconds,
          cooldownSeconds: 0,
          cooldownLabel: '',
          blocked: seconds > war.startsInSeconds ? t('Không kịp đến nơi') : undefined,
          underway: false,
          spent: false,
          verb: war.mySide === 'ATTACK' ? t('Tham chiến') : t('Tiếp viện'),
          send: (units, heroIds) => marchApi.rally(war.id, units, heroIds),
        });
      }
      return;
    }
    if (zone.declareBlock) {
      add(t('Tuyên chiến: {0}.', zone.declareBlock), true);
    } else {
      const declare = el('button', { className: 'small-btn primary world-attack', text: t('Tuyên chiến · {0} vàng ngân khố', formatNumber(this.zonesMeta.declareGold)) }) as HTMLButtonElement;
      declare.addEventListener('click', () => void this.zoneAction(declare, () => guildApi.declare(zone.code), t('Đã tuyên chiến với {0}', zone.name)));
      this.details.appendChild(declare);
    }
    if (zone.outpostBlock) {
      if (zone.owner) add(t('Tiền đồn: {0}.', zone.outpostBlock), true);
    } else {
      const build = el('button', { className: 'small-btn world-attack', text: t('Dựng tiền đồn · {0} vàng', formatNumber(this.zonesMeta.outpostCost)) }) as HTMLButtonElement;
      build.addEventListener('click', () => void this.zoneAction(build, () => guildApi.buildOutpost(zone.code), t('Đã dựng tiền đồn')));
      this.details.appendChild(build);
    }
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
    head.appendChild(el('span', { className: 'siege-holder', text: city.holder.guildName ? `${city.holder.guildName} · ${holder?.name ?? ''}` : t('Thuộc {0}', holder?.name ?? '') }));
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
    if (city.declareBlock) {
      add(t('Công thành: {0}.', city.declareBlock), 'unit-subtitle');
      return;
    }
    const rules = this.sieges!.rules;
    const declare = el('button', { className: 'small-btn primary world-attack', text: t('Tuyên chiến công thành · {0} vàng ngân khố', formatNumber(rules.declareGold)) }) as HTMLButtonElement;
    declare.addEventListener('click', () => void this.zoneAction(declare, () => guildApi.declareSiege(city.code), t('Đã tuyên chiến với {0}. Giao tranh sau {1}', city.name, formatDuration(rules.prepSeconds))));
    this.details.appendChild(declare);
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
    this.details.appendChild(el('h3', { text: t('Đền của {0}', temple.owner) }));
    add(t('Tọa độ: {0}:{1} · Nước: {2}', temple.x, temple.y, OWNERS[temple.civilization ?? 'WILD'].name));
    add(t('Linh lực: {0} · Tầm: {1} ô', formatNumber(temple.spirit), temple.radius));
    if (temple.mine) {
      add(t('Làm lễ và đổi giáo sĩ ở bảng Tôn giáo.'), true);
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

  /** Temples go on land already held; the server decides whether this tile is, so the button just offers. */
  private appendBuildTemple(tile: { x: number; y: number }) {
    const religion = this.religion;
    if (!religion || religion.level === 0) return;
    const free = religion.missionaries.filter((missionary) => !missionary.templeId && missionary.busySeconds === 0);
    if (free.length === 0 || religion.templeCount >= religion.templeLimit) return;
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
    const owner = OWNERS[region.owner];
    this.details.appendChild(el('h3', { text: region.name }));
    const province = this.world?.provinces.find((candidate) => candidate.id === region.province);
    if (province) this.details.appendChild(el('p', { text: t('Tỉnh: {0} · {1}', province.name, province.group) }));
    this.details.appendChild(el('p', { text: t('Thuộc về: {0}{1}', owner.name, region.owner === this.ownCiv ? t(' (nước bạn)') : '') }));
    const note = OWNER_NOTES[region.owner];
    if (note) this.details.appendChild(el('p', { className: 'unit-subtitle', text: note }));
    const capital = this.world?.cities.filter((city) => city.owner === region.owner && city.capital)[0];
    if (capital) this.details.appendChild(el('p', { text: t('Thủ đô của nước này: {0}', capital.name) }));
    const zone = this.zones.find((candidate) => candidate.code === region.province);
    if (zone) this.appendZone(zone);
    if (this.pinnedTile) this.appendBuildTemple(this.pinnedTile);
  }

  destroy() {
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
