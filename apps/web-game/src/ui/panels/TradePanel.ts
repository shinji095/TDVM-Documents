import { panelHeader, panelError, panelLoading, revealPanel } from '../components/panel';
import { el, formatDuration, formatNumber } from '../dom';
import { artFrame, goodArt, personArt } from '../art';
import { tradeApi, type Merchant, type TradeOverview } from '../../services/api/trade-api';
import { ApiRequestError } from '../../services/api/api-client';
import { showToast } from '../components/Toast';
import { eventBus } from '../../app/event-bus';
import { offersView, rosterSplit } from '../components/agent-ui';
import { t } from '../../i18n';

export interface TradePanelOptions {
  onClose: () => void;
  onChanged: () => void;
}

export class TradePanel {
  readonly element: HTMLElement;
  private options: TradePanelOptions;
  private timer: number | null = null;
  /** 'hire': just the merchants waiting at the Trade Post; 'manage': the ones you own. */
  private mode: 'hire' | 'manage' = 'manage';
  private selected: string | null = null;

  constructor(options: TradePanelOptions) {
    this.options = options;
    this.element = el('div', { className: 'side-panel trade-panel', attrs: { 'data-panel': 'trade' } });
  }

  async refresh() {
    panelLoading(this.element);
    try {
      const data = await tradeApi.overview();
      const active = document.activeElement;
      const typing = (active instanceof HTMLInputElement || active instanceof HTMLSelectElement) && this.element.contains(active);
      if (!typing) this.render(data);
      this.schedule(data);
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : t('Không thể tải thương nhân'), 'error');
      panelError(this.element, error instanceof ApiRequestError ? error.message : t('Không thể tải thương nhân'), () => void this.refresh());
    }
  }

  /** A merchant on the road has nothing else telling this panel when it arrives. */
  private schedule(data: TradeOverview) {
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
    if (!this.element.classList.contains('visible')) return;
    const soonest = Math.min(...data.merchants.map((merchant) => merchant.travelling?.remainingSeconds ?? Infinity));
    if (soonest !== Infinity) this.timer = window.setTimeout(() => void this.refresh(), Math.min(10, soonest + 1) * 1000);
  }

  private render(data: TradeOverview) {
    const previous = this.element.scrollTop;
    this.element.innerHTML = '';
    const hiring = this.mode === 'hire';
    const title = hiring ? t('Trạm Buôn · {0} thương nhân đang chờ', data.offers.length) : t('Thương Nhân ({0}/{1})', data.merchants.length, data.slots);
    this.element.appendChild(panelHeader(title, () => this.options.onClose(), 'action-trade'));
    const body = el('div', { className: 'side-panel-body' });
    if (data.level === 0) {
      body.appendChild(el('div', { className: 'empty-state', text: t('Xây Trạm Buôn (từ thời Phong Kiến) để thuê thương nhân.') }));
    } else if (hiring) {
      body.appendChild(offersView({
        title: t('Thương nhân đang chờ · {0}', data.offers.length),
        subtitle: t('Đang có {0}/{1} thương nhân. Người mới sau {2}, hoặc khi nâng cấp trạm.', data.merchants.length, data.slots, formatDuration(data.nextOffersInSeconds)),
        kind: 'merchant', offers: data.offers, full: data.merchants.length >= data.slots,
        note: (offer) => t('Sức chở x{0} mỗi cấp', offer.pointsPerLevel),
        stats: [{ label: t('Sức chở / cấp'), value: (offer) => `x${offer.pointsPerLevel}` }],
        hireLabel: (offer) => t('Thuê · {0} vàng', formatNumber(offer.gold)),
        onHire: (button, offer) => void this.act(button, () => tradeApi.hire(offer.offerKey)),
        empty: t('Trạm đang vắng người.'),
      }));
    } else if (data.merchants.length === 0) {
      body.appendChild(el('div', { className: 'empty-state', text: t('Chưa có thương nhân nào. Bấm Trạm Buôn trong thành để thuê.') }));
    } else {
      body.appendChild(el('p', { className: 'unit-subtitle', text: t('Mua hàng ở làng hoặc thành, bán ở thành nổi tiếng. Càng chở xa càng lời.') }));
      const merchant = data.merchants.find((candidate) => candidate.id === this.selected) ?? data.merchants[0];
      this.selected = merchant.id;
      body.appendChild(rosterSplit('merchant', data.merchants.map((candidate) => ({
        id: candidate.id, name: candidate.name, rarity: candidate.rarity, gender: candidate.gender,
        subtitle: `Lv.${candidate.level} · ${candidate.travelling ? `→ ${candidate.travelling.toName}` : candidate.locationName ?? t('Rảnh')}`,
      })), merchant.id, (id) => { this.selected = id; this.render(data); }, this.card(merchant, data)));
    }
    this.element.appendChild(body);
    this.element.scrollTop = previous;
  }

  private card(merchant: Merchant, data: TradeOverview) {
    const card = el('div', { className: `hero-card rarity-${merchant.rarity.toLowerCase()}` });
    const top = el('div', { className: 'art-top' });
    top.appendChild(artFrame(personArt('merchant', merchant.name, merchant.gender), { size: 'large', portrait: true, rarity: merchant.rarity, badge: `Lv.${merchant.level}` }));
    const head = el('div', { className: 'art-top-info' });
    head.appendChild(el('h4', { className: 'art-name', text: merchant.name }));
    head.appendChild(el('p', {
      className: 'hero-status',
      text: merchant.travelling ? `→ ${merchant.travelling.toName} · ${formatDuration(merchant.travelling.remainingSeconds)}` : merchant.locationName ?? '',
    }));
    const bar = el('div', { className: 'hero-exp' });
    const fill = el('div');
    fill.style.width = `${Math.min(100, (merchant.exp / merchant.expToNext) * 100)}%`;
    bar.appendChild(fill);
    head.appendChild(bar);
    head.appendChild(el('p', { text: t('Vàng: {0} · Tải: {1}/{2}', formatNumber(merchant.gold), formatNumber(merchant.load), formatNumber(merchant.capacity)) }));
    top.appendChild(head);
    card.appendChild(top);
    for (const row of merchant.cargo) {
      const line = el('div', { className: 'art-slot-name' });
      line.appendChild(artFrame(goodArt(row.good), { size: 'small', badge: formatNumber(row.quantity) }));
      line.appendChild(el('span', { className: 'unit-subtitle', text: `${row.name}${row.saleEach !== null ? t(': bán {0}/món (mua {1})', formatNumber(row.saleEach), formatNumber(row.price)) : ''}` }));
      card.appendChild(line);
    }
    if (merchant.travelling) return card;

    if (!merchant.location) {
      const form = el('div', { className: 'guild-form' });
      const amount = el('input', { attrs: { type: 'number', min: '1', placeholder: t('Số vàng') } }) as HTMLInputElement;
      const gold = () => Math.floor(Number(amount.value));
      const load = el('button', { className: 'small-btn primary', text: t('Nạp') }) as HTMLButtonElement;
      load.addEventListener('click', () => void this.act(load, () => tradeApi.load(merchant.id, gold())));
      const unload = el('button', { className: 'small-btn', text: t('Rút') }) as HTMLButtonElement;
      unload.addEventListener('click', () => void this.act(unload, () => tradeApi.unload(merchant.id, gold())));
      form.append(amount, load, unload);
      card.appendChild(form);
    }

    const place = data.places.find((candidate) => candidate.code === merchant.location);
    if (place) {
      for (const code of place.goods) {
        const good = data.goods.find((candidate) => candidate.code === code);
        if (!good) continue;
        const afford = Math.min(Math.floor(merchant.gold / good.price), Math.floor((merchant.capacity - merchant.load) / good.weight));
        const row = el('div', { className: 'hero-slot' });
        const name = el('div', { className: 'art-slot-name' });
        name.appendChild(artFrame(goodArt(code), { size: 'small' }));
        name.appendChild(el('span', { text: t('{0}: {1} vàng, nặng {2}', good.name, formatNumber(good.price), good.weight) }));
        row.appendChild(name);
        const buy = el('button', { className: 'small-btn', text: t('Mua {0}', formatNumber(afford)) }) as HTMLButtonElement;
        buy.disabled = afford <= 0;
        buy.addEventListener('click', () => void this.act(buy, () => tradeApi.buy(merchant.id, code, afford)));
        row.appendChild(buy);
        card.appendChild(row);
      }
    }
    if (merchant.cargo.length && merchant.canSell) {
      const sell = el('button', { className: 'small-btn primary', text: t('Bán toàn bộ hàng') }) as HTMLButtonElement;
      sell.addEventListener('click', () => void this.act(sell, async () => {
        const result = await tradeApi.sell(merchant.id);
        showToast(t('Thu {0} vàng, lời {1}', formatNumber(result.revenue), formatNumber(result.profit)), 'success');
      }));
      card.appendChild(sell);
    }

    if (merchant.destinations.length) {
      const form = el('div', { className: 'guild-form hero-slot' });
      const select = el('select', { attrs: { 'aria-label': t('Điểm đến') } }) as HTMLSelectElement;
      for (const destination of merchant.destinations) {
        const label = destination.kind === 'CITY' ? t(' (thành)') : '';
        select.appendChild(el('option', { text: t('{0}{1} · {2} ô · {3}', destination.name, label, destination.distance, formatDuration(destination.seconds)), attrs: { value: destination.code } }));
      }
      const go = el('button', { className: 'small-btn primary', text: t('Lên đường') }) as HTMLButtonElement;
      go.addEventListener('click', () => void this.act(go, () => tradeApi.travel(merchant.id, select.value)));
      form.append(select, go);
      card.appendChild(form);
    }
    return card;
  }

  private async act(control: HTMLButtonElement, action: () => Promise<unknown>) {
    control.disabled = true;
    (document.activeElement as HTMLElement | null)?.blur();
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

  /** Opened from the Trade Post: only the merchants waiting to be hired. */
  focusBuilding(code: string) {
    this.mode = code === 'TRADE_POST' ? 'hire' : 'manage';
  }

  hide() {
    this.mode = 'manage';
    this.element.classList.remove('visible');
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
  }
}
