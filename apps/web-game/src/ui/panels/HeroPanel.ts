import { el, formatDuration, formatNumber } from '../dom';
import { HERO_ATTRIBUTES, heroApi, type Hero, type HeroAttribute, type HeroOffer, type HeroOverview } from '../../services/api/hero-api';
import { ApiRequestError } from '../../services/api/api-client';
import { showToast } from '../components/Toast';
import { eventBus } from '../../app/event-bus';

export interface HeroPanelOptions {
  onClose: () => void;
  onChanged: () => void;
}

const percent = (fraction: number) => `${Math.round(fraction * 100)}%`;

export class HeroPanel {
  readonly element: HTMLElement;
  private options: HeroPanelOptions;

  constructor(options: HeroPanelOptions) {
    this.options = options;
    this.element = el('div', { className: 'side-panel' });
  }

  async refresh() {
    try {
      this.render(await heroApi.overview());
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : 'Không thể tải anh hùng', 'error');
    }
  }

  private render(data: HeroOverview) {
    const scrollTop = this.element.querySelector('.side-panel-body')?.scrollTop ?? 0;
    this.element.innerHTML = '';
    const header = el('div', { className: 'side-panel-header' });
    header.appendChild(el('h3', { text: `Anh Hùng (${data.heroes.length}/${data.tavern.slots})` }));
    const close = el('button', { className: 'side-panel-close', text: '✕' });
    close.addEventListener('click', () => this.options.onClose());
    header.appendChild(close);
    this.element.appendChild(header);

    const body = el('div', { className: 'side-panel-body' });
    for (const hero of data.heroes) body.appendChild(this.card(hero, data));

    body.appendChild(el('h4', { className: 'item-group-title', text: 'Quán Rượu' }));
    if (data.tavern.level === 0) {
      body.appendChild(el('div', { className: 'empty-state', text: 'Xây Quán Rượu để mời thêm anh hùng.' }));
    } else {
      body.appendChild(el('p', { className: 'unit-subtitle', text: `Khách mới sau ${formatDuration(data.nextOffersInSeconds)}, hoặc khi nâng cấp quán.` }));
      if (data.offers.length === 0) body.appendChild(el('div', { className: 'empty-state', text: 'Quán đang vắng khách.' }));
      const full = data.heroes.length >= data.tavern.slots;
      for (const offer of data.offers) body.appendChild(this.offer(offer, full));
    }
    this.element.appendChild(body);
    body.scrollTop = scrollTop;
  }

  private card(hero: Hero, data: HeroOverview): HTMLElement {
    const card = el('div', { className: `hero-card rarity-${hero.rarity.toLowerCase()}` });
    const title = el('div', { className: 'hero-card-title' });
    title.appendChild(el('h4', { text: `${hero.name} · Lv.${hero.level}` }));
    title.appendChild(el('span', { className: 'hero-status', text: this.status(hero) }));
    card.appendChild(title);

    const bar = el('div', { className: 'hero-exp', attrs: { title: `${formatNumber(hero.exp)}/${formatNumber(hero.expToNext)} kinh nghiệm` } });
    const fill = el('div');
    fill.style.width = `${Math.min(100, (hero.exp / hero.expToNext) * 100)}%`;
    bar.appendChild(fill);
    card.appendChild(bar);

    card.appendChild(el('p', {
      className: 'unit-subtitle',
      text: `Dẫn ${formatNumber(hero.capacity)} lính · Quân +${percent(hero.bonus.attack)} công, +${percent(hero.bonus.defense)} thủ, +${percent(hero.bonus.hp)} máu · -${percent(hero.foodDiscount)} lương thực`,
    }));

    const attributes = el('div', { className: 'hero-attributes' });
    for (const key of Object.keys(HERO_ATTRIBUTES) as HeroAttribute[]) {
      const row = el('div', { className: 'hero-attribute' });
      row.appendChild(el('span', { text: `${HERO_ATTRIBUTES[key]}: ${formatNumber(hero.attributes[key])}` }));
      if (hero.unspent > 0) {
        const plus = el('button', { className: 'small-btn', text: '+' }) as HTMLButtonElement;
        plus.addEventListener('click', () => void this.act(plus, () => heroApi.assign(hero.id, { [key]: 1 })));
        row.appendChild(plus);
      }
      attributes.appendChild(row);
    }
    card.appendChild(attributes);
    if (hero.unspent > 0) card.appendChild(el('p', { className: 'unit-subtitle', text: `Còn ${hero.unspent} điểm chưa cộng` }));

    const slots = el('div', { className: 'hero-slots' });
    for (const [slot, label] of Object.entries(data.slots)) slots.appendChild(this.slot(hero, slot, label, data));
    card.appendChild(slots);

    if (!hero.isMain) {
      const actions = el('div', { className: 'hero-card-actions' });
      const dismiss = el('button', { className: 'small-btn', text: 'Cho nghỉ' }) as HTMLButtonElement;
      dismiss.disabled = hero.busy;
      // Dismissing can't be undone, so the first click only asks.
      let armed = false;
      dismiss.addEventListener('click', () => {
        if (!armed) {
          armed = true;
          dismiss.textContent = 'Bấm lần nữa để xác nhận';
          return;
        }
        void this.act(dismiss, () => heroApi.dismiss(hero.id));
      });
      actions.appendChild(dismiss);
      card.appendChild(actions);
    }
    return card;
  }

  private status(hero: Hero): string {
    if (hero.busy) return 'Đang đi đánh';
    if (hero.woundedSeconds > 0) return `Bị thương ${formatDuration(hero.woundedSeconds)}`;
    if (hero.lairRestSeconds > 0) return `Nghỉ hang ${formatDuration(hero.lairRestSeconds)}`;
    return 'Sẵn sàng';
  }

  private slot(hero: Hero, slot: string, label: string, data: HeroOverview): HTMLElement {
    const row = el('div', { className: 'hero-slot' });
    row.appendChild(el('span', { text: label }));
    const worn = hero.equipment[slot];
    if (worn) {
      const off = el('button', { className: 'small-btn', text: `${data.itemNames[worn] ?? worn} ✕` }) as HTMLButtonElement;
      off.disabled = hero.busy;
      off.addEventListener('click', () => void this.act(off, () => heroApi.unequip(hero.id, slot)));
      row.appendChild(off);
      return row;
    }
    const usable = data.equipment.filter((item) => item.slot === slot);
    if (usable.length === 0) {
      row.appendChild(el('span', { className: 'hero-status', text: 'Trống' }));
      return row;
    }
    const select = el('select') as HTMLSelectElement;
    select.appendChild(el('option', { text: 'Chọn trang bị', attrs: { value: '' } }));
    for (const item of usable) {
      const option = el('option', { text: `${item.name} x${item.quantity} (cấp ${item.level})`, attrs: { value: item.code } }) as HTMLOptionElement;
      option.disabled = hero.level < item.level;
      select.appendChild(option);
    }
    select.disabled = hero.busy;
    select.addEventListener('change', () => {
      if (select.value) void this.act(select, () => heroApi.equip(hero.id, select.value));
    });
    row.appendChild(select);
    return row;
  }

  private offer(offer: HeroOffer, full: boolean): HTMLElement {
    const card = el('div', { className: `hero-card rarity-${offer.rarity.toLowerCase()}` });
    const title = el('div', { className: 'hero-card-title' });
    title.appendChild(el('h4', { text: `${offer.name} · ${offer.rarityName}` }));
    title.appendChild(el('span', { className: 'hero-status', text: `+${offer.pointsPerLevel} điểm mỗi cấp` }));
    card.appendChild(title);
    const attributes = el('div', { className: 'hero-attributes' });
    for (const key of Object.keys(HERO_ATTRIBUTES) as HeroAttribute[]) {
      attributes.appendChild(el('span', { text: `${HERO_ATTRIBUTES[key]}: ${offer.attributes[key]}` }));
    }
    card.appendChild(attributes);
    const actions = el('div', { className: 'hero-card-actions' });
    const hire = el('button', { className: 'small-btn primary', text: full ? 'Hết chỗ' : `Chiêu mộ · ${formatNumber(offer.gold)} vàng` }) as HTMLButtonElement;
    hire.disabled = full;
    hire.addEventListener('click', () => void this.act(hire, () => heroApi.recruit(offer.offerKey)));
    actions.appendChild(hire);
    card.appendChild(actions);
    return card;
  }

  private async act(control: HTMLButtonElement | HTMLSelectElement, action: () => Promise<unknown>) {
    control.disabled = true;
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
  }
}
