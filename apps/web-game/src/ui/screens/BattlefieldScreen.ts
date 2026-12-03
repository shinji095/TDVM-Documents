import { battleAssetUrl } from '../../game/battle/battle-asset-url';
import { ATTACKER, type Side, aimPoint, canCast, czBuildingFootprint, effectiveStat, fullPool, rallyCount, headCount, isActive, isBarrier, isCzSiegeTerrain, profileOf, barrierAt, skillTargets, stepToward, terrainBlocked, type BattleEvent, type BattleResult, type Squad } from '@tdvm/battle-engine';
import { BattleSession, type BattleDriver, type BattleTransport, type Checkpoint } from '../../game/battle/battle-session';
import { BattleArt, BATTLE_HERO_IDENTITIES, battleCivilization, battleSquadCivilization, battleTroopRank, isImperialTroop, monsterBattlePortrait, type BattleArtCivilization } from '../../game/battle/battle-art';
import { orderTrail, type OrderTrail, type FieldPoint } from '../../game/battle/battle-orders';
import { FieldSound } from '../../game/battle/field-sound';
import { smoothStep } from '../../game/battle/battle-motion';
import { BattleGround } from '../../game/battle/battle-ground';
import { drawTerrainFeatures, shadeKamixinStairs, loadBattleTerrain, type BattleTerrain } from '../../game/battle/battle-terrain';
import { BattleSkillEffects, skillEffectKind, skillEffectStyle } from '../../game/battle/battle-skill-effects';
import { SiegeArt } from '../../game/battle/siege-art';
import { drawBattleMinimap } from '../../game/battle/battle-minimap';
import type { LiveSession } from '../../game/battle/live-session';
import type { InitiateBattleResponse } from '../../types/api.types';
import { UNIT_LABELS, UNIT_TIER_NAMES } from '../../types/game.types';
import { el, formatDuration, formatNumber } from '../dom';
import { t } from '../../i18n';
import { skillArt } from '../../game/art/asset-urls';

export interface BattlefieldOptions {
  /** Who the army is fighting, for the heading. */
  enemyName: string;
  /** A battle fought alone, checkpointed against the API. */
  battle?: Checkpoint & { deadlineAt: string };
  transport?: BattleTransport;
  /** A war shared with other players, already connected and showing its first picture. */
  live?: LiveSession;
  /** Visual identities for the attacker and defender. */
  artCivilizations?: readonly [BattleArtCivilization, BattleArtCivilization];
  terrain?: BattleTerrain;
  scrollable?: boolean;
  drills?: { label: string; soldier: number; route: FieldPoint[] }[];
  reviewTitle?: string;
  onEnd: (result: BattleResult, report: InitiateBattleResponse | null) => void;
}

type Effect = { kind: 'arrow' | 'stone' | 'clash'; fromX: number; fromY: number; toX: number; toY: number; born: number; duration: number; side: number; physical?: boolean };
type Floater = { x: number; y: number; text: string; born: number; side: number; color?: string };
type CameraAnchor = { x: number; y: number; px: number; py: number };
type SkillButton = { heroId: number; index: number; button: HTMLButtonElement; cooldown: HTMLElement };

const OWN = { fill: '#2f6d8a', edge: '#9fd6ee', text: '#eaf7ff' };
const ENEMY = { fill: '#8a3a2f', edge: '#f0a493', text: '#ffeeea' };
/** Friends commanded by someone else: on our side, not ours to order. */
const ALLY = { fill: '#2f6b4e', edge: '#9fdcbc', text: '#eafff3' };
const FLOATER_MS = 900;
/** Keys for the skills of every hero on the field, in order. R is retreat, so it is skipped. */
const SKILL_KEYS = ['q', 'w', 'e', 't', 'y', 'u', 'i', 'o', 'p'];
const TROOP_LABELS: Record<string, string> = { FOOT: 'Bộ binh', PIKE: 'Giáo binh', ARCHER: 'Cung thủ', CAVALRY: 'Kỵ binh', SIEGE: 'Công thành', MONSTER: 'Quái vật', HERO: 'Anh hùng', TOWER: 'Tháp canh', CENTER: 'Trung tâm thành', WALL: 'Tường thành', GATE: 'Cổng thành' };

/**
 * The battle, drawn and commanded. Select squads by clicking or dragging a box, then click ground
 * to move or an enemy to attack; every squad and order is also a button, for keys and touch.
 * The session owns the simulation and the server link; this only draws it and turns input into orders.
 */
export class BattlefieldScreen {
  readonly element = el('div', { className: 'battlefield-overlay', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': t('Chiến trường') } });
  private session: BattleDriver;
  private readonly battleArt: BattleArt;
  private readonly artCivilizations: readonly [BattleArtCivilization, BattleArtCivilization];
  private readonly terrain: ReturnType<typeof loadBattleTerrain> | null;
  private readonly bossField: boolean;
  private readonly czSiege: boolean;
  private readonly czHighlands: boolean;
  private readonly compactHud: boolean;
  private fieldSound?: FieldSound;
  private drill?: { soldier: number; route: FieldPoint[]; index: number };
  private contactAlert?: { x: number; y: number; tick: number };
  private readonly contacts = new Map<number, number>();
  private readonly engagement = el('span');
  private showBodies = false;
  private readonly bossId?: number;
  private readonly bossHealth = el('span', { className: 'battlefield-boss-health' });
  private bossTarget?: HTMLButtonElement;
  private readonly siegeTargets = new Map<number, HTMLButtonElement>();
  private readonly siegeArt: SiegeArt | null;
  private advanceButton!: HTMLButtonElement;
  private advancing = false;
  private orderMarker?: { x: number; y: number; born: number; attack: boolean };
  private orderTrailTick = -1;
  private trails: OrderTrail[] = [];
  private battleView?: { x: number; y: number; zoom: number };
  private overviewButton?: HTMLButtonElement;
  private readonly siegeHealth = new Map<number, HTMLProgressElement>();
  private readonly siegeSummary = el('span', { className: 'battlefield-siege-summary' });
  /** Which side of the field is the player's: the attacker's unless they came to defend. */
  private mySide: Side = ATTACKER;
  private canvas = el('canvas', { className: 'battlefield-canvas', attrs: { 'aria-label': t('Chiến trường: quân ta bên trái, quân địch bên phải'), role: 'img' } });
  private context = this.canvas.getContext('2d')!;
  private stage = el('div', { className: 'battlefield-stage' });
  private readonly topBar = el('header', { className: 'battlefield-top' });
  private readonly dock = el('footer', { className: 'battlefield-bottom' });
  private readonly minimap = el('canvas', { className: 'battlefield-minimap', attrs: {
    width: '288', height: '172', role: 'img', 'aria-label': t('Bản đồ nhỏ chiến trường'),
    title: t('Chọn quân rồi bấm bản đồ nhỏ để di chuyển'),
  } });
  private readonly journal = el('ol', { className: 'battlefield-journal', attrs: { 'aria-label': t('Nhật ký chiến trận') } });
  private readonly selectionPortrait = el('div', { className: 'battlefield-selection-portrait' });
  private selectionPortraitSquad?: number;
  private readonly selectionName = el('strong');
  private readonly selectionCount = el('span', { className: 'battlefield-selection-health' });
  private readonly selectionMana = el('span', { className: 'battlefield-selection-mana' });
  private readonly selectionStats = el('div', { className: 'battlefield-selection-stats' });
  private timer = el('span', { className: 'battlefield-timer' });
  private status = el('p', { className: 'battlefield-status', attrs: { role: 'status', 'aria-live': 'polite' } });
  private ownBar = el('span', { className: 'battlefield-force-fill own' });
  private enemyBar = el('span', { className: 'battlefield-force-fill enemy' });
  private ownCount = el('span');
  private enemyCount = el('span');
  private ownCards = el('div', { className: 'battlefield-cards', attrs: { role: 'group', 'aria-label': t('Quân của bạn') } });
  private enemyCards = el('div', { className: 'battlefield-cards enemy', attrs: { role: 'group', 'aria-label': t('Quân địch') } });
  private cards = new Map<number, { button: HTMLButtonElement; count: HTMLElement; bar: HTMLElement }>();
  private commandButtons: HTMLButtonElement[] = [];
  private handOverButton!: HTMLButtonElement;
  private handOverArmed = -Infinity;
  private selected = new Set<number>();
  private effects: Effect[] = [];
  private floaters: Floater[] = [];
  private readonly skillEffects = new BattleSkillEffects();
  private skillButtons: SkillButton[] = [];
  private skillBar = el('div', { className: 'battlefield-skills', attrs: { role: 'group', 'aria-label': t('Kỹ năng tướng') } });
  /** A skill picked and waiting for the player to choose where it lands. */
  private aiming: { heroId: number; index: number } | null = null;
  private hover: { x: number; y: number } | null = null;
  private drag: { pressedSquad: Squad | null; startX: number; startY: number; x: number; y: number; moved: boolean } | null = null;
  private pan: { id: number; x: number; y: number; moved: boolean } | null = null;
  private edgePointer: { x: number; y: number } | null = null;
  private lastCameraFrame = 0;
  private frame = 0;
  private reportTimer = 0;
  private destroyed = false;
  private lastHud = 0;
  private view = { scale: 1, offsetX: 0, offsetY: 0, ratio: 1 };
  private camera: { x: number; y: number; zoom: number } | null = null;
  private cameraZoom?: { from: number; to: number; started: number; anchor?: CameraAnchor };
  private cameraMinZoom = .85;
  private visibleField?: { left: number; top: number; width: number; height: number };
  private resizeObserver = new ResizeObserver(() => this.fit());
  private onKey = (event: KeyboardEvent) => this.handleKey(event);
  private previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  constructor(private readonly options: BattlefieldOptions) {
    const hooks = {
      onEvents: (events: BattleEvent[], state: { squads: Squad[] }) => this.absorb(events, state.squads),
      onEnd: (result: BattleResult, report: InitiateBattleResponse | null) => this.finish(result, report),
      onConnection: (ok: boolean) => { this.status.textContent = ok ? '' : t('Mất kết nối, đang thử lại…'); },
    };
    if (options.live) {
      this.session = options.live;
      this.mySide = options.live.mySide;
      options.live.attach({ ...hooks, onJoined: () => this.say(t('Thêm một đạo quân của bạn đã tới chiến trường')) });
    } else {
      this.session = new BattleSession(options.battle!, Date.parse(options.battle!.deadlineAt), options.transport!, hooks);
    }
    const fortified = this.session.state.squads.some(squad => squad.structure) || options.live?.snapshot?.kind === 'SIEGE';
    this.siegeArt = fortified || this.session.state.rules.terrain === 'cz-highlands' ? new SiegeArt(this.session.state.rules) : null;
    const terrain = this.session.state.rules.terrain ?? options.terrain ?? (fortified ? 'siege' : undefined);
    const encounter = this.session.state.rules.terrain;
    this.bossField = encounter === 'boss-river';
    this.czSiege = isCzSiegeTerrain(encounter);
    this.czHighlands = encounter === 'cz-highlands';
    this.compactHud = this.bossField || this.czSiege;
    this.element.classList.toggle('battlefield-boss', this.bossField);
    this.element.classList.toggle('battlefield-cz-siege', this.czSiege);
    this.element.classList.toggle('battlefield-cz-highlands', this.czHighlands);
    this.element.classList.toggle('battlefield-compact', this.compactHud);
    if (this.bossField) {
      this.bossId = this.session.state.squads.reduce<Squad | undefined>((boss, squad) =>
        squad.side !== this.mySide && squad.troopType === 'MONSTER' && (!boss || squad.unitHp > boss.unitHp) ? squad : boss,
      undefined)?.id;
    }
    const ownArt = battleCivilization(document.body.dataset.civ);
    this.artCivilizations = options.artCivilizations ?? (options.live && !options.live.watching
      ? this.mySide === ATTACKER ? [ownArt, 'roman'] : ['roman', ownArt]
      : ['roman', 'roman']);
    this.terrain = terrain || options.artCivilizations ? loadBattleTerrain(terrain ?? 'plains') : null;
    this.battleArt = new BattleArt(this.artCivilizations,
      this.bossField || encounter === 'camp' || encounter === 'hunt' || encounter === 'boss', this.compactHud,
      new BattleGround(this.session.state.rules, this.terrain, this.siegeArt), this.siegeArt?.depth, this.mySide);
    if (options.scrollable || this.compactHud) {
      const { rules, squads } = this.session.state;
      const lead = squads.find(squad => squad.side === this.mySide && !squad.structure);
      const gate = (this.czSiege || encounter === 'terraced-siege') ? squads.find(squad => squad.structure === 'GATE') : undefined;
      const x = lead?.x ?? rules.width / 2;
      const siegeX = rules.width / 2;
      this.camera = {
        x: this.czHighlands ? x + (siegeX - x) * .69 : this.czSiege ? siegeX : this.bossField ? x + rules.width * 0.09 : gate ? x + (gate.x - x) * 0.36 : x,
        y: this.czHighlands ? rules.height * .46 : this.compactHud ? rules.height / 2 : lead?.y ?? rules.height / 2,
        zoom: this.czSiege && !this.czHighlands ? .85 : 1,
      };
    }
    if (this.camera && this.session.state.rules.individualMelee) {
      const lead = this.session.state.squads[0];
      const opposing = this.session.state.squads.find(squad => squad.side !== lead.side);
      this.camera = this.options.drills || !opposing ? { x: lead.x, y: lead.y, zoom: 1.55 }
        : { x: (lead.x + opposing.x) / 2, y: (lead.y + opposing.y) / 2, zoom: 1.55 };
      const rally = this.session.state.rules.rally;
      if (rally) this.camera = { x: (lead.x + rally.x)/2, y: rally.y, zoom: 1.18 };
      this.fieldSound = new FieldSound();
      this.element.addEventListener('pointerdown', () => this.fieldSound?.unlock());
      this.element.addEventListener('keydown', () => this.fieldSound?.unlock());
      if (rally) this.fieldSound.unlock();
      this.element.classList.add('battlefield-melee-review');
    }
    this.build();
    this.resizeObserver.observe(this.stage);
    this.resizeObserver.observe(this.dock);
    document.addEventListener('keydown', this.onKey, true);
    this.frame = requestAnimationFrame((now) => this.loop(now));
    queueMicrotask(() => {
      if (this.destroyed) return;
      const own = this.own();
      const commander = this.czSiege ? own.find(squad => squad.heroId && isActive(squad)) : undefined;
      if (this.session.state.rules.individualMelee) this.select(this.options.drills ? [own[0].id] : own.map(s => s.id));
      else if (commander) this.select([commander.id]);
      this.cards.get(commander?.id ?? own[0]?.id ?? -1)?.button.focus({ preventScroll: true });
    });
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.frame);
    window.clearTimeout(this.reportTimer);
    this.fieldSound?.close();
    this.resizeObserver.disconnect();
    document.removeEventListener('keydown', this.onKey, true);
    this.element.remove();
    if (this.previousFocus?.isConnected) this.previousFocus.focus();
  }

  // ---- layout -----------------------------------------------------------------------------

  private build() {
    const top = this.topBar;
    const force = (label: string, count: HTMLElement, fill: HTMLElement, side: string) => {
      const box = el('div', { className: `battlefield-force ${side}` });
      const head = el('div', { className: 'battlefield-force-head' });
      head.append(el('strong', { text: label }), count);
      const track = el('span', { className: 'battlefield-force-track' });
      track.appendChild(fill);
      box.append(head, track);
      return box;
    };
    const middle = el('div', { className: 'battlefield-clock' });
    middle.append(el('span', { className: 'battlefield-clock-label', text: t('Còn lại') }), this.timer);
    const own = force(t('Quân ta'), this.ownCount, this.ownBar, 'own');
    const boss = this.bossId === undefined ? undefined : this.session.state.squads[this.bossId];
    const enemy = force(boss ? this.nameOf(boss) : this.options.enemyName, this.enemyCount, this.enemyBar, 'enemy');
    if (boss) this.enemyCount.after(this.bossHealth);
    for (const [side, node] of [[this.mySide, own], [1 - this.mySide, enemy]] as const) {
      const representative = this.session.state.squads.find(squad => squad.side === side && squad.heroId)
        ?? (side !== this.mySide ? boss : undefined)
        ?? this.session.state.squads.find(squad => squad.side === side && !squad.structure);
      const src = representative && this.portraitOf(representative);
      if (src) node.prepend(el('img', { className: 'battlefield-force-portrait', attrs: { src, alt: '' } }));
    }
    top.append(own, middle, enemy);
    if (this.compactHud) {
      const balance = el('div', { className: 'battlefield-balance', attrs: { 'aria-hidden': 'true' } });
      balance.append(this.ownBar, this.enemyBar);
      top.append(balance);
    }

    this.stage.appendChild(this.canvas);
    this.canvas.addEventListener('pointerdown', (event) => this.pointerDown(event));
    this.canvas.addEventListener('pointermove', (event) => this.pointerMove(event));
    this.canvas.addEventListener('pointerup', (event) => this.pointerUp(event));
    this.canvas.addEventListener('pointerleave', () => { this.edgePointer = null; });
    this.canvas.addEventListener('lostpointercapture', (event) => {
      if (this.pan && this.pan.id !== event.pointerId) return;
      this.drag = this.pan = null;
      this.canvas.classList.remove('battlefield-canvas-panning');
    });
    this.canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    if (this.camera) this.canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      if (!event.deltaY || this.pan?.moved || this.drag) return;
      const point = this.czHighlands ? this.toField(event) : undefined;
      const { width, height } = this.session.state.rules;
      const anchor = point && point.x >= 0 && point.x <= width && point.y >= 0 && point.y <= height ? point : undefined;
      this.zoomCamera(event.deltaY < 0 ? 0.12 : -0.12, anchor);
    }, { passive: false });

