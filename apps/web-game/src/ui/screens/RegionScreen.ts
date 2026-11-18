import { buildingEra } from '../../game/art/building-style';
import { el } from '../dom';
import { t } from '../../i18n';
import { npcLevelLabel } from '../components/npc-label';
import { bindDialog } from '../components/dialog';
import { WorldDetailMap, type DetailEntity } from '../components/world-detail-map';
import { Minimap } from '../components/minimap';
import { mineSummary, depositDetails } from '../components/region-details';
import { appendCampInfo } from '../components/camp-info';
import { marchForm, sendMarch, type MarchContext, type MarchTarget } from '../components/march-form';
import { regionApi, type RegionOverview } from '../../services/api/region-api';
import { progressionApi, type ProgressionState } from '../../services/api/progression-api';
import { armyApi } from '../../services/api/army-api';
import { heroApi } from '../../services/api/hero-api';
import { marchApi, type March } from '../../services/api/march-api';
import { eventBus } from '../../app/event-bus';
import { BUILDING_LABELS, RESOURCE_LABELS } from '../../types/game.types';
import '../styles/region.css';

/** A city's private countryside. No World objects or World-coordinate hit testing. */
export class RegionScreen {
  readonly element = el('section', { className: 'world-map-overlay region-screen', attrs: { 'data-map-context': 'region', 'data-presentation': 'detail' } });
  private header = el('header', { className: 'world-header' });
  private heading = el('h2', { text: t('Vùng quanh thành') });
  private stage = el('div', { className: 'world-stage', attrs: { tabindex: '0', 'aria-label': t('Bản đồ ngoại thành riêng. Dùng phím mũi tên để di chuyển.') } });
  private map = new WorldDetailMap();
  private details = el('section', { className: 'world-details visible region-details' });
  private status = el('p', { className: 'region-status', attrs: { role: 'status' } });
  private retry = el('button', { className: 'small-btn', text: t('Thử lại') });
  private overviewBox = el('div');
  private list = el('div', { className: 'region-object-list' });
  private minimap = new Minimap({ label: t('Bản đồ nhỏ ngoại thành'), onNavigate: p => { if (this.data) { this.center = { x: p.x * (this.data.width - 1), y: p.y * (this.data.height - 1) }; this.redraw(); } } });
  private data: RegionOverview | null = null;
  private progression: ProgressionState | null = null;
  private context: MarchContext = { army: [], heroes: [], rules: null, heroRules: null, pickedHeroes: new Set(), sendAmounts: new Map() };
  private marches: March[] = [];
  private selected: { kind: 'deposit' | 'mob'; id: string } | null = null;
  private releaseDetail = () => {};
  private releaseDialog: () => void;
  private releaseProgress: () => void;
  private resize: ResizeObserver;
  private events = new AbortController();
  private timer: number | null = null;
  private disposed = false;
  private refreshing = false;
  private center = { x: 11.5, y: 11.5 };
  private scale = .8;
  private pointer: { id: number; x: number; y: number } | null = null;

