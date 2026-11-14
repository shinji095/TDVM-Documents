import { panelHeader, panelError, panelLoading, revealPanel } from '../components/panel';
import { el, formatDuration, formatNumber } from '../dom';
import { artFrame, censerArt, personArt } from '../art';
import { MISSIONARY_ATTRIBUTES, religionApi, type Missionary, type MissionaryAttribute, type OwnTemple, type ReligionOverview } from '../../services/api/religion-api';
import { ApiRequestError } from '../../services/api/api-client';
import { showToast } from '../components/Toast';
import { eventBus } from '../../app/event-bus';
import { offersView, rosterSplit } from '../components/agent-ui';
import { locale, t } from '../../i18n';

export interface ReligionPanelOptions {
  onClose: () => void;
  onChanged: () => void;
}

export class ReligionPanel {
  readonly element: HTMLElement;
  private options: ReligionPanelOptions;
  private timer: number | null = null;
  /** 'hire': just the missionaries waiting at the Holy Place; 'manage': yours, and the temples. */
  private mode: 'hire' | 'manage' = 'manage';
  private tab: 'missionaries' | 'temples' = 'missionaries';
  private selected: string | null = null;

  constructor(options: ReligionPanelOptions) {
    this.options = options;
    this.element = el('div', { className: 'side-panel religion-panel', attrs: { 'data-panel': 'religion' } });
  }

  async refresh() {
    panelLoading(this.element);
    try {
      const data = await religionApi.overview();
      if (!(document.activeElement instanceof HTMLSelectElement && this.element.contains(document.activeElement))) this.render(data);
      this.schedule(data);
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : t('Không thể tải tôn giáo'), 'error');
      panelError(this.element, error instanceof ApiRequestError ? error.message : t('Không thể tải tôn giáo'), () => void this.refresh());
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
    const hiring = this.mode === 'hire';
    this.element.appendChild(panelHeader(hiring ? t('Thánh Đường · {0} giáo sĩ đang chờ', data.offers.length) : t('Tôn Giáo'), () => this.options.onClose(), 'action-religion'));
    const body = el('div', { className: 'side-panel-body' });
    if (data.level === 0) {
      body.appendChild(el('div', { className: 'empty-state', text: t('Xây Thánh Đường (từ thời Bóng Tối) để làm lễ và mở rộng lãnh thổ.') }));
    } else if (hiring) {
      body.appendChild(offersView({
        title: t('Giáo sĩ đang chờ · {0}', data.offers.length),
        subtitle: t('Đang có {0}/{1} giáo sĩ. Người mới sau {2}, hoặc khi nâng cấp Thánh Đường.', data.missionaries.length, data.slots, formatDuration(data.nextOffersInSeconds)),
        kind: 'missionary', offers: data.offers, full: data.missionaries.length >= data.slots,
        note: (offer) => t('+{0} điểm mỗi cấp', offer.pointsPerLevel),
        stats: (Object.keys(MISSIONARY_ATTRIBUTES) as MissionaryAttribute[]).map((key) => ({ label: MISSIONARY_ATTRIBUTES[key], value: (offer) => offer.attributes[key] ?? 0 })),
        hireLabel: (offer) => t('Thuê · {0} vàng', formatNumber(offer.gold)),
        onHire: (button, offer) => void this.act(button, () => religionApi.hire(offer.offerKey)),
        empty: t('Thánh Đường đang vắng người.'),
      }));
    } else {
      const next = data.nextTier ? t(' Đạt {0} ô để được +{1}%.', formatNumber(data.nextTier[0]), Math.round(data.nextTier[1] * 100)) : '';
      body.appendChild(el('p', { text: t('Lãnh thổ: {0} ô · Quân +{1}% máu, và công thủ trong chiến tranh vùng.{2}', formatNumber(data.territory), Math.round(data.bonus * 100), next) }));
      const tabs = el('div', { className: 'agent-tabs', attrs: { role: 'tablist' } });
      for (const [key, label] of [['missionaries', t('Giáo sĩ ({0}/{1})', data.missionaries.length, data.slots)], ['temples', t('Đền ({0})', data.temples.length)]] as const) {
        const tab = el('button', { className: `agent-tab${this.tab === key ? ' active' : ''}`, text: label, attrs: { role: 'tab', type: 'button', 'aria-selected': String(this.tab === key) } });
        tab.addEventListener('click', () => { this.tab = key; this.render(data); });
        tabs.appendChild(tab);
      }
      body.appendChild(tabs);
      if (this.tab === 'missionaries') this.missionaryPage(body, data);
      else this.templePage(body, data);
    }
    this.element.appendChild(body);
    this.element.scrollTop = previous;
  }

  private missionaryPage(body: HTMLElement, data: ReligionOverview) {
    if (data.missionaries.length === 0) return void body.appendChild(el('div', { className: 'empty-state', text: t('Chưa có giáo sĩ nào. Bấm Thánh Đường trong thành để thuê.') }));
    const chosen = data.missionaries.find((candidate) => candidate.id === this.selected) ?? data.missionaries[0];
    this.selected = chosen.id;
    body.appendChild(rosterSplit('missionary', data.missionaries.map((candidate) => ({
      id: candidate.id, name: candidate.name, rarity: candidate.rarity, gender: candidate.gender,
      subtitle: `Lv.${candidate.level} · ${candidate.busySeconds > 0 ? t('Đang làm nhiệm vụ') : candidate.templeId ? t('Ở đền') : t('Rảnh')}`,
      badge: candidate.unspent > 0 ? t('Có điểm chưa cộng') : undefined,
    })), chosen.id, (id) => { this.selected = id; this.render(data); }, this.missionary(chosen, data)));
  }