    if (!this.session.state.rules.individualMelee) for (const squad of this.session.state.squads) this.addCard(squad);

    const commands = el('div', { className: 'battlefield-commands', attrs: { role: 'group', 'aria-label': t('Mệnh lệnh') } });
    const command = (label: string, key: string, act: () => void, needsSelection = true) => {
      const button = el('button', { className: 'small-btn battlefield-command', attrs: { type: 'button', title: t('Phím {0}', key) } });
      button.append(el('span', { text: label }), el('kbd', { text: key }));
      button.addEventListener('click', act);
      if (needsSelection) this.commandButtons.push(button);
      commands.appendChild(button);
      return button;
    };
    const selectAllButton = command(t('Chọn tất cả'), 'A', () => this.selectAll(), false);
    this.advanceButton = command(t('Tiến công'), 'F', () => this.toggleAdvance());
    this.advanceButton.classList.add('battlefield-advance');
    this.advanceButton.setAttribute('aria-pressed', 'false');
    command(t('Giữ vị trí'), 'H', () => this.orderSelected('HOLD'));
    command(t('Dừng'), 'S', () => this.orderSelected('STOP'));
    command(t('Rút lui'), 'R', () => this.orderSelected('RETREAT'));
    const watching = Boolean(this.options.live?.watching);
    this.handOverButton = command(watching ? t('Rời trận') : t('Giao cho máy'), 'G', () => this.handOver(), false);
    this.handOverButton.classList.add('battlefield-handover');

