import { el, formatDuration, formatNumber } from '../dom';
import { artFrame, censerArt, personArt } from '../art';
import { MISSIONARY_ATTRIBUTES, religionApi, type Missionary, type MissionaryAttribute, type OwnTemple, type ReligionOverview } from '../../services/api/religion-api';
import type { AgentOffer } from '../../services/api/trade-api';
import { ApiRequestError } from '../../services/api/api-client';
import { showToast } from '../components/Toast';
import { eventBus } from '../../app/event-bus';

export interface ReligionPanelOptions {
  onClose: () => void;
  onChanged: () => void;
}

export class ReligionPanel {
  readonly element: HTMLElement;
  private options: ReligionPanelOptions;
  private timer: number | null = null;

  constructor(options: ReligionPanelOptions) {
    this.options = options;
    this.element = el('div', { className: 'side-panel' });
  }

  async refresh() {
    try {
      const data = await religionApi.overview();
      if (!(document.activeElement instanceof HTMLSelectElement && this.element.contains(document.activeElement))) this.render(data);
      this.schedule(data);
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : 'Không thể tải tôn giáo', 'error');
    }
  }

  /** Spirit grows while the panel is open, and land with it. */
  private schedule(data: ReligionOverview) {
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
    if (!this.element.classList.contains('visible')) return;
    const active = data.temples.some((temple) => temple.worshipSeconds > 0) || data.missionaries.some((missionary) => missionary.busySeconds > 0);
    if (active) this.timer = window.setTimeout(() => void this.refresh(), 5000);
  }

  private render(data: ReligionOverview) {
    const previous = this.element.scrollTop;
    this.element.innerHTML = '';
    const header = el('div', { className: 'side-panel-header' });
    header.appendChild(el('h3', { text: 'Tôn Giáo' }));
    const close = el('button', { className: 'side-panel-close', text: '✕' });
    close.addEventListener('click', () => this.options.onClose());
    header.appendChild(close);
    this.element.appendChild(header);
    const body = el('div', { className: 'side-panel-body' });
    if (data.level === 0) {
      body.appendChild(el('div', { className: 'empty-state', text: 'Xây Thánh Đường (từ thời Bóng Tối) để làm lễ và mở rộng lãnh thổ.' }));
    } else {
      const next = data.nextTier ? ` Đạt ${formatNumber(data.nextTier[0])} ô để được +${Math.round(data.nextTier[1] * 100)}%.` : '';
      body.appendChild(el('p', { text: `Lãnh thổ: ${formatNumber(data.territory)} ô · Quân +${Math.round(data.bonus * 100)}% máu, và công thủ trong chiến tranh vùng.${next}` }));
      body.appendChild(el('p', { className: 'unit-subtitle', text: `Đền ngoài thành: ${data.templeCount}/${data.templeLimit}. Xây đền bằng cách bấm vào đất của bạn trên bản đồ (${formatNumber(data.templeGold)} vàng, cần một giáo sĩ rảnh).` }));
      body.appendChild(el('h4', { className: 'item-group-title', text: 'Đền' }));
      for (const temple of data.temples) body.appendChild(this.temple(temple, data));
      if (data.taxable.length) {
        body.appendChild(el('h4', { className: 'item-group-title', text: 'Thu thuế' }));
        for (const city of data.taxable) {
          const row = el('div', { className: 'hero-slot' });
          row.appendChild(el('span', { text: `${city.name} (${city.owner})` }));
          const tax = el('button', { className: 'small-btn', text: city.ready ? `Thu ${formatNumber(data.taxGold)} vàng` : 'Đã thu' }) as HTMLButtonElement;
          tax.disabled = !city.ready;
          tax.addEventListener('click', () => void this.act(tax, () => religionApi.tax(city.cityId)));
          row.appendChild(tax);
          body.appendChild(row);
        }
      }
      body.appendChild(el('h4', { className: 'item-group-title', text: `Giáo sĩ (${data.missionaries.length}/${data.slots})` }));
      for (const missionary of data.missionaries) body.appendChild(this.missionary(missionary, data));
      body.appendChild(el('h4', { className: 'item-group-title', text: 'Thuê giáo sĩ' }));
      body.appendChild(el('p', { className: 'unit-subtitle', text: `Người mới sau ${formatDuration(data.nextOffersInSeconds)}, hoặc khi nâng cấp Thánh Đường.` }));
      const full = data.missionaries.length >= data.slots;
      for (const offer of data.offers) body.appendChild(this.offer(offer, full));
    }
    this.element.appendChild(body);
    this.element.scrollTop = previous;
  }

  private temple(temple: OwnTemple, data: ReligionOverview) {
    const card = el('div', { className: 'hero-card rarity-white' });
    const top = el('div', { className: 'art-top' });
    top.appendChild(artFrame(censerArt(), { dim: temple.worshipSeconds === 0, rarity: temple.worshipSeconds > 0 ? 'gold' : 'white' }));
    const head = el('div', { className: 'art-top-info' });
    head.appendChild(el('h4', { className: 'art-name', text: temple.isHome ? 'Thánh Đường trong thành' : `Đền ${temple.x}:${temple.y}` }));
    head.appendChild(el('p', {
      className: 'hero-status',
      text: temple.worshipSeconds > 0 ? `${data.worship[temple.worshipType ?? '']?.name ?? ''} ${formatDuration(temple.worshipSeconds)}` : 'Không làm lễ',
    }));
    head.appendChild(el('p', { text: `Linh lực: ${formatNumber(temple.spirit)} · Tầm: ${temple.radius}/${temple.influence} ô` }));
    top.appendChild(head);
    card.appendChild(top);
    if (temple.defamedBy) card.appendChild(el('p', { className: 'unit-subtitle', text: `Bị ${temple.defamedBy} phỉ báng lúc ${new Date(temple.defamedAt ?? '').toLocaleString('vi-VN')}` }));

    const worship = el('div', { className: 'item-targets' });
    for (const [code, rule] of Object.entries(data.worship).sort(([, x], [, y]) => x.gold - y.gold)) {
      const button = el('button', { className: 'small-btn', text: `${rule.name} · ${formatNumber(rule.gold)} vàng` }) as HTMLButtonElement;
      button.disabled = temple.worshipSeconds > 0;
      button.addEventListener('click', () => void this.act(button, () => religionApi.worship(temple.id, code)));
      worship.appendChild(button);
    }
    card.appendChild(worship);

    const row = el('div', { className: 'hero-slot' });
    row.appendChild(el('span', { text: 'Giáo sĩ' }));
    const select = el('select') as HTMLSelectElement;
    select.appendChild(el('option', { text: 'Không có', attrs: { value: '' } }));
    for (const missionary of data.missionaries) {
      if (missionary.templeId !== temple.id && (missionary.templeId || missionary.busySeconds > 0)) continue;
      const option = el('option', { text: `${missionary.name} Lv.${missionary.level}`, attrs: { value: missionary.id } }) as HTMLOptionElement;
      option.selected = missionary.templeId === temple.id;
      select.appendChild(option);
    }
    select.addEventListener('change', () => void this.act(select, () => religionApi.assign(temple.id, select.value || null)));
    row.appendChild(select);
    card.appendChild(row);

    if (!temple.isHome) {
      const actions = el('div', { className: 'hero-card-actions' });
      const destroy = el('button', { className: 'small-btn', text: 'Phá đền' }) as HTMLButtonElement;
      let armed = false;
      destroy.addEventListener('click', () => {
        if (!armed) {
          armed = true;
          destroy.textContent = 'Bấm lần nữa để xác nhận';
          return;
        }
        void this.act(destroy, () => religionApi.destroy(temple.id));
      });
      actions.appendChild(destroy);
      card.appendChild(actions);
    }
    return card;
  }

  private missionary(missionary: Missionary, data: ReligionOverview) {
    const card = el('div', { className: `hero-card rarity-${missionary.rarity.toLowerCase()}` });
    const top = el('div', { className: 'art-top' });
    top.appendChild(artFrame(personArt('missionary', missionary.name), { size: 'large', portrait: true, rarity: missionary.rarity, badge: `Lv.${missionary.level}` }));
    const head = el('div', { className: 'art-top-info' });
    head.appendChild(el('h4', { className: 'art-name', text: missionary.name }));
    const temple = data.temples.find((candidate) => candidate.id === missionary.templeId);
    head.appendChild(el('p', { className: 'hero-status', text: missionary.busySeconds > 0 ? `Đi phỉ báng ${formatDuration(missionary.busySeconds)}` : temple ? (temple.isHome ? 'Ở Thánh Đường' : `Ở đền ${temple.x}:${temple.y}`) : 'Rảnh' }));
    const bar = el('div', { className: 'hero-exp' });
    const fill = el('div');
    fill.style.width = `${Math.min(100, (missionary.exp / missionary.expToNext) * 100)}%`;
    bar.appendChild(fill);
    head.appendChild(bar);
    top.appendChild(head);
    card.appendChild(top);
    const attributes = el('div', { className: 'hero-attributes' });
    for (const key of Object.keys(MISSIONARY_ATTRIBUTES) as MissionaryAttribute[]) {
      const row = el('div', { className: 'hero-attribute' });
      row.appendChild(el('span', { text: `${MISSIONARY_ATTRIBUTES[key]}: ${formatNumber(missionary.attributes[key] ?? 0)}` }));
      if (missionary.unspent > 0) {
        const plus = el('button', { className: 'small-btn', text: '+' }) as HTMLButtonElement;
        plus.addEventListener('click', () => void this.act(plus, () => religionApi.points(missionary.id, { [key]: 1 })));
        row.appendChild(plus);
      }
      attributes.appendChild(row);
    }
    card.appendChild(attributes);
    if (missionary.unspent > 0) card.appendChild(el('p', { className: 'unit-subtitle', text: `Còn ${missionary.unspent} điểm chưa cộng` }));
    return card;
  }

  private offer(offer: AgentOffer, full: boolean) {
    const card = el('div', { className: `hero-card rarity-${offer.rarity.toLowerCase()}` });
    const top = el('div', { className: 'art-top' });
    top.appendChild(artFrame(personArt('missionary', offer.name), { portrait: true, rarity: offer.rarity }));
    const head = el('div', { className: 'art-top-info' });
    head.appendChild(el('h4', { className: 'art-name', text: `${offer.name} · ${offer.rarityName}` }));
    head.appendChild(el('p', { className: 'hero-status', text: `+${offer.pointsPerLevel} điểm mỗi cấp` }));
    const attributes = el('div', { className: 'hero-attributes' });
    for (const key of Object.keys(MISSIONARY_ATTRIBUTES) as MissionaryAttribute[]) {
      attributes.appendChild(el('span', { text: `${MISSIONARY_ATTRIBUTES[key]}: ${offer.attributes[key] ?? 0}` }));
    }
    head.appendChild(attributes);
    top.appendChild(head);
    card.appendChild(top);
    const actions = el('div', { className: 'hero-card-actions' });
    const hire = el('button', { className: 'small-btn primary', text: full ? 'Hết chỗ' : `Thuê · ${formatNumber(offer.gold)} vàng` }) as HTMLButtonElement;
    hire.disabled = full;
    hire.addEventListener('click', () => void this.act(hire, () => religionApi.hire(offer.offerKey)));
    actions.appendChild(hire);
    card.appendChild(actions);
    return card;
  }

  private async act(control: HTMLButtonElement | HTMLSelectElement, action: () => Promise<unknown>) {
    control.disabled = true;
    control.blur();
    try {
      await action();
      eventBus.emit('progress:refresh', undefined);
      this.options.onChanged();
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : 'Không thể thực hiện', 'error');
    }
    await this.refresh();
  }

  show() {
    this.element.classList.add('visible');
    void this.refresh();
  }

  hide() {
    this.element.classList.remove('visible');
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
  }
}
