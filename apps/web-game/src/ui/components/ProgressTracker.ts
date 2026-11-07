import { el, formatDuration } from '../dom';
import { progressionApi, type ProgressionState, type QueueEntry } from '../../services/api/progression-api';
import { BUILDING_LABELS, UNIT_LABELS } from '../../types/game.types';
import { eventBus } from '../../app/event-bus';
import { showToast } from './Toast';
import { t } from '../../i18n';

const POLL_MS = 5000;

type Row = { entry: QueueEntry; title: string; time: HTMLElement; bar: HTMLElement };

/**
 * Always-visible list of what the city is working on, counting down locally between polls.
 * Polling also settles finished work on the server, since nothing else would.
 */
export class ProgressTracker {
  readonly element: HTMLElement;
  private rows: Row[] = [];
  /** Queues seen on the last poll, id to title. Null until the first poll has landed. */
  private running: Map<string, string> | null = null;
  /** What to announce when a queue ends, where "Đã xong" would be wrong: a march has two legs. */
  private endings = new Map<string, string>();
  private tickHandle: number;
  private pollHandle: number;
  private unsubscribe: () => void;
  private refreshing = false;
  private refreshAgain = false;
  private onState: (glory: number, ageName: string) => void;

  constructor(onState: (glory: number, ageName: string) => void) {
    this.onState = onState;
    this.element = el('div', { className: 'progress-tracker' });
    this.tickHandle = window.setInterval(() => this.tick(), 1000);
    this.pollHandle = window.setInterval(() => void this.refresh(), POLL_MS);
    this.unsubscribe = eventBus.on('progress:refresh', () => void this.refresh());
    void this.refresh();
  }

  async refresh() {
    // A request made mid-poll may be about work the running poll can't have seen yet.
    if (this.refreshing) {
      this.refreshAgain = true;
      return;
    }
    this.refreshing = true;
    try {
      const state = await progressionApi.getState();
      this.render(state.queues);
      this.announceChanges();
      this.onState(state.glory, state.age.name);
    } catch {
      // A failed poll just leaves the last known rows counting down.
    } finally {
      this.refreshing = false;
      if (this.refreshAgain) {
        this.refreshAgain = false;
        void this.refresh();
      }
    }
  }

  private render(queues: ProgressionState['queues']) {
    this.element.innerHTML = '';
    this.rows = [];
    const add = (kind: string, entry: QueueEntry | null, describe: (entry: QueueEntry) => string) => {
      if (!entry) return;
      const row = el('div', { className: 'progress-row' });
      const head = el('div', { className: 'progress-head' });
      head.appendChild(el('span', { className: 'progress-kind', text: kind }));
      const title = describe(entry);
      head.appendChild(el('span', { className: 'progress-title', text: title }));
      const time = el('span', { className: 'progress-time' });
      head.appendChild(time);
      const outer = el('div', { className: 'progress-bar-outer' });
      const bar = el('div', { className: 'progress-bar-inner' });
      outer.appendChild(bar);
      row.appendChild(head);
      row.appendChild(outer);
      this.element.appendChild(row);
      this.rows.push({ entry, title, time, bar });
    };
    add(t('Xây'), queues.construction, (q) => t('{0} → cấp {1}', BUILDING_LABELS[q.buildingCode ?? ''] ?? q.name, q.targetLevel));
    add(t('Nghiên cứu'), queues.research, (q) => t('{0} → cấp {1}', q.name, q.targetLevel));
    add(t('Huấn luyện'), queues.training, (q) => `${q.quantity} ${UNIT_LABELS[q.unitCode ?? ''] ?? q.name}`);
    for (const march of queues.marches) {
      if (march.phase === 'INCOMING') {
        add(t('Bị tấn công'), march, (q) => t('từ {0}', q.name));
        this.element.lastElementChild?.classList.add('danger');
        this.endings.set(march.id, t('Thành của bạn đã bị tấn công'));
        continue;
      }
      if (march.phase === 'RALLIED') {
        add(t('Chờ chiến sự'), march, (q) => t('tại {0}', q.name));
        this.endings.set(march.id, t('Chiến sự tại {0} đã diễn ra', march.name));
        continue;
      }
      const outbound = march.phase === 'MARCHING';
      add(outbound ? t('Hành quân') : t('Trở về'), march, (q) => (outbound ? `→ ${q.name}` : t('từ {0}', q.name)));
      this.endings.set(march.id, outbound ? t('Quân đã đến {0}', march.name) : t('Quân đã về từ {0}', march.name));
    }
    this.tick();
  }

  /** The one place that notices work finishing; panels and the map all react to this. */
  private announceChanges() {
    const previous = this.running;
    this.running = new Map(this.rows.map((row) => [row.entry.id, row.title]));
    if (!previous) return;
    const finished = [...previous].filter(([id]) => !this.running!.has(id));
    const started = [...this.running.keys()].some((id) => !previous.has(id));
    for (const [id, title] of finished) showToast(this.endings.get(id) ?? t('Đã xong: {0}', title), 'success');
    if (finished.length) eventBus.emit('city:reload', undefined);
    if (finished.length || started) eventBus.emit('progress:changed', { finished: finished.length > 0 });
  }

  private tick() {
    let finished = false;
    for (const row of this.rows) {
      const start = new Date(row.entry.startedAt).getTime();
      const end = new Date(row.entry.completesAt).getTime();
      const remaining = Math.max(0, (end - Date.now()) / 1000);
      row.time.textContent = formatDuration(Math.ceil(remaining));
      row.bar.style.width = `${Math.min(100, ((Date.now() - start) / Math.max(1, end - start)) * 100)}%`;
      if (remaining <= 0) finished = true;
    }
    // Asks every second until the server agrees, which absorbs clock differences.
    if (finished && !this.refreshing) void this.refresh();
  }

  destroy() {
    window.clearInterval(this.tickHandle);
    window.clearInterval(this.pollHandle);
    this.unsubscribe();
    this.element.remove();
  }
}
