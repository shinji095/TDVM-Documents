import { el, formatDuration, formatNumber } from '../dom';
import { artFrame, equipmentRarity, personArt, slotArt } from '../art';
import { portraitUrl } from '../../game/art/unit-art';
import { HERO_ATTRIBUTES, heroApi, type Hero, type HeroAttribute, type HeroOffer, type HeroOverview } from '../../services/api/hero-api';
import { armyApi } from '../../services/api/army-api';
import { progressionApi, type TrainableUnit } from '../../services/api/progression-api';
import { ApiRequestError } from '../../services/api/api-client';
import { showToast } from '../components/Toast';
import { eventBus } from '../../app/event-bus';

export interface HeroPanelOptions {
  onClose: () => void;
  onChanged: () => void;
}

/** Where each slot sits around the portrait, as on the wiki's hero screen. */
const SLOT_PLACES: Record<string, string> = { HELM: 'top-left', WEAPON: 'mid-left', ARMOR: 'mid-right', RING: 'bottom-right' };
const ATTRIBUTE_NOTES: Record<HeroAttribute, string> = {
  power: 'Tăng công của cả đạo quân',
  command: 'Thêm số lính dẫn được',
  physique: 'Tăng thủ và máu của quân',
  intelligence: 'Giảm lương thực khi hành quân',
};
const percent = (fraction: number) => `${Math.round(fraction * 1000) / 10}%`;

interface Data {
  overview: HeroOverview;
  owned: Map<string, number>;
  units: TrainableUnit[];
}

/**
 * The hero window, after the wiki's: heroes down the left, the chosen one in the middle with their
 * equipment around them, and their numbers and troops on the right. The tavern opens in its place.
 */
export class HeroPanel {
  readonly element: HTMLElement;
  private options: HeroPanelOptions;
  private data: Data | null = null;
  private selected: string | null = null;
  private tab: 'overview' | 'troops' = 'overview';
  private tavern = false;
  /** Troop numbers being edited, per hero, kept across refreshes until saved. */
  private drafts = new Map<string, Record<string, number>>();
  private openSlot: string | null = null;

  constructor(options: HeroPanelOptions) {
    this.options = options;
    this.element = el('div', { className: 'hero-window' });
  }

