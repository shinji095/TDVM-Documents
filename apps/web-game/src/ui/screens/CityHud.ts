import { el, getUiRoot, formatNumber, formatCompactNumber } from '../dom';
import { RESOURCE_LABELS, type ResourceCode } from '../../types/game.types';
import { iconMarkup, type IconName } from '../icons';
import { resourceApi } from '../../services/api/resource-api';
import { playerApi } from '../../services/api/player-api';
import { ApiRequestError } from '../../services/api/api-client';
import { BuildMenuPanel } from '../panels/BuildMenuPanel';
import { ArmyPanel } from '../panels/ArmyPanel';
import { WorldPanel } from '../panels/WorldPanel';
import { QuestPanel } from '../panels/QuestPanel';
import { ResearchPanel } from '../panels/ResearchPanel';
import { ItemPanel } from '../panels/ItemPanel';
import { HeroPanel } from '../panels/HeroPanel';
import { GuildPanel } from '../panels/GuildPanel';
import { TradePanel } from '../panels/TradePanel';
import { ReligionPanel } from '../panels/ReligionPanel';
import { RegionScreen } from './RegionScreen';
import { WorldMapScreen } from './WorldMapScreen';
import { HallScreen } from './HallScreen';
import { SceneSwitcher, type SceneKey } from '../components/scene-switcher';
import { AgePanel } from '../panels/AgePanel';
import { ProgressTracker } from '../components/ProgressTracker';
import { QuickMenu } from '../components/QuickMenu';
import { ProfilePanel } from '../panels/ProfilePanel';
import { artFrame, personArt } from '../art';
import { BuildingCard } from '../components/BuildingCard';
import { BattleResultModal } from '../modals/BattleResultModal';
import { eventBus } from '../../app/event-bus';
import { marchApi } from '../../services/api/march-api';
import type { ResourceEntry } from '../../types/api.types';
import type { PlacementSystem } from '../../game/systems/PlacementSystem';
import { getLang, LANGUAGES, setLang, t } from '../../i18n';

type PanelKey = 'build' | 'research' | 'army' | 'world' | 'quests' | 'age' | 'items' | 'heroes' | 'guild' | 'trade' | 'religion' | 'profile';

/** The panel a building opens by itself when clicked, if it has one. */
const BUILDING_PANELS: Record<string, PanelKey> = {
  TOWN_HALL: 'age',
  BARRACKS: 'army',
  ARCHERY_RANGE: 'army',
  STABLE: 'army',
  ARSENAL: 'army',
  CASTLE: 'army',
  PRODUCTION_CENTER: 'research',
  MILITARY_CENTER: 'research',
  TAVERN: 'heroes',
  TRADE_POST: 'trade',
  HOLY_PLACE: 'religion',
};

const RESOURCE_ICONS: Record<ResourceCode, IconName> = {
  GOLD: 'resource-gold',
  WOOD: 'resource-wood',
  STONE: 'resource-stone',
  FOOD: 'resource-food',
};

export interface CityHudOptions {
  placementSystem: PlacementSystem;
  onReloadCity: () => void;
}