    this.buildSkills();
    const roster = el('section', { className: 'battlefield-roster' });
    const selected = el('div', { className: 'battlefield-selection' });
    selected.append(this.selectionName, this.selectionPortrait, this.selectionCount);
    if (this.compactHud) selected.append(this.selectionMana);
    else selected.prepend(this.selectionPortrait);
    const rosterPanel = el('div', { className: 'battlefield-roster-panel' });
    rosterPanel.append(this.ownCards, this.enemyCards);
    this.buildPanelTabs(rosterPanel, [
      [t('Quân ta'), this.ownCards],
      [t('Quân địch'), this.enemyCards],
    ]);
    if (this.czSiege) rosterPanel.append(this.selectionStats);
    if (this.czHighlands) {
      const details = el('div', { className: 'battlefield-selection-details' });
      details.append(this.selectionName, this.selectionCount, this.selectionMana);
      selected.replaceChildren(this.selectionPortrait, details, this.selectionStats);
      rosterPanel.querySelector('.battlefield-tabs')?.remove();
      const targetToggle = el('button', { className: 'battlefield-target-toggle', text: t('Mục tiêu'), attrs: { type: 'button', 'aria-pressed': 'false' } });
      targetToggle.addEventListener('click', () => {
        const showEnemy = targetToggle.getAttribute('aria-pressed') !== 'true';
        targetToggle.setAttribute('aria-pressed', String(showEnemy));
        this.ownCards.classList.toggle('battlefield-panel-hidden', showEnemy);
        this.enemyCards.classList.toggle('battlefield-panel-hidden', !showEnemy);
      });
      const heading = el('div', { className: 'battlefield-roster-heading' });
      heading.append(el('strong', { text: t('Đội hình') }), targetToggle);
      rosterPanel.prepend(heading);
    }
    roster.append(selected, rosterPanel);
    const actions = el('section', { className: 'battlefield-action-panel' });
    const tactics = el('div', { className: 'battlefield-tactics' });
    actions.append(this.skillBar, tactics);
    const orders = el('div', { className: 'battlefield-order-rail' });
    if (this.compactHud) {
      orders.append(commands);
      if (boss) {
        this.bossTarget = el('button', { className: 'small-btn battlefield-boss-target', text: t('Nhắm {0}', this.nameOf(boss)), attrs: { type: 'button' } });
        this.bossTarget.addEventListener('click', () => this.attack(boss.id));
        tactics.append(this.bossTarget);
      }
      if (this.bossField) tactics.append(el('p', { className: 'battlefield-terrain-note', text: t('Qua sông bằng cầu gỗ. Đá lớn chặn đường di chuyển.') }));
      if (this.czSiege) {
        const targets = this.session.state.squads.filter(squad => (squad.structure === 'GATE' || squad.structure === 'CENTER' || squad.structure === 'TOWER'));
        const fortifications = el('div', { className: 'battlefield-cz-targets' });
        for (const squad of targets) {
          const label = this.nameOf(squad);
          const row = el('div', { className: 'battlefield-cz-target-row' });
          const attack = el('button', { className: 'small-btn', text: t('Đánh {0}', label), attrs: { type: 'button' } });
          attack.addEventListener('click', () => this.attack(squad.id));
          this.siegeTargets.set(squad.id, attack);
          const view = el('button', { className: 'small-btn', text: t('Xem'), attrs: { type: 'button', title: t('Xem {0} trên chiến trường', label) } });
          view.addEventListener('click', () => {
            if (!this.camera) return;
            if (!this.czHighlands) this.camera.zoom = Math.max(1.2, this.camera.zoom);
            this.focusCamera(squad.x, squad.y);
          });
          const hp = el('progress', { className: 'battlefield-target-health', attrs: { max: '100', 'aria-label': label } });
          this.siegeHealth.set(squad.id, hp);
          const enemy = squad.side !== this.mySide;
          row.append(enemy ? attack : el('span', { text: label }), view, hp);
          fortifications.append(row);
        }
        tactics.append(fortifications);
      }
    } else tactics.append(commands);
    if (this.skillButtons.length) this.buildPanelTabs(actions, [[t('Kỹ năng'), this.skillBar], [t('Chiến thuật'), tactics]]);
    else this.buildPanelTabs(actions, [[t('Chiến thuật'), tactics], [t('Kỹ năng'), this.skillBar]]);
    if (this.czHighlands) {
      actions.querySelector('.battlefield-tabs')?.remove();
      this.skillBar.classList.remove('battlefield-panel-hidden');
      tactics.classList.remove('battlefield-panel-hidden');
      const targetMenu = el('details', { className: 'battlefield-target-menu' });
      targetMenu.append(el('summary', { text: t('Công thành') }), tactics);
      actions.prepend(el('strong', { className: 'battlefield-action-heading', text: t('Kỹ năng') }));
      const fieldOrders = el('div', { className: 'battlefield-field-orders' });
      fieldOrders.append(selectAllButton, this.advanceButton);
      actions.append(fieldOrders, targetMenu);
    }
    const map = el('div', { className: 'battlefield-map-frame' });
    map.append(this.minimap, el('span', { text: t('Bản đồ nhỏ') }));
    if (this.camera) {
      this.minimap.title = t('Bấm bản đồ nhỏ để chuyển góc nhìn');
      const zoom = el('div', { className: 'battlefield-map-zoom', attrs: { role: 'group', 'aria-label': t('Góc nhìn chiến trường') } });
      for (const [label, mark, change] of [[t('Thu nhỏ'), '−', -0.2], [t('Phóng to'), '+', 0.2]] as const) {
        const button = el('button', { text: mark, attrs: { type: 'button', 'aria-label': label, title: label } });
        button.addEventListener('click', () => this.zoomCamera(change));
        zoom.append(button);
      }
      if (this.czSiege) {
        if (this.czHighlands) {
          const follow = el('button', { className: 'battlefield-follow', text: t('Về quân'), attrs: { type: 'button' } });
          follow.addEventListener('click', () => {
            const squad = this.session.state.squads[this.live()[0]] ?? this.own().find(isActive);
            if (!squad || !this.camera) return;
            this.focusCamera(squad.x, squad.y);
          });
          zoom.insertBefore(follow, zoom.lastElementChild);
        }
        const overview = el('button', { className: 'battlefield-overview', text: t('Toàn cảnh'), attrs: {
          type: 'button', title: t('Bật hoặc tắt toàn cảnh (M)'), 'aria-pressed': 'false', 'aria-keyshortcuts': 'M',
        } });
        this.overviewButton = overview;
        overview.addEventListener('click', () => this.toggleOverview());
        zoom.insertBefore(overview, zoom.lastElementChild);
      }
      map.append(zoom);
    }
    const mapPoint = (event: PointerEvent): FieldPoint => {
      const box = this.minimap.getBoundingClientRect();
      const { width, height } = this.session.state.rules;
      return { x: width * Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)),
        y: height * Math.max(0, Math.min(1, (event.clientY - box.top) / box.height)) };
    };
    const navigate = (event: PointerEvent) => {
      const { x, y } = mapPoint(event);
      if (this.camera) this.focusCamera(x, y);
      else if (!this.aiming) this.move(x, y);
    };
    if (this.camera) {
      this.minimap.title = t('Kéo để xem · Chuột phải hoặc Tiến công (F) để ra lệnh');
      this.minimap.addEventListener('contextmenu', event => event.preventDefault());
      let gesture: { id: number; order: boolean } | undefined;
      this.minimap.addEventListener('pointerdown', event => {
        if (!event.isPrimary || gesture || (event.button !== 0 && event.button !== 2)) return;
        event.preventDefault();
        this.minimap.setPointerCapture(event.pointerId);
        gesture = { id: event.pointerId, order: event.button === 2 || this.advancing || !!this.aiming };
        if (!gesture.order) navigate(event);
      });
      this.minimap.addEventListener('pointermove', event => {
        if (gesture?.id === event.pointerId && !gesture.order) navigate(event);
      });
      this.minimap.addEventListener('pointerup', event => {
        if (gesture?.id !== event.pointerId) return;
        const { order } = gesture;
        gesture = undefined;
        if (!order) return;
        const p = mapPoint(event);
        if (this.aiming) {
          if (event.button === 2) { this.aiming = null; this.refreshHud(); }
          else this.cast(p.x, p.y);
          return;
        }
        // Hit radius in displayed map pixels, independent of map size and camera zoom.
        const box = this.minimap.getBoundingClientRect(), state = this.session.state;
        let nearest: Squad | undefined, distance = 7;
        for (const squad of state.squads) {
          if (!isActive(squad) || squad.side === this.mySide) continue;
          const d = Math.hypot((squad.x - p.x) * box.width / state.rules.width, (squad.y - p.y) * box.height / state.rules.height);
          if (d < distance) { nearest = squad; distance = d; }
        }
        if (nearest) this.attack(nearest.id);
        else this.move(p.x, p.y);
      });
      this.minimap.addEventListener('lostpointercapture', () => { gesture = undefined; });
    } else this.minimap.addEventListener('pointerup', event => { if (event.isPrimary && event.button === 0) navigate(event); });
    this.dock.append(roster, actions);
    if (this.compactHud) this.dock.append(orders);
    this.dock.append(map);
    const hint = el('p', { className: 'battlefield-hint', text: watching
      ? t('Bạn đang xem trận đánh của bang: không có quân của bạn trên chiến trường. Phe bang bạn màu xanh lá.')
      : this.options.live?.snapshot?.kind === 'RAID'
      ? t('Đối thủ đang tự chỉ huy phía bên kia, hoặc để máy đánh thay. Chọn quân rồi bấm vào đất để đi, vào địch để đánh.')
      : this.options.live
      ? t('Trận chung với người chơi khác: bạn chỉ huy quân của mình (xanh dương), đồng minh màu xanh lá. Chọn quân rồi bấm vào đất để đi, vào địch để đánh.')
      : this.czHighlands
        ? matchMedia('(pointer: coarse)').matches
          ? t('Vuốt chiến trường hoặc chạm bản đồ nhỏ để đổi góc nhìn')
          : t('Rê chuột sát mép hoặc kéo chuột phải để lia bản đồ · Cuộn để zoom')
        : t('Chọn quân rồi bấm vào đất để di chuyển, bấm vào địch để tấn công. Kéo để chọn nhiều đạo.') });
    this.element.append(this.stage, top, this.journal);
    const guidance = el('div', { className: 'battlefield-guidance' });
    if (this.camera && !this.compactHud) {
      const hint = matchMedia('(pointer: coarse)').matches
        ? t('Vuốt chiến trường hoặc chạm bản đồ nhỏ để đổi góc nhìn')
        : t('Giữ nút giữa để kéo, dùng phím mũi tên hoặc bấm bản đồ nhỏ');
      guidance.append(el('p', { className: 'battlefield-terrain-note', text: hint }));
    }
    if (this.siegeArt) {
      const defend = this.session.state.squads.some(squad => squad.side === this.mySide
        && (isBarrier(squad) || this.czHighlands && squad.structure === 'CENTER'));
      const hasKeep = this.session.state.squads.some(squad => squad.structure === 'CENTER');
      const objective = defend ? t('Giữ tuyến phòng thủ')
        : this.czHighlands ? t('Tiến lên cao nguyên')
          : hasKeep ? t('Mở đường vào thành và phá thành chính') : t('Chọc thủng tuyến phòng thủ');
      const objectiveBar = el('p', { className: 'battlefield-siege-objective' });
      objectiveBar.append(el('strong', { text: objective }), this.siegeSummary);
      if (this.czHighlands) tactics.prepend(objectiveBar);
      else guidance.append(objectiveBar);
    }
    if (this.session.state.rules.terrain && !this.compactHud) {
      const terrain = this.session.state.rules.terrain;
      const text = terrain === 'hunt' ? t('Đá và nước sâu chặn đường · Qua sông ở bãi cạn')
        : terrain === 'coast' ? t('Đi vòng qua vách đá và vùng nước sâu')
        : terrain === 'terraced-siege' ? t('Đường lát đá dẫn tới cổng thành')
        : t('Vách đá chặn đường · Quân đi chậm trên dốc');
      guidance.append(el('p', { className: 'battlefield-terrain-note', text }));
    }
    this.dock.prepend(guidance);
    this.element.append(this.status, hint, this.dock);
    if (this.session.state.rules.individualMelee) {
      const group = el('div', { className: 'melee-review-controls' });
      const heading = el('strong', { text: this.options.reviewTitle });
      const guide = el('span', { text: 'Kéo chọn quân · Chuột phải để đi hoặc đánh' });
      const rally = this.session.state.rules.rally;
      if (rally) guide.textContent = 'Chuột phải vào đất để vòng sườn, vào địch để đánh.';
      group.append(heading, guide, this.engagement);
      const buttons = el('div', { className: 'melee-review-buttons' });
      buttons.append(selectAllButton, this.advanceButton);
      for (const b of Array.from(commands.children)) if (!b.classList.contains('battlefield-handover')) buttons.append(b);
      const debug = el('button', { text: 'Vòng va chạm', attrs: { type: 'button', 'aria-pressed': 'false' } });
      debug.onclick = () => { this.showBodies = !this.showBodies; debug.setAttribute('aria-pressed', String(this.showBodies)); };
      if (rally) {
        const toFlag = el('button', { text: 'Đến quân kỳ', attrs: { type: 'button' } });
        toFlag.onclick = () => { this.setAdvance(false); this.move(rally.x, rally.y); };
        buttons.prepend(toFlag);
        this.commandButtons.push(toFlag);
      } else buttons.append(debug);
      const sound = this.fieldSound;
      if (sound) {
        const toggle = el('button', { text: 'Âm thanh bật', attrs: { type: 'button', 'aria-pressed': 'true' } });
        toggle.onclick = () => {
          sound.enabled = !sound.enabled;
          if (sound.enabled) sound.unlock();
          toggle.textContent = sound.enabled ? 'Âm thanh bật' : 'Âm thanh tắt';
          toggle.setAttribute('aria-pressed', String(sound.enabled));
        };
        buttons.append(toggle);
      }
      for (const drill of this.options.drills ?? []) {
        const button = el('button', { text: drill.label, attrs: { type: 'button' } });
        button.onclick = () => {
          const s = this.session.state.squads[drill.soldier];
          if (!isActive(s)) return;
          this.select([s.id]);
          this.focusCamera(s.x, s.y);
          this.drill = { ...drill, index: 0 };
          this.session.order({ type: 'MOVE', squadIds: [s.id], ...drill.route[0] });
        };
        buttons.append(button);
      }
      group.append(buttons);
      this.dock.replaceChildren(group, map);
    }
    this.refreshHud();
  }

  private buildPanelTabs(parent: HTMLElement, entries: Array<[string, HTMLElement]>) {
    const bar = el('div', { className: 'battlefield-tabs', attrs: { role: 'group' } });
    const buttons = entries.map(([label]) => el('button', { text: label, attrs: { type: 'button', 'aria-pressed': 'false' } }));
    const select = (active: number) => {
      entries.forEach(([, panel], index) => {
        panel.classList.toggle('battlefield-panel-hidden', index !== active);
        buttons[index].setAttribute('aria-pressed', String(index === active));
      });
    };
    buttons.forEach((button, index) => {
      button.addEventListener('click', () => select(index));
      bar.append(button);
    });
    parent.prepend(bar);
    select(0);
  }

  private portraitOf(squad: Squad) {
    if (squad.troopType === 'MONSTER') return monsterBattlePortrait(squad.code);
    const artCivilization = battleSquadCivilization(squad, this.artCivilizations[squad.side]);
    const civilization = artCivilization === 'roman' ? 'rome' : artCivilization;
    if (squad.structure) {
      const piece = { CENTER: 'keep', TOWER: 'tower', WALL: 'wall', GATE: 'gate' }[squad.structure];
      return `/assets/battle/roman/siege/${piece}.webp`;
    }
    const basic = ({ FOOT: 'foot', PIKE: 'pike', ARCHER: 'archer', CAVALRY: 'cavalry' } as Record<string, string>)[squad.troopType];
    const tier = squad.code.endsWith('_IMPERIAL') ? 4 : squad.code.endsWith('_GUARD') ? 3 : squad.code.endsWith('_ELITE') ? 2 : 1;
    const special = ({
      GLADIATOR: 'special-2', ANUBIS_GUARD: 'special-2', MUSLIM_CAVALIER: 'special-2', MANGUDAI: 'special-2',
      ARMORED_KNIGHT: 'special-1', CHARIOT: 'special-1', WAR_ELEPHANT: 'special-1', CHU_KO_NU: 'special-1',
    } as Record<string, string>)[squad.code];
    const stem = squad.heroId ? `hero-${squad.side === ATTACKER ? 2 : 4}`
      : squad.troopType === 'SIEGE' ? `siege-${squad.code === 'TREBUCHET' ? 2 : 1}`
      : special ?? (basic ? `${basic}-t${tier}` : null);
    return stem ? battleAssetUrl(`/assets/civilizations/${civilization}/units/portraits/${stem}-realistic.webp`) : null;
  }

  private rosterPortrait(squad: Squad) {
    const hasRank = !squad.structure && !squad.heroId && squad.troopType !== 'MONSTER';
    const rank = hasRank ? battleTroopRank(squad.code) : undefined;
    const sprite = this.battleArt.rosterPortrait(squad);
    const fallback = !sprite && this.portraitOf(squad);
    if (!sprite && !fallback) return null;
    const frame = el('span', { className: 'battlefield-card-portrait' });
    if (squad.heroId) {
      const civilization = battleSquadCivilization(squad, this.artCivilizations[squad.side]);
      const identity = BATTLE_HERO_IDENTITIES[civilization];
      frame.dataset.heroCivilization = civilization;
      frame.style.setProperty('--hero-accent', identity.color);
      frame.title = t(identity.label);
    }
    if (rank) frame.dataset.rank = rank.numeral;
    if (sprite) {
      sprite.setAttribute('aria-hidden', 'true');
      frame.append(sprite);
    } else if (fallback) frame.append(el('img', { attrs: { src: fallback, alt: '' } }));
    if (rank) frame.append(el('span', { className: 'battlefield-card-rank', text: rank.numeral, attrs: { 'aria-label': UNIT_TIER_NAMES[rank.index] } }));
    return frame;
  }

  /** One button per skill of every hero of ours, with its mana and how long until it can be cast again. */
  private buildSkills() {
    for (const hero of this.own().filter((squad) => squad.heroId && squad.skills?.length)) {
      hero.skills!.forEach((skill, index) => {
        if (this.skillButtons.some(button => button.heroId === hero.id && button.index === index)) return;
        const key = SKILL_KEYS[this.skillButtons.length];
        const style = skillEffectStyle(skillEffectKind(skill));
        const button = el('button', {
          className: 'small-btn battlefield-skill',
          attrs: { type: 'button', 'aria-pressed': 'false', title: [this.nameOf(hero), skill.name ?? skill.code, this.describeSkill(skill), key ? t('Phím {0}', key.toUpperCase()) : ''].filter(Boolean).join(' · ') },
        }) as HTMLButtonElement;
        button.style.setProperty('--battle-skill-color', style.color);
        const cooldown = el('span', { className: 'battlefield-skill-cooldown' });
        button.append(el('img', { className: 'battlefield-skill-art', attrs: { src: battleAssetUrl(skillArt(skill.code)), alt: '' } }),
          el('span', { className: 'battlefield-skill-name', text: skill.name ?? skill.code }),
          el('span', { className: 'battlefield-skill-mp', text: `${skill.mp} MP` }), cooldown);
        if (key) button.appendChild(el('kbd', { text: key.toUpperCase() }));
        button.addEventListener('click', () => this.pickSkill(hero.id, index));
        this.skillBar.appendChild(button);
        this.skillButtons.push({ heroId: hero.id, index, button, cooldown });
      });
    }
    this.skillBar.hidden = this.skillButtons.length === 0;
  }

  private describeSkill(skill: NonNullable<Squad['skills']>[number]) {
    const parts: string[] = [];
    if (skill.attackPermille) parts.push(t('công {0}%', (skill.attackPermille > 0 ? '+' : '') + skill.attackPermille / 10));
    if (skill.defensePermille) parts.push(t('thủ {0}%', (skill.defensePermille > 0 ? '+' : '') + skill.defensePermille / 10));
    if (skill.healPermille) parts.push(t('hồi {0}% quân', skill.healPermille / 10));
    if (skill.selfOnly) parts.push(t('Chỉ bản thân tướng'));
    if (skill.troop) parts.push(t('chỉ {0}', t(TROOP_LABELS[skill.troop] ?? skill.troop)));
    return parts.join(', ');
  }

  /**
   * Picks a skill to aim. Picking the same one again casts it where the hero stands, so it can be
   * used from the keyboard alone.
   */
  private pickSkill(heroId: number, index: number) {
    const hero = this.session.state.squads[heroId];
    const skill = hero?.skills?.[index];
    if (!hero || !skill) return;
    if (!isActive(hero)) return this.say(t('{0} đã ngã', this.nameOf(hero)));
    if (skill.cooldown > 0) return this.say(t('{0} còn {1} giây nữa', skill.name ?? skill.code, Math.ceil(skill.cooldown / this.session.state.rules.ticksPerSecond)));
    if ((hero.mp ?? 0) < skill.mp) return this.say(t('Không đủ mana cho {0}', skill.name ?? skill.code));
    if (this.aiming?.heroId === heroId && this.aiming.index === index) return this.cast(hero.x, hero.y);
    this.setAdvance(false);
    this.aiming = { heroId, index };
    if (skill.selfOnly) return this.cast(hero.x, hero.y);
    this.say(t('Bấm vào chiến trường để thi triển {0}. Bấm lại để dùng ngay chỗ tướng đứng, Esc để thôi.', skill.name ?? skill.code));
    this.refreshHud();
  }

  private cast(x: number, y: number) {
    const aiming = this.aiming;
    this.aiming = null;
    if (!aiming) return;
    const hero = this.session.state.squads[aiming.heroId];
    if (!canCast(hero, aiming.index)) return this.refreshHud();
    this.session.order({ type: 'CAST', squadIds: [hero.id], skill: aiming.index, x: Math.round(x), y: Math.round(y) });
    this.refreshHud();
  }

  /** Where an aimed skill would land: the pointer, or as far toward it as the hero can reach. */
  private landing(): { x: number; y: number; radius: number } | null {
    if (!this.aiming || !this.hover) return null;
    const hero = this.session.state.squads[this.aiming.heroId];
    const skill = hero?.skills?.[this.aiming.index];
    if (!hero || !skill) return null;
    const { width, height, castRange } = this.session.state.rules;
    const x = Math.max(0, Math.min(width, Math.round(this.hover.x)));
    const y = Math.max(0, Math.min(height, Math.round(this.hover.y)));
    const point = stepToward(hero.x, hero.y, x, y, castRange);
    return { ...point, radius: skill.radius };
  }

  private addCard(squad: Squad) {
    const mine = this.mine(squad);
    // Allies are on the field for everyone to see, but their cards are their own player's.
    if (!mine && squad.side === this.mySide && !squad.structure) return;
    if (squad.structure === 'WALL') return;
    const friendly = squad.side === this.mySide;
    const button = el('button', { className: `battlefield-card ${friendly ? 'own' : 'enemy'}`, attrs: { type: 'button', 'aria-pressed': 'false' } }) as HTMLButtonElement;
    button.classList.toggle('hero', Boolean(squad.heroId));
    button.classList.toggle('imperial', isImperialTroop(squad.code));
    const count = el('span', { className: 'battlefield-card-count' });
    const bar = el('span', { className: 'battlefield-card-bar' });
    const track = el('span', { className: 'battlefield-card-track' });
    track.appendChild(bar);
    const head = el('span', { className: 'battlefield-card-head' });
    head.appendChild(el('span', { className: 'battlefield-card-name', text: this.nameOf(squad) }));
    const portrait = this.rosterPortrait(squad);
    if (mine) button.append(el('kbd', { text: String(this.own().indexOf(squad) + 1) }));
    if (portrait) button.append(portrait);
    button.append(head, el('span', { className: 'battlefield-card-type', text: t(TROOP_LABELS[squad.troopType] ?? squad.troopType) }), count, track);
    button.addEventListener('click', (event) => {
      if (mine) this.selectFromRoster(squad, event.shiftKey || event.ctrlKey || event.metaKey);
      else if (!friendly) this.attack(squad.id);
    });
    (friendly ? this.ownCards : this.enemyCards).appendChild(button);
    this.cards.set(squad.id, { button, count, bar });
  }

  private nameOf(squad: Squad) {
    if ((this.options.artCivilizations || this.czSiege && squad.structure) && squad.name) return t(squad.name);
    return UNIT_LABELS[squad.code] ?? squad.name ?? squad.code;
  }

  /** The player's own squads: their side, and in a shared war their own armies only. */
  private mine(squad: Squad) {
    if (squad.side !== this.mySide || squad.structure) return false;
    const live = this.options.live;
    return !live || Boolean(squad.owner && live.myOwners.includes(squad.owner));
  }

  private own() {
    return this.session.state.squads.filter((squad) => this.mine(squad));
  }

  // ---- orders -----------------------------------------------------------------------------

  private select(ids: number[], add = false) {
    this.orderTrailTick = -1;
    if (!add) this.selected.clear();
    for (const id of ids) {
      const squad = this.session.state.squads[id];
      if (!squad || !this.mine(squad) || !isActive(squad)) continue;
      if (add && this.selected.has(id) && ids.length === 1) this.selected.delete(id);
      else this.selected.add(id);
    }
    if (!this.live().length) this.setAdvance(false);
    this.refreshHud();
  }

  private selectFromRoster(squad: Squad, add: boolean) {
    this.select([squad.id], add);
    if (this.czHighlands && squad.heroId && !add && this.selected.has(squad.id)) {
      this.aiming = null;
      this.setAdvance(false);
      this.focusCamera(squad.x, squad.y);
      this.say(t('Bấm vào đất để di chuyển, bấm vào địch để tấn công.'));
      this.refreshHud();
    }
  }

  private selectAll() {
    this.select(this.own().filter(isActive).map((squad) => squad.id));
  }

  private live(): number[] {
    return [...this.selected].filter((id) => isActive(this.session.state.squads[id]));
  }

  private orderSelected(type: 'HOLD' | 'STOP' | 'RETREAT') {
    this.drill = undefined;
    const squadIds = this.live();
    if (this.handOverButton.disabled) return;
    if (squadIds.length === 0) return this.say(t('Hãy chọn quân trước'));
    this.setAdvance(false);
    this.session.order({ type, squadIds });
    this.say(type === 'HOLD' ? t('Giữ vị trí') : type === 'STOP' ? t('Dừng lại') : t('Rút lui khỏi chiến trường'));
  }

  private attack(targetId: number) {
    this.drill = undefined;
    const squadIds = this.live();
    if (squadIds.length === 0) return this.say(t('Hãy chọn quân trước'));
    const target = this.session.state.squads[targetId];
    if (!target || !isActive(target) || target.side === this.mySide || this.handOverButton.disabled) return;
    this.setAdvance(false);
    this.orderMarker = { x: target.x, y: target.y, born: performance.now(), attack: true };
    this.session.order({ type: 'ATTACK', squadIds, targetId });
    this.say(t('Tấn công {0}', this.nameOf(target)));
  }

  private setAdvance(active: boolean) {
    this.advancing = active;
    this.advanceButton.setAttribute('aria-pressed', String(active));
    this.canvas.classList.toggle('battlefield-advance-aim', active);
  }

  private toggleAdvance() {
    if (this.handOverButton.disabled) return;
    if (!this.live().length) return this.say(t('Hãy chọn quân trước'));
    this.aiming = null;
    this.setAdvance(!this.advancing);
    this.say(this.advancing ? t('Chọn điểm tiến công. Quân sẽ đánh địch trong tầm rồi đi tiếp.') : '');
    this.refreshHud();
  }

  private move(x: number, y: number) {
    this.drill = undefined;
    const squadIds = this.live();
    if (!squadIds.length || this.handOverButton.disabled) return;
    const state = this.session.state;
    const tx = Math.max(0, Math.min(state.rules.width, Math.round(x)));
    const ty = Math.max(0, Math.min(state.rules.height, Math.round(y)));
    if (terrainBlocked(state.rules, tx, ty) || barrierAt(state, tx, ty)) return this.say(t('Không thể đi qua địa hình này'));
    const type = this.advancing ? 'ADVANCE' : 'MOVE';
    this.session.order({ type, squadIds, x: tx, y: ty, formation: true });
    this.setAdvance(false);
    this.orderMarker = { x: tx, y: ty, born: performance.now(), attack: type === 'ADVANCE' };
    this.say(type === 'ADVANCE' ? t('Tiến công') : t('Di chuyển'));
  }

  private selectedTrails() {
    const state = this.session.state;
    if (state.tick !== this.orderTrailTick) {
      this.orderTrailTick = state.tick;
      this.trails = [];
      for (const id of this.live()) {
        const trail = orderTrail(state, state.squads[id]);
        if (trail) this.trails.push(trail);
      }
    }
    return this.trails;
  }

  private handOver() {
    // Only watching: leaving changes nothing on the field.
    if (this.options.live?.watching) {
      this.options.live.close();
      this.options.onEnd('DRAW', null);
      return;
    }
    // A second press within a few seconds: giving up command can't be undone.
    if (performance.now() - this.handOverArmed > 4000) {
      this.handOverArmed = performance.now();
      this.say(t('Bấm lần nữa để giao phần còn lại cho máy'));
      this.handOverButton.classList.add('armed');
      window.setTimeout(() => this.handOverButton.classList.remove('armed'), 4000);
      return;
    }
    this.handOverButton.disabled = true;
    this.setAdvance(false);
    this.aiming = null;
    for (const button of this.commandButtons) button.disabled = true;
    this.say(t('Máy đang đánh nốt trận…'));
    this.session.handOver();
  }

  private say(text: string) {
    this.status.textContent = text;
  }

  private record(text: string, hostile: boolean) {
    if (this.journal.lastElementChild?.textContent === text) return;
    this.journal.append(el('li', { className: hostile ? 'hostile' : 'friendly', text }));
    while (this.journal.childElementCount > 5) this.journal.firstElementChild?.remove();
  }

  private handleKey(event: KeyboardEvent) {
    if (!this.element.isConnected || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target instanceof HTMLSelectElement) return;
    const key = event.key.toLowerCase();
    const digit = Number(event.key);
    if (this.camera && ['arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(key)) {
      this.cameraZoom = undefined;
      const amount = 95 * this.view.ratio / this.view.scale;
      if (key === 'arrowleft') this.camera.x -= amount;
      if (key === 'arrowright') this.camera.x += amount;
      if (key === 'arrowup') this.camera.y -= amount;
      if (key === 'arrowdown') this.camera.y += amount;
      this.fit();
      this.drawMinimap();
    } else if (this.camera && (key === '+' || key === '=' || key === '-')) {
      this.zoomCamera(key === '-' ? -0.2 : 0.2);
    } else if (Number.isInteger(digit) && digit >= 1) {
      const squad = this.own()[digit - 1];
      if (squad) this.selectFromRoster(squad, event.shiftKey);
    } else if (key === 'm' && this.czSiege) { if (!event.repeat) this.toggleOverview(); }
    else if (key === 'a') this.selectAll();
    else if (key === 'f') this.toggleAdvance();
    else if (key === 'h') this.orderSelected('HOLD');
    else if (key === 's') this.orderSelected('STOP');
    else if (key === 'r') this.orderSelected('RETREAT');
    else if (key === 'g') this.handOver();
    else if (SKILL_KEYS.includes(key) && this.skillButtons[SKILL_KEYS.indexOf(key)]) {
      const { heroId, index } = this.skillButtons[SKILL_KEYS.indexOf(key)];
      this.pickSkill(heroId, index);
    } else if (key === 'escape') {
      if (this.aiming || this.advancing) {
        this.setAdvance(false);
        this.aiming = null;
        this.say('');
        this.refreshHud();
      } else this.select([]);
    } else return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  // ---- pointer ----------------------------------------------------------------------------

  private toField(event: MouseEvent): CameraAnchor {
    const box = this.canvas.getBoundingClientRect();
    const px = (event.clientX - box.left) * this.view.ratio;
    const py = (event.clientY - box.top) * this.view.ratio;
    return { px, py, x: (px - this.view.offsetX) / this.view.scale, y: (py - this.view.offsetY) / this.view.scale };
  }

  private radius(squad: Squad) {
    // Smaller on a small field, so neighbours in a line don't cover each other.
    const fit = Math.min(1.2, Math.max(0.55, this.view.scale / this.view.ratio / 0.42));
    if (squad.structure) return (squad.structure === 'CENTER' ? 46 : 30) * fit * this.view.ratio;
    return Math.min(44, 14 + Math.sqrt(headCount(squad)) * 1.4) * fit * this.view.ratio;
  }

  /** A stretch of wall or the gate on screen: its whole block, `wallThickness` either side of its line. */
  private wallBox(squad: Squad) {
    const { scale, offsetX, offsetY, ratio } = this.view;
    // Never thinner than a finger's width, so it can be picked on a small screen.
    const half = Math.max((this.session.state.rules.wallThickness ?? 30) * scale, 7 * ratio);
    return { left: squad.x * scale + offsetX - half, top: (squad.y - (squad.span ?? 0)) * scale + offsetY, width: half * 2, height: (squad.span ?? 0) * 2 * scale };
  }

  private squadAt(px: number, py: number, enemiesOnly = false): Squad | null {
    const visibleId = this.battleArt?.squadAt(px, py, this.view, enemiesOnly ? id => this.session.state.squads[id].side !== this.mySide : undefined);
    const visible = visibleId == null ? undefined : this.session.state.squads[visibleId];
    if (visible && isActive(visible)) return visible;
    const { scale, offsetX, offsetY } = this.view;
    const worldX = (px - offsetX) / scale;
    const worldY = (py - offsetY) / scale;
    let best: Squad | null = null;
    let bestDistance = Infinity;
    for (const squad of this.session.state.squads) {
      if ((enemiesOnly && squad.side === this.mySide) || !isActive(squad)) continue;
      if (isBarrier(squad)) {
        // Armies in front of a wall come first; the wall is what's left under the pointer.
        const box = this.wallBox(squad);
        if (!best && px >= box.left && px <= box.left + box.width && py >= box.top && py <= box.top + box.height) best = squad;
        continue;
      }
      const distance = Math.hypot(squad.x * this.view.scale + this.view.offsetX - px, squad.y * this.view.scale + this.view.offsetY - py);
      if (distance <= this.radius(squad) + 8 * this.view.ratio && (distance < bestDistance || (best && isBarrier(best)))) {
        if (!squad.structure && this.siegeArt?.depth?.occludes(worldX, worldY, squad.y)) continue;
        best = squad;
        bestDistance = distance;
      }
    }
    if (this.siegeArt && (!best || best.structure)) {
      const { ratio, scale } = this.view;
      for (const squad of this.session.state.squads) {
        if ((enemiesOnly && squad.side === this.mySide) || !isActive(squad) || (squad.structure !== 'TOWER' && squad.structure !== 'CENTER')) continue;
        const { x, y } = this.screenOf(squad, 1);
        const { left, top, width, height } = this.siegeArt.buildingBox(squad, x, y, ratio, scale);
        if (px >= left && px <= left + width && py >= top && py <= top + height) return squad;
      }
    }
    return best;
  }

  private pointerDown(event: PointerEvent) {
    if (!event.isPrimary || this.drag || this.pan) return;
    this.edgePointer = null;
    if (event.button === 1) event.preventDefault();
    const point = this.toField(event);
    this.canvas.setPointerCapture(event.pointerId);
    if (this.camera && (event.button === 1 || event.pointerType === 'touch' || (this.czHighlands && event.button === 2))) {
      this.pan = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: event.button === 1 };
      if (this.pan.moved) this.canvas.classList.add('battlefield-canvas-panning');
      if (event.button === 1) return;
    } else if (event.button !== 0 && event.button !== 2) return;
    const pressedSquad = this.squadAt(point.px, point.py, event.button === 2 && this.selected.size > 0);
    this.drag = { pressedSquad, startX: point.px, startY: point.py, x: point.px, y: point.py, moved: false };
  }

  private pointerMove(event: PointerEvent) {
    if (!event.isPrimary) return;
    this.edgePointer = this.czHighlands && event.pointerType === 'mouse' && !event.buttons
      ? { x: event.clientX, y: event.clientY } : null;
    const pan = this.pan;
    if (pan && this.camera) {
      if (pan.id !== event.pointerId) return;
      const dx = event.clientX - pan.x, dy = event.clientY - pan.y;
      if (pan.moved || Math.hypot(dx, dy) > 8) {
        this.cameraZoom = undefined;
        const unitsPerPixel = this.view.ratio / this.view.scale;
        this.camera.x -= dx * unitsPerPixel;
        this.camera.y -= dy * unitsPerPixel;
        pan.x = event.clientX;
        pan.y = event.clientY;
        pan.moved = true;
        this.drag = null;
        this.canvas.classList.add('battlefield-canvas-panning');
        this.fit();
        if (this.czHighlands) this.drawMinimap();
      }
      return;
    }
    const point = this.toField(event);
    this.hover = { x: point.x, y: point.y };
    if (!this.drag) return;
    this.drag.x = point.px;
    this.drag.y = point.py;
    if (Math.hypot(point.px - this.drag.startX, point.py - this.drag.startY) > 8 * this.view.ratio) this.drag.moved = true;
  }

  private pointerUp(event: PointerEvent) {
    if (!event.isPrimary || (this.pan && this.pan.id !== event.pointerId)) return;
    const wasPanning = this.pan?.moved;
    this.pan = null;
    this.canvas.classList.remove('battlefield-canvas-panning');
    const drag = this.drag;
    this.drag = null;
    if (!drag || wasPanning) return;
    const point = this.toField(event);
    if (this.aiming) {
      // While aiming, a click anywhere places the skill; a right click lets go of it.
      if (event.button === 0) {
        this.hover = { x: point.x, y: point.y };
        const landing = this.landing();
        if (landing) this.cast(landing.x, landing.y);
      } else {
        this.aiming = null;
        this.refreshHud();
      }
      return;
    }
    if (drag.moved && event.button === 0) {
      const [left, right] = [Math.min(drag.startX, point.px), Math.max(drag.startX, point.px)];
      const [top, bottom] = [Math.min(drag.startY, point.py), Math.max(drag.startY, point.py)];
      const inside = this.own().filter((squad) => {
        const x = squad.x * this.view.scale + this.view.offsetX;
        const y = squad.y * this.view.scale + this.view.offsetY;
        return isActive(squad) && x >= left && x <= right && y >= top && y <= bottom;
      });
      this.select(inside.map((squad) => squad.id), event.shiftKey);
      return;
    }
    const hit = drag.pressedSquad && this.session.state.squads[drag.pressedSquad.id];
    if (hit && !isActive(hit)) return;
    if (hit && this.mine(hit) && event.button === 0) {
      this.select([hit.id], event.shiftKey);
    } else if (hit && hit.side !== this.mySide) this.attack(hit.id);
    else if (this.selected.size) {
      const { width, height } = this.session.state.rules;
      if (!this.terrain || (point.x >= 0 && point.x <= width && point.y >= 0 && point.y <= height)) this.move(point.x, point.y);
    }
  }

  // ---- drawing ----------------------------------------------------------------------------

  private toggleOverview() {
    if (!this.camera) return;
    this.cameraZoom = undefined;
    this.edgePointer = null;
    if (this.battleView) {
      Object.assign(this.camera, this.battleView);
      this.battleView = undefined;
    } else {
      this.battleView = { ...this.camera };
      this.camera.x = this.session.state.rules.width / 2;
      this.camera.y = this.session.state.rules.height / 2;
      this.camera.zoom = 0;
    }
    this.overviewButton?.setAttribute('aria-pressed', String(!!this.battleView));
    this.fit();
    this.drawMinimap();
  }

  /** Navigation changes the view's origin only; scale belongs to explicit zoom controls. */
  private focusCamera(x: number, y: number) {
    if (!this.camera) return;
    this.cameraZoom = undefined;
    this.edgePointer = null;
    if (this.battleView) {
      this.camera.zoom = this.battleView.zoom;
      this.battleView = undefined;
      this.overviewButton?.setAttribute('aria-pressed', 'false');
    }
    this.camera.x = x;
    this.camera.y = y;
    this.fit();
    this.drawMinimap();
  }

  private updateEdgePan(now: number) {
    const elapsed = this.lastCameraFrame ? Math.min(50, now - this.lastCameraFrame) / 1000 : 0;
    this.lastCameraFrame = now;
    if (!this.czHighlands || !this.camera || !this.edgePointer || this.pan || this.drag || this.aiming || document.hidden) return;
    const box = this.canvas.getBoundingClientRect();
    const x = this.edgePointer.x - box.left, y = this.edgePointer.y - box.top;
    const bottom = box.height - this.dock.offsetHeight;
    if (x < 0 || x > box.width || y < 0 || y > bottom) return;
    const speed = (position: number, extent: number) => position < 24 ? -(1 - position / 24)
      : position > extent - 24 ? 1 - (extent - position) / 24 : 0;
    const dx = speed(x, box.width), dy = speed(y, bottom);
    if (!dx && !dy) return;
    const stride = 620 * elapsed * this.view.ratio / this.view.scale / Math.max(1, Math.hypot(dx, dy));
    this.cameraZoom = undefined;
    this.camera.x += dx * stride;
    this.camera.y += dy * stride;
    this.fit();
    this.drawMinimap();
  }

  private zoomCamera(change: number, anchor?: CameraAnchor) {
    if (!this.camera) return;
    const target = Math.max(this.cameraMinZoom, this.cameraZoom?.to ?? this.camera.zoom);
    const zoom = Math.max(this.cameraMinZoom, Math.min(2, target + change));
    if (zoom === target) return;
    this.battleView = undefined;
    this.overviewButton?.setAttribute('aria-pressed', 'false');
    if (this.compactHud && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.cameraZoom = { from: Math.max(this.cameraMinZoom, this.camera.zoom), to: zoom, started: performance.now(), anchor };
    } else {
      this.cameraZoom = undefined;
      this.camera.zoom = zoom;
      this.fit(anchor);
    }
  }

  private fit(anchor?: CameraAnchor) {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.floor(this.stage.clientWidth * ratio));
    const height = Math.max(1, Math.floor(this.stage.clientHeight * ratio));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    const { rules } = this.session.state;
    const dock = this.dock.offsetHeight;
    this.element.style.setProperty('--battle-dock-height', `${dock}px`);
    if (this.camera) {
      const top = (this.czHighlands ? this.topBar.offsetHeight : this.compactHud ? 88 : 62) * ratio;
      const visibleHeight = Math.max(1, height - dock * ratio - top);
      const overview = Math.min(width / rules.width, visibleHeight / rules.height);
      const base = Math.max(width / (rules.width * (this.czHighlands ? .45 : 1)), visibleHeight / rules.height, .52 * ratio);
      this.cameraMinZoom = this.czSiege ? overview / base : .85;
      const scale = Math.max(overview * (this.czSiege ? 1 : 1.05), base * this.camera.zoom);
      const halfX = Math.min(rules.width / 2, width / (2 * scale));
      const halfY = Math.min(rules.height / 2, visibleHeight / (2 * scale));
      const centerY = top + visibleHeight / 2;
      if (anchor) {
        this.camera.x = anchor.x + (width / 2 - anchor.px) / scale;
        this.camera.y = anchor.y + (centerY - anchor.py) / scale;
      }
      this.camera.x = Math.max(halfX, Math.min(rules.width - halfX, this.camera.x));
      this.camera.y = Math.max(halfY, Math.min(rules.height - halfY, this.camera.y));
      this.view = { scale, ratio, offsetX: width / 2 - this.camera.x * scale,
        offsetY: centerY - this.camera.y * scale };
      this.visibleField = { left: this.camera.x - halfX, top: this.camera.y - halfY, width: 2 * halfX, height: 2 * halfY };
      return;
    }
    const available = Math.max(height * 0.48, height - (dock + 63) * ratio);
    const scale = Math.min(width / rules.width, available / rules.height);
    this.view = { scale, ratio, offsetX: (width - rules.width * scale) / 2,
      offsetY: (height - dock * ratio - rules.height * scale) / 2 + 15 * ratio };
  }

  private combatPoints(squad: Squad, opponent: Squad, firing: boolean) {
    if (isBarrier(squad)) return [{ ...aimPoint(squad, opponent.x, opponent.y), lag: 0 }];
    if (squad.structure && this.siegeArt) return [{ ...this.siegeArt.combatPoint(squad, opponent, firing, this.session.state.rules), lag: 0 }];
    return this.battleArt.missilePoints(squad, this.view, firing);
  }

  private absorb(events: BattleEvent[], squads: Squad[]) {
    const now = performance.now();
    const lethalHits = new Map<number, number>();
    for (const event of events) {
      if (event.type === 'WINDUP') {
        this.battleArt.strike(squads[event.from], squads[event.to], now, 2000 / this.session.state.rules.ticksPerSecond);
      } else if (event.type === 'STRIKE') {
        const from = squads[event.from];
        const to = squads[event.to];
        if (this.session.state.rules.individualMelee) this.contacts.set(from.id, this.session.state.tick);
        if (to.side === this.mySide && (!this.contactAlert || this.session.state.tick - this.contactAlert.tick > this.session.state.rules.ticksPerSecond * 1.6))
          this.contactAlert = { x: to.x, y: to.y, tick: this.session.state.tick };
        const delay = this.session.state.rules.individualMelee ? 0 : this.battleArt?.strike(from, to, now) ?? null;
        const physical = delay !== null || from.structure === 'TOWER';
        const contact = now + (delay ?? 0);
        const ranged = from.code === 'MANGUDAI' || profileOf(this.session.state.rules, from.troopType).range > this.session.state.rules.closeQuartersRange * 2;
        const stone = from.troopType === 'SIEGE';
        const target = this.combatPoints(to, from, false)[0];
        const distance = Math.hypot(to.x - from.x, to.y - from.y);
        const flight = ranged ? Math.min(420, Math.max(100, distance / (stone ? .9 : 1.35))) : 0;
        const impact = contact + flight;
        if (this.fieldSound) {
          const pan = (this.view.offsetX + to.x*this.view.scale) / this.canvas.width*2-1;
          if (Math.abs(pan) <= 1) this.fieldSound.impact(now, pan);
        }
        this.battleArt.impact(to, from, impact);
        if (event.killed > 0 && to.hpPool === 0) lethalHits.set(to.id, impact);
        if (ranged || !physical) {
          for (const origin of this.combatPoints(from, to, true)) {
            this.effects.push({ kind: ranged ? stone ? 'stone' : 'arrow' : 'clash',
              fromX: origin.x, fromY: origin.y, toX: target.x, toY: target.y,
              born: contact + origin.lag, duration: ranged ? flight : 240, side: from.side, physical });
          }
        }
        const showDamage = from.heroId || to.heroId || to.structure || this.bossField && to.id === this.bossId;
        const amount = showDamage ? event.damage : event.killed;
        if (amount > 0) this.floaters.push({ x: target.x, y: target.y, text: `-${formatNumber(amount)}`, born: impact, side: to.side });
        if (to.structure) this.siegeArt?.impact(target.x, target.y, impact);
      } else if (event.type === 'DESTROYED') {
        const squad = squads[event.squadId];
        this.selected.delete(squad.id);
        if (this.aiming?.heroId === squad.id) this.aiming = null;
        if (squad.structure) this.siegeArt?.collapse(squad, lethalHits.get(squad.id) ?? now, isBarrier(squad) || this.czHighlands);
        const text = isBarrier(squad) && this.siegeArt ? t('{0} đã sập, quân có thể đi qua', this.nameOf(squad))
          : squad.side === this.mySide ? t('{0} của ta đã bị tiêu diệt', this.nameOf(squad))
          : squad.structure ? t('Đã phá {0}', this.nameOf(squad)) : t('Đã tiêu diệt {0}', this.nameOf(squad));
        this.say(text);
        this.record(text, squad.side === this.mySide);
      } else if (event.type === 'CAST') {
        const hero = squads[event.heroSquadId];
        const skill = hero.skills?.find((entry) => entry.code === event.skill);
        const kind = skillEffectKind(skill);
        this.skillEffects.add(event, kind, now);
        this.battleArt?.cast(hero, event.x, now);
        this.floaters.push({ x: event.x, y: event.y, text: skill?.name ?? event.skill, born: now, side: hero.side, color: skillEffectStyle(kind).color });
        const name = skill?.name ?? event.skill;
        const text = t('{0} thi triển {1}: {2} đạo quân được tiếp sức', this.nameOf(hero), name, event.affected.length);
        this.record(text, hero.side !== this.mySide);
        if (hero.side !== this.mySide || this.mine(hero)) this.say(text);
      } else if (event.type === 'JOINED') {
        for (const id of event.squadIds) this.addCard(squads[id]);
        this.buildSkills();
        if (event.side !== this.mySide) this.say(t('Viện binh địch vừa tới chiến trường'));
        else if (!event.owner || !this.options.live?.myOwners.includes(event.owner)) this.say(t('Viện binh đồng minh vừa tới'));
      } else if (event.type === 'ESCAPED') {
        this.selected.delete(event.squadId);
        if (this.mine(squads[event.squadId])) this.say(t('{0} đã rút khỏi chiến trường', this.nameOf(squads[event.squadId])));
      }
    }
  }

  private loop(now: number) {
    const alpha = this.session.update(now);
    if (this.fieldSound && !this.session.over) {
      const rider = this.session.state.squads.find(s => {
        const last = this.session.previous.get(s.id);
        const x = this.view.offsetX + s.x*this.view.scale;
        const y = this.view.offsetY + s.y*this.view.scale;
        return s.troopType === 'CAVALRY' && isActive(s) && last && (s.x !== last.x || s.y !== last.y)
          && x >= 0 && x <= this.canvas.width && y >= 0 && y <= this.canvas.height;
      });
      if (rider) this.fieldSound.hooves(now, (this.view.offsetX + rider.x*this.view.scale)/this.canvas.width*2-1);
    }
    const drill = this.drill;
    if (drill) {
      const s = this.session.state.squads[drill.soldier];
      const p = drill.route[drill.index];
      if (!isActive(s)) this.drill = undefined;
      else if (Math.hypot(s.x-p.x, s.y-p.y) < 8) {
        const next = drill.route[++drill.index];
        if (next) this.session.order({ type: 'MOVE', squadIds: [s.id], ...next });
        else this.drill = undefined;
      }
    }
    this.updateEdgePan(now);
    if (this.camera && this.cameraZoom) {
      const { from, to, started, anchor } = this.cameraZoom;
      const progress = smoothStep((now - started) / 170);
      this.camera.zoom = from + (to - from) * progress;
      this.fit(anchor);
      this.drawMinimap();
      if (progress === 1) this.cameraZoom = undefined;
    }
    this.draw(now, alpha);
    if (now - this.lastHud > 200) {
      this.lastHud = now;
      this.refreshHud();
    }
    if (!this.destroyed && (!this.session.over || this.reportTimer)) this.frame = requestAnimationFrame((next) => this.loop(next));
  }

  private screenOf(squad: Squad, alpha: number) {
    const before = this.session.previous.get(squad.id) ?? squad;
    const x = before.x + (squad.x - before.x) * alpha;
    const y = before.y + (squad.y - before.y) * alpha;
    return { x: x * this.view.scale + this.view.offsetX, y: y * this.view.scale + this.view.offsetY };
  }

  private groundLayer = document.createElement('canvas');
  private groundKey = '';

  private drawGround() {
    const { scale, offsetX, offsetY, ratio } = this.view;
    const { rules, squads } = this.session.state;
    const { width, height } = this.canvas;
    const key = [width, height, scale, offsetX, offsetY, ratio, this.terrain?.image.naturalWidth,
      this.siegeArt?.demolished?.naturalWidth, this.siegeArt?.depth?.ruinsMask].join('/');
    if (this.groundKey === key) return;
    this.groundKey = key;
    if (this.groundLayer.width !== width) this.groundLayer.width = width;
    if (this.groundLayer.height !== height) this.groundLayer.height = height;
    const c = this.groundLayer.getContext('2d')!;
    c.fillStyle = this.czHighlands ? '#161a12' : '#0b1515';
    c.fillRect(0, 0, this.canvas.width, this.canvas.height);
    const terrain = this.terrain;
    if (terrain?.image.complete && terrain.image.naturalWidth > 0) {
      const { image, shade } = terrain;
      const width = rules.width * scale, height = rules.height * scale;
      const exposedEdge = offsetX > 0 || offsetY > 0 || offsetX + width < this.canvas.width || offsetY + height < this.canvas.height;
      if (!this.czHighlands && exposedEdge) {
        const bleed = Math.max(this.canvas.width / rules.width, this.canvas.height / rules.height);
        const bleedWidth = rules.width * bleed, bleedHeight = rules.height * bleed;
        c.drawImage(image, (this.canvas.width - bleedWidth) / 2, (this.canvas.height - bleedHeight) / 2, bleedWidth, bleedHeight);
        c.fillStyle = '#0b1515db';
        c.fillRect(0, 0, this.canvas.width, this.canvas.height);
      }
      c.drawImage(image, offsetX, offsetY, width, height);
      if (this.czHighlands) shadeKamixinStairs(c, rules, this.view);
      this.siegeArt?.drawTerrainDamage(c, squads, this.view);
      c.fillStyle = shade;
      c.fillRect(offsetX, offsetY, width, height);
      if (this.czHighlands && exposedEdge) {
        const fade = Math.min(34 * ratio, width / 12, height / 12);
        for (const [x, y, dx, dy, w, h] of [
          [offsetX, offsetY, fade, 0, fade, height],
          [offsetX + width, offsetY, -fade, 0, -fade, height],
          [offsetX, offsetY, 0, fade, width, fade],
          [offsetX, offsetY + height, 0, -fade, width, -fade],
        ]) {
          const edge = c.createLinearGradient(x, y, x + dx, y + dy);
          edge.addColorStop(0, '#161a12');
          edge.addColorStop(1, '#161a1200');
          c.fillStyle = edge;
          c.fillRect(x, y, w, h);
        }
      }
    } else {
      const [left, middle, right] = terrain?.ground ?? ['#24402e', '#2f4a2c', '#40382a'];
      const ground = c.createLinearGradient(offsetX, 0, offsetX + rules.width * scale, 0);
      ground.addColorStop(0, left);
      ground.addColorStop(0.5, middle);
      ground.addColorStop(1, right);
      c.fillStyle = ground;
      c.fillRect(offsetX, offsetY, rules.width * scale, rules.height * scale);
      c.strokeStyle = '#ffffff0f';
      c.lineWidth = ratio;
      c.beginPath();
      for (let x = 200; x < rules.width; x += 200) { c.moveTo(offsetX + x * scale, offsetY); c.lineTo(offsetX + x * scale, offsetY + rules.height * scale); }
      for (let y = 200; y < rules.height; y += 200) { c.moveTo(offsetX, offsetY + y * scale); c.lineTo(offsetX + rules.width * scale, offsetY + y * scale); }
      c.stroke();
      if (rules.terrain) drawTerrainFeatures(c, rules, this.view);
    }
    if (!this.czHighlands) {
      c.strokeStyle = '#826536';
      c.lineWidth = 2 * ratio;
      c.strokeRect(offsetX, offsetY, rules.width * scale, rules.height * scale);
    }

  }

  private draw(now: number, alpha: number) {
    const c = this.context;
    const { scale, offsetX, offsetY, ratio } = this.view;
    const { rules, squads } = this.session.state;
    const art = this.battleArt;
    this.siegeArt?.syncDepth(squads, now, !!this.terrain?.image.complete && !!this.terrain.image.naturalWidth);
    art?.update(squads, this.session.previous, now, alpha, rules);
    this.drawGround();
    c.drawImage(this.groundLayer, 0, 0);
    if (rules.rally) {
      const { x, y, radius, holdTicks } = rules.rally;
      const cx = offsetX + x*scale, cy = offsetY + y*scale, r = radius*scale;
      c.save();
      c.translate(cx, cy);
      c.beginPath(); c.arc(0, 0, r, 0, 2*Math.PI);
      c.fillStyle = '#ffca5c16'; c.fill();
      c.lineWidth = 2*ratio; c.strokeStyle = '#ffe1a3a6'; c.stroke();
      const progress = (this.session.state.rallyTicks ?? 0)/holdTicks;
      if (progress > 0) {
        c.beginPath(); c.arc(0,0,r,-Math.PI/2,-Math.PI/2+progress*2*Math.PI);
        c.strokeStyle = '#fff2ac'; c.lineWidth = 5*ratio; c.stroke();
      }
      c.scale(scale, scale);
      c.strokeStyle = '#3d2917'; c.lineWidth = 5;
      c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -68); c.stroke();
      c.fillStyle = '#f2be52'; c.strokeStyle = '#664521'; c.lineWidth = 2;
      const flutter = Math.sin(now/220)*2;
      c.beginPath(); c.moveTo(0,-68); c.lineTo(34,-64+flutter); c.lineTo(25,-54+flutter);
      c.lineTo(33,-46+flutter); c.lineTo(0,-50); c.closePath(); c.fill(); c.stroke();
      c.restore();
    }

    if (this.advancing) {
      c.save();
      c.strokeStyle = '#ffca8a85';
      c.lineWidth = ratio;
      c.setLineDash([4 * ratio, 5 * ratio]);
      for (const id of this.live()) {
        const squad = squads[id];
        const position = this.screenOf(squad, alpha);
        const range = profileOf(rules, squad.troopType).range * scale;
        c.beginPath();
        c.arc(position.x, position.y, range, 0, Math.PI * 2);
        c.stroke();
      }
      c.restore();
    }

    // The same approach is visible on both maps. Shared targets need one line.
    const shownTargets = new Set<number>();
    c.save();
    c.lineWidth = 1.4 * ratio;
    for (const trail of this.selectedTrails()) {
      if (!trail.points.length || (trail.targetId != null && shownTargets.has(trail.targetId))) continue;
      if (trail.targetId != null) shownTargets.add(trail.targetId);
      const from = this.screenOf(squads[trail.squadId], alpha);
      c.strokeStyle = trail.attack ? '#f7a08bc9' : '#f5dda2c9';
      c.setLineDash([6 * ratio, 6 * ratio]);
      c.beginPath();
      c.moveTo(from.x, from.y);
      for (const p of trail.points) c.lineTo(p.x * scale + offsetX, p.y * scale + offsetY);
      c.stroke();
      const end = trail.points[trail.points.length - 1];
      c.setLineDash([]);
      c.beginPath();
      c.ellipse(end.x * scale + offsetX, end.y * scale + offsetY, 5 * ratio, 2.6 * ratio, 0, 0, Math.PI * 2);
      c.stroke();
    }
    c.restore();
    const marker = this.orderMarker;
    if (marker && now - marker.born < 620) {
      const progress = Math.max(0, (now - marker.born) / 620);
      const radius = (8 + 12 * smoothStep(progress)) * ratio;
      c.save();
      c.globalAlpha = 1 - progress;
      c.strokeStyle = marker.attack ? '#ff9975' : '#dfeeb6';
      c.lineWidth = 2 * ratio;
      c.beginPath();
      c.ellipse(marker.x * scale + offsetX, marker.y * scale + offsetY, radius, radius * .55, 0, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }

    // Where an aimed skill would land, and how far its hero can reach.
    const landing = this.landing();
    if (this.aiming) {
      const hero = squads[this.aiming.heroId];
      const from = this.screenOf(hero, alpha);
      c.strokeStyle = '#f4d68c55';
      c.setLineDash([4 * ratio, 6 * ratio]);
      c.lineWidth = ratio;
      c.beginPath();
      c.arc(from.x, from.y, rules.castRange * scale, 0, Math.PI * 2);
      c.stroke();
      c.setLineDash([]);
    }
    if (landing && this.aiming) {
      const hero = squads[this.aiming.heroId];
      const style = skillEffectStyle(skillEffectKind(hero.skills?.[this.aiming.index]));
      c.fillStyle = style.color + '22';
      c.strokeStyle = style.color;
      c.lineWidth = 2 * ratio;
      c.beginPath();
      c.arc(landing.x * scale + offsetX, landing.y * scale + offsetY, landing.radius * scale, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      for (const squad of skillTargets(this.session.state, hero, this.aiming.index, landing.x, landing.y)) {
        const point = this.screenOf(squad, alpha);
        c.beginPath();
        c.ellipse(point.x, point.y, 11 * ratio, 5 * ratio, 0, 0, Math.PI * 2);
        c.stroke();
      }
    }

    const pointOnScreen = (point: { x: number; y: number }) => ({ x: point.x * scale + offsetX, y: point.y * scale + offsetY });
    const squadOnScreen = (squad: Squad) => this.screenOf(squad, alpha);
    this.skillEffects.draw(c, now, squads, pointOnScreen, squadOnScreen, scale, ratio, false);
    const targets = new Set<number>();
    // The wall first, fallen stretches too, so armies stand in front of it.
    for (const squad of squads) if (isBarrier(squad)) this.drawWall(squad);
    for (const squad of squads) {
      if (squad.structure === 'TOWER' || squad.structure === 'CENTER') {
        const { x, y } = squadOnScreen(squad);
        const box = this.siegeArt?.buildingBox(squad, x, y, ratio, scale);
        if (box && this.siegeArt?.drawBuilding(c, squad, box)) {
          if (isActive(squad) && this.selectedTarget(squad)) {
            c.save();
            const base = czBuildingFootprint(rules, squad);
            const cx = base ? base.x * scale + offsetX : box.left + box.width / 2;
            const cy = base ? base.y * scale + offsetY : box.top + box.height * .85;
            const rx = base ? base.rx * scale + 3 * ratio : box.width * .59;
            const ry = base ? base.ry * scale + 2 * ratio : rx * .4;
            c.beginPath();
            c.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
            c.strokeStyle = '#47241f';
            c.lineWidth = 3 * ratio;
            c.stroke();
            c.strokeStyle = '#f3886e';
            c.lineWidth = 1.5 * ratio;
            c.stroke();
            c.restore();
          }
          if (isActive(squad) && (!this.czHighlands || this.selectedTarget(squad) || squad.hpPool < fullPool(squad))) this.drawSiegeBuildingLabel(squad, x, box.top + box.height, box.width);
          continue;
        }
      }
      if (!isActive(squad) || isBarrier(squad)) continue;
      if (art?.supports(squad)) {
        if (this.selectedTarget(squad)) targets.add(squad.id);
      } else this.drawSquad(squad, alpha);
    }
    art?.drawSoldiers(c, this.view, this.mySide, this.selected, targets);
    if (art) {
      for (const squad of squads) {
        if (!isActive(squad) || !art.supports(squad)) continue;
        if (this.battleView && !squad.heroId && !this.selected.has(squad.id) && !this.selectedTarget(squad)) continue;
        const { x, y } = this.screenOf(squad, alpha);
        if (this.camera && (x < 0 || x > this.canvas.width || y < 0 || y > this.canvas.height)) continue;
        if (rules.individualMelee) {
          if (this.showBodies) {
            const r = (squad.troopType === 'CAVALRY' ? 17 : 13) * scale;
            c.strokeStyle = squad.side === this.mySide ? '#a5e2da' : '#f9ac92';
            c.lineWidth = ratio; c.beginPath();
            c.ellipse(x, y, r, r, 0, 0, Math.PI * 2); c.stroke();
          }
          continue;
        }
        const palette = this.mine(squad) ? OWN : squad.side === this.mySide ? ALLY : ENEMY;
        if (this.czHighlands) {
          const targeted = this.selectedTarget(squad);
          if (!squad.heroId && !this.selected.has(squad.id) && !targeted) continue;
          const label = squad.heroId ? this.nameOf(squad) : formatNumber(headCount(squad));
          const cy = y + 8 * ratio;
          c.save();
          c.font = `bold ${11 * ratio}px Arial, sans-serif`;
          c.textAlign = 'center';
          c.lineJoin = 'round';
          c.lineWidth = 2.5 * ratio;
          c.strokeStyle = '#251e15';
          c.strokeText(label, x, cy);
          c.fillStyle = targeted ? '#ffad90' : '#f5eed2';
          c.fillText(label, x, cy);
          const w = Math.max(28 * ratio, c.measureText(label).width);
          c.fillStyle = '#2b231a';
          c.fillRect(x - w / 2, cy + 2 * ratio, w, 3 * ratio);
          c.fillStyle = squad.side === this.mySide ? '#8bba5d' : '#d25b46';
          c.fillRect(x - w / 2, cy + 3 * ratio, w * Math.min(1, squad.hpPool / fullPool(squad)), ratio);
          art.reserveBadge(squad.id, x, cy - 11 * ratio, w, 16 * ratio);
          c.restore();
          continue;
        }
        art.drawBanner(c, x, y, this.radius(squad) * (this.compactHud ? .56 : 1), ratio, palette, squad,
          this.selected.has(squad.id), squad.heroId ? this.nameOf(squad) : formatNumber(headCount(squad)));
      }
    }

    this.skillEffects.draw(c, now, squads, pointOnScreen, squadOnScreen, scale, ratio, true);
    this.siegeArt?.drawImpacts(c, now, pointOnScreen, ratio);
    for (const squad of squads) {
      if (isActive(squad)) this.skillEffects.drawBuffs(c, squad, squadOnScreen(squad), ratio);
    }

    this.effects = this.effects.filter((effect) => now - effect.born < effect.duration);
    for (const effect of this.effects) {
      const life = (now - effect.born) / effect.duration;
      if (life < 0) continue;
      const palette = effect.side === this.mySide ? OWN : ENEMY;
      const fromX = effect.fromX * scale + offsetX, fromY = effect.fromY * scale + offsetY;
      const toX = effect.toX * scale + offsetX, toY = effect.toY * scale + offsetY;
      c.globalAlpha = 1 - life;
      c.strokeStyle = palette.edge;
      if (effect.physical && effect.kind !== 'clash') {
        c.globalAlpha = .96;
        const travel = life;
        const distance = Math.hypot(toX - fromX, toY - fromY);
        const stone = effect.kind === 'stone';
        const arc = Math.min((stone ? 46 : 23) * ratio, distance * (stone ? 0.32 : 0.17));
        const x = fromX + (toX - fromX) * travel;
        const y = fromY + (toY - fromY) * travel - 4 * arc * travel * (1 - travel);
        const angle = Math.atan2(toY - fromY - 4 * arc * (1 - 2 * travel), toX - fromX);
        c.save();
        c.translate(x, y);
        if (stone) {
          c.fillStyle = '#b7ac93';
          c.strokeStyle = '#3a342b';
          c.lineWidth = ratio;
          c.beginPath();
          c.arc(0, 0, 3.2 * ratio, 0, Math.PI * 2);
          c.fill();
          c.stroke();
          c.restore();
          continue;
        }
        c.rotate(angle);
        c.strokeStyle = '#f5e1aa';
        c.lineWidth = 1.4 * ratio;
        c.beginPath();
        c.moveTo(-12 * ratio, 0);
        c.lineTo(0, 0);
        c.moveTo(-3 * ratio, -2 * ratio);
        c.lineTo(0, 0);
        c.lineTo(-3 * ratio, 2 * ratio);
        c.stroke();
        c.restore();
      } else if (effect.kind === 'arrow') {
        // A short streak flying from shooter to target.
        const head = life, tail = Math.max(0, head - 0.25);
        c.lineWidth = 2 * ratio;
        c.beginPath();
        c.moveTo(fromX + (toX - fromX) * tail, fromY + (toY - fromY) * tail);
        c.lineTo(fromX + (toX - fromX) * head, fromY + (toY - fromY) * head);
        c.stroke();
      } else {
        c.lineWidth = 3 * ratio;
        const midX = toX, midY = toY, size = (6 + 10 * life) * ratio;
        c.beginPath();
        c.moveTo(midX - size, midY - size); c.lineTo(midX + size, midY + size);
        c.moveTo(midX + size, midY - size); c.lineTo(midX - size, midY + size);
        c.stroke();
      }
    }
    c.globalAlpha = 1;

    this.floaters = this.floaters.filter((floater) => now - floater.born < FLOATER_MS);
    c.font = `700 ${13 * ratio}px 'Be Vietnam Pro', system-ui, sans-serif`;
    c.textAlign = 'center';
    for (const floater of this.floaters) {
      const life = (now - floater.born) / FLOATER_MS;
      if (life < 0) continue;
      c.globalAlpha = 1 - life;
      c.fillStyle = floater.color ?? (floater.side === this.mySide ? '#f09380' : '#f4d68c');
      const x = floater.x * scale + offsetX, y = floater.y * scale + offsetY - (30 + 26 * life) * ratio;
      c.strokeStyle = '#142021';
      c.lineWidth = 3 * ratio;
      c.strokeText(floater.text, x, y);
      c.fillText(floater.text, x, y);
    }
    c.globalAlpha = 1;

    if (this.drag?.moved) {
      c.strokeStyle = '#f4d68c';
      c.fillStyle = '#f4d68c22';
      c.lineWidth = ratio;
      const width = this.drag.x - this.drag.startX, height = this.drag.y - this.drag.startY;
      c.fillRect(this.drag.startX, this.drag.startY, width, height);
      c.strokeRect(this.drag.startX, this.drag.startY, width, height);
    }
  }

  private drawSquad(squad: Squad, alpha: number) {
    const c = this.context;
    const { ratio, scale, offsetX, offsetY } = this.view;
    const { x, y } = this.screenOf(squad, alpha);
    const radius = this.radius(squad);
    const palette = this.mine(squad) ? OWN : squad.side === this.mySide ? ALLY : ENEMY;
    c.save();
    if (!squad.structure) this.siegeArt?.depth?.clip(c, this.view, (x - offsetX) / scale, (y - offsetY) / scale, (radius + 7 * ratio) * 2);
    if (this.selected.has(squad.id)) {
      c.strokeStyle = '#f4d68c';
      c.lineWidth = 3 * ratio;
      c.beginPath();
      c.arc(x, y, radius + 5 * ratio, 0, Math.PI * 2);
      c.stroke();
    }
    c.fillStyle = palette.fill;
    c.strokeStyle = palette.edge;
    c.lineWidth = 2 * ratio;
    c.beginPath();
    // Walls stand square; armies are round.
    if (squad.structure) c.rect(x - radius, y - radius, radius * 2, radius * 2);
    else c.arc(x, y, radius, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    this.drawGlyph(squad.troopType, x, y, radius * 0.55, palette.text);
    c.restore();

    // Strength left, then the head count: the two things a commander reads at a glance.
    const share = squad.hpPool / (squad.initialQuantity * squad.unitHp);
    const barWidth = radius * 2, barY = y + radius + 5 * ratio;
    c.fillStyle = '#00000099';
    c.fillRect(x - radius, barY, barWidth, 4 * ratio);
    c.fillStyle = share > 0.5 ? '#9acb8a' : share > 0.25 ? '#f4d68c' : '#f09380';
    c.fillRect(x - radius, barY, barWidth * share, 4 * ratio);
    if (squad.heroId && squad.maxMp) {
      c.fillStyle = '#00000099';
      c.fillRect(x - radius, barY + 5 * ratio, barWidth, 3 * ratio);
      c.fillStyle = '#7fb2ff';
      c.fillRect(x - radius, barY + 5 * ratio, barWidth * Math.min(1, (squad.mp ?? 0) / squad.maxMp), 3 * ratio);
    }
    c.font = `600 ${11 * ratio}px 'Be Vietnam Pro', system-ui, sans-serif`;
    c.textAlign = 'center';
    c.lineWidth = 3 * ratio;
    c.strokeStyle = '#000000b0';
    const label = squad.heroId || squad.structure ? this.nameOf(squad) : formatNumber(headCount(squad));
    c.strokeText(label, x, barY + 16 * ratio);
    c.fillStyle = '#f0dbad';
    c.fillText(label, x, barY + 16 * ratio);
  }

  /**
   * A stretch of the city wall: dressed stone with crenellations along its outer face, the gate a
   * darker timber door. A fallen stretch is left as a broken outline of rubble anyone can walk over.
   */
  private drawWall(squad: Squad) {
    const c = this.context;
    const { ratio } = this.view;
    const box = this.wallBox(squad);
    const gate = squad.structure === 'GATE';
    const standing = isActive(squad);
    const enemy = squad.side !== this.mySide;
    if (this.siegeArt?.drawBarrier(c, squad, box, ratio, this.view.offsetY)) {
      if (standing && (gate || this.selectedTarget(squad))) {
        const labelX = squad.side === 1 ? box.left - box.width * 0.65 : box.left + box.width * 1.65;
        this.drawSiegeBuildingLabel(squad, labelX, box.top + box.height / 2 + 14 * ratio, 44 * ratio, squad.side === 1 ? 'right' : 'left');
      }
      return;
    }
    if (!standing) {
      c.strokeStyle = '#8c7a5a88';
      c.setLineDash([4 * ratio, 5 * ratio]);
      c.lineWidth = 1.5 * ratio;
      c.strokeRect(box.left, box.top, box.width, box.height);
      c.setLineDash([]);
      c.fillStyle = '#6b5c4433';
      for (let i = 0; i < 5; i++) {
        const y = box.top + ((i + 0.5) * box.height) / 5;
        c.fillRect(box.left + (i % 2 ? box.width * 0.15 : box.width * 0.45), y - 3 * ratio, box.width * 0.4, 6 * ratio);
      }
      return;
    }
    c.fillStyle = gate ? '#5b3e24' : '#7d725e';
    c.fillRect(box.left, box.top, box.width, box.height);
    // Courses of stone, or the planks of the gate.
    c.strokeStyle = gate ? '#3a2716' : '#5e5545';
    c.lineWidth = ratio;
    c.beginPath();
    const course = Math.max(8 * ratio, box.height / 14);
    for (let y = box.top + course; y < box.top + box.height; y += course) { c.moveTo(box.left, y); c.lineTo(box.left + box.width, y); }
    c.stroke();
    // Battlements on the face toward whoever is outside.
    const outside = squad.side === 1 ? box.left : box.left + box.width;
    const merlon = Math.max(3 * ratio, box.width * 0.22);
    c.fillStyle = gate ? '#7a5532' : '#a0947b';
    for (let y = box.top; y < box.top + box.height; y += merlon * 2) c.fillRect(squad.side === 1 ? outside - merlon * 0.6 : outside - merlon * 0.4, y, merlon, merlon);
    c.strokeStyle = this.selectedTarget(squad) ? '#f0a493' : enemy ? '#c9b48a' : '#9fd6ee';
    c.lineWidth = (this.selectedTarget(squad) ? 3 : 1.5) * ratio;
    c.strokeRect(box.left, box.top, box.width, box.height);
    if (gate) this.drawGlyph('GATE', box.left + box.width / 2, box.top + box.height / 2, Math.min(box.width * 0.4, 14 * ratio), '#f0dbad');
    // How much of it is left, down its inner side.
    const share = squad.hpPool / (squad.initialQuantity * squad.unitHp);
    const barX = squad.side === 1 ? box.left + box.width + 3 * ratio : box.left - 7 * ratio;
    c.fillStyle = '#00000099';
    c.fillRect(barX, box.top + 4 * ratio, 4 * ratio, box.height - 8 * ratio);
    c.fillStyle = share > 0.5 ? '#9acb8a' : share > 0.25 ? '#f4d68c' : '#f09380';
    const filled = (box.height - 8 * ratio) * share;
    c.fillRect(barX, box.top + 4 * ratio + (box.height - 8 * ratio - filled), 4 * ratio, filled);
    if (gate) {
      c.font = `600 ${11 * ratio}px 'Be Vietnam Pro', system-ui, sans-serif`;
      // On the outside of the wall, where the attacker looks for it, clear of the towers behind.
      const outsideLeft = squad.side === 1;
      c.textAlign = outsideLeft ? 'right' : 'left';
      c.lineWidth = 3 * ratio;
      c.strokeStyle = '#000000b0';
      const labelX = outsideLeft ? box.left - 6 * ratio : box.left + box.width + 6 * ratio;
      const labelY = box.top + box.height / 2 + 4 * ratio;
      c.strokeText(this.nameOf(squad), labelX, labelY);
      c.fillStyle = '#f0dbad';
      c.fillText(this.nameOf(squad), labelX, labelY);
      c.textAlign = 'center';
    }
  }

  private drawSiegeBuildingLabel(squad: Squad, x: number, y: number, width: number, align: CanvasTextAlign = 'center') {
    const c = this.context;
    const { ratio } = this.view;
    const share = squad.hpPool / (squad.initialQuantity * squad.unitHp);
    const target = this.selectedTarget(squad);
    c.save();
    c.font = `700 ${10 * ratio}px 'Be Vietnam Pro', system-ui, sans-serif`;
    c.textAlign = align;
    c.lineWidth = 3 * ratio;
    c.strokeStyle = '#131711';
    c.fillStyle = target ? '#ffe1a0' : '#f0e4ca';
    const label = this.nameOf(squad);
    const labelWidth = c.measureText(label).width + 6 * ratio;
    this.battleArt.reserveBadge(squad.id, align === 'center' ? x : x + (align === 'left' ? .5 : -.5) * labelWidth,
      y - 2 * ratio, labelWidth, 21 * ratio);
    c.strokeText(label, x, y + 10 * ratio);
    c.fillText(label, x, y + 10 * ratio);
    const bar = Math.max(32 * ratio, Math.min(width, 66 * ratio));
    const left = align === 'right' ? x - bar : align === 'left' ? x : x - bar / 2;
    c.fillStyle = '#1b1916';
    c.fillRect(left, y + 14 * ratio, bar, 4 * ratio);
    c.fillStyle = share > 0.5 ? '#b8c98c' : share > 0.25 ? '#edc276' : '#ed866c';
    c.fillRect(left, y + 14 * ratio, bar * share, 3 * ratio);
    if (target) {
      c.strokeStyle = '#ffe1a0';
      c.lineWidth = ratio;
      c.strokeRect(left - ratio, y + 13 * ratio, bar + 2 * ratio, 6 * ratio);
    }
    c.restore();
  }

  /** Whether one of the selected squads has been told to attack this one. */
  private selectedTarget(squad: Squad) {
    for (const id of this.selected) {
      const order = this.session.state.squads[id]?.order;
      if (order?.type === 'ATTACK' && order.targetId === squad.id) return true;
    }
    return false;
  }

  /** One plain mark per troop type, so squads read apart without relying on colour. */
  private drawGlyph(troopType: string, x: number, y: number, size: number, colour: string) {
    const c = this.context;
    c.strokeStyle = colour;
    c.fillStyle = colour;
    c.lineWidth = Math.max(2, size * 0.18);
    c.lineCap = 'round';
    c.beginPath();
    if (troopType === 'FOOT') {
      c.moveTo(x, y - size); c.lineTo(x, y + size * 0.7);
      c.moveTo(x - size * 0.5, y + size * 0.3); c.lineTo(x + size * 0.5, y + size * 0.3);
    } else if (troopType === 'PIKE') {
      c.moveTo(x - size * 0.7, y + size); c.lineTo(x + size * 0.7, y - size);
      c.moveTo(x + size * 0.7, y - size); c.lineTo(x + size * 0.2, y - size * 0.8);
      c.moveTo(x + size * 0.7, y - size); c.lineTo(x + size * 0.55, y - size * 0.45);
    } else if (troopType === 'ARCHER') {
      c.arc(x - size * 0.3, y, size, -Math.PI / 2.4, Math.PI / 2.4);
      c.moveTo(x - size * 0.9, y); c.lineTo(x + size * 0.9, y);
    } else if (troopType === 'CAVALRY') {
      c.arc(x, y + size * 0.1, size * 0.8, Math.PI, 0);
      c.moveTo(x - size * 0.8, y + size * 0.1); c.lineTo(x - size * 0.8, y + size * 0.9);
      c.moveTo(x + size * 0.8, y + size * 0.1); c.lineTo(x + size * 0.8, y + size * 0.9);
    } else if (troopType === 'SIEGE') {
      c.rect(x - size * 0.8, y - size * 0.1, size * 1.6, size * 0.7);
      c.moveTo(x - size * 0.5, y - size * 0.1); c.lineTo(x + size * 0.7, y - size);
    } else if (troopType === 'TOWER') {
      // Battlements.
      c.moveTo(x - size * 0.7, y + size); c.lineTo(x - size * 0.7, y - size * 0.6);
      c.lineTo(x - size * 0.35, y - size * 0.6); c.lineTo(x - size * 0.35, y - size);
      c.lineTo(x + size * 0.35, y - size); c.lineTo(x + size * 0.35, y - size * 0.6);
      c.lineTo(x + size * 0.7, y - size * 0.6); c.lineTo(x + size * 0.7, y + size);
    } else if (troopType === 'CENTER') {
      // A keep with a banner.
      c.rect(x - size * 0.8, y - size * 0.2, size * 1.6, size * 1.1);
      c.moveTo(x, y - size * 0.2); c.lineTo(x, y - size);
      c.lineTo(x + size * 0.6, y - size * 0.8); c.lineTo(x, y - size * 0.6);
    } else if (troopType === 'GATE') {
      // An arched door with its bar.
      c.moveTo(x - size * 0.7, y + size); c.lineTo(x - size * 0.7, y - size * 0.2);
      c.arc(x, y - size * 0.2, size * 0.7, Math.PI, 0);
      c.lineTo(x + size * 0.7, y + size);
      c.moveTo(x - size * 0.7, y + size * 0.3); c.lineTo(x + size * 0.7, y + size * 0.3);
    } else if (troopType === 'HERO') {
      for (let i = 0; i < 5; i++) {
        const angle = -Math.PI / 2 + (i * 4 * Math.PI) / 5;
        c[i === 0 ? 'moveTo' : 'lineTo'](x + Math.cos(angle) * size, y + Math.sin(angle) * size);
      }
      c.closePath();
    } else {
      c.moveTo(x, y - size); c.lineTo(x + size * 0.8, y); c.lineTo(x, y + size); c.lineTo(x - size * 0.8, y); c.closePath();
    }
    c.stroke();
    c.lineCap = 'butt';
  }

  private drawMinimap() {
    drawBattleMinimap(this.minimap, this.session.state, this.mySide, this.selected, this.terrain?.image, this.visibleField, c => {
      if (!this.siegeArt?.depth?.ruinsMask) return;
      const { rules, squads } = this.session.state;
      const scale = this.minimap.width / rules.width;
      c.save();
      c.scale(1, this.minimap.height / rules.height / scale);
      this.siegeArt.drawTerrainDamage(c, squads, { offsetX: 0, offsetY: 0, scale });
      c.restore();
    }, this.selectedTrails(), this.contactAlert);
  }

  private refreshHud() {
    const { squads } = this.session.state;
    const active = this.live();
    const first = squads[active[0]];
    if (this.selectionPortraitSquad !== first?.id) {
      this.selectionPortraitSquad = first?.id;
      const face = first && this.czHighlands && this.portraitOf(first);
      const portrait = face ? el('img', { attrs: { src: face, alt: '' } }) : first && this.rosterPortrait(first);
      this.selectionPortrait.replaceChildren(...(portrait ? [portrait] : []));
    }
    this.selectionName.textContent = first ? this.nameOf(first) : t('Chọn quân');
    this.selectionName.title = this.selectionName.textContent;
    this.selectionCount.textContent = first
      ? active.length > 1 ? t('{0} đội đã chọn', active.length)
        : first.heroId ? this.compactHud ? `HP ${formatNumber(first.hpPool)} / ${formatNumber(fullPool(first))}` : `${first.mp ?? 0} MP`
          : formatNumber(headCount(first))
      : '';
    if (this.compactHud) {
      this.selectionMana.textContent = active.length === 1 && first?.heroId ? `${first.mp} / ${first.maxMp} MP` : '';
    }
    if (this.czHighlands) {
      const single = active.length === 1 && first;
      this.selectionCount.style.setProperty('--battle-fill', `${single ? Math.max(0, Math.min(100, first.hpPool / Math.max(1, fullPool(first)) * 100)) : 0}%`);
      this.selectionCount.classList.toggle('has-health', Boolean(single));
      if (single) this.selectionCount.textContent = `HP ${formatNumber(first.hpPool)} / ${formatNumber(fullPool(first))}`;
      this.selectionMana.textContent = single && first.heroId ? `MP ${first.mp ?? 0} / ${first.maxMp ?? 0}` : '';
      this.selectionMana.style.setProperty('--battle-fill', `${single && first.heroId ? Math.max(0, Math.min(100, (first.mp ?? 0) / Math.max(1, first.maxMp ?? 0) * 100)) : 0}%`);
    }
    if (this.czSiege) {
      const stats = active.length === 1 && first ? [
        t('Công {0}', formatNumber(effectiveStat(first, 'attack'))),
        t('Thủ {0}', formatNumber(effectiveStat(first, 'defense'))),
        t('Tầm đánh {0}', formatNumber(profileOf(this.session.state.rules, first.troopType).range)),
      ].join(' · ') : '';
      const order = first?.order;
      const target = active.length === 1 && order?.type === 'ATTACK' ? squads[order.targetId] : undefined;
      const detail = target && isActive(target) ? t('Mục tiêu {0} · HP {1}/{2}', this.nameOf(target),
        formatNumber(target.hpPool), formatNumber(fullPool(target))) : '';
      const text = [stats, detail].filter(Boolean).join(' · ');
      if (this.selectionStats.textContent !== text) this.selectionStats.textContent = text;
      this.selectionStats.title = text;
    }
    for (const [id, button] of this.siegeTargets) {
      const target = squads[id];
      button.disabled = !active.length || !isActive(target) || this.handOverButton.disabled;
      const hp = this.siegeHealth.get(id);
      if (hp) {
        const percent = Math.ceil(100 * target.hpPool / Math.max(1, fullPool(target)));
        hp.value = percent;
        hp.title = `HP ${formatNumber(target.hpPool)} / ${formatNumber(fullPool(target))}`;
      }
    }
    this.drawMinimap();
    if (this.session.state.rules.individualMelee) {
      const counts = [0, 0];
      for (const [id, tick] of this.contacts) {
        if (tick + this.session.state.rules.ticksPerSecond <= this.session.state.tick) this.contacts.delete(id);
        else counts[squads[id].side]++;
      }
      const rally = this.session.state.rules.rally;
      if (rally) {
        const state = this.session.state;
        const held = Math.floor((state.rallyTicks ?? 0) / state.rules.ticksPerSecond);
        this.engagement.textContent = `Tại cờ: ${rallyCount(state)}/${rally.required} kỵ binh · Giữ cờ: ${held}/${rally.holdTicks/state.rules.ticksPerSecond} giây`;
      } else this.engagement.textContent = `Chọn ${active.length} lính · Vừa ra đòn: ta ${counts[this.mySide]}, địch ${counts[1-this.mySide]}`;
    }
    if (!active.length && this.advancing) this.setAdvance(false);
    if (this.siegeArt) {
      const barriers = squads.filter(isBarrier);
      const breached = barriers.filter(squad => !isActive(squad)).length;
      const keep = squads.find(squad => squad.structure === 'CENTER');
      const towers = squads.filter(squad => squad.structure === 'TOWER');
      const summary = this.czHighlands ? [
        t('Tháp {0}/{1}', towers.filter(isActive).length, towers.length),
        ...(keep ? [t('Thành chính {0}%', Math.ceil(100 * keep.hpPool / Math.max(1, fullPool(keep))))] : []),
      ].join(' · ')
        : breached ? t('Lối mở: {0}', breached)
        : barriers.length ? t('Tuyến thành còn nguyên') : '';
      if (this.siegeSummary.textContent !== summary) this.siegeSummary.textContent = summary;
    }
    this.timer.textContent = formatDuration(this.session.secondsLeft);
    this.timer.classList.toggle('low', this.session.secondsLeft <= 30);
    const totals = [0, 0];
    for (const [side, count, bar] of [[this.mySide, this.ownCount, this.ownBar], [1 - this.mySide, this.enemyCount, this.enemyBar]] as const) {
      // Soldiers only: a hero's bodyguard and the walls aren't part of an army's head count.
      const mine = squads.filter((squad) => squad.side === side && !squad.heroId && !squad.structure);
      const left = mine.reduce((sum, squad) => sum + (squad.escaped ? 0 : headCount(squad)), 0);
      const initial = mine.reduce((sum, squad) => sum + squad.initialQuantity, 0);
      totals[side] = left;
      count.textContent = `${formatNumber(left)} / ${formatNumber(initial)}`;
      bar.style.width = `${initial ? (left / initial) * 100 : 0}%`;
    }
    if (this.compactHud) {
      const total = totals[0] + totals[1];
      this.ownBar.style.width = total ? `${100 * totals[this.mySide] / total}%` : '0%';
      this.enemyBar.style.width = total ? `${100 * totals[1 - this.mySide] / total}%` : '0%';
      if (this.bossId !== undefined) {
        const boss = squads[this.bossId];
        this.bossHealth.textContent = `${formatNumber(boss.hpPool)} / ${formatNumber(fullPool(boss))} HP`;
        if (this.bossTarget) this.bossTarget.disabled = !active.length || !isActive(boss) || this.handOverButton.disabled;
      }
    }
    for (const squad of squads) {
      const card = this.cards.get(squad.id);
      if (!card) continue;
      const gone = !isActive(squad);
      card.count.textContent = squad.escaped ? t('Đã rút') : gone ? (squad.heroId ? t('Đã ngã') : squad.structure ? t('Đã phá') : t('Đã mất'))
        : squad.heroId ? this.czHighlands ? '★' : `${Math.ceil((squad.hpPool / (squad.initialQuantity * squad.unitHp)) * 100)}% · ${squad.mp ?? 0} MP`
        : squad.structure ? `${Math.ceil((squad.hpPool / (squad.initialQuantity * squad.unitHp)) * 100)}%` : formatNumber(headCount(squad));
      card.bar.style.width = `${gone ? 0 : (squad.hpPool / (squad.initialQuantity * squad.unitHp)) * 100}%`;
      card.button.title = `${this.nameOf(squad)} · ${card.count.textContent}`;
      card.button.setAttribute('aria-label', card.button.title);
      card.button.disabled = gone;
      card.button.classList.toggle('selected', this.selected.has(squad.id));
      if (this.mine(squad)) card.button.setAttribute('aria-pressed', String(this.selected.has(squad.id)));
    }
    const ticksPerSecond = this.session.state.rules.ticksPerSecond;
    for (const { heroId, index, button, cooldown } of this.skillButtons) {
      const hero = squads[heroId];
      const skill = hero?.skills?.[index];
      if (!skill) continue;
      const ready = canCast(hero, index) && !this.handOverButton.disabled;
      button.disabled = !isActive(hero) || this.handOverButton.disabled;
      button.classList.toggle('unready', !ready);
      const aiming = this.aiming?.heroId === heroId && this.aiming.index === index;
      button.classList.toggle('aiming', aiming);
      button.setAttribute('aria-pressed', String(aiming));
      cooldown.textContent = skill.cooldown > 0 ? `${Math.ceil(skill.cooldown / ticksPerSecond)}s` : '';
    }
    const none = this.live().length === 0;
    for (const button of this.commandButtons) if (!this.handOverButton.disabled) button.disabled = none;
  }

  private finish(result: BattleResult, report: InitiateBattleResponse | null) {
    if (this.destroyed) return;
    this.refreshHud();
    this.draw(performance.now(), 1);
    const banner = el('div', { className: `battlefield-result ${result.toLowerCase()}`, text: result === 'VICTORY' ? t('CHIẾN THẮNG') : result === 'DEFEAT' ? t('THẤT BẠI') : t('HÒA') });
    this.stage.appendChild(banner);
    this.say(banner.textContent ?? '');
    // A beat to take the field in before the report covers it.
    this.reportTimer = window.setTimeout(() => this.options.onEnd(result, report), 1400);
  }
}