  private templePage(body: HTMLElement, data: ReligionOverview) {
    body.appendChild(el('p', { className: 'unit-subtitle', text: t('Đền ngoài thành: {0}/{1}. Xây đền bằng cách bấm vào đất của bạn trên bản đồ ({2} vàng, cần một giáo sĩ rảnh).', data.templeCount, data.templeLimit, formatNumber(data.templeGold)) }));
    const grid = el('div', { className: 'agent-cards' });
    for (const temple of data.temples) grid.appendChild(this.temple(temple, data));
    body.appendChild(grid);
    if (data.taxable.length) {
      body.appendChild(el('h4', { className: 'item-group-title', text: t('Thu thuế') }));
      for (const city of data.taxable) {
        const row = el('div', { className: 'hero-slot' });
        row.appendChild(el('span', { text: `${city.name} (${city.owner})` }));
        const tax = el('button', { className: 'small-btn', text: city.ready ? t('Thu {0} vàng', formatNumber(data.taxGold)) : t('Đã thu') }) as HTMLButtonElement;
        tax.disabled = !city.ready;
        tax.addEventListener('click', () => void this.act(tax, () => religionApi.tax(city.cityId)));
        row.appendChild(tax);
        body.appendChild(row);
      }
    }
  }

  private temple(temple: OwnTemple, data: ReligionOverview) {
    const card = el('div', { className: 'hero-card rarity-white' });
    const top = el('div', { className: 'art-top' });
    top.appendChild(artFrame(censerArt(), { dim: temple.worshipSeconds === 0, rarity: temple.worshipSeconds > 0 ? 'gold' : 'white' }));
    const head = el('div', { className: 'art-top-info' });
    head.appendChild(el('h4', { className: 'art-name', text: temple.isHome ? t('Thánh Đường trong thành') : t('Đền {0}:{1}', temple.x, temple.y) }));
    head.appendChild(el('p', {
      className: 'hero-status',
      text: temple.worshipSeconds > 0 ? `${data.worship[temple.worshipType ?? '']?.name ?? ''} ${formatDuration(temple.worshipSeconds)}` : t('Không làm lễ'),
    }));
    head.appendChild(el('p', { text: t('Linh lực: {0} · Tầm: {1}/{2} ô', formatNumber(temple.spirit), temple.radius, temple.influence) }));
    top.appendChild(head);
    card.appendChild(top);
    if (temple.defamedBy) card.appendChild(el('p', { className: 'unit-subtitle', text: t('Bị {0} phỉ báng lúc {1}', temple.defamedBy, new Date(temple.defamedAt ?? '').toLocaleString(locale())) }));

    const worship = el('div', { className: 'item-targets' });
    for (const [code, rule] of Object.entries(data.worship).sort(([, x], [, y]) => x.gold - y.gold)) {
      const button = el('button', { className: 'small-btn', text: t('{0} · {1} vàng', rule.name, formatNumber(rule.gold)) }) as HTMLButtonElement;
      button.disabled = temple.worshipSeconds > 0;
      button.addEventListener('click', () => void this.act(button, () => religionApi.worship(temple.id, code)));
      worship.appendChild(button);
    }
    card.appendChild(worship);

    const row = el('div', { className: 'hero-slot' });
    row.appendChild(el('span', { text: t('Giáo sĩ') }));
    const select = el('select', { attrs: { 'aria-label': t('Giáo sĩ') } }) as HTMLSelectElement;
    select.appendChild(el('option', { text: t('Không có'), attrs: { value: '' } }));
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
      const destroy = el('button', { className: 'small-btn', text: t('Phá đền') }) as HTMLButtonElement;
      let armed = false;
      destroy.addEventListener('click', () => {
        if (!armed) {
          armed = true;
          destroy.textContent = t('Bấm lần nữa để xác nhận');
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
    top.appendChild(artFrame(personArt('missionary', missionary.name, missionary.gender), { size: 'large', portrait: true, rarity: missionary.rarity, badge: `Lv.${missionary.level}` }));
    const head = el('div', { className: 'art-top-info' });
    head.appendChild(el('h4', { className: 'art-name', text: missionary.name }));
    const temple = data.temples.find((candidate) => candidate.id === missionary.templeId);
    head.appendChild(el('p', { className: 'hero-status', text: missionary.busySeconds > 0 ? t('Đi phỉ báng {0}', formatDuration(missionary.busySeconds)) : temple ? (temple.isHome ? t('Ở Thánh Đường') : t('Ở đền {0}:{1}', temple.x, temple.y)) : t('Rảnh') }));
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
    if (missionary.unspent > 0) card.appendChild(el('p', { className: 'unit-subtitle', text: t('Còn {0} điểm chưa cộng', missionary.unspent) }));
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
      showToast(error instanceof ApiRequestError ? error.message : t('Không thể thực hiện'), 'error');
    }
    await this.refresh();
  }

  /** Opens on this one rather than the first. */
  select(id: string) {
    this.selected = id;
  }

  show() {
    void revealPanel(this.element, () => this.refresh());
  }

  /** Opened from the Holy Place: only the missionaries waiting to be hired. */
  focusBuilding(code: string) {
    this.mode = code === 'HOLY_PLACE' ? 'hire' : 'manage';
  }

  hide() {
    this.mode = 'manage';
    this.element.classList.remove('visible');
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
  }
}
