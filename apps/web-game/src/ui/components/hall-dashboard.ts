import { el, formatNumber as n, formatDuration } from '../dom';
import { t } from '../../i18n';
import { playerApi } from '../../services/api/player-api';
import { cityApi } from '../../services/api/city-api';
import { progressionApi } from '../../services/api/progression-api';
import { heroApi } from '../../services/api/hero-api';
import { religionApi } from '../../services/api/religion-api';
import { tradeApi } from '../../services/api/trade-api';
import { eventBus } from '../../app/event-bus';
import { marchApi } from '../../services/api/march-api';
import type { HallNavigation, HallPanel } from '../screens/HallScreen';

const loaders = {
  player: () => playerApi.getOverview(), city: () => cityApi.getOverview(),
  operations: () => progressionApi.getState(), heroes: () => heroApi.overview(),
  missionaries: () => religionApi.overview(), merchants: () => tradeApi.overview(),
  marches: () => marchApi.overview(),
};
type Source = keyof typeof loaders;
type Data = { [K in Source]?: Awaited<ReturnType<typeof loaders[K]>> };
const tabs = [ ['city', 'Thành trì'], ['heroes', 'Anh hùng'], ['missionaries', 'Giáo sĩ'], ['merchants', 'Thương nhân'] ] as const;
type Tab = typeof tabs[number][0];

/** Read-only operations view. Every action delegates to an existing management panel. */
export class HallDashboard {
  readonly element = el('div', { className: 'hall-dashboard' });
  private data: Data = {};
  private errors = new Set<Source>();
  private busy = false;
  private destroyed = false;
  private generation = 0;
  private tab: Tab = 'city';
  private updatedAt: Date | null = null;
  private readonly events = new AbortController();
  private readonly refreshButton = el('button', { text: t('Làm mới'), attrs: { type: 'button' } });
  private readonly status = el('p', { attrs: { role: 'status', 'aria-live': 'polite' } });
  private readonly summary = el('section', { attrs: { 'aria-label': t('Chủ thành') } });
  private readonly queues = el('section', { attrs: { 'aria-label': t('Hoạt động') } });
  private readonly roster = el('div', { className: 'hall-roster' });
  private readonly unsubscribeProgress: () => void;
  private readonly tickHandle: number;
  private readonly tabButtons: HTMLButtonElement[] = [];

  constructor(private readonly onOpen: (panel: HallPanel) => void, private readonly navigation?: HallNavigation) {
    const toolbar = el('div', { className: 'hall-toolbar' });
    toolbar.append(this.status, this.refreshButton);
    this.refreshButton.addEventListener('click', () => void this.refresh(), { signal: this.events.signal });
    const tablist = el('div', { className: 'hall-tabs', attrs: { role: 'tablist', 'aria-label': t('Vương quốc') } });
    tabs.forEach(([key, label], index) => {
      const button = el('button', { text: t(label), attrs: { type: 'button', role: 'tab', id: `hall-tab-${key}`, 'aria-controls': `hall-roster-${key}` } });
      button.addEventListener('click', () => this.select(key), { signal: this.events.signal });
      button.addEventListener('keydown', event => {
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : -1;
        if (next < 0) return;
        event.preventDefault(); this.select(tabs[next][0]); this.tabButtons[next].focus();
      }, { signal: this.events.signal });
      this.tabButtons.push(button); tablist.append(button);
      this.roster.append(el('section', { attrs: { role: 'tabpanel', id: `hall-roster-${key}`, 'aria-labelledby': `hall-tab-${key}`, tabindex: '0' } }));
    });
    this.element.append(toolbar, this.summary, this.queues, tablist, this.roster);
    this.select(this.tab);
    this.tickHandle = window.setInterval(() => this.tick(), 1000);
    this.unsubscribeProgress = eventBus.on('progress:changed', () => void this.refresh());
    void this.refresh();
  }

  focus() {
    this.tabButtons[tabs.findIndex(([key]) => key === this.tab)]?.focus();
  }

  private select(tab: Tab) {
    this.tab = tab;
    tabs.forEach(([key], i) => {
      this.tabButtons[i].setAttribute('aria-selected', String(key === tab));
      this.tabButtons[i].tabIndex = key === tab ? 0 : -1;
      (this.roster.children[i] as HTMLElement).hidden = key !== tab;
    });
  }