  async refresh() {
    try {
      const [overview, army, state] = await Promise.all([heroApi.overview(), armyApi.getAll(), progressionApi.getState()]);
      this.data = { overview, owned: new Map(army.units.map((unit) => [unit.unitCode, unit.quantity])), units: state.units };
      if (!overview.heroes.some((hero) => hero.id === this.selected)) this.selected = overview.heroes[0]?.id ?? null;
      // Typing a number shouldn't be wiped by a refresh in the middle of it.
      if (document.activeElement instanceof HTMLInputElement && this.element.contains(document.activeElement)) return;
      this.render();
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : 'Không thể tải anh hùng', 'error');
    }
  }

  private render() {
    const data = this.data;
    if (!data) return;
    this.element.innerHTML = '';
    const header = el('div', { className: 'hero-window-header' });
    header.appendChild(el('h3', { text: `Anh Hùng · ${data.overview.heroes.length}/${data.overview.tavern.slots}` }));
    const close = el('button', { className: 'side-panel-close', text: '✕' });
    close.addEventListener('click', () => this.options.onClose());
    header.appendChild(close);
    this.element.appendChild(header);

    const body = el('div', { className: 'hero-window-body' });
    body.appendChild(this.list(data));
    const hero = data.overview.heroes.find((candidate) => candidate.id === this.selected);
    if (this.tavern || !hero) {
      body.appendChild(this.tavernView(data));
    } else {
      body.appendChild(this.stage(hero, data));
      body.appendChild(this.details(hero, data));
    }
    this.element.appendChild(body);
  }

  // -- left: the roster ---------------------------------------------------

  private list(data: Data) {
    const column = el('div', { className: 'hero-list' });
    for (const hero of data.overview.heroes) {
      const row = el('button', { className: `hero-list-row${hero.id === this.selected && !this.tavern ? ' selected' : ''}` });
      row.appendChild(artFrame(personArt('hero', hero.name, hero.isMain), { size: 'small', portrait: true, rarity: hero.rarity }));
      const text = el('span', { className: 'hero-list-text' });
      text.appendChild(el('span', { className: `hero-list-name rarity-${hero.rarity.toLowerCase()}`, text: hero.name }));
      text.appendChild(el('span', { className: 'hero-list-meta', text: `Lv.${hero.level} · ${this.status(hero)}` }));
      row.appendChild(text);
      if (hero.unspent > 0) row.appendChild(el('span', { className: 'hero-list-dot', attrs: { title: 'Có điểm chưa cộng' } }));
      row.addEventListener('click', () => {
        this.selected = hero.id;
        this.tavern = false;
        this.openSlot = null;
        this.render();
      });
      column.appendChild(row);
    }
    const tavern = el('button', { className: `hero-list-row tavern${this.tavern ? ' selected' : ''}` });
    tavern.appendChild(el('span', { className: 'hero-list-text', text: data.overview.tavern.level ? `Quán Rượu · ${data.overview.offers.length} khách` : 'Quán Rượu (chưa xây)' }));
    tavern.addEventListener('click', () => {
      this.tavern = true;
      this.render();
    });
    column.appendChild(tavern);
    return column;
  }

  private status(hero: Hero): string {
    if (hero.busy) return 'Đang đi đánh';
    if (hero.woundedSeconds > 0) return `Bị thương ${formatDuration(hero.woundedSeconds)}`;
    if (hero.lairRestSeconds > 0) return `Nghỉ ${formatDuration(hero.lairRestSeconds)}`;
    return 'Sẵn sàng';
  }

  // -- middle: the hero and their equipment ------------------------------

  private stage(hero: Hero, data: Data) {
    const stage = el('div', { className: `hero-stage rarity-${hero.rarity.toLowerCase()}` });
    const doll = el('div', { className: 'hero-doll' });
    doll.appendChild(artFrame(personArt('hero', hero.name, hero.isMain), { size: 'large', portrait: true, rarity: hero.rarity }));
    for (const [slot, label] of Object.entries(data.overview.slots)) doll.appendChild(this.slot(hero, slot, label, data));
    stage.appendChild(doll);
    const plate = el('div', { className: 'hero-plate' });
    plate.appendChild(el('h4', { className: `rarity-${hero.rarity.toLowerCase()}`, text: hero.name }));
    plate.appendChild(el('p', { text: `${hero.isMain ? 'Anh hùng chính · ' : ''}Phẩm ${hero.rarityName} · Lv.${hero.level}` }));
    const bar = el('div', { className: 'hero-exp', attrs: { title: `${formatNumber(hero.exp)}/${formatNumber(hero.expToNext)} kinh nghiệm` } });
    const fill = el('div');
    fill.style.width = `${Math.min(100, (hero.exp / hero.expToNext) * 100)}%`;
    bar.appendChild(fill);
    plate.appendChild(bar);
    plate.appendChild(el('p', { className: 'hero-plate-exp', text: `${formatNumber(hero.exp)} / ${formatNumber(hero.expToNext)} kinh nghiệm` }));
    stage.appendChild(plate);
    if (this.openSlot) stage.appendChild(this.chooser(hero, this.openSlot, data));
    return stage;
  }

  private slot(hero: Hero, slot: string, label: string, data: Data) {
    const worn = hero.equipment[slot];
    const owned = data.overview.equipment.filter((item) => item.slot === slot).reduce((sum, item) => sum + item.quantity, 0);
    const tile = el('button', { className: `hero-slot-tile ${SLOT_PLACES[slot] ?? ''}${this.openSlot === slot ? ' open' : ''}`, attrs: { title: worn ? data.overview.items[worn]?.name ?? worn : label } });
    tile.appendChild(artFrame(slotArt(slot), { dim: !worn, rarity: worn ? equipmentRarity(worn) : 'white' }));
    tile.appendChild(el('span', { className: 'hero-slot-label', text: worn ? data.overview.items[worn]?.name ?? label : label }));
    if (!worn && owned > 0) tile.appendChild(el('span', { className: 'hero-slot-new', text: String(owned) }));
    tile.addEventListener('click', () => {
      this.openSlot = this.openSlot === slot ? null : slot;
      this.render();
    });
    return tile;
  }

  /** Everything owned for one slot, with what each piece adds and whether this hero can wear it. */
  private chooser(hero: Hero, slot: string, data: Data) {
    const box = el('div', { className: 'hero-chooser' });
    const head = el('div', { className: 'hero-chooser-head' });
    head.appendChild(el('strong', { text: data.overview.slots[slot] }));
    const close = el('button', { className: 'side-panel-close', text: '✕' });
    close.addEventListener('click', () => {
      this.openSlot = null;
      this.render();
    });
    head.appendChild(close);
    box.appendChild(head);
    const worn = hero.equipment[slot];
    if (worn) {
      const row = el('div', { className: 'hero-chooser-row worn' });
      row.appendChild(artFrame(slotArt(slot), { size: 'small', rarity: equipmentRarity(worn) }));
      row.appendChild(el('span', { text: `Đang mặc: ${data.overview.items[worn]?.name ?? worn}` }));
      const off = el('button', { className: 'small-btn', text: 'Tháo' }) as HTMLButtonElement;
      off.disabled = hero.busy;
      off.addEventListener('click', () => void this.act(off, () => heroApi.unequip(hero.id, slot)));
      row.appendChild(off);
      box.appendChild(row);
    }
    const items = data.overview.equipment.filter((item) => item.slot === slot);
    if (items.length === 0) box.appendChild(el('p', { className: 'unit-subtitle', text: 'Chưa có trang bị nào. Hang boss cấp 20 trở lên có thể rơi ra.' }));
    for (const item of items) {
      const row = el('div', { className: 'hero-chooser-row' });
      row.appendChild(artFrame(slotArt(slot), { size: 'small', rarity: item.rarity, badge: `x${item.quantity}` }));
      const text = el('span', { className: 'hero-chooser-text' });
      text.appendChild(el('span', { className: `rarity-${item.rarity.toLowerCase()}`, text: item.name }));
      const bonus = Object.entries(item.bonus).map(([key, value]) => `+${value} ${HERO_ATTRIBUTES[key as HeroAttribute] ?? key}`).join(', ');
      text.appendChild(el('span', { className: hero.level < item.level ? 'hero-chooser-need' : 'unit-subtitle', text: `${bonus} · cần Lv.${item.level}` }));
      row.appendChild(text);
      const wear = el('button', { className: 'small-btn primary', text: worn ? 'Thay' : 'Mặc' }) as HTMLButtonElement;
      wear.disabled = hero.busy || hero.level < item.level;
      wear.addEventListener('click', () => void this.act(wear, () => heroApi.equip(hero.id, item.code), () => { this.openSlot = null; }));
      row.appendChild(wear);
      box.appendChild(row);
    }
    return box;
  }

  // -- right: numbers and troops -----------------------------------------

  private details(hero: Hero, data: Data) {
    const column = el('div', { className: 'hero-details' });
    const tabs = el('div', { className: 'unit-tabs' });
    for (const [key, label] of [['overview', 'Tổng quan'], ['troops', 'Biên chế']] as const) {
      const tab = el('button', { className: `unit-tab${this.tab === key ? ' active' : ''}`, text: label });
      tab.addEventListener('click', () => {
        this.tab = key;
        this.render();
      });
      tabs.appendChild(tab);
    }
    column.appendChild(tabs);
    column.appendChild(this.tab === 'overview' ? this.overview(hero, data) : this.troops(hero, data));
    return column;
  }

  private overview(hero: Hero, data: Data) {
    const box = el('div', { className: 'hero-overview' });
    const points = el('div', { className: 'hero-points' });
    points.appendChild(el('span', { text: 'Điểm chưa cộng' }));
    points.appendChild(el('strong', { text: String(hero.unspent) }));
    points.appendChild(el('span', { className: 'unit-subtitle', text: `+${data.overview.rules.pointsPerLevel[hero.rarity]} mỗi cấp` }));
    box.appendChild(points);

    const strongest = Math.max(...(Object.keys(HERO_ATTRIBUTES) as HeroAttribute[]).map((key) => hero.attributes[key]), 1);
    for (const key of Object.keys(HERO_ATTRIBUTES) as HeroAttribute[]) {
      const row = el('div', { className: 'hero-attr' });
      const label = el('div', { className: 'hero-attr-label' });
      label.appendChild(el('strong', { text: HERO_ATTRIBUTES[key] }));
      label.appendChild(el('span', { className: 'unit-subtitle', text: ATTRIBUTE_NOTES[key] }));
      row.appendChild(label);
      const value = el('div', { className: 'hero-attr-value' });
      value.appendChild(el('span', { text: formatNumber(hero.base[key]) }));
      const extra = hero.attributes[key] - hero.base[key];
      if (extra > 0) value.appendChild(el('span', { className: 'hero-attr-bonus', text: `+${extra}` }));
      row.appendChild(value);
      const track = el('div', { className: 'unit-stat-track' });
      const fill = el('div', { className: 'unit-stat-fill' });
      fill.style.width = `${(hero.attributes[key] / strongest) * 100}%`;
      track.appendChild(fill);
      row.appendChild(track);
      const add = el('div', { className: 'hero-attr-add' });
      for (const amount of [1, 5]) {
        const button = el('button', { className: 'small-btn', text: `+${amount}` }) as HTMLButtonElement;
        button.disabled = hero.unspent < amount;
        button.addEventListener('click', () => void this.act(button, () => heroApi.assign(hero.id, { [key]: amount })));
        add.appendChild(button);
      }
      row.appendChild(add);
      box.appendChild(row);
    }

    const stats = el('div', { className: 'hero-stats' });
    const stat = (label: string, value: string) => {
      const cell = el('div', { className: 'hero-stat' });
      cell.appendChild(el('span', { text: label }));
      cell.appendChild(el('strong', { text: value }));
      stats.appendChild(cell);
    };
    stat('Dẫn tối đa', `${formatNumber(hero.capacity)} lính`);
    stat('Công quân', `+${percent(hero.bonus.attack)}`);
    stat('Thủ quân', `+${percent(hero.bonus.defense)}`);
    stat('Máu quân', `+${percent(hero.bonus.hp)}`);
    stat('Lương thực', `-${percent(hero.foodDiscount)}`);
    stat('Trạng thái', this.status(hero));
    box.appendChild(stats);

    if (!hero.isMain) {
      const dismiss = el('button', { className: 'small-btn hero-dismiss', text: 'Cho nghỉ' }) as HTMLButtonElement;
      dismiss.disabled = hero.busy;
      let armed = false;
      dismiss.addEventListener('click', () => {
        if (!armed) {
          armed = true;
          dismiss.textContent = 'Bấm lần nữa để xác nhận';
          return;
        }
        void this.act(dismiss, () => heroApi.dismiss(hero.id));
      });
      box.appendChild(dismiss);
    }
    return box;
  }

  private troops(hero: Hero, data: Data) {
    const box = el('div', { className: 'hero-troops' });
    const draft = this.drafts.get(hero.id) ?? { ...hero.troops };
    const total = () => Object.values(draft).reduce((sum, quantity) => sum + (quantity || 0), 0);
    const units = data.units.filter((unit) => (data.owned.get(unit.code) ?? 0) > 0 || (draft[unit.code] ?? 0) > 0);

    const meter = el('div', { className: 'hero-troop-meter' });
    const meterText = el('span');
    const track = el('div', { className: 'progress-bar-outer' });
    const fill = el('div', { className: 'progress-bar-inner' });
    track.appendChild(fill);
    meter.append(meterText, track);
    const save = el('button', { className: 'small-btn primary', text: 'Lưu biên chế' }) as HTMLButtonElement;
    const updateMeter = () => {
      const used = total();
      meterText.textContent = `Biên chế ${formatNumber(used)} / ${formatNumber(hero.capacity)} lính`;
      fill.style.width = `${Math.min(100, (used / Math.max(1, hero.capacity)) * 100)}%`;
      meter.classList.toggle('over', used > hero.capacity);
      save.disabled = used > hero.capacity;
    };
    box.appendChild(meter);
    box.appendChild(el('p', { className: 'unit-subtitle', text: 'Lính được biên chế vẫn ở trong thành giữ thành cho tới khi tướng xuất quân. Khi chọn tướng này trên bản đồ, số lính này được điền sẵn.' }));

    if (units.length === 0) box.appendChild(el('div', { className: 'empty-state', text: 'Thành chưa có lính. Huấn luyện ở Doanh Trại, Trường Bắn hoặc Chuồng Ngựa.' }));
    const inputs = new Map<string, HTMLInputElement>();
    const list = el('div', { className: 'hero-troop-list' });
    for (const unit of units.sort((a, b) => b.tier - a.tier)) {
      const home = data.owned.get(unit.code) ?? 0;
      const row = el('div', { className: 'hero-troop-row' });
      row.appendChild(artFrame(portraitUrl(unit.art), { size: 'small', portrait: true, rarity: ['white', 'green', 'blue', 'gold', 'purple'][unit.tier - 1] }));
      const text = el('div', { className: 'hero-troop-text' });
      text.appendChild(el('strong', { text: unit.name }));
      text.appendChild(el('span', { className: 'unit-subtitle', text: `Trong thành: ${formatNumber(home)}` }));
      row.appendChild(text);
      const input = el('input', { attrs: { type: 'number', min: '0', max: String(home), value: String(draft[unit.code] ?? 0) } }) as HTMLInputElement;
      input.addEventListener('input', () => {
        draft[unit.code] = Math.max(0, Math.floor(Number(input.value) || 0));
        this.drafts.set(hero.id, draft);
        updateMeter();
      });
      inputs.set(unit.code, input);
      row.appendChild(input);
      list.appendChild(row);
    }
    box.appendChild(list);

    const actions = el('div', { className: 'hero-troop-actions' });
    const fillButton = el('button', { className: 'small-btn', text: 'Lấy đủ, lính mạnh trước' }) as HTMLButtonElement;
    fillButton.addEventListener('click', () => {
      let room = hero.capacity;
      for (const unit of units) {
        const amount = Math.min(data.owned.get(unit.code) ?? 0, room);
        room -= amount;
        draft[unit.code] = amount;
        const input = inputs.get(unit.code);
        if (input) input.value = String(amount);
      }
      this.drafts.set(hero.id, draft);
      updateMeter();
    });
    const clear = el('button', { className: 'small-btn', text: 'Xóa hết' }) as HTMLButtonElement;
    clear.addEventListener('click', () => {
      for (const [code, input] of inputs) {
        draft[code] = 0;
        input.value = '0';
      }
      this.drafts.set(hero.id, draft);
      updateMeter();
    });
    save.addEventListener('click', () => void this.act(save, () => heroApi.troops(hero.id, Object.fromEntries(Object.entries(draft).filter(([, quantity]) => quantity > 0))), () => {
      this.drafts.delete(hero.id);
      showToast(`Đã lưu biên chế của ${hero.name}`, 'success');
    }));
    actions.append(fillButton, clear, save);
    box.appendChild(actions);
    updateMeter();
    return box;
  }

  // -- the tavern ----------------------------------------------------------

  private tavernView(data: Data) {
    const view = el('div', { className: 'hero-tavern' });
    view.appendChild(el('h4', { className: 'panel-group', text: 'Quán Rượu' }));
    if (data.overview.tavern.level === 0) {
      view.appendChild(el('div', { className: 'empty-state', text: 'Xây Quán Rượu để mời thêm anh hùng.' }));
      return view;
    }
    view.appendChild(el('p', { className: 'unit-subtitle', text: `Quán cấp ${data.overview.tavern.level}, chứa ${data.overview.tavern.slots} anh hùng. Khách mới sau ${formatDuration(data.overview.nextOffersInSeconds)}, hoặc khi nâng cấp quán.` }));
    if (data.overview.offers.length === 0) view.appendChild(el('div', { className: 'empty-state', text: 'Quán đang vắng khách.' }));
    const full = data.overview.heroes.length >= data.overview.tavern.slots;
    const grid = el('div', { className: 'hero-offers' });
    for (const offer of data.overview.offers) grid.appendChild(this.offer(offer, full, data));
    view.appendChild(grid);
    return view;
  }

  private offer(offer: HeroOffer, full: boolean, data: Data) {
    const card = el('div', { className: `hero-offer rarity-${offer.rarity.toLowerCase()}` });
    card.appendChild(artFrame(personArt('hero', offer.name), { size: 'large', portrait: true, rarity: offer.rarity }));
    card.appendChild(el('h4', { className: `rarity-${offer.rarity.toLowerCase()}`, text: offer.name }));
    card.appendChild(el('p', { className: 'unit-subtitle', text: `Phẩm ${offer.rarityName} · +${offer.pointsPerLevel} điểm mỗi cấp` }));
    const attributes = el('div', { className: 'hero-offer-attrs' });
    for (const key of Object.keys(HERO_ATTRIBUTES) as HeroAttribute[]) {
      const cell = el('div');
      cell.appendChild(el('span', { text: HERO_ATTRIBUTES[key] }));
      cell.appendChild(el('strong', { text: String(offer.attributes[key]) }));
      attributes.appendChild(cell);
    }
    card.appendChild(attributes);
    card.appendChild(el('p', { className: 'unit-subtitle', text: `Dẫn ${formatNumber(data.overview.rules.baseCapacity + offer.attributes.command * data.overview.rules.capacityPerCommand)} lính` }));
    const hire = el('button', { className: 'small-btn primary', text: full ? 'Hết chỗ' : `Chiêu mộ · ${formatNumber(offer.gold)} vàng` }) as HTMLButtonElement;
    hire.disabled = full;
    hire.addEventListener('click', () => void this.act(hire, () => heroApi.recruit(offer.offerKey), () => { this.tavern = false; }));
    card.appendChild(hire);
    return card;
  }

  private async act(control: HTMLButtonElement, action: () => Promise<unknown>, done?: () => void) {
    control.disabled = true;
    try {
      await action();
      done?.();
      eventBus.emit('progress:refresh', undefined);
      this.options.onChanged();
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : 'Không thể thực hiện', 'error');
      control.disabled = false;
    }
    (document.activeElement as HTMLElement | null)?.blur();
    await this.refresh();
  }

  show() {
    this.element.classList.add('visible');
    void this.refresh();
  }

  hide() {
    this.element.classList.remove('visible');
    this.openSlot = null;
  }
}