  constructor(private navigation: { onCity: () => void; onWorld: () => void; sharedChrome?: boolean }) {
    const close = el('button', { className: 'side-panel-close', text: '×', attrs: { 'aria-label': t('Về thành') } });
    close.onclick = navigation.onCity;
    this.header.append(this.heading, close);
    const tools = el('nav', { className: 'world-tools', attrs: { 'aria-label': t('Điều khiển ngoại thành') } });
    const action = (name: string, run: () => void) => { const b = el('button', { className: 'small-btn', text: name }); b.onclick = run; tools.append(b); };
    action(t('Vào thành'), navigation.onCity);
    action(t('Ra thế giới'), navigation.onWorld);
    action('−', () => { this.scale = Math.max(.35, this.scale - .15); this.redraw(); });
    action('+', () => { this.scale = Math.min(1.8, this.scale + .15); this.redraw(); });
    tools.querySelectorAll('button').forEach(b => { if (b.textContent === '−') b.setAttribute('aria-label', t('Thu nhỏ')); if (b.textContent === '+') b.setAttribute('aria-label', t('Phóng to')); });
    action(t('Toàn cảnh'), () => this.fit());
    action(t('Làm mới'), () => void this.refresh());
    this.retry.onclick = () => void this.refresh(); this.retry.hidden = true;
    const state = el('div', { className: 'world-load-state' }); state.append(this.status, this.retry);
    const workspace = el('div', { className: 'world-workspace' });
    const sidebar = el('aside', { className: 'world-sidebar' });
    sidebar.append(this.details, this.overviewBox, this.minimap.element, this.list);
    this.stage.dataset.presentation = 'detail'; this.stage.append(this.map.element);
    workspace.append(this.stage, sidebar); this.element.append(this.header, tools, state, workspace);
    this.releaseDialog = navigation.sharedChrome ? () => {} : bindDialog(this.element, this.element, this.heading, navigation.onCity);
    const stopProgress = eventBus.on('progress:changed', () => void this.refresh());
    const stopHeroes = eventBus.on('heroes:changed', () => void this.refresh());
    this.releaseProgress = () => { stopProgress(); stopHeroes(); };
    this.resize = new ResizeObserver(() => this.redraw()); this.resize.observe(this.stage);
    const signal = this.events.signal;
    this.stage.addEventListener('keydown', e => {
      const moves: Record<string, [number, number]> = { ArrowLeft: [-70, 0], ArrowRight: [70, 0], ArrowUp: [0, -50], ArrowDown: [0, 50] };
      if (e.target !== this.stage || !moves[e.key]) return;
      e.preventDefault(); this.center = this.map.drag(...moves[e.key]); this.clamp(); this.redraw();
    }, { signal });
    this.stage.addEventListener('pointerdown', e => { if (e.button || (e.target as HTMLElement).closest('button')) return; this.pointer = { id: e.pointerId, x: e.clientX, y: e.clientY }; this.stage.setPointerCapture(e.pointerId); }, { signal });
    this.stage.addEventListener('pointermove', e => { const p = this.pointer; if (!p || p.id !== e.pointerId) return; this.center = this.map.drag(e.clientX - p.x, e.clientY - p.y); this.clamp(); p.x = e.clientX; p.y = e.clientY; this.redraw(); }, { signal });
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) this.stage.addEventListener(name, () => { this.pointer = null; }, { signal });
    this.stage.addEventListener('wheel', e => { e.preventDefault(); this.scale = Math.max(.35, Math.min(1.8, this.scale * (e.deltaY > 0 ? .9 : 1.1))); this.redraw(); }, { passive: false, signal });
    void this.refresh();
  }
  get chrome() { return { minimap: this.minimap.element, tools: this.element.querySelector<HTMLElement>('.world-tools')! }; }
  focusHome() { this.fit(); }
  private clamp() { if (this.data) this.center = { x: Math.max(0, Math.min(this.data.width - 1, this.center.x)), y: Math.max(0, Math.min(this.data.height - 1, this.center.y)) }; }
  private fit() {
    if (!this.data) return;
    this.center = { x: (this.data.width - 1) / 2, y: (this.data.height - 1) / 2 };
    // Fit the complete diamond without changing the Region's coordinate system.
    this.scale = Math.max(.15, Math.min(1, this.stage.clientWidth / ((this.data.width + this.data.height) * 64), this.stage.clientHeight / ((this.data.width + this.data.height) * 32)));
    this.redraw();
  }
  private async refresh() {
    if (this.refreshing || this.disposed) return;
    this.refreshing = true; this.retry.disabled = true; this.status.textContent = t('Đang cập nhật ngoại thành…');
    if (this.timer !== null) window.clearTimeout(this.timer);
    try {
      const [data, progression, army, heroes, marches] = await Promise.all([regionApi.overview(), progressionApi.getState(), armyApi.getAll(), heroApi.overview(), marchApi.overview()]);
      if (this.disposed) return;
      const first = !this.data; this.data = data; this.progression = progression;
      this.context.army = army.units.filter(u => u.quantity > 0); this.context.heroes = heroes.heroes;
      this.context.rules = data.params; this.context.heroRules = { ...marches.heroRules, ...data.heroRules };
      this.marches = marches.marches.filter(m => m.coordinateSpace === 'REGION' && m.status !== 'DONE' && m.status !== 'RALLIED');
      this.overviewBox.replaceChildren(mineSummary(data)); this.populateList();
      this.status.textContent = t('Ngoại thành riêng · tọa độ và hành quân nội vùng'); this.retry.hidden = true;
      if (first) { this.center = { x: (data.city.x*2+data.city.width-1)/2, y: (data.city.y*2+data.city.height-1)/2 }; this.scale = this.stage.clientWidth < 620 ? .65 : .85; }
      this.redraw();
      // Keep a partially filled march form intact while refreshing background data.
      if (!this.details.contains(document.activeElement)) this.showSelection();
    } catch {
      if (!this.disposed) { this.status.textContent = t('Chưa cập nhật được ngoại thành. Dữ liệu đã tải vẫn được giữ.'); this.retry.hidden = false; }
    } finally { this.refreshing = false; this.retry.disabled = false; if (!this.disposed) this.timer = window.setTimeout(() => void this.refresh(), 10000); }
  }
  private populateList() {
    if (!this.data) return;
    const details = el('details'); details.open = (this.list.querySelector('details') as HTMLDetailsElement | null)?.open ?? true; details.append(el('summary', { text: t('Mỏ và quái quanh thành') }));
    for (const d of this.data.deposits) this.appendLocation(details, BUILDING_LABELS[d.buildingCode] ?? d.buildingCode, d.x, d.y, 'deposit', d.id);
    for (const m of this.data.mobs) this.appendLocation(details, `${m.name} · ${npcLevelLabel(m)}`, m.x, m.y, 'mob', m.id);
    this.list.replaceChildren(details);
  }
  private appendLocation(parent: HTMLElement, name: string, x: number, y: number, kind: 'deposit' | 'mob', id: string) {
    const b = el('button', { className: 'small-btn region-locate', text: `${name} · ${x}:${y}`, attrs: { 'data-region-id': id } });
    b.onclick = () => { this.center = { x, y }; this.scale = 1; this.select(kind, id); }; parent.append(b);
  }
  private select(kind: 'deposit' | 'mob', id: string) { this.selected = { kind, id }; this.showSelection(); this.redraw(); }
  private showSelection() {
    this.releaseDetail(); this.releaseDetail = () => {}; this.details.replaceChildren();
    const data = this.data; if (!data) return;
    if (!this.selected) { this.details.append(el('h3', { text: t('Ngoại thành của bạn') }), el('p', { text: t('Chọn mỏ để xây hoặc nâng cấp; chọn quái để xuất quân. Bấm thành ở giữa để vào nội thành.') })); return; }
    const { kind, id } = this.selected;
    if (kind === 'deposit') {
      const d = data.deposits.find(d => d.id === id); if (!d) return;
      this.details.append(el('h3', { text: BUILDING_LABELS[d.buildingCode] ?? d.buildingCode }), el('p', { text: t('Tọa độ nội vùng: {0}:{1}', d.x, d.y) }));
      const card = depositDetails(d, data, this.progression, () => void this.refresh()); this.details.append(card.element); this.releaseDetail = card.destroy;
    } else {
      const mob = data.mobs.find(m => m.id === id); if (!mob) return;
      this.details.append(el('h3', { text: `${mob.name} · ${npcLevelLabel(mob)}` }), el('p', { text: t('Tọa độ nội vùng: {0}:{1}', mob.x, mob.y) }));
      appendCampInfo(this.details, mob);
      const order: MarchTarget = { distance: mob.distance, secondsOneWay: mob.secondsOneWay, cooldownSeconds: mob.cooldownRemainingSeconds, cooldownLabel: t('Hồi sinh'), underway: Boolean(mob.marchArrivesAt), spent: false, verb: t('Xuất quân'), blocked: data.permissions.canInteract ? undefined : t('Chỉ chủ thành được tương tác với mỏ và quái này.'), send: (units, heroes) => marchApi.send(mob.id, units, heroes, mob.worldSpotId) };
      this.details.append(marchForm(this.context, order, button => { button.disabled = true; void sendMarch(this.context, order.send).then(sent => { if (sent) void this.refresh(); else if (!this.disposed) this.showSelection(); }); }));
    }
  }
  private redraw() {
    const data = this.data; if (!data || this.disposed) return;
    const civilization = document.body.dataset.civ?.toUpperCase() ?? 'ROME';
    const city = { x: (data.city.x * 2 + data.city.width - 1) / 2, y: (data.city.y * 2 + data.city.height - 1) / 2 };
    const entities: DetailEntity[] = [{ id: 'region-home', ...city, name: t('Vào thành'), kind: 'city', buildingCode: 'TOWN_HALL', relation: 'own', civilization, onSelect: this.navigation.onCity }];
    for (const d of data.deposits) entities.push({ id: `deposit-${d.id}`, x: d.x, y: d.y, name: d.building ? BUILDING_LABELS[d.buildingCode] : t('Mỏ {0} trống', (RESOURCE_LABELS[d.resource] ?? d.resource).toLowerCase()), kind: d.building ? 'mine' : 'deposit', level: d.building?.level, buildingCode: d.buildingCode, civilization, relation: 'own', selected: this.selected?.id === d.id, onSelect: () => this.select('deposit', d.id) });
    for (const m of data.mobs) { const codes = Object.keys(m.composition); entities.push({ id: `mob-${m.id}`, x: m.x, y: m.y, name: m.name, level: m.level, kind: 'camp', actor: codes.some(c => c.includes('ELEPHANT')) ? 'elephant' : codes.some(c => c.includes('BOAR')) ? 'boar' : codes.some(c => c.includes('WOLF')) ? 'wolf' : 'barbarian', muted: m.cooldownRemainingSeconds > 0, selected: this.selected?.id === m.id, onSelect: () => this.select('mob', m.id) }); }
    for (const m of this.marches) entities.push({ id: `region-march-${m.id}`, ...m.from, name: m.campName, kind: 'army', relation: 'own', move: { from: m.status === 'RETURNING' ? m.to : m.from, to: m.status === 'RETURNING' ? m.from : m.to, startsAt: Date.parse(m.status === 'RETURNING' ? m.arrivesAt : m.departedAt), endsAt: Date.parse(m.status === 'RETURNING' ? m.returnsAt ?? m.arrivesAt : m.arrivesAt) }, onSelect: () => { if (m.npcEnemyId) this.select('mob', m.npcEnemyId); } });
    this.map.setData({ size: {width:data.width,height:data.height}, terrainUrl:`/assets/scenery/${civilization.toLowerCase()}-city-v2.webp`, era: buildingEra(this.progression?.age.code), entities, fields: [], civilization, labels: true, influence: false, political: false, territory: 'all', tile: (x, y) => ({ land: x >= 0 && y >= 0 && x < data.width && y < data.height, owner: civilization }) });
    this.map.setView(this.center, this.scale, this.stage.clientWidth, this.stage.clientHeight);
    this.minimap.setData({ width: data.width, height: data.height, viewport: this.map.bounds, markers: entities.filter(e => !e.move).map(e => ({ x: e.x, y: e.y, label: e.name, color: e.kind === 'camp' ? '#daaa68' : '#8bc489' })) });
  }
  destroy() { this.disposed = true; if (this.timer !== null) clearTimeout(this.timer); this.events.abort(); this.resize.disconnect(); this.releaseProgress(); this.releaseDetail(); this.releaseDialog(); this.minimap.destroy(); this.map.destroy(); this.element.remove(); }
}