  async refresh() {
    if (this.busy || this.destroyed) return;
    this.busy = true;
    const generation = ++this.generation;
    this.refreshButton.disabled = true;
    this.refreshButton.textContent = t('Đang tải...');
    this.element.setAttribute('aria-busy', 'true');
    this.status.textContent = t('Đang tải...');
    this.render();
    const results = await Promise.allSettled((Object.keys(loaders) as Source[]).map(async key => {
      const value = await loaders[key]();
      return { key, value };
    }));
    if (this.destroyed || generation !== this.generation) return;
    const keys = Object.keys(loaders) as Source[];
    results.forEach((result, i) => {
      const key = keys[i];
      if (result.status === 'fulfilled') {
        Object.assign(this.data, { [key]: result.value.value }); this.errors.delete(key);
      } else this.errors.add(key);
    });
    this.busy = false;
    if (results.some(result => result.status === 'fulfilled')) this.updatedAt = new Date();
    this.refreshButton.disabled = false;
    this.refreshButton.textContent = t('Làm mới');
    this.element.setAttribute('aria-busy', 'false');
    this.status.textContent = this.errors.size ? t('Một số dữ liệu chưa cập nhật. Chọn Làm mới để thử lại.') : `${t('Đã cập nhật')}: ${this.updatedAt?.toLocaleTimeString()}`;
    this.render();
  }

  private state(container: HTMLElement, source: Source): boolean {
    if (this.errors.has(source)) container.append(el('p', { className: 'hall-notice', text: this.data[source] ? t('Chưa thể cập nhật. Đang hiển thị dữ liệu lần trước; chọn Làm mới để thử lại.') : t('Không thể tải dữ liệu. Chọn Làm mới để thử lại.') }));
    if (this.data[source]) return true;
    if (!this.errors.has(source)) container.append(el('p', { text: t('Đang tải...') }));
    return false;
  }

  private action(container: HTMLElement, label: string, panel: HallPanel) {
    const button = el('button', { text: t(label), attrs: { type: 'button' } });
    button.onclick = () => { if (!this.destroyed) this.onOpen(panel); };
    container.append(button);
  }

  private row(container: HTMLElement, title: string, detail: string) {
    const row = el('div', { className: 'hall-ledger-row' });
    row.append(el('strong', { text: title }), el('span', { text: detail })); container.append(row);
    return row;
  }

  private navigationAction(container: HTMLElement, label: string, callback: () => void) {
    const button = el('button', { text: t(label), attrs: { type: 'button' } });
    button.onclick = () => { if (!this.destroyed) callback(); };
    container.append(button);
  }

