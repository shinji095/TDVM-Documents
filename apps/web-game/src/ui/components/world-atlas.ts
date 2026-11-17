import { el } from '../dom';
import { t } from '../../i18n';
import { TERRITORY_COLORS } from './territory-map';

export interface AtlasEntry {
  key: string; name: string; kind: string; owner: string; x: number; y: number;
  note?: string; search?: string; distance?: number; war?: boolean; select: () => void;
}
const KINDS: Record<string, string> = {
  all: t('Mọi địa điểm'), zones: t('Vùng tranh chấp'), cities: t('Thành phố'),
  camps: t('Trại & Hang'), temples: t('Đền'), trade: t('Giao thương'), outposts: t('Tiền đồn'), saved: t('Tọa độ đã lưu'),
  territories: t('Lãnh thổ'),
};
export const OWNER_NAMES: Record<string, string> = {
  ROME: t('La Mã'), EGYPT: t('Ai Cập'), PERSIA: t('Ba Tư'), ZHONGGUO: t('Trung Hoa'),
  CONTESTED: t('Vùng tranh chấp'), WILD: t('Vùng hoang'),
};
const normalized = (value: string) => value.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');

export class WorldAtlas {
  readonly element = el('details', { className: 'world-atlas' });
  private query = el('input', { attrs: { type: 'search', placeholder: t('Tên, mã vùng hoặc mặt hàng'), 'aria-label': t('Tìm địa điểm trên bản đồ') } });
  private kind = el('select', { attrs: { 'aria-label': t('Loại địa điểm') } });
  private owner = el('select', { attrs: { 'aria-label': t('Quốc gia kiểm soát') } });
  private count = el('p', { className: 'world-atlas-count', attrs: { role: 'status' } });
  private list = el('div', { className: 'world-atlas-list' });
  private entries: AtlasEntry[] = [];

  constructor() {
    this.element.appendChild(el('summary', { text: t('Tìm địa điểm') }));
    for (const [key, name] of Object.entries(KINDS)) this.kind.appendChild(el('option', { text: name, attrs: { value: key } }));
    this.owner.appendChild(el('option', { text: t('Mọi quốc gia'), attrs: { value: '' } }));
    for (const [code, name] of Object.entries(OWNER_NAMES)) this.owner.appendChild(el('option', { text: name, attrs: { value: code } }));
    const filters = el('div', { className: 'world-atlas-filters' });
    filters.append(this.query, this.kind, this.owner);
    this.element.append(filters, this.count, this.list);
    for (const filter of [this.query, this.kind, this.owner]) filter.addEventListener('input', () => this.render());
  }

  setEntries(entries: AtlasEntry[]) { this.entries = entries; this.render(); }

  open() {
    this.element.open = true;
    this.query.focus({ preventScroll: true });
    this.element.scrollIntoView({ block: 'nearest' });
  }

  private render() {
    const focused = this.list.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.placeKey : null;
    const scroll = this.list.scrollTop;
    const query = normalized(this.query.value.trim());
    const entries = this.entries.filter(entry => (this.kind.value === 'all' || entry.kind === this.kind.value)
      && (!this.owner.value || entry.owner === this.owner.value)
      && (!query || normalized(`${entry.name} ${entry.note ?? ''} ${entry.search ?? ''} ${entry.x}:${entry.y}`).includes(query)))
      .sort((a, b) => Number(Boolean(b.war))-Number(Boolean(a.war)) || (a.distance ?? Infinity)-(b.distance ?? Infinity) || a.name.localeCompare(b.name));
    this.count.textContent = t('{0} địa điểm · ưu tiên giao tranh, sau đó gần bạn', entries.length);
    this.list.replaceChildren();
    for (const entry of entries) {
      const button = el('button', { className: `world-atlas-entry${entry.war ? ' at-war' : ''}`, attrs: { 'data-place-key': entry.key } });
      button.style.setProperty('--owner-color', `rgb(${(TERRITORY_COLORS[entry.owner] ?? TERRITORY_COLORS.WILD).join(',')})`);
      button.append(el('strong', { text: entry.name }), el('span', { text: `${KINDS[entry.kind]} · ${entry.x}:${entry.y}` }),
        el('span', { text: `${OWNER_NAMES[entry.owner] ?? entry.owner}${entry.note ? ` · ${entry.note}` : ''}` }));
      button.addEventListener('click', entry.select);
      this.list.appendChild(button);
    }
    if (!entries.length) this.list.appendChild(el('p', { className: 'empty-state', text: t('Không tìm thấy địa điểm phù hợp.') }));
    this.list.scrollTop = scroll;
    if (focused) this.list.querySelector<HTMLElement>(`[data-place-key="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  }
}
