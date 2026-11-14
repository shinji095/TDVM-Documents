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
import { SceneSwitcher, type SceneKey } from '../components/scene-switcher';
import { AgePanel } from '../panels/AgePanel';
import { ProgressTracker, type TrackerTarget } from '../components/ProgressTracker';
import { MinistryBar, type MinistryTarget } from '../components/ministry-bar';
import { KingdomRail, type RailDestination } from '../components/kingdom-rail';
import { ProfilePanel } from '../panels/ProfilePanel';
import { artFrame, personArt } from '../art';
import { BuildingCard } from '../components/BuildingCard';
import { BattleResultModal } from '../modals/BattleResultModal';
import { eventBus } from '../../app/event-bus';
import { showToast } from '../components/Toast';
import { marchApi, type IncomingMarch, type March } from '../../services/api/march-api';
import { battleApi, type FieldBattle } from '../../services/api/battle-api';
import { BattleChoiceModal } from '../modals/BattleChoiceModal';
import { BattlefieldScreen } from './BattlefieldScreen';
import { LiveWarModal } from '../modals/LiveWarModal';
import { liveApi, liveSocketUrl, type LiveWar } from '../../services/api/live-api';
import { LiveSession } from '../../game/battle/live-session';
import { tokenStorage } from '../../services/token-storage';
import type { ResourceEntry } from '../../types/api.types';
import type { PlacementSystem } from '../../game/systems/PlacementSystem';
import { t } from '../../i18n';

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
  private ministries: MinistryBar;
  private rail: KingdomRail;
  private itemsButton: HTMLButtonElement;
  private readonly cardObserver = new ResizeObserver(() => this.root.style.setProperty('--building-card-height', `${this.buildingCard.element.offsetHeight}px`));
  private unsubscribeBackground: () => void;
  private unsubscribeWatch: () => void;
  private buildingCard: BuildingCard;
  /** The panel that came with the selected building, which goes when the building is put away. */
  private buildingPanel: PanelKey | null = null;
  private unsubscribeProgress: () => void;
  private unsubscribeFocus: () => void;
  private reporting = false;
  /** Arrived marches whose battle this player has already passed on, so they aren't asked twice. */
  private passedBattles = new Set<string>();
  private activePanel: PanelKey | null = null;
  private resourcePollHandle: number | null = null;
  private options: CityHudOptions;
  private tracker: ProgressTracker;
  private ageChip: HTMLButtonElement;
  private worldMap: WorldMapScreen | null = null;
  private regionMap: RegionScreen | null = null;
  /** City, Region or World: which of the three places the player is in. */
  private scene: SceneKey = 'city';
  private switcher: SceneSwitcher;
  private bottomBar: HTMLElement;
  private minimapHost = el('div', { className: 'shared-minimap-host' });
  private contextTools = el('div', { className: 'shared-context-tools' });
  private cityMinimap: HTMLElement | null = null;
  private panelOpeners = new Map<PanelKey, HTMLElement>();
  private readonly onKey = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('.modal-overlay.visible')) return;
    if (this.activePanel) { event.preventDefault(); this.hidePanel(this.activePanel); }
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
    this.itemsButton = el('button', { className: 'top-icon-btn', html: `<span class="icon">${iconMarkup('action-items')}</span>`, attrs: { type: 'button', title: t('Túi đồ'), 'aria-label': t('Túi đồ'), 'aria-pressed': 'false' } }) as HTMLButtonElement;
    this.itemsButton.addEventListener('click', () => this.togglePanel('items'));
    const topRight = el('div', { className: 'hud-top-right' });
    topRight.appendChild(this.realmChip);
    topRight.appendChild(this.ageChip);
    topRight.appendChild(this.itemsButton);
    topRight.appendChild(this.playerChip);
    topBar.appendChild(topRight);

    this.placementBanner = el('div', { className: 'placement-banner', attrs:{role:'status','aria-live':'polite'} });
    const cancelBtn = el('button', { className: 'small-btn', text: t('Hủy') });
    cancelBtn.addEventListener('click', () => this.cancelPlacement());
    this.placementText = el('span', { text: '' });
    this.placementCancel = cancelBtn;
    this.placementBanner.appendChild(this.placementText);
    this.placementBanner.appendChild(cancelBtn);

    // One way in for each feature: the four ministries here, the quests on the rail and the
    // bag and the lord's page up top. A building is only a shortcut to its ministry's tab.
    const bottomBar = el('nav', { className: 'hud-bottom', attrs: { 'aria-label': t('Quản lý thành phố') } });
    this.ministries = new MinistryBar((target) => this.openMinistry(target), () => { if (this.activePanel) this.hidePanel(this.activePanel); });
    this.switcher = new SceneSwitcher((scene) => this.setScene(scene));
    const sceneHost = el('div', { className: 'shared-scene-host' }); sceneHost.append(this.switcher.element);
    bottomBar.append(this.minimapHost, sceneHost, this.ministries.element, this.contextTools);
    this.bottomBar = bottomBar;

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
      onRewardClaimed: () => { void this.refreshResources(); void this.rail.refresh(); },
    });

    const itemPanel = new ItemPanel({
      onClose: () => this.hidePanel('items'),
      onUsed: () => void this.refreshResources(),
    });
    const heroPanel = new HeroPanel({
      onClose: () => this.hidePanel('heroes'),
      onChanged: () => { void this.refreshResources(); void this.loadPlayerInfo(); },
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
      onLogout: () => eventBus.emit('navigate', { screen: 'LOGOUT' }),
    });
    const researchPanel = new ResearchPanel({ onClose: () => this.hidePanel('research') });
    const agePanel = new AgePanel({ onClose: () => this.hidePanel('age') });
    this.tracker = new ProgressTracker((glory, ageName) => {
      this.ageChip.textContent = t('{0} · {1} vinh quang', ageName, formatNumber(glory));
    }, (target) => this.followTracker(target));
    this.rail = new KingdomRail({
      tracker: this.tracker.element,
      onOpen: (panel) => this.openPanel(panel),
      onLocate: (destination) => this.locate(destination),
      onBadges: (badges) => this.ministries.setBadges(badges),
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
    this.root.appendChild(this.rail.element);
    this.root.appendChild(this.tracker.alert);
    this.root.appendChild(this.ministries.tabs);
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
      }
      // Also when something only started: an army may have arrived and be waiting for its commander.
      void this.showBattleReports();
    });
    this.unsubscribeFocus = eventBus.on('map:focus-camp', ({ campId }) => {
      if (this.activePanel) this.hidePanel(this.activePanel);
      this.setScene('world');
      this.worldMap?.focusCamp(campId);
    });

    this.unsubscribeBackground = eventBus.on('city:background-clicked', () => this.clearBuilding());
    this.unsubscribeWatch = eventBus.on('live:watch', ({ warId }) => void this.watchWar(warId));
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
        onManage: (panel, itemId) => {
          if (itemId && (panel === 'heroes' || panel === 'trade' || panel === 'religion')) (this.panels[panel] as unknown as { select(id: string): void }).select(itemId);
          this.openPanel(panel);
        },
      });
      this.root.appendChild(this.worldMap.element);
      this.worldMap.element.classList.add('uses-shared-chrome');
      this.minimapHost.replaceChildren(this.worldMap.chrome.minimap);
      this.contextTools.replaceChildren(this.worldMap.chrome.tools);
      const { people } = this.worldMap.chrome;
      people.open = true;
      this.rail.setRoster(people);
    }

    if (scene === 'city') this.mountCityChrome();
    this.root.dataset.scene = scene;
    this.switcher.setActive(scene);
    this.syncButtons();
  }

  private closeWorldMap() {
    this.contextTools.replaceChildren();
    this.rail.setRoster(null);
    this.regionMap?.destroy();
    this.regionMap = null;
    this.worldMap?.destroy();
    this.worldMap = null;
  }

  setCityMinimap(element: HTMLElement) {
    this.cityMinimap = element;
    if (this.scene === 'city') this.mountCityChrome();
  }

  private mountCityChrome() {
    if (this.cityMinimap) this.minimapHost.replaceChildren(this.cityMinimap);
    this.contextTools.replaceChildren();
  }

  private openMinistry(target: MinistryTarget) {
    if (target === 'world-map') {
      if (this.activePanel) this.hidePanel(this.activePanel);
      this.setScene('world');
      this.worldMap?.showAtlas();
    }
    else if (target === 'find-target') {
      if (this.activePanel) this.hidePanel(this.activePanel);
      this.setScene('world');
      this.worldMap?.openFinder();
    } else this.openPanel(target);
  }

  /** The War Room is laid over the world map, so it is the one tab that changes place. */
  private openWarRoom() {
    if (this.activePanel) this.hidePanel(this.activePanel);
    if (this.scene !== 'world') this.setScene('world');
    this.worldMap?.openWarRoom();
  }

  private followTracker(target: TrackerTarget) {
    if (target === 'city') this.setScene('city');
    else if (target === 'march' || target === 'incoming') {
      if (this.activePanel) this.hidePanel(this.activePanel);
      if (this.scene !== 'world') this.setScene('world');
      if (target === 'incoming') this.worldMap?.focusHome();
    } else this.openPanel(target);
  }

  private locate(destination: RailDestination) {
    if (destination.kind !== 'world') { this.setScene(destination.kind); return; }
    if (this.scene !== 'world') this.setScene('world');
    this.worldMap?.navigateTo(destination.point);
  }

  private togglePanel(key: PanelKey) {
    if (this.activePanel === key) this.hidePanel(key);
    else this.openPanel(key);
  }

  /** Everything a clicked building offers, at once: its upgrade on a card, its panel beside it. */
  selectBuilding(buildingId: string, buildingCode: string) {
    this.clearBuilding();
    const panel = BUILDING_PANELS[buildingCode];
    if (panel) {
      this.panels[panel].focusBuilding?.(buildingCode);
      this.openPanel(panel);
      this.buildingPanel = panel;
    } else if (this.activePanel) {
      this.hidePanel(this.activePanel);
    }
    // Tavern, Trade Post and Holy Place are hiring windows: no ministry tabs above, a slim building card below.
    this.root.classList.toggle('has-hiring', ['TAVERN', 'TRADE_POST', 'HOLY_PLACE'].includes(buildingCode));
    this.buildingCard.show(buildingId);
    this.root.classList.add('has-building-card');
    this.cardObserver.observe(this.buildingCard.element);
    if (panel === 'army') {
      (this.panels.army as ArmyPanel).setBuildingContext(this.buildingCard.element);
      this.root.classList.add('has-army-building');
    }
  }

  private clearBuilding() {
    this.cardObserver.disconnect();
    this.buildingCard.hide();
    this.root.appendChild(this.buildingCard.element);
    (this.panels.army as ArmyPanel).setBuildingContext(null);
    this.root.classList.remove('has-army-building');
    this.root.classList.remove('has-building-card');
    this.root.classList.remove('has-hiring');
    const panel = this.buildingPanel;
    this.buildingPanel = null;
    if (panel && this.activePanel === panel) this.hidePanel(panel);
  }

  private openPanel(key: PanelKey) {
    const active = document.activeElement;
    if (active instanceof HTMLElement) this.panelOpeners.set(key, active);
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

  /** Lights what's open and shows the tabs when it belongs to a ministry. */
  private syncButtons() {
    this.root.classList.toggle('has-ministry', this.ministries.setActive(this.activePanel));
    this.ministries.markWorldScene(this.scene === 'world' && this.activePanel === null);
    this.root.classList.toggle('no-ministry-tabs', this.root.classList.contains('has-ministry') && !this.ministries.showsTabs);
    this.itemsButton.classList.toggle('active', this.activePanel === 'items');
    this.itemsButton.setAttribute('aria-pressed', String(this.activePanel === 'items'));
  }

  private startPlacement(buildingCode: string, instant: boolean) {
    // Building happens on the city itself.
    this.setScene('city');
    this.clearBuilding();
    this.hidePanel('build');
    this.placementText.textContent = instant ? t('Bấm hoặc kéo trên đất để xây, kéo chuột phải để di chuyển bản đồ. Bấm Xong khi vừa ý.') : t('Chọn vị trí trên bản đồ để đặt công trình');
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
      const { marches, defenses, incoming } = await marchApi.overview();
      // An army that has just arrived comes first: its player has seconds to take command.
      const waiting = marches.find((march) => march.status === 'ENGAGED' && !this.passedBattles.has(march.id));
      if (waiting && await this.offerBattle(waiting)) return;
      // A raid at the gates: the city may command its own defence while the raid waits.
      const raid = incoming.find((march) => march.choiceUntil && !this.passedBattles.has(march.id));
      if (raid && this.offerDefence(raid)) return;
      // Then a battle being fought live that one of the player's armies is in; watching is never pushed on anyone.
      const live = (await liveApi.list().catch(() => [] as LiveWar[])).find((war) => war.side !== 'WATCH' && !this.passedBattles.has(war.battleId));
      if (live) {
        this.offerLiveWar(live);
        return;
      }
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

  /** True if the player is now choosing or fighting; `reporting` stays set until that is over. */
  private async offerBattle(march: March): Promise<boolean> {
    const { battle, choiceUntil, live } = await battleApi.get(march.id);
    // A battle already open is one the player was fighting before a reload.
    if (battle?.status === 'OPEN') {
      this.enterBattle(march, battle);
      return true;
    }
    if (live) {
      this.passedBattles.add(march.id);
      this.passedBattles.add(live.battleId);
      void this.enterLiveWar(live);
      return true;
    }
    if (!choiceUntil || Date.parse(choiceUntil) <= Date.now()) return false;
    const modal = new BattleChoiceModal(march.campName, Date.parse(choiceUntil), async (choice) => {
      this.passedBattles.add(march.id);
      try {
        if (choice === 'command') {
          const opened = await battleApi.open(march.id);
          // A raid is fought live, the city raided free to command its side too.
          if ('live' in opened) {
            this.passedBattles.add(opened.live.battleId);
            void this.enterLiveWar(opened.live);
          } else this.enterBattle(march, opened);
          return;
        }
        if (choice === 'auto') await battleApi.auto(march.id);
      } catch (error) {
        showToast(error instanceof Error ? error.message : t('Không vào được trận đánh'), 'error');
      }
      this.afterBattle();
    });
    this.root.appendChild(modal.element);
    return true;
  }

  private enterBattle(march: March, battle: FieldBattle) {
    this.passedBattles.add(march.id);
    const civilization = document.body.dataset.civ?.toLowerCase();
    const ownArt = civilization === 'egypt' || civilization === 'persia' || civilization === 'zhongguo' ? civilization : 'roman';
    const screen = new BattlefieldScreen({
      enemyName: march.campName,
      battle,
      artCivilizations: march.kind === 'NPC' ? [ownArt, 'roman'] : undefined,
      transport: {
        checkpoint: (commands, uptoTick, handOver) => battleApi.checkpoint(march.id, commands, uptoTick, handOver),
        reload: async () => {
          const current = (await battleApi.get(march.id)).battle;
          if (!current) throw new Error('Battle not found');
          return current;
        },
      },
      onEnd: () => {
        screen.destroy();
        this.afterBattle();
      },
    });
    this.root.appendChild(screen.element);
  }

  /** True if the player is now choosing: command the city's defence against a raid at its gates, or leave it to the computer. */
  private offerDefence(raid: IncomingMarch): boolean {
    if (!raid.choiceUntil || Date.parse(raid.choiceUntil) <= Date.now()) return false;
    const modal = new BattleChoiceModal(raid.attackerCity ?? t('Kẻ địch'), Date.parse(raid.choiceUntil), async (choice) => {
      this.passedBattles.add(raid.id);
      if (choice === 'command') {
        try {
          const live = await marchApi.defend(raid.id);
          this.passedBattles.add(live.battleId);
          void this.enterLiveWar(live);
          return;
        } catch (error) {
          showToast(error instanceof Error ? error.message : t('Không vào được trận đánh'), 'error');
        }
      }
      this.afterBattle();
    }, true);
    this.root.appendChild(modal.element);
    return true;
  }

  /** From the world map: the war's field, to command an army there or only to watch. */
  private async watchWar(warId: string) {
    if (this.reporting) return;
    const war = (await liveApi.list().catch(() => [] as LiveWar[])).find((entry) => entry.warId === warId);
    if (!war) {
      showToast(t('Trận đánh chưa bắt đầu hoặc đã kết thúc'), 'info');
      return;
    }
    this.reporting = true;
    this.passedBattles.add(war.battleId);
    void this.enterLiveWar(war);
  }

  private offerLiveWar(war: LiveWar) {
    const modal = new LiveWarModal(war, (choice) => {
      this.passedBattles.add(war.battleId);
      if (choice === 'enter') void this.enterLiveWar(war);
      else this.afterBattle();
    });
    this.root.appendChild(modal.element);
  }

  /** Onto a field shared with other players: connect, wait for the server's picture, then show it. */
  private async enterLiveWar(war: LiveWar) {
    const session = new LiveSession(() => liveSocketUrl(tokenStorage.getAccessToken() ?? ''), war.battleId);
    try {
      await session.whenReady();
    } catch (error) {
      session.close();
      showToast(error instanceof Error && error.message !== 'unauthorized' ? error.message : t('Không vào được chiến trường'), 'error');
      this.afterBattle();
      return;
    }
    const screen = new BattlefieldScreen({
      enemyName: war.side === 'ATTACK' || war.kind === 'RAID' ? war.placeName : war.side === 'WATCH' ? war.placeName : t('Quân tấn công'),
      live: session,
      terrain: war.kind === 'SIEGE' ? 'siege' : undefined,
      onEnd: () => {
        session.close();
        screen.destroy();
        this.afterBattle();
      },
    });
    this.root.appendChild(screen.element);
  }

  /** Back to the ordinary flow: the tracker learns the march has moved on, and its report is shown. */
  private afterBattle() {
    this.reporting = false;
    eventBus.emit('progress:refresh', undefined);
    void this.refreshResources();
    void this.showBattleReports();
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
    portrait.appendChild(artFrame(personArt('hero', data.name, data.mainHeroGender, true), { size: 'small', portrait: true, rarity: 'gold' }));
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
      // A war goes live on the server's clock, not on anything the player did.
      void this.showBattleReports();
    }, 15000);
  }

  destroy() {
    this.unsubscribePlacement();this.unsubscribeSaving();this.unsubscribePreview();
    document.removeEventListener('keydown', this.onKey);
    this.unsubscribeProgress();
    this.unsubscribeFocus();
    this.unsubscribeBackground();
    this.unsubscribeWatch();
    this.buildingCard.destroy();
    this.cardObserver.disconnect();
    this.rail.destroy();
    this.closeWorldMap();
    this.tracker.destroy();
    if (this.resourcePollHandle !== null) {
      window.clearInterval(this.resourcePollHandle);
    }
    this.root.remove();
  }
}