  private locate(container: HTMLElement, point: { x: number; y: number } | null | undefined, label = 'Định vị') {
    if (!this.navigation || !point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
    const destination = { x: point.x, y: point.y };
    this.navigationAction(container, label, () => this.navigation?.onWorld(destination));
  }

  private render() {
    this.summary.replaceChildren(el('h3', { text: t('Tổng quan') }));
    const p = this.data.player;
    if (this.state(this.summary, 'player') && p) {
      this.row(this.summary, p.name, `${p.title.name} · ${p.age.name} · ${t('Cấp')} ${n(p.level)}`);
      const metrics = el('dl', { className: 'hall-metrics' });
      const entries: [string, string][] = [
        ['Vinh quang', n(p.glory)], ['Sát khí', n(p.title.carnage)], ['Xếp hạng', `${n(p.rank.position)} / ${n(p.rank.of)}`],
        ['Dân số', `${n(p.population.used)} / ${n(p.population.cap)}`], ['Lòng dân', n(p.loyalty.value)],
        ['Quân đội', `${n(p.forces.home)} ${t('tại thành')} · ${n(p.forces.away)} ${t('hành quân')}`], ['Lãnh thổ', n(p.territory)],
      ];
      entries.forEach(([label, value]) => { const pair = el('div'); pair.append(el('dt', { text: t(label) }), el('dd', { text: value })); metrics.append(pair); });
      this.summary.append(metrics);
    }
    this.queues.replaceChildren(el('h3', { text: t('Hoạt động') }));
    if (this.state(this.queues, 'operations')) {
      const q = this.data.operations!.queues;
      const entries = [ [t('Xây dựng'), q.construction, 'age'], [t('Nghiên cứu'), q.research, 'research'], [t('Tuyển quân'), q.training, 'army'] ] as const;
      entries.forEach(([label, queue, panel]) => {
        const row = this.row(this.queues, label, queue ? `${queue.name}${queue.targetLevel ? ` · ${t('Cấp')} ${n(queue.targetLevel)}` : ''}${queue.quantity ? ` × ${n(queue.quantity)}` : ''}` : t('Chưa có hoạt động trong hàng đợi.'));
        if (queue) this.countdown(row, queue.completesAt);
        if (panel !== 'age') this.action(this.queues, label, panel);
      });
      q.marches.forEach(march => { const row = this.row(this.queues, march.name, t(march.phase === 'RETURNING' ? 'Đang trở về' : march.phase === 'INCOMING' ? 'Đang đến' : march.phase === 'RALLIED' ? 'Tập kết' : 'Hành quân')); this.countdown(row, march.completesAt); });
      if (!q.marches.length) this.row(this.queues, t('Hành quân'), t('Không có đạo quân đang hành quân.'));
      this.action(this.queues, 'Phòng chiến tranh', 'world');
    }
    tabs.forEach(([key], index) => {
      const panel = this.roster.children[index] as HTMLElement;
      panel.replaceChildren();
      if (key === 'city') {
        if (this.state(panel, 'city')) {
          const c = this.data.city!;
          this.row(panel, c.city.name, `${n(c.buildingCount)} ${t('Công trình')} · ${n(c.armySize)} ${t('Binh lính')}`);
          if (p?.coordinates) this.row(panel, t('Tọa độ'), `${p.coordinates.x}, ${p.coordinates.y}`);
          panel.append(el('p', { text: t('Thành chính của bạn. Quản lý công trình tại Thành trì.') }));
        }
        if (this.navigation) this.navigationAction(panel, 'Xem thành trì', () => this.navigation?.onCity());
        if (this.navigation?.onRegion) this.navigationAction(panel, 'Vào ngoại thành', () => this.navigation?.onRegion?.());
        this.locate(panel, p?.coordinates);
        this.action(panel, 'Chủ thành', 'profile');
      } else if (key === 'heroes') {
        if (this.state(panel, key)) {
          const heroes = this.data.heroes!.heroes;
          heroes.forEach(h => {
            const row = this.row(panel, h.name, `${t('Cấp')} ${n(h.level)} · ${t(h.busy ? 'Đang làm nhiệm vụ' : h.woundedSeconds > 0 ? 'Đang hồi phục' : h.lairRestSeconds > 0 ? 'Đang nghỉ' : 'Sẵn sàng')} · HP ${n(h.vitals.hp)}/${n(h.vitals.maxHp)} · ${n(h.unspent)} ${t('Điểm chưa phân bổ')}`);
            // Locate the reported destination, never invent an in-transit position.
            const march = this.data.marches?.marches.find(m => m.status !== 'DONE' && m.heroIds.includes(h.id));
            if (march?.coordinateSpace?.startsWith('REGION')) {
              if (this.navigation?.onRegion) this.navigationAction(row, 'Định vị điểm đến', () => this.navigation?.onRegion?.());
            } else if (march) this.locate(row, march.status === 'RETURNING' ? march.from : march.to, 'Định vị điểm đến');
          });
          if (this.navigation) this.state(panel, 'marches');
          if (!heroes.length) panel.append(el('p', { text: t('Chưa có anh hùng. Mở Anh hùng để chiêu mộ.') }));
        }
        this.action(panel, 'Anh hùng', 'heroes');
      } else if (key === 'missionaries') {
        if (this.state(panel, key)) {
          const religion = this.data.missionaries!;
          religion.missionaries.forEach(m => {
            const temple = religion.temples.find(temple => temple.id === m.templeId);
            this.row(panel, m.name, `${t('Cấp')} ${n(m.level)} · ${m.busySeconds > 0 ? `${t('Đang làm nhiệm vụ')} (${formatDuration(m.busySeconds)})` : temple ? `${t('Đền thờ')} (${temple.x}, ${temple.y})` : t('Chưa phân công')} · ${n(m.unspent)} ${t('Điểm chưa phân bổ')}`);
          });
          if (!religion.missionaries.length) panel.append(el('p', { text: t('Chưa có giáo sĩ. Mở Tôn giáo để chiêu mộ.') }));
        }
        this.action(panel, 'Tôn giáo', 'religion');
      } else {
        if (this.state(panel, key)) {
          const merchants = this.data.merchants!.merchants;
          merchants.forEach(m => this.row(panel, m.name, `${t('Cấp')} ${n(m.level)} · ${m.travelling ? `${t('Đang đến')} ${m.travelling.toName} · ${this.remaining(m.travelling.arrivesAt)}` : m.locationName ?? `(${m.x}, ${m.y})`} · ${t('Vàng')} ${n(m.gold)} · ${t('Hàng hóa')} ${n(m.load)}/${n(m.capacity)}`));
          if (!merchants.length) panel.append(el('p', { text: t('Chưa có thương nhân. Mở Thương nhân để thuê người đầu tiên.') }));
        }
        this.action(panel, 'Thương nhân', 'trade');
      }
    });
  }

  private countdown(row: HTMLElement, completesAt: string) {
    row.querySelector('span')?.append(' · ', el('time', { text: this.remaining(completesAt), attrs: { datetime: completesAt, 'data-hall-countdown': completesAt } }));
  }

  private tick() {
    if (this.destroyed) return;
    for (const node of this.element.querySelectorAll<HTMLElement>('[data-hall-countdown]')) node.textContent = this.remaining(node.dataset.hallCountdown!);
  }

  private remaining(completesAt: string) {
    const seconds = Math.ceil((Date.parse(completesAt) - Date.now()) / 1000);
    return seconds > 0 ? formatDuration(seconds) : t('Chờ cập nhật');
  }

  destroy() {
    window.clearInterval(this.tickHandle);
    this.destroyed = true; ++this.generation; this.events.abort(); this.unsubscribeProgress();
    this.element.replaceChildren(); this.element.remove(); this.data = {}; this.tabButtons.length = 0;
  }
}