export class CityHud {
  private root: HTMLElement;
  private resourceBar: HTMLElement;
  private playerChip: HTMLElement;
  private realmChip: HTMLElement;
  private placementBanner: HTMLElement;
  private placementText!: HTMLElement;
  private unsubscribePlacement: () => void;
  private unsubscribeSaving: () => void;
  private unsubscribePreview: () => void;
  private placementGuide='';
  private placementCancel!: HTMLElement;
  private panels: Record<PanelKey, { show: () => void; hide: () => void; refresh: () => Promise<void>; element: HTMLElement; focusBuilding?: (code: string) => void }>;
  private quickMenu: QuickMenu;
  private menuButton: HTMLButtonElement;
  private panelButtons = new Map<PanelKey, HTMLButtonElement>();
  private unsubscribeBackground: () => void;
  private buildingCard: BuildingCard;
  /** The panel that came with the selected building, which goes when the building is put away. */
  private buildingPanel: PanelKey | null = null;
  private unsubscribeProgress: () => void;
  private unsubscribeFocus: () => void;
  private reporting = false;
  private activePanel: PanelKey | null = null;
  private resourcePollHandle: number | null = null;
  private options: CityHudOptions;
  private tracker: ProgressTracker;
  private ageChip: HTMLButtonElement;
  private worldMap: WorldMapScreen | null = null;
  private regionMap: RegionScreen | null = null;
  private hall: HallScreen | null = null;
  /** Hall, City, Region or World: which of the four places the player is in. */
  private scene: SceneKey = 'city';
  private switcher: SceneSwitcher;
  private bottomBar: HTMLElement;
  private minimapHost = el('div', { className: 'shared-minimap-host' });
  private contextTools = el('div', { className: 'shared-context-tools' });
  private cityMinimap: HTMLElement | null = null;
  private panelOpeners = new Map<PanelKey, HTMLElement>();
  private readonly onKey = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented || this.worldMap || document.querySelector('.modal-overlay.visible')) return;
    if (this.activePanel) { event.preventDefault(); this.hidePanel(this.activePanel); }
    else if (this.scene === 'hall') { event.preventDefault(); this.setScene('city'); }
  };

  constructor(options: CityHudOptions) {
    this.options = options;
    this.root = el('div', { className: 'shared-game-shell' });
    getUiRoot().appendChild(this.root);

    const topBar = el('div', { className: 'hud-top' });
    this.resourceBar = el('div', { className: 'resource-bar' });
    this.playerChip = el('button', { className: 'player-chip lord-avatar', attrs: { title: t('Hồ sơ chủ thành') } });
    this.playerChip.addEventListener('click', () => this.togglePanel('profile'));
    this.realmChip = el('button', { className: 'age-chip realm-chip', attrs: { title: t('Dân số và độ trung thành') } });
    this.realmChip.addEventListener('click', () => this.togglePanel('profile'));
    topBar.appendChild(this.resourceBar);
    this.ageChip = el('button', { className: 'age-chip', text: '...' }) as HTMLButtonElement;
    this.ageChip.addEventListener('click', () => this.togglePanel('age'));
    const topRight = el('div', { className: 'hud-top-right' });
    topRight.appendChild(this.realmChip);
    topRight.appendChild(this.ageChip);
    topRight.appendChild(this.playerChip);
    topBar.appendChild(topRight);

    this.placementBanner = el('div', { className: 'placement-banner', attrs:{role:'status','aria-live':'polite'} });
    const cancelBtn = el('button', { className: 'small-btn', text: t('Hủy') });
    cancelBtn.addEventListener('click', () => this.cancelPlacement());
    this.placementText = el('span', { text: '' });
    this.placementCancel = cancelBtn;
    this.placementBanner.appendChild(this.placementText);
    this.placementBanner.appendChild(cancelBtn);

    // Only what's used all the time gets a button. Everything else is in the quick menu, and also
    // on the building it belongs to.
    const bottomBar = el('nav', { className: 'hud-bottom', attrs: { 'aria-label': t('Quản lý thành phố') } });
    const menuBtn = this.hudButton('action-menu', t('Quản lý'), () => this.quickMenu.toggle());
    menuBtn.dataset.quickMenuToggle = 'true';
    this.menuButton = menuBtn;
    this.panelButtons.set('build', this.hudButton('action-build', t('Xây dựng'), () => this.togglePanel('build')));
    this.panelButtons.set('quests', this.hudButton('action-quest', t('Nhiệm vụ'), () => this.togglePanel('quests')));
    this.panelButtons.set('items', this.hudButton('action-items', t('Túi đồ'), () => this.togglePanel('items')));
    this.switcher = new SceneSwitcher((scene) => this.setScene(scene));
    const sceneHost = el('div', { className: 'shared-scene-host' }); sceneHost.append(this.switcher.element);
    const commonActions = el('div', { className: 'shared-common-actions' });
    commonActions.append(this.panelButtons.get('build')!, menuBtn, this.panelButtons.get('quests')!, this.panelButtons.get('items')!);
    const commands = el('div', { className: 'shared-command-column' }); commands.append(commonActions, this.contextTools);
    bottomBar.append(this.minimapHost, sceneHost, commands);
    this.bottomBar = bottomBar;

    this.quickMenu = new QuickMenu([
      {
        title: t('Trong thành'),
        entries: [
          { icon: 'action-army', label: t('Quân đội'), hint: t('Doanh Trại, Trường Bắn, Chuồng Ngựa, Xưởng Công Thành'), onSelect: () => this.openPanel('army') },
          { icon: 'action-research', label: t('Nghiên cứu'), hint: t('Trung Tâm Sản Xuất, Quân Sự'), onSelect: () => this.openPanel('research') },
          { icon: 'action-heroes', label: t('Anh hùng'), hint: t('Quán Rượu'), onSelect: () => this.openPanel('heroes') },
          { icon: 'action-trade', label: t('Thương nhân'), hint: t('Trạm Buôn'), onSelect: () => this.openPanel('trade') },
          { icon: 'action-religion', label: t('Tôn giáo'), hint: t('Thánh Đường'), onSelect: () => this.openPanel('religion') },
        ],
      },
      {
        title: t('Ngoài thành'),
        entries: [
          { icon: 'action-menu', label: t('Đại sảnh'), hint: t('Mọi văn phòng quản lý'), onSelect: () => this.setScene('hall') },
          { icon: 'action-world', label: t('Vùng lãnh địa'), hint: t('Quanh thành'), onSelect: () => this.setScene('region') },
          { icon: 'action-map', label: t('Bản đồ thế giới'), hint: t('Lãnh thổ, vùng tranh chấp'), onSelect: () => this.setScene('world') },
          { icon: 'action-world', label: t('Trại & Hang'), hint: t('Danh sách mục tiêu'), onSelect: () => this.openPanel('world') },
          { icon: 'action-guild', label: t('Bang hội'), hint: t('Vùng tranh chấp'), onSelect: () => this.openPanel('guild') },
        ],
      },
      {
        title: t('Tài khoản'),
        entries: [
          ...LANGUAGES.filter((lang) => lang.code !== getLang()).map((lang) => ({
            icon: 'action-language' as const,
            label: lang.label,
            hint: t('Ngôn ngữ'),
            onSelect: () => setLang(lang.code),
          })),
          { icon: 'action-logout', label: t('Đăng xuất'), danger: true, onSelect: () => eventBus.emit('navigate', { screen: 'LOGOUT' }) },
        ],
      },
    ], (open) => {
      if (open) this.clearBuilding();
      this.syncButtons();
    });

    this.buildingCard = new BuildingCard({
      onMove: (id, code) => {
        this.clearBuilding();
        if (this.activePanel) this.hidePanel(this.activePanel);
        this.placementText.textContent = t('Chọn vị trí mới hoặc dùng phím mũi tên và Enter. Bấm Hủy để giữ nguyên vị trí.');
        this.placementCancel.textContent = t('Hủy');
        this.placementBanner.classList.add('visible');
        this.placementGuide=this.placementText.textContent??'';
        this.options.placementSystem.startMove(id, code, () => { this.placementBanner.classList.remove('visible'); this.options.onReloadCity(); });
      },
      onClose: () => this.clearBuilding(),
      onUpgraded: () => {
        void this.refreshResources();
        this.options.onReloadCity();
      },
    });

    const buildMenu = new BuildMenuPanel({
      onSelectBuilding: (code, instant) => this.startPlacement(code, instant),
      onClose: () => this.hidePanel('build'),
      onOpenRegion: () => this.setScene('region'),
    });

    const armyPanel = new ArmyPanel({ onClose: () => this.hidePanel('army') });
    const worldPanel = new WorldPanel({ onClose: () => this.hidePanel('world') });
    const questPanel = new QuestPanel({
      onClose: () => this.hidePanel('quests'),
      onRewardClaimed: () => void this.refreshResources(),
    });

    const itemPanel = new ItemPanel({
      onClose: () => this.hidePanel('items'),
      onUsed: () => void this.refreshResources(),
    });
    const heroPanel = new HeroPanel({
      onClose: () => this.hidePanel('heroes'),
      onChanged: () => void this.refreshResources(),
    });
    const guildPanel = new GuildPanel({
      onClose: () => this.hidePanel('guild'),
      onChanged: () => void this.refreshResources(),
    });
    const tradePanel = new TradePanel({
      onClose: () => this.hidePanel('trade'),
      onChanged: () => void this.refreshResources(),
    });
    const religionPanel = new ReligionPanel({
      onClose: () => this.hidePanel('religion'),
      onChanged: () => void this.refreshResources(),
    });
    const profilePanel = new ProfilePanel({
      onClose: () => this.hidePanel('profile'),
      onOpen: (panel) => this.openPanel(panel),
    });
    const researchPanel = new ResearchPanel({ onClose: () => this.hidePanel('research') });
    const agePanel = new AgePanel({ onClose: () => this.hidePanel('age') });
    this.tracker = new ProgressTracker((glory, ageName) => {
      this.ageChip.textContent = t('{0} · {1} vinh quang', ageName, formatNumber(glory));
    });

    this.panels = {
      build: buildMenu,
      research: researchPanel,
      items: itemPanel,
      heroes: heroPanel,
      guild: guildPanel,
      trade: tradePanel,
      religion: religionPanel,
      age: agePanel,
      army: armyPanel,
      world: worldPanel,
      quests: questPanel,
      profile: profilePanel,
    };

    this.root.appendChild(topBar);
    this.root.appendChild(this.placementBanner);
    this.root.appendChild(bottomBar);
    this.root.appendChild(this.quickMenu.element);
    this.root.appendChild(this.buildingCard.element);
    this.root.appendChild(buildMenu.element);
    this.root.appendChild(armyPanel.element);
    this.root.appendChild(worldPanel.element);
    this.root.appendChild(questPanel.element);
    this.root.appendChild(researchPanel.element);
    this.root.appendChild(itemPanel.element);
    this.root.appendChild(heroPanel.element);
    this.root.appendChild(guildPanel.element);
    this.root.appendChild(profilePanel.element);
    this.root.appendChild(tradePanel.element);
    this.root.appendChild(religionPanel.element);
    this.root.appendChild(agePanel.element);
    this.root.appendChild(this.tracker.element);

    this.unsubscribePreview=eventBus.on('placement:preview',point=>{if(this.placementBanner.classList.contains('visible')&&!(this.placementCancel as HTMLButtonElement).disabled)this.placementText.textContent=this.placementGuide+' · '+t('Ô {0}:{1} · {2}',point.x,point.y,point.valid?t('Có thể đặt'):t('Chưa thể đặt'));});
    this.unsubscribePlacement = eventBus.on('placement:cancelled', () => this.placementBanner.classList.remove('visible'));
    let hint='';
    this.unsubscribeSaving=eventBus.on('placement:saving',saving=>{(this.placementCancel as HTMLButtonElement).disabled=saving;if(saving){hint=this.placementText.textContent??'';this.placementText.textContent=t('Đang lưu công trình…');}else if(this.placementBanner.classList.contains('visible'))this.placementText.textContent=hint;});
    // Whatever is open may have just been unlocked or freed up by finished work.
    this.unsubscribeProgress = eventBus.on('progress:changed', ({ finished }) => {
      if (this.activePanel) void this.panels[this.activePanel].refresh();
      if (finished) {
        void this.refreshResources();
        void this.loadPlayerInfo();
        void this.showBattleReports();
      }
    });
    this.unsubscribeFocus = eventBus.on('map:focus-camp', ({ campId }) => {
      if (this.activePanel) this.hidePanel(this.activePanel);
      this.setScene('world');
      this.worldMap?.focusCamp(campId);
    });

    this.unsubscribeBackground = eventBus.on('city:background-clicked', () => this.clearBuilding());
    // Battles fought while the player was away are reported on arrival.
    void this.showBattleReports();

    void this.refreshResources();
    void this.loadPlayerInfo();
    this.startResourcePolling();
    document.addEventListener('keydown', this.onKey);
    this.root.dataset.scene = this.scene;
    this.switcher.setActive(this.scene);
  }

  private hudButton(icon: IconName, label: string, onClick: () => void, isExit = false): HTMLButtonElement {
    const btn = el('button', {
      className: isExit ? 'hud-btn hud-btn-exit' : 'hud-btn',
    }) as HTMLButtonElement;
    const iconEl = el('span', { className: 'icon', html: iconMarkup(icon) });
    const labelEl = el('span', { text: label });
    btn.appendChild(iconEl);
    btn.appendChild(labelEl);
    btn.addEventListener('click', onClick);
    return btn;
  }

  /**
   * Moves the player between the Hall (management offices), the City (buildings), the Region
   * (camps and outposts around the city) and the World (the whole atlas). Region and World
   * share one map, so switching between them keeps what it has loaded.
   */
  setScene(scene: SceneKey) {
    if (scene === this.scene) {
      if (scene === 'region') this.regionMap?.focusHome();
      else if (scene === 'world') this.worldMap?.showWorld();
      return;
    }
    if(scene!=='city')this.options.placementSystem.cancel(true);
    const previous = this.scene;
    this.scene = scene;
    this.quickMenu.close(false);
    this.clearBuilding();
    // A panel opened in one place doesn't follow the player to another.
    if (this.activePanel) this.hidePanel(this.activePanel);

    // Separate scene instances prevent zooming or panning from changing context.
    this.closeWorldMap();
    if (scene === 'region') {
      this.regionMap = new RegionScreen({ onCity: () => this.setScene('city'), onWorld: () => this.setScene('world'), sharedChrome: true });
      this.root.appendChild(this.regionMap.element);
      this.regionMap.element.classList.add('uses-shared-chrome');
      this.minimapHost.replaceChildren(this.regionMap.chrome.minimap);
      this.contextTools.replaceChildren(this.regionMap.chrome.tools);
    } else if (scene === 'world') {
      this.worldMap = new WorldMapScreen(() => this.setScene('city'), {
        sharedChrome: true, focus: 'world', onEnterCity: () => this.setScene('city'),
        onOpenRegion: () => this.setScene('region'),
        onManage: panel => { this.setScene('city'); this.openPanel(panel); },
      });
      this.root.appendChild(this.worldMap.element);
      this.worldMap.element.classList.add('uses-shared-chrome');
      this.minimapHost.replaceChildren(this.worldMap.chrome.minimap);
      this.contextTools.replaceChildren(this.worldMap.chrome.tools);
    }

    if (scene === 'hall') {
      this.hall = new HallScreen((panel) => {
        if (panel === 'world') { this.setScene('world'); this.worldMap?.openWarRoom(); }
        else this.togglePanel(panel);
      }, {
        onCity: () => this.setScene('city'),
        onRegion: () => this.setScene('region'),
        onWorld: (point) => { this.setScene('world'); if (point) this.worldMap?.navigateTo(point); },
      });
      // First in the HUD, so the bars and panels draw over it.
      this.root.insertBefore(this.hall.element, this.root.firstChild);
      this.hall.focus();
    } else if (previous === 'hall') {
      this.hall?.destroy();
      this.hall = null;
    }

    if (scene === 'city' || scene === 'hall') this.mountCityChrome();
    this.root.dataset.scene = scene;
    this.switcher.setActive(scene);
    this.syncButtons();
  }

  private closeWorldMap() {
    this.contextTools.replaceChildren();
    this.regionMap?.destroy();
    this.regionMap = null;
    this.worldMap?.destroy();
    this.worldMap = null;
  }

  setCityMinimap(element: HTMLElement) {
    this.cityMinimap = element;
    element.addEventListener('click', () => { if (this.scene === 'hall') this.setScene('city'); }, true);
    if (this.scene === 'city' || this.scene === 'hall') this.mountCityChrome();
  }

  private mountCityChrome() {
    if (this.cityMinimap) this.minimapHost.replaceChildren(this.cityMinimap);
    this.contextTools.replaceChildren(el('span', { className: 'shared-scene-hint', text: this.scene === 'hall' ? t('Đại sảnh · điều hành vương quốc') : t('Thành · xây dựng và phát triển') }));
  }

  private togglePanel(key: PanelKey) {
    if (this.activePanel === key) this.hidePanel(key);
    else this.openPanel(key);
  }

  /** Everything a clicked building offers, at once: its upgrade on a card, its panel beside it. */
  selectBuilding(buildingId: string, buildingCode: string) {
    this.quickMenu.close();
    this.clearBuilding();
    const panel = BUILDING_PANELS[buildingCode];
    if (panel) {
      this.panels[panel].focusBuilding?.(buildingCode);
      this.openPanel(panel);
      this.buildingPanel = panel;
    } else if (this.activePanel) {
      this.hidePanel(this.activePanel);
    }
    this.buildingCard.show(buildingId);
    this.root.classList.add('has-building-card');
    if (panel === 'army') {
      (this.panels.army as ArmyPanel).setBuildingContext(this.buildingCard.element);
      this.root.classList.add('has-army-building');
    }
  }

  private clearBuilding() {
    this.buildingCard.hide();
    this.root.appendChild(this.buildingCard.element);
    (this.panels.army as ArmyPanel).setBuildingContext(null);
    this.root.classList.remove('has-army-building');
    this.root.classList.remove('has-building-card');
    const panel = this.buildingPanel;
    this.buildingPanel = null;
    if (panel && this.activePanel === panel) this.hidePanel(panel);
  }

  private openPanel(key: PanelKey) {
    const active = document.activeElement;
    if (active instanceof HTMLElement) this.panelOpeners.set(key, active.closest('.quick-menu') ? this.menuButton : active);
    // Opening something else moves on from the building, unless it's the building's own panel.
    if (this.buildingPanel !== key) this.clearBuilding();
    if (this.activePanel && this.activePanel !== key) this.panels[this.activePanel].hide();
    this.activePanel = key;
    this.panels[key].show();
    this.syncButtons();
  }

  private hidePanel(key: PanelKey) {
    this.panels[key].hide();
    if (this.activePanel === key) this.activePanel = null;
    if (this.buildingPanel === key) this.clearBuilding();
    this.syncButtons();
    const opener = this.panelOpeners.get(key);
    if (opener?.isConnected && opener.getClientRects().length) opener.focus();
  }

  /** Lights the button for what's open; panels without a button of their own light the quick menu's. */
  private syncButtons() {
    this.hall?.setActive(this.activePanel);
    this.panelButtons.forEach((button, key) => {
      button.classList.toggle('active', this.activePanel === key);
      button.setAttribute('aria-pressed', String(this.activePanel === key));
    });
    const fromMenu = this.activePanel !== null && this.activePanel !== 'age' && !this.panelButtons.has(this.activePanel);
    this.menuButton.classList.toggle('active', fromMenu || this.quickMenu.element.classList.contains('visible'));
    this.menuButton.setAttribute('aria-expanded', String(this.quickMenu.element.classList.contains('visible')));
  }

  private startPlacement(buildingCode: string, instant: boolean) {
    // Building happens on the city itself.
    this.setScene('city');
    this.clearBuilding();
    this.hidePanel('build');
    this.placementText.textContent = instant ? t('Bấm hoặc kéo trên đất để xây. Bấm Xong khi vừa ý.') : t('Chọn vị trí trên bản đồ để đặt công trình');
    this.placementCancel.textContent = instant ? t('Xong') : t('Hủy');
    this.placementBanner.classList.add('visible');
    this.placementGuide=this.placementText.textContent??'';
    this.options.placementSystem.start(buildingCode, () => {
      void this.refreshResources();
      if (instant) return;
      this.placementBanner.classList.remove('visible');
      this.options.onReloadCity();
    }, instant);
  }

  private cancelPlacement() {
    this.options.placementSystem.cancel();
  }

  /** Shows unseen battle reports one at a time; a march can end while nobody is looking. */
  private async showBattleReports() {
    if (this.reporting) return;
    this.reporting = true;
    try {
      const { marches, defenses } = await marchApi.overview();
      const next = [...defenses, ...marches].find((entry) => entry.report);
      if (!next?.report) {
        this.reporting = false;
        return;
      }
      await marchApi.markSeen(next.id);
      const modal = new BattleResultModal(next.report, () => {
        this.reporting = false;
        void this.refreshResources();
        void this.showBattleReports();
      });
      this.root.appendChild(modal.element);
    } catch {
      this.reporting = false;
    }
  }

  private async loadPlayerInfo() {
    try {
      this.renderPlayerChip(await playerApi.getOverview());
    } catch {
      // Silent fail — HUD can still function without profile chip.
    }
  }

  /** The lord's corner: portrait, level, name, rank and how far to the next level. Opens the profile. */
  private renderPlayerChip(data: Awaited<ReturnType<typeof playerApi.getOverview>>) {
    this.playerChip.innerHTML = '';
    const portrait = el('span', { className: 'lord-portrait' });
    portrait.appendChild(artFrame(personArt('hero', data.name, true), { size: 'small', portrait: true, rarity: 'gold' }));
    portrait.appendChild(el('span', { className: 'level-badge', text: String(data.level) }));
    this.playerChip.appendChild(portrait);
    const text = el('span', { className: 'lord-text' });
    const name = el('span', { className: 'lord-name' });
    name.appendChild(el('span', { className: 'civ-name', text: data.name }));
    text.appendChild(name);
    text.appendChild(el('span', { className: 'lord-meta', text: t('{0} · Hạng #{1}', data.title.name, formatNumber(data.rank.position)) }));
    const bar = el('span', { className: 'lord-exp', attrs: { title: t('{0}/{1} kinh nghiệm', formatNumber(data.exp), formatNumber(data.expRequired)) } });
    const fill = el('span');
    fill.style.width = `${Math.min(100, (data.exp / Math.max(1, data.expRequired)) * 100)}%`;
    bar.appendChild(fill);
    text.appendChild(bar);
    this.playerChip.appendChild(text);
    this.renderRealmChip(data);
  }

  /** Population and loyalty, which every build and training order now depends on. */
  private renderRealmChip(data: Awaited<ReturnType<typeof playerApi.getOverview>>) {
    this.realmChip.innerHTML = '';
    const people = el('span', { className: 'realm-part', attrs: { title: t('Dân số đang dùng / sức chứa') } });
    people.appendChild(el('span', { className: 'realm-icon', text: t('Dân') }));
    people.appendChild(el('span', { text: `${formatNumber(data.population.used)}/${formatNumber(data.population.cap)}` }));
    people.classList.toggle('warn', data.population.used >= data.population.cap * 0.9);
    const loyalty = el('span', { className: 'realm-part', attrs: { title: t('Độ trung thành: sản lượng {0}%', Math.round(data.loyalty.production * 100)) } });
    loyalty.appendChild(el('span', { className: 'realm-icon', text: t('Lòng dân') }));
    loyalty.appendChild(el('span', { text: String(Math.floor(data.loyalty.value)) }));
    loyalty.classList.toggle('warn', data.loyalty.value < data.loyalty.fullAt);
    loyalty.classList.toggle('bad', data.loyalty.value < (data.loyalty.fullAt + data.loyalty.zeroAt) / 2);
    this.realmChip.append(people, loyalty);
  }

  private async refreshResources() {
    try {
      const { resources } = await resourceApi.getAll();
      this.renderResourceBar(resources);
      // Also recheck construction queue completion side-effect handled by backend lazily;
      // trigger a city reload so building states stay in sync with resource ticks.
    } catch (error) {
      if (!(error instanceof ApiRequestError)) {
        console.error(error);
      }
    }
  }

  private renderResourceBar(resources: ResourceEntry[]) {
    this.resourceBar.innerHTML = '';
    for (const res of resources) {
      const code = res.resourceCode as ResourceCode;
      const chip = el('div', { className: 'resource-chip' });
      const medallion = el('span', { className: 'icon-medallion' });
      medallion.appendChild(el('span', { className: 'icon', html: iconMarkup(RESOURCE_ICONS[code] ?? 'resource-gold') }));
      const amountGroup = el('div', { className: 'amount-group' });
      const amount = el('span', { className: 'amount', attrs: { title: formatNumber(res.amount) } });
      amount.append(el('span', { className: 'amount-full', text: formatNumber(res.amount) }), el('span', { className: 'amount-compact', text: formatCompactNumber(res.amount) }));
      const rate = el('span', { className: 'rate', text: `+${formatNumber(res.productionPerHour)}/h` });
      amountGroup.appendChild(amount);
      amountGroup.appendChild(rate);
      chip.appendChild(medallion);
      chip.appendChild(amountGroup);
      chip.title = RESOURCE_LABELS[code] ?? res.resourceCode;
      this.resourceBar.appendChild(chip);
    }
  }

  private startResourcePolling() {
    this.resourcePollHandle = window.setInterval(() => {
      void this.refreshResources();
    }, 15000);
  }

  destroy() {
    this.unsubscribePlacement();this.unsubscribeSaving();this.unsubscribePreview();
    document.removeEventListener('keydown', this.onKey);
    this.unsubscribeProgress();
    this.unsubscribeFocus();
    this.unsubscribeBackground();
    this.buildingCard.destroy();
    this.quickMenu.destroy();
    this.closeWorldMap();
    this.tracker.destroy();
    if (this.resourcePollHandle !== null) {
      window.clearInterval(this.resourcePollHandle);
    }
    this.root.remove();
  }
}
