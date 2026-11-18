import { el, formatDuration } from '../dom';
import { t } from '../../i18n';
import { npcLevelLabel } from './npc-label';
import { worldApi } from '../../services/api/world-api';
import type { NPCEnemySummary } from '../../types/api.types';

/** Explicit local search, independent from viewport loading and army selection. */
export class WorldTargetFinder {
  readonly element = el('details', { className: 'world-target-finder' });
  private status = el('p', { attrs: { role: 'status', 'aria-live': 'polite' } });
  private results = el('div', { className: 'world-target-results' });
  private kind = el('select', { attrs: { 'aria-label': t('Loại mục tiêu') } });
  private level = el('input', { attrs: { type: 'number', min: '1', max: '100', value: '100', 'aria-label': t('Cấp tối đa') } });
  private search = el('button', { className: 'small-btn', text: t('Tìm quanh đây') });
  private request = 0;
  private destroyed = false;

  constructor(private locate: () => { x: number; y: number; width: number; height: number } | null, private select: (camp: NPCEnemySummary) => void) {
    this.element.append(el('summary', { text: t('Tìm quái & hang gần đây') }));
    for (const [value, label] of [['all', t('Trại & Hang')], ['CAMP', t('Trại quái')], ['LAIR', t('Hang boss')]]) this.kind.append(el('option', { text: label, attrs: { value } }));
    const filters = el('div', { className: 'world-target-filters' });
    const label = el('label', { text: t('Cấp tối đa') }); label.append(this.level);
    filters.append(this.kind, label, this.search);
    this.status.textContent = t('Tìm trong 80 ô quanh tâm bản đồ. Thời gian đi tính từ thành của bạn.');
    this.element.append(el('p', { className: 'unit-subtitle', text: t('Cấp trại và cấp hang tính theo hai thang khác nhau, đừng so trực tiếp.') }));
    this.element.append(filters, this.status, this.results);
    this.search.onclick = () => void this.find();
    for (const field of [this.kind, this.level]) field.addEventListener('input', () => { ++this.request; this.results.replaceChildren(); this.status.textContent = t('Bộ lọc đã đổi. Bấm Tìm quanh đây để cập nhật.'); this.search.disabled = false; });
  }

  open() { this.element.open = true; this.element.scrollIntoView({ block: 'nearest' }); this.search.focus({ preventScroll: true }); }

  private async find() {
    const point = this.locate();
    if (!point) { this.status.textContent = t('Bản đồ đang tải. Thử lại sau giây lát.'); return; }
    const max = Number(this.level.value);
    if (!Number.isInteger(max) || max < 1 || max > 100) { this.status.textContent = t('Chọn cấp từ 1 đến 100.'); this.level.focus(); return; }
    const request = ++this.request;
    const kind = this.kind.value;
    this.search.disabled = true;
    this.status.textContent = t('Đang tìm mục tiêu…');
    try {
      const data = await worldApi.listNpcs(1, max, { x0: Math.max(0, Math.floor(point.x - 80)), y0: Math.max(0, Math.floor(point.y - 80)), x1: Math.min(point.width - 1, Math.ceil(point.x + 80)), y1: Math.min(point.height - 1, Math.ceil(point.y + 80)) });
      if (this.destroyed || request !== this.request) return;
      const enemies = data.enemies.filter(c => c.x !== null && c.y !== null && Math.hypot(c.x - point.x, c.y - point.y) <= 80 && (kind === 'all' || c.kind === kind))
        .sort((a, b) => Math.hypot(a.x! - point.x, a.y! - point.y) - Math.hypot(b.x! - point.x, b.y! - point.y));
      this.results.replaceChildren();
      this.status.textContent = enemies.length ? t('{0} mục tiêu quanh {1}:{2} · gần tâm bản đồ trước', enemies.length, Math.round(point.x), Math.round(point.y)) : t('Không có mục tiêu phù hợp trong 80 ô. Tăng cấp tối đa hoặc dịch bản đồ rồi tìm lại.');
      for (const camp of enemies.slice(0, 25)) {
        const row = el('button', { className: 'world-target-result', attrs: { 'data-target-id': camp.id } });
        row.append(el('strong', { text: `${npcLevelLabel(camp)} · ${camp.name}` }), el('span', { text: `${camp.x}:${camp.y} · ${formatDuration(camp.secondsOneWay ?? 0)} ${t('mỗi chiều')}` }), el('span', { text: camp.cooldownRemainingSeconds > 0 ? t('Tập hợp lại: {0}', formatDuration(camp.cooldownRemainingSeconds)) : t('Xem mục tiêu & đường đi') }));
        row.onclick = () => this.select(camp);
        this.results.append(row);
      }
      if (enemies.length > 25) this.results.append(el('p', { text: t('Hiển thị 25 mục tiêu gần nhất. Thu hẹp bộ lọc để tìm tiếp.') }));
      if (data.truncated) this.results.append(el('p', { text: t('Khu vực có nhiều mục tiêu. Giảm cấp tối đa để thu hẹp kết quả.') }));
    } catch {
      if (!this.destroyed && request === this.request) this.status.textContent = t('Chưa tìm được mục tiêu. Giữ nguyên bộ lọc và bấm Tìm quanh đây để thử lại.');
    } finally { if (!this.destroyed && request === this.request) this.search.disabled = false; }
  }
  destroy() { this.destroyed = true; ++this.request; }
}
