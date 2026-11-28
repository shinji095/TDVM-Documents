import type { Gender } from '../../types/api.types';
import { revealPanel } from '../components/panel';
import { el, formatDuration, formatNumber } from '../dom';
import { artFrame, equipmentRarity, itemArt, personArt, potionArt, skillArt, slotArt } from '../art';
import { portraitUrl } from '../../game/art/unit-art';
import { HERO_ATTRIBUTES, heroApi, type Hero, type HeroAttribute, type HeroKit, type HeroOffer, type HeroOverview, type HeroSkill } from '../../services/api/hero-api';
import { armyApi } from '../../services/api/army-api';
import { progressionApi, type TrainableUnit } from '../../services/api/progression-api';
import { ApiRequestError } from '../../services/api/api-client';
import { showToast } from '../components/Toast';
import { passiveText, skillEffectText, skillMpAt, skillNeedAt } from '../skills';
import { eventBus } from '../../app/event-bus';
import { t } from '../../i18n';

export interface HeroPanelOptions {
  onClose: () => void;
  onChanged: () => void;
}

const SKILL_GROUP_ORDER = ['MARTIAL', 'COMMAND', 'ATTACK', 'DEFENSE', 'TROOP', 'LOGISTICS'] as const;
const SLOT_ORDER = ['HELM', 'ARMOR', 'BELT', 'PANTS', 'BOOTS', 'EARRING', 'NECKLACE', 'RING', 'GLOVES', 'WEAPON'];
const EQUIPMENT_GRADES: Record<string, string> = { WHITE: 'Trắng', GREEN: 'Lục', BLUE: 'Lam', PURPLE: 'Tím', GOLD: 'Vàng' };
const CIVILIZATION_NAMES: Record<string, string> = { ROME: 'La Mã', EGYPT: 'Ai Cập', PERSIA: 'Ba Tư', ZHONGGUO: 'Trung Hoa' };
type BagFilter = 'ALL' | 'EQUIPMENT' | 'POTION' | 'SKILL';
/** An empty belt or skill slot the store was opened for. */
interface Target { belt?: number; skill?: number }
const ATTRIBUTE_NOTES: Record<HeroAttribute, string> = {
  power: t('Tăng công của cả đạo quân'),
  command: t('Thêm số lính dẫn được'),
  physique: t('Tăng thủ, máu của quân và HP anh hùng'),
  intelligence: t('Thêm MP và giảm lương thực hành quân'),
};
const percent = (fraction: number) => `${Math.round(fraction * 1000) / 10}%`;
const setStats: Record<string, string> = { army_attack: 'công lính', army_defense: 'thủ lính', army_hp: 'HP lính',
  hero_attack: 'công tướng', hero_defense: 'thủ tướng', hero_hp: 'HP tướng' };
const bonusText = (bonus: Record<string, number>) => Object.entries(bonus).map(([key, value]) => key in setStats ? `+${Math.round(value * 100)}% ${t(setStats[key])}` : `+${value} ${HERO_ATTRIBUTES[key as HeroAttribute] ?? key}`).join(', ');
/** Grade, specialty and bonuses of a piece of equipment, as one line. */
const equipmentFacts = (item?: { rarity?: string | null; specialty?: string; bonus?: Record<string, number> }) =>
  [EQUIPMENT_GRADES[item?.rarity ?? ''], item?.specialty, bonusText(item?.bonus ?? {})].filter(Boolean).join(' · ');
const kitRarity = (item: HeroKit) => item.kind === 'SKILL' ? 'gold' : (item.rarity ?? 'white').toLowerCase();
const restoreText = (restore?: { hp?: number; mp?: number } | null) =>
  [restore?.hp ? t('Hồi {0} HP', formatNumber(restore.hp)) : '', restore?.mp ? t('Hồi {0} MP', formatNumber(restore.mp)) : ''].filter(Boolean).join(', ');

interface Data {
  overview: HeroOverview;
  owned: Map<string, number>;
  units: TrainableUnit[];
}

/**
 * The hero window: heroes down the left; the chosen one in the middle with ten equipment slots
 * around the portrait, HP and mana, six belt slots for potions and six skill slots; and on the
 * right their numbers, the store and their soldiers. Opened from the Tavern building it is a different
 * window altogether: only the heroes waiting to be hired.
 */
const RARITY_ORDER = ['WHITE', 'GREEN', 'BLUE', 'PURPLE'];

export class HeroPanel {
  readonly element: HTMLElement;
  private options: HeroPanelOptions;
  private data: Data | null = null;
  private selected: string | null = null;
  private tab: 'stats' | 'bag' | 'troops' = 'stats';
  private bagFilter: BagFilter = 'ALL';
  private bagSelected: string | null = null;
  private target: Target = {};
  /** The skill shown in the skill board. */
  private skillPick: string | null = null;
  /** 'tavern': just the guests waiting to be hired; 'manage': the heroes you own, with their soldiers. */
  private mode: 'tavern' | 'manage' = 'manage';
  /** Troop numbers being edited, per hero, kept across refreshes until saved. */
  private drafts = new Map<string, { code: string | null; quantity: number }[]>();
  private openSlot: string | null = null;

  constructor(options: HeroPanelOptions) {
    this.options = options;
    this.element = el('div', { className: 'hero-window', attrs: { 'data-panel': 'heroes' } });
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
      showToast(error instanceof ApiRequestError ? error.message : t('Không thể tải anh hùng'), 'error');
    }
  }

  private render() {
    const data = this.data;
    if (!data) return;
    const focused = this.element.contains(document.activeElement) ? document.activeElement?.getAttribute('data-hero-focus') : null;
    this.element.innerHTML = '';
    const header = el('div', { className: 'hero-window-header' });
    header.appendChild(el('h3', { text: this.mode === 'tavern' ? t('Quán Rượu · {0}/{1} anh hùng', data.overview.heroes.length, data.overview.tavern.slots) : t('Anh Hùng · {0}/{1}', data.overview.heroes.length, data.overview.tavern.slots) }));
    header.appendChild(el('span', { className: 'hero-civilization', text: this.civilization() }));
    const close = el('button', { className: 'side-panel-close', text: '✕', attrs: { 'aria-label': t('Đóng'), 'data-hero-focus': 'close' } });
    close.addEventListener('click', () => this.options.onClose());
    header.appendChild(close);
    this.element.appendChild(header);

    const hero = data.overview.heroes.find((candidate) => candidate.id === this.selected);
    const single = this.mode === 'tavern' || !hero;
    const body = el('div', { className: `hero-window-body${single ? ' tavern-mode' : ''}` });
    if (this.mode === 'tavern') {
      body.appendChild(this.tavernView(data));
    } else if (!hero) {
      const empty = el('div', { className: 'hero-tavern' });
      empty.appendChild(el('div', { className: 'empty-state', text: t('Chưa có anh hùng nào. Chiêu mộ ở Quán Rượu.') }));
      body.appendChild(empty);
    } else {
      body.appendChild(this.list(data));
      body.appendChild(this.stage(hero, data));
      body.appendChild(this.details(hero, data));
    }
    this.element.appendChild(body);
    if (focused) this.element.querySelector<HTMLElement>(`[data-hero-focus="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  }

  private civilization() {
    return t(CIVILIZATION_NAMES[(document.body.getAttribute('data-civ') ?? '').toUpperCase()] ?? 'Anh hùng');
  }

  // -- left: the roster ---------------------------------------------------

  private list(data: Data) {
    const column = el('div', { className: 'hero-list' });
    for (const hero of data.overview.heroes) {
      const row = el('button', { className: `hero-list-row${hero.id === this.selected ? ' selected' : ''}`, attrs: { 'aria-pressed': String(hero.id === this.selected), 'data-hero-focus': `hero-${hero.id}` } });
      row.appendChild(artFrame(personArt('hero', hero.name, hero.gender, hero.isMain, 'bust'), { size: 'small', portrait: true, rarity: hero.rarity }));
      const text = el('span', { className: 'hero-list-text' });
      text.appendChild(el('span', { className: `hero-list-name rarity-${hero.rarity.toLowerCase()}`, text: hero.name }));
      text.appendChild(el('span', { className: 'hero-list-meta', text: `Lv.${hero.level} · ${this.status(hero)}` }));
      row.appendChild(text);
      if (hero.unspent > 0) row.appendChild(el('span', { className: 'hero-list-dot', attrs: { title: t('Có điểm chưa cộng') } }));
      row.addEventListener('click', () => {
        this.selected = hero.id;
        this.openSlot = null;
        this.target = {};
        this.bagSelected = null;
        this.render();
      });
      column.appendChild(row);
    }
    return column;
  }

  private status(hero: Hero): string {
    if (hero.busy) return t('Đang đi đánh');
    if (hero.woundedSeconds > 0) return t('Bị thương {0}', formatDuration(hero.woundedSeconds));
    if (hero.lairRestSeconds > 0) return t('Nghỉ {0}', formatDuration(hero.lairRestSeconds));
    return t('Sẵn sàng');
  }

  // -- middle: the hero, their equipment, belt and skills -------------------

  private stage(hero: Hero, data: Data) {
    const stage = el('div', { className: `hero-stage rarity-${hero.rarity.toLowerCase()}` });
    const heading = el('div', { className: 'hero-stage-heading' });
    heading.append(
      el('h4', { className: `rarity-${hero.rarity.toLowerCase()}`, text: hero.name }),
      el('p', { text: t('{0}Phẩm {1} · Lv.{2} · {3}', hero.isMain ? t('Anh hùng chính · ') : '', hero.rarityName, hero.level, this.status(hero)) }),
    );
    stage.appendChild(heading);
    const doll = el('div', { className: 'hero-doll' });
    // The config's order (left column top to bottom, then right); the database doesn't keep key order.
    const slots = [...SLOT_ORDER.filter((slot) => slot in data.overview.slots), ...Object.keys(data.overview.slots).filter((slot) => !SLOT_ORDER.includes(slot))]
      .map((slot) => [slot, data.overview.slots[slot]] as const);
    const half = Math.ceil(slots.length / 2);
    const left = el('div', { className: 'hero-slot-column' });
    const right = el('div', { className: 'hero-slot-column' });
    slots.forEach(([slot, label], index) => (index < half ? left : right).appendChild(this.slot(hero, slot, label, data)));
    const portrait = el('div', { className: 'hero-portrait' });
    portrait.appendChild(artFrame(personArt('hero', hero.name, hero.gender, hero.isMain, 'standing'), { size: 'large', portrait: true, rarity: hero.rarity }));
    const image = portrait.querySelector('img');
    if (image) { image.alt = `${hero.name} · ${this.civilization()}`; image.loading = 'eager'; }
    doll.append(left, portrait, right);
    stage.appendChild(doll);
    for (const set of hero.equipmentSets ?? []) stage.appendChild(this.equipmentSet(hero, set, data));

    const plate = el('div', { className: 'hero-plate' });
    plate.appendChild(this.bar('exp', 'EXP', hero.exp, hero.expToNext));
    plate.appendChild(this.bar('hp', 'HP', hero.vitals.hp, hero.vitals.maxHp));
    plate.appendChild(this.bar('mp', 'MP', hero.vitals.mp, hero.vitals.maxMp));
    stage.appendChild(plate);

    stage.appendChild(this.row(t('Vật phẩm'), hero.belt.map((cell, index) => this.beltCell(cell, index, data))));
    stage.appendChild(this.row(t('Kỹ năng'), hero.skills.map((entry, index) => this.skillCell(hero, entry, index, data))));
    if (this.openSlot) stage.appendChild(this.chooser(hero, this.openSlot, data));
    return stage;
  }

  /** One equipment set: which tiers are unlocked and which pieces this hero wears. */
  private equipmentSet(hero: Hero, set: NonNullable<Hero['equipmentSets']>[number], data: Data) {
    const section = el('details', { className: 'hero-equipment-set' });
    const pieces = Object.entries(set.pieces);
    section.appendChild(el('summary', { text: [set.specialty, t('Bộ {0} · {1}/{2} món', set.name, set.count, pieces.length)].filter(Boolean).join(' · ') }));
    for (const tier of set.tiers) {
      section.appendChild(el('p', { className: tier.active ? 'set-active' : 'unit-subtitle',
        text: t('{0} món · {1} · {2}', tier.count, tier.active ? t('Đã kích hoạt') : t('Chưa mở'), tier.description ?? bonusText(tier.bonus)) }));
    }
    for (const [slot, code] of pieces) {
      const worn = hero.equipment[slot] === code;
      section.appendChild(el('span', { className: worn ? 'set-active' : 'unit-subtitle',
        text: t('{0} · {1}', data.overview.items[code]?.name ?? code, worn ? t('Đang mặc') : t('Chưa mặc')) }));
    }
    return section;
  }

  private bar(kind: 'exp' | 'hp' | 'mp', label: string, value: number, max: number) {
    const bar = el('div', { className: `hero-bar ${kind}` });
    const fill = el('div', { className: 'hero-bar-fill' });
    fill.style.width = `${Math.min(100, (value / Math.max(1, max)) * 100)}%`;
    bar.appendChild(fill);
    bar.appendChild(el('span', { className: 'hero-bar-label', text: label }));
    bar.appendChild(el('span', { className: 'hero-bar-value', text: `${formatNumber(value)} / ${formatNumber(max)}` }));
    return bar;
  }

  private row(title: string, cells: HTMLElement[]) {
    const row = el('div', { className: 'hero-kit-row' });
    row.appendChild(el('span', { className: 'hero-kit-title', text: title }));
    const strip = el('div', { className: 'hero-kit-cells' });
    strip.append(...cells);
    row.appendChild(strip);
    return row;
  }

  private slot(hero: Hero, slot: string, label: string, data: Data) {
    const worn = hero.equipment[slot];
    const owned = data.overview.equipment.filter((item) => item.slot === slot && item.level <= hero.level).reduce((sum, item) => sum + item.quantity, 0);
    const key = `equip:${slot}`;
    const tile = el('button', { className: `hero-slot-tile${this.openSlot === key ? ' open' : ''}`, attrs: { title: worn ? data.overview.items[worn]?.name ?? worn : t('{0} (trống)', label), 'aria-label': worn ? `${label}: ${data.overview.items[worn]?.name ?? worn}` : t('{0} (trống)', label), 'aria-expanded': String(this.openSlot === key), 'data-hero-focus': key } });
    tile.appendChild(artFrame(worn ? itemArt({ kind: 'EQUIPMENT', code: worn, slot }) : slotArt(slot), { equipment: Boolean(worn), dim: !worn, rarity: worn ? equipmentRarity(worn) : 'white' }));
    tile.appendChild(el('span', { className: 'hero-slot-label', text: label }));
    if (!worn && owned > 0) tile.appendChild(el('span', { className: 'hero-slot-new', text: String(owned) }));
    tile.addEventListener('click', () => this.toggle(key));
    return tile;
  }

  private beltCell(cell: Hero['belt'][number], index: number, data: Data) {
    const key = `belt:${index}`;
    const name = cell ? data.overview.potions[cell.code]?.name ?? cell.code : t('Ô trống: bấm để nạp bình thuốc');
    const button = el('button', { className: `hero-kit-cell${cell ? '' : ' empty'}${this.openSlot === key ? ' open' : ''}`, attrs: { title: name } });
    if (cell) button.appendChild(artFrame(potionArt(cell.code), { size: 'small', badge: String(cell.quantity) }));
    else button.appendChild(el('span', { className: 'hero-kit-plus', text: '+' }));
    button.addEventListener('click', () => {
      if (cell) return this.toggle(key);
      this.openBag('POTION', { belt: index });
    });
    return button;
  }

  private skillCell(hero: Hero, entry: Hero['skills'][number], index: number, data: Data) {
    const key = `skill:${index}`;
    const open = index < hero.skillSlotsOpen;
    const skill = entry ? data.overview.skills[entry.code] : null;
    const title = skill ? t('{0} cấp {1}: {2}', skill.name, entry!.level, skillEffectText(skill, entry!.level)) : open ? t('Ô trống: bấm để chọn kỹ năng') : t('Mở ở cấp {0}', data.overview.skillSlots[index]);
    const group = skill ? ` group-${skill.group.toLowerCase()}` : '';
    const button = el('button', { className: `hero-kit-cell skill${skill ? '' : ' empty'}${open ? '' : ' locked'}${group}${this.openSlot === key ? ' open' : ''}`, attrs: { title } });
    if (skill) {
      button.appendChild(artFrame(skillArt(skill.code), { size: 'small' }));
      button.appendChild(el('span', { className: 'hero-skill-level', text: String(entry!.level) }));
    } else button.appendChild(el('span', { className: 'hero-kit-plus', text: open ? '+' : `Lv.${data.overview.skillSlots[index]}` }));
    button.addEventListener('click', () => {
      if (!open) return showToast(t('Ô kỹ năng này mở khi anh hùng đạt cấp {0}', data.overview.skillSlots[index]), 'info');
      this.skillPick = entry?.code ?? null;
      this.toggle(key);
    });
    return button;
  }

  private toggle(key: string) {
    this.openSlot = this.openSlot === key ? null : key;
    this.render();
  }

  /** The store, filtered to what an empty belt or skill slot can take. */
  private openBag(filter: BagFilter, target: Target) {
    this.tab = 'bag';
    this.bagFilter = filter;
    this.target = target;
    this.bagSelected = null;
    this.openSlot = null;
    this.render();
  }

  /** The pop-up for a filled slot: what's in it and what can be done. */
  private chooser(hero: Hero, key: string, data: Data) {
    const [kind, where] = key.split(':');
    const box = el('div', { className: 'hero-chooser' });
    const head = el('div', { className: 'hero-chooser-head' });
    const title = kind === 'equip' ? data.overview.slots[where] : kind === 'belt' ? t('Đai thuốc · ô {0}', Number(where) + 1) : t('Kỹ năng · ô {0}', Number(where) + 1);
    head.appendChild(el('strong', { text: title }));
    const close = el('button', { className: 'side-panel-close', text: '✕' });
    close.addEventListener('click', () => this.toggle(key));
    head.appendChild(close);
    box.appendChild(head);
    if (kind === 'equip') this.equipChoices(box, hero, where, data);
    if (kind === 'belt') {
      const cell = hero.belt[Number(where)];
      if (cell) {
        const potion = data.overview.potions[cell.code];
        const row = el('div', { className: 'hero-chooser-row worn' });
        row.appendChild(artFrame(potionArt(cell.code), { size: 'small', badge: String(cell.quantity) }));
        const text = el('span', { className: 'hero-chooser-text' });
        text.appendChild(el('span', { text: potion?.name ?? cell.code }));
        text.appendChild(el('span', { className: 'unit-subtitle', text: restoreText(potion?.restore) }));
        row.appendChild(text);
        const drink = el('button', { className: 'small-btn primary', text: t('Uống') }) as HTMLButtonElement;
        drink.addEventListener('click', () => void this.act(drink, () => heroApi.drink(hero.id, { slot: Number(where) })));
        const unload = el('button', { className: 'small-btn', text: t('Cất về kho') }) as HTMLButtonElement;
        unload.disabled = hero.busy;
        unload.addEventListener('click', () => void this.act(unload, () => heroApi.unloadBelt(hero.id, Number(where)), () => { this.openSlot = null; }));
        row.append(drink, unload);
        box.appendChild(row);
        box.appendChild(el('p', { className: 'unit-subtitle', text: t('Trong trận, anh hùng tự uống khi máu dưới một nửa hoặc khi thiếu mana để dùng kỹ năng.') }));
      }
    }
    if (kind === 'skill') this.skillBoard(box, hero, Number(where), data);
    return box;
  }

  /**
   * The skill board for one slot: all skills by group, each with its picture and level; the picked
   * one shows what it does now and at the next level, and how to learn or raise it.
   */
  private skillBoard(box: HTMLElement, hero: Hero, slot: number, data: Data) {
    const overview = data.overview;
    const known = new Map(hero.skills.filter(Boolean).map((entry) => [entry!.code, entry!]));
    const books = new Map(overview.inventory.filter((item) => item.kind === 'SKILL' && item.quantity > 0).map((item) => [item.skill!, item]));
    const all = Object.values(overview.skills);
    const pick = all.find((skill) => skill.code === this.skillPick) ?? (hero.skills[slot] ? overview.skills[hero.skills[slot]!.code] : null);

    const board = el('div', { className: 'skill-board' });
    for (const group of SKILL_GROUP_ORDER) {
      const label = overview.skillGroups[group];
      if (!label) continue;
      const row = el('div', { className: `skill-group group-${group.toLowerCase()}` });
      row.appendChild(el('span', { className: 'skill-group-name', text: label }));
      const icons = el('div', { className: 'skill-group-icons' });
      for (const skill of all.filter((candidate) => candidate.group === group)) {
        const learned = known.get(skill.code);
        const owned = books.get(skill.code)?.quantity ?? 0;
        const cell = el('button', {
          className: `skill-icon${learned ? ' learned' : ''}${!learned && owned === 0 ? ' unowned' : ''}${pick?.code === skill.code ? ' picked' : ''}${hero.level < skill.level ? ' too-low' : ''}`,
          attrs: { title: `${skill.name}${learned ? t(' · cấp {0}', learned.level) : ''}` },
        });
        cell.appendChild(artFrame(skillArt(skill.code), { size: 'small' }));
        if (learned) cell.appendChild(el('span', { className: 'hero-skill-level', text: String(learned.level) }));
        if (owned > 0) cell.appendChild(el('span', { className: 'skill-books', text: `📖${owned}` }));
        cell.addEventListener('click', () => {
          this.skillPick = skill.code;
          this.render();
        });
        icons.appendChild(cell);
      }
      row.appendChild(icons);
      board.appendChild(row);
    }
    box.appendChild(board);
    if (pick) box.appendChild(this.skillDetail(hero, pick, slot, known.get(pick.code) ?? null, books.get(pick.code) ?? null, data));
    else box.appendChild(el('p', { className: 'unit-subtitle', text: t('Chọn một kỹ năng để xem. Sách kỹ năng rơi ở hang boss cấp 10 trở lên; đọc thêm sách của kỹ năng đã biết để lên cấp.') }));
  }

  private skillDetail(hero: Hero, skill: HeroSkill, slot: number, learned: { code: string; level: number } | null, book: HeroKit | null, data: Data) {
    const overview = data.overview;
    const max = overview.skillRules.maxLevel;
    const level = learned?.level ?? 0;
    const card = el('div', { className: `skill-detail group-${skill.group.toLowerCase()}` });
    const head = el('div', { className: 'skill-detail-head' });
    head.appendChild(artFrame(skillArt(skill.code)));
    const title = el('div', { className: 'hero-chooser-text' });
    title.appendChild(el('strong', { text: skill.name }));
    title.appendChild(el('span', { className: 'skill-detail-meta', text: `${overview.skillGroups[skill.group]} · ${skill.passive ? t('Bị động, luôn có hiệu lực') : skill.selfOnly ? t('Chủ động, dùng trên chiến trường') : t('Chủ động')}${learned ? t(' · cấp {0}/{1}', level, max) : ''}` }));
    head.appendChild(title);
    card.appendChild(head);
    card.appendChild(el('p', { className: 'skill-detail-flavour', text: skill.description }));
    const line = (label: string, at: number) => {
      const row = el('div', { className: 'skill-detail-line' });
      row.appendChild(el('span', { text: label }));
      const mp = skillMpAt(overview, skill, at);
      row.appendChild(el('strong', { text: `${skillEffectText(skill, at)}${mp ? ` · ${mp} MP` : ''}` }));
      card.appendChild(row);
    };
    if (learned) line(t('Cấp {0}', level), level);
    if (level < max) {
      line(learned ? t('Cấp {0}', level + 1) : t('Cấp 1'), level + 1);
      const need = skillNeedAt(overview, skill, level + 1);
      card.appendChild(el('p', { className: hero.level < need ? 'hero-chooser-need' : 'unit-subtitle', text: t('Cần anh hùng cấp {0} · sách trong kho: {1}', need, book?.quantity ?? 0) }));
    } else card.appendChild(el('p', { className: 'unit-subtitle', text: t('Đã đạt cấp tối đa.') }));

    const actions = el('div', { className: 'hero-bag-actions' });
    const here = hero.skills[slot];
    if (here && here.code === skill.code) {
      const forget = el('button', { className: 'small-btn', text: t('Quên') }) as HTMLButtonElement;
      forget.disabled = hero.busy;
      let armed = false;
      forget.addEventListener('click', () => {
        if (!armed) {
          armed = true;
          forget.textContent = t('Xác nhận quên (mất cấp đã luyện)');
          return;
        }
        void this.act(forget, () => heroApi.forget(hero.id, slot), () => { this.skillPick = null; });
      });
      actions.appendChild(forget);
    }
    if (level < max) {
      const need = skillNeedAt(overview, skill, level + 1);
      const blocked = !book ? t('Chưa có sách') : hero.level < need ? t('Cần cấp {0}', need) : !learned && here ? t('Ô này đã có kỹ năng') : '';
      const go = el('button', { className: 'small-btn primary', text: blocked || (learned ? t('Nâng lên cấp {0}', level + 1) : t('Học vào ô {0}', slot + 1)) }) as HTMLButtonElement;
      go.disabled = Boolean(blocked) || hero.busy;
      go.addEventListener('click', () => void this.act(go, () => heroApi.learn(hero.id, book!.code, learned ? undefined : slot)));
      actions.appendChild(go);
    }
    card.appendChild(actions);
    return card;
  }

  /** Everything owned for one slot, with what each piece adds and whether this hero can wear it. */
  private equipChoices(box: HTMLElement, hero: Hero, slot: string, data: Data) {
    const worn = hero.equipment[slot];
    if (worn) {
      const row = el('div', { className: 'hero-chooser-row worn' });
      row.appendChild(artFrame(itemArt({ kind: 'EQUIPMENT', code: worn, slot }), { equipment: true, size: 'small', rarity: equipmentRarity(worn) }));
      const text = el('span', { className: 'hero-chooser-text' });
      text.appendChild(el('span', { text: t('Đang mặc: {0}', data.overview.items[worn]?.name ?? worn) }));
      text.appendChild(el('span', { className: 'unit-subtitle', text: equipmentFacts(data.overview.items[worn]) }));
      row.appendChild(text);
      const off = el('button', { className: 'small-btn', text: t('Tháo') }) as HTMLButtonElement;
      off.disabled = hero.busy;
      off.addEventListener('click', () => void this.act(off, () => heroApi.unequip(hero.id, slot)));
      row.appendChild(off);
      box.appendChild(row);
    }
    const items = data.overview.equipment.filter((item) => item.slot === slot);
    if (items.length === 0) box.appendChild(el('p', { className: 'unit-subtitle', text: t('Chưa có trang bị nào cho ô này. Trang bị rơi từ quái quanh thành và hang boss.') }));
    for (const item of items) {
      const row = el('div', { className: 'hero-chooser-row' });
      row.appendChild(artFrame(itemArt({ ...item, kind: 'EQUIPMENT' }), { equipment: true, size: 'small', rarity: item.rarity, badge: `x${item.quantity}` }));
      const text = el('span', { className: 'hero-chooser-text' });
      text.appendChild(el('span', { className: `rarity-${item.rarity.toLowerCase()}`, text: item.name }));
      text.appendChild(el('span', { className: hero.level < item.level ? 'hero-chooser-need' : 'unit-subtitle', text: t('{0} · cần Lv.{1}', equipmentFacts(item), item.level) }));
      row.appendChild(text);
      const wear = el('button', { className: 'small-btn primary', text: worn ? t('Thay') : t('Mặc') }) as HTMLButtonElement;
      wear.disabled = hero.busy || hero.level < item.level;
      wear.addEventListener('click', () => void this.act(wear, () => heroApi.equip(hero.id, item.code), () => { this.openSlot = null; }));
      row.appendChild(wear);
      box.appendChild(row);
    }
  }

  // -- right: stats, store and soldiers --------------------------------------

  private details(hero: Hero, data: Data) {
    const column = el('div', { className: 'hero-details' });
    const tabs = el('div', { className: 'unit-tabs', attrs: { role: 'group', 'aria-label': t('Anh hùng') } });
    for (const [key, label] of [['stats', t('Thông số')], ['bag', t('Kho đồ')], ['troops', t('Binh lính')]] as const) {
      const tab = el('button', { className: `unit-tab${this.tab === key ? ' active' : ''}`, text: label, attrs: { 'aria-pressed': String(this.tab === key), 'data-hero-focus': `tab-${key}` } });
      tab.addEventListener('click', () => {
        this.tab = key;
        if (key !== 'bag') this.target = {};
        this.render();
      });
      tabs.appendChild(tab);
    }
    column.appendChild(tabs);
    column.appendChild(this.tab === 'stats' ? this.overview(hero, data) : this.tab === 'bag' ? this.bag(hero, data) : this.troops(hero, data));
    return column;
  }

  private bag(hero: Hero, data: Data) {
    const box = el('div', { className: 'hero-bag' });
    const chips = el('div', { className: 'hero-bag-filters' });
    for (const [key, label] of [['ALL', t('Tất cả')], ['EQUIPMENT', t('Trang bị')], ['POTION', t('Thuốc')], ['SKILL', t('Sách kỹ năng')]] as const) {
      const chip = el('button', { className: `hero-bag-chip${this.bagFilter === key ? ' active' : ''}`, text: label });
      chip.addEventListener('click', () => {
        this.bagFilter = key;
        this.bagSelected = null;
        this.render();
      });
      chips.appendChild(chip);
    }
    box.appendChild(chips);
    if (this.target.belt != null) box.appendChild(el('p', { className: 'hero-bag-target', text: t('Chọn bình thuốc để nạp vào ô đai {0}', this.target.belt + 1) }));
    if (this.target.skill != null) box.appendChild(el('p', { className: 'hero-bag-target', text: t('Chọn sách để học vào ô kỹ năng {0}', this.target.skill + 1) }));

    const order = { EQUIPMENT: 0, POTION: 1, SKILL: 2 } as const;
    const items = data.overview.inventory
      .filter((item) => item.quantity > 0 && (this.bagFilter === 'ALL' || item.kind === this.bagFilter))
      .sort((a, b) => order[a.kind] - order[b.kind] || (a.slot ?? '').localeCompare(b.slot ?? '') || (a.level ?? 0) - (b.level ?? 0));
    const grid = el('div', { className: 'hero-bag-grid' });
    for (let index = 0; index < Math.max(20, Math.ceil(items.length / 5) * 5); index++) {
      const item = items[index];
      if (!item) {
        grid.appendChild(el('div', { className: 'hero-bag-cell empty' }));
        continue;
      }
      const cell = el('button', { className: `hero-bag-cell${this.bagSelected === item.code ? ' selected' : ''}`, attrs: { title: item.name } });
      const usable = item.level == null || item.level <= hero.level;
      cell.appendChild(artFrame(itemArt(item), { equipment: item.kind === 'EQUIPMENT', size: 'small', rarity: kitRarity(item), badge: String(item.quantity), dim: !usable }));
      cell.addEventListener('click', () => {
        this.bagSelected = this.bagSelected === item.code ? null : item.code;
        this.render();
      });
      grid.appendChild(cell);
    }
    box.appendChild(grid);
    if (items.length === 0) box.appendChild(el('p', { className: 'unit-subtitle', text: t('Kho chưa có gì cho anh hùng. Hang boss rơi trang bị, bình thuốc và sách kỹ năng.') }));

    const chosen = items.find((item) => item.code === this.bagSelected);
    if (chosen) box.appendChild(this.bagDetail(hero, chosen, data));
    return box;
  }

  private bagDetail(hero: Hero, item: HeroKit, data: Data) {
    const card = el('div', { className: 'hero-bag-detail' });
    const head = el('div', { className: 'hero-bag-detail-head' });
    head.appendChild(artFrame(itemArt(item), { equipment: item.kind === 'EQUIPMENT', rarity: kitRarity(item) }));
    const text = el('div', { className: 'hero-chooser-text' });
    text.appendChild(el('strong', { className: item.rarity ? `rarity-${item.rarity.toLowerCase()}` : '', text: item.name }));
    const kindLabel = item.kind === 'EQUIPMENT' ? data.overview.slots[item.slot ?? ''] ?? t('Trang bị') : item.kind === 'POTION' ? t('Bình thuốc') : t('Sách kỹ năng');
    text.appendChild(el('span', { className: 'unit-subtitle', text: t('{0} · có {1}', kindLabel, formatNumber(item.quantity)) }));
    head.appendChild(text);
    card.appendChild(head);
    const facts = item.kind === 'EQUIPMENT' ? [item.specialty, bonusText(item.bonus)].filter(Boolean).join(' · ') : item.kind === 'POTION' ? restoreText(item.restore) : item.description;
    card.appendChild(el('p', { text: facts }));
    if (item.level != null && item.level > 1) card.appendChild(el('p', { className: hero.level < item.level ? 'hero-chooser-need' : 'unit-subtitle', text: t('Cần anh hùng cấp {0}', item.level) }));

    const actions = el('div', { className: 'hero-bag-actions' });
    if (item.kind === 'EQUIPMENT') {
      const wear = el('button', { className: 'small-btn primary', text: hero.equipment[item.slot ?? ''] ? t('Thay vào') : t('Mặc') }) as HTMLButtonElement;
      wear.disabled = hero.busy || hero.level < (item.level ?? 0);
      wear.addEventListener('click', () => void this.act(wear, () => heroApi.equip(hero.id, item.code)));
      actions.appendChild(wear);
    }
    if (item.kind === 'POTION') {
      const drink = el('button', { className: 'small-btn', text: t('Uống ngay') }) as HTMLButtonElement;
      drink.addEventListener('click', () => void this.act(drink, () => heroApi.drink(hero.id, { itemCode: item.code })));
      actions.appendChild(drink);
      const slot = this.target.belt ?? hero.belt.findIndex((cell) => cell?.code === item.code && cell.quantity < data.overview.beltStack);
      const into = slot >= 0 ? slot : hero.belt.findIndex((cell) => !cell);
      const room = into >= 0 ? data.overview.beltStack - (hero.belt[into]?.code === item.code ? hero.belt[into]!.quantity : 0) : 0;
      const amount = el('input', { attrs: { type: 'number', min: '1', max: String(Math.min(room, item.quantity)), value: String(Math.max(1, Math.min(room, item.quantity))) } }) as HTMLInputElement;
      const load = el('button', { className: 'small-btn primary', text: into >= 0 ? t('Nạp vào ô {0}', into + 1) : t('Đai đã đầy') }) as HTMLButtonElement;
      load.disabled = into < 0 || room <= 0 || hero.busy || (hero.belt[into] != null && hero.belt[into]!.code !== item.code);
      load.addEventListener('click', () => void this.act(load, () => heroApi.loadBelt(hero.id, item.code, into, Math.max(1, Math.floor(Number(amount.value) || 1))), () => { this.target = {}; }));
      actions.append(amount, load);
    }
    if (item.kind === 'SKILL') {
      const skill = item.skill ? data.overview.skills[item.skill] : null;
      const learned = hero.skills.find((entry) => entry?.code === item.skill) ?? null;
      const free = this.target.skill ?? hero.skills.findIndex((entry, index) => !entry && index < hero.skillSlotsOpen);
      if (skill) {
        const next = (learned?.level ?? 0) + 1;
        const max = next > data.overview.skillRules.maxLevel;
        const need = skillNeedAt(data.overview, skill, next);
        card.appendChild(el('p', { className: 'unit-subtitle', text: max ? t('Kỹ năng đã đạt cấp tối đa') : t('Cấp {0}: {1}{2}', next, skillEffectText(skill, next), skill.passive ? '' : ` · ${skillMpAt(data.overview, skill, next)} MP`) }));
        const text = max ? t('Đã tối đa') : hero.level < need ? t('Cần anh hùng cấp {0}', need) : learned ? t('Nâng lên cấp {0}', next) : free >= 0 ? t('Học vào ô {0}', free + 1) : t('Hết ô kỹ năng trống');
        const learn = el('button', { className: 'small-btn primary', text }) as HTMLButtonElement;
        learn.disabled = max || hero.level < need || hero.busy || (!learned && free < 0);
        learn.addEventListener('click', () => void this.act(learn, () => heroApi.learn(hero.id, item.code, learned ? undefined : free), () => { this.target = {}; }));
        actions.appendChild(learn);
      }
    }
    card.appendChild(actions);
    return card;
  }

  private overview(hero: Hero, data: Data) {
    const box = el('div', { className: 'hero-overview' });
    const name = el('div', { className: 'hero-rename' });
    const input = el('input', { attrs: { type: 'text', maxlength: '20', value: hero.name, 'aria-label': t('Tên anh hùng') } }) as HTMLInputElement;
    input.disabled = hero.isMain;
    const rename = el('button', { className: 'small-btn', text: t('Đổi tên') }) as HTMLButtonElement;
    rename.disabled = hero.isMain;
    rename.title = hero.isMain ? t('Anh hùng chính mang tên lãnh chúa') : '';
    rename.addEventListener('click', () => void this.act(rename, () => heroApi.rename(hero.id, input.value)));
    name.append(input, rename);
    box.appendChild(name);

    if (hero.isMain) {
      const look = el('label', { className: 'hero-gender' });
      const gender = el('select', { attrs: { 'aria-label': t('Giới tính anh hùng chính') } }) as HTMLSelectElement;
      gender.append(new Option(t('Nữ'), 'FEMALE'), new Option(t('Nam'), 'MALE'));
      gender.value = hero.gender;
      gender.addEventListener('change', () => void this.act(gender, () => heroApi.setGender(hero.id, gender.value as Gender)));
      look.append(el('span', { text: t('Giới tính') }), gender);
      box.appendChild(look);
    }

    const points = el('div', { className: 'hero-points' });
    points.appendChild(el('span', { text: t('Điểm chưa cộng') }));
    points.appendChild(el('strong', { text: String(hero.unspent) }));
    points.appendChild(el('span', { className: 'unit-subtitle', text: t('+{0} mỗi cấp', data.overview.rules.pointsPerLevel[hero.rarity]) }));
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
    stat(t('Máu (HP)'), `${formatNumber(hero.vitals.hp)} / ${formatNumber(hero.vitals.maxHp)}`);
    stat('Mana (MP)', `${formatNumber(hero.vitals.mp)} / ${formatNumber(hero.vitals.maxMp)}`);
    stat(t('Hồi phục'), t('{0} mỗi giờ', percent(hero.regenPerHour)));
    stat(t('Dẫn tối đa'), t('{0} lính', formatNumber(hero.capacity)));
    for (const text of passiveText(hero.passives)) stat(t('Hậu cần'), text);
    stat(t('Công quân'), `+${percent(hero.bonus.attack)}`);
    stat(t('Thủ quân'), `+${percent(hero.bonus.defense)}`);
    stat(t('Máu quân'), `+${percent(hero.bonus.hp)}`);
    stat(t('Lương thực'), `-${percent(hero.foodDiscount)}`);
    stat(t('Trạng thái'), this.status(hero));
    box.appendChild(stats);

    if (!hero.isMain) {
      const dismiss = el('button', { className: 'small-btn hero-dismiss', text: t('Cho nghỉ') }) as HTMLButtonElement;
      dismiss.disabled = hero.busy;
      let armed = false;
      dismiss.addEventListener('click', () => {
        if (!armed) {
          armed = true;
          dismiss.textContent = t('Bấm lần nữa để xác nhận');
          return;
        }
        void this.act(dismiss, () => heroApi.dismiss(hero.id));
      });
      box.appendChild(dismiss);
    }
    return box;
  }

  /**
   * Six soldier slots. Each holds one kind of soldier, at most 999 of them, and together they stay
   * within what the hero can lead.
   */
  private troops(hero: Hero, data: Data) {
    const box = el('div', { className: 'hero-troops' });
    const { troopSlots: slotCount, troopSlotMax: slotMax } = data.overview.rules;
    const known = new Map(data.units.map((unit) => [unit.code, unit]));
    const fromHero = () => hero.troopSlots
      .filter((slot) => slot.quantity > 0 && known.has(slot.code))
      .slice(0, slotCount)
      .map((slot) => ({ code: slot.code as string | null, quantity: Math.min(slot.quantity, slotMax) }));
    const slots = this.drafts.get(hero.id) ?? fromHero();
    while (slots.length < slotCount) slots.push({ code: null, quantity: 0 });
    this.drafts.set(hero.id, slots);

    const total = () => slots.reduce((sum, slot) => sum + (slot.code ? slot.quantity : 0), 0);
    const meter = el('div', { className: 'hero-troop-meter' });
    const meterText = el('span');
    const track = el('div', { className: 'progress-bar-outer' });
    const fill = el('div', { className: 'progress-bar-inner' });
    track.appendChild(fill);
    meter.append(meterText, track);
    const save = el('button', { className: 'small-btn primary', text: t('Lưu biên chế') }) as HTMLButtonElement;
    const updateMeter = () => {
      const used = total();
      meterText.textContent = t('Biên chế {0} / {1} lính', formatNumber(used), formatNumber(hero.capacity));
      fill.style.width = `${Math.min(100, (used / Math.max(1, hero.capacity)) * 100)}%`;
      meter.classList.toggle('over', used > hero.capacity);
      save.disabled = used > hero.capacity;
    };
    box.appendChild(meter);
    box.appendChild(el('p', { className: 'unit-subtitle', text: t('{0} ô, mỗi ô một loại lính, tối đa {1} lính. Lính biên chế vẫn ở trong thành cho tới khi tướng xuất quân.', slotCount, slotMax) }));

    const grid = el('div', { className: 'hero-troop-slots' });
    const owned = (code: string) => data.owned.get(code) ?? 0;
    /** What one slot can take: 999, and no more than the city has left after the other slots of the same kind. */
    const cap = (code: string, self?: { code: string | null }) => Math.min(slotMax, owned(code) - slots.reduce((sum, other) => sum + (other !== self && other.code === code ? other.quantity : 0), 0));
    // The plan was saved when the city had more soldiers: it can't promise more than the city has now.
    const claimed = new Map<string, number>();
    for (const slot of slots) {
      if (!slot.code) continue;
      const left = Math.max(0, Math.min(slotMax, owned(slot.code) - (claimed.get(slot.code) ?? 0)));
      slot.quantity = Math.min(slot.quantity, left);
      if (slot.quantity <= 0) { slot.code = null; slot.quantity = 0; continue; }
      claimed.set(slot.code, (claimed.get(slot.code) ?? 0) + slot.quantity);
    }
    slots.forEach((slot, index) => {
      const cell = el('div', { className: `hero-troop-slot${slot.code ? '' : ' empty'}` });
      const unit = slot.code ? known.get(slot.code) : undefined;
      if (unit) cell.appendChild(artFrame(portraitUrl(unit.art), { size: 'small', portrait: true, rarity: ['white', 'green', 'blue', 'gold', 'purple'][unit.tier - 1] }));
      else cell.appendChild(el('span', { className: 'hero-troop-slot-num', text: String(index + 1) }));

      const choose = el('select', { attrs: { 'aria-label': t('Ô {0}', index + 1) } }) as HTMLSelectElement;
      choose.appendChild(el('option', { text: t('— Trống —'), attrs: { value: '' } }));
      for (const option of data.units.filter((candidate) => owned(candidate.code) > 0 || candidate.code === slot.code).sort((a, b) => b.tier - a.tier)) {
        choose.appendChild(el('option', { text: `${option.name} (${formatNumber(owned(option.code))})`, attrs: { value: option.code } }));
      }
      choose.value = slot.code ?? '';
      choose.addEventListener('change', () => {
        slot.code = choose.value || null;
        slot.quantity = slot.code ? Math.min(slot.quantity || cap(slot.code, slot), cap(slot.code, slot)) : 0;
        this.render();
      });
      const input = el('input', { attrs: { type: 'number', min: '0', max: String(slot.code ? cap(slot.code, slot) : 0), value: String(slot.code ? slot.quantity : 0), 'aria-label': t('Số lính ô {0}', index + 1) } }) as HTMLInputElement;
      input.disabled = !slot.code;
      input.addEventListener('input', () => {
        const limit = slot.code ? cap(slot.code, slot) : 0;
        slot.quantity = Math.min(limit, Math.max(0, Math.floor(Number(input.value) || 0)));
        if (Number(input.value) > limit) input.value = String(slot.quantity);
        updateMeter();
      });
      const max = el('button', { className: 'small-btn', text: 'Max', attrs: { title: t('Đầy ô') } }) as HTMLButtonElement;
      max.disabled = !slot.code;
      max.addEventListener('click', () => {
        if (!slot.code) return;
        const others = total() - slot.quantity;
        slot.quantity = Math.max(0, Math.min(cap(slot.code, slot), hero.capacity - others));
        input.value = String(slot.quantity);
        updateMeter();
      });
      const fields = el('div', { className: 'hero-troop-slot-fields' });
      fields.appendChild(choose);
      const amount = el('div', { className: 'hero-troop-slot-amount' });
      amount.append(input, max);
      fields.appendChild(amount);
      cell.appendChild(fields);
      grid.appendChild(cell);
    });
    box.appendChild(grid);
    if (data.units.every((unit) => owned(unit.code) === 0) && slots.every((slot) => !slot.code)) {
      box.appendChild(el('div', { className: 'empty-state', text: t('Thành chưa có lính. Huấn luyện ở Doanh Trại, Trường Bắn hoặc Chuồng Ngựa.') }));
    }

    const actions = el('div', { className: 'hero-troop-actions' });
    const fillButton = el('button', { className: 'small-btn', text: t('Lấy đủ, lính mạnh trước') }) as HTMLButtonElement;
    fillButton.addEventListener('click', () => {
      let room = hero.capacity;
      const strongest = data.units.filter((unit) => owned(unit.code) > 0).sort((a, b) => b.tier - a.tier).slice(0, slotCount);
      slots.forEach((slot, index) => {
        const unit = strongest[index];
        const amount = unit ? Math.min(slotMax, owned(unit.code), room) : 0;
        room -= amount;
        slot.code = unit && amount > 0 ? unit.code : null;
        slot.quantity = slot.code ? amount : 0;
      });
      this.render();
    });
    const clear = el('button', { className: 'small-btn', text: t('Xóa hết') }) as HTMLButtonElement;
    clear.addEventListener('click', () => {
      for (const slot of slots) { slot.code = null; slot.quantity = 0; }
      this.render();
    });
    save.addEventListener('click', () => {
      const filled = slots.filter((slot): slot is { code: string; quantity: number } => !!slot.code && slot.quantity > 0);
      void this.act(save, () => heroApi.troops(hero.id, filled.map(({ code, quantity }) => ({ code, quantity }))), () => {
        this.drafts.delete(hero.id);
        showToast(t('Đã lưu biên chế của {0}', hero.name), 'success');
      });
    });
    actions.append(fillButton, clear, save);
    box.appendChild(actions);
    updateMeter();
    return box;
  }

  // -- the tavern ----------------------------------------------------------

  /** The Tavern building: only the heroes waiting to be hired. */
  private tavernView(data: Data) {
    const { overview } = data;
    const view = el('div', { className: 'hero-tavern' });
    const head = el('div', { className: 'hero-tavern-head' });
    const title = el('div');
    title.appendChild(el('h4', { className: 'panel-group', text: t('Anh hùng đang chờ · {0}', overview.offers.length) }));
    if (overview.tavern.level > 0) title.appendChild(el('p', { className: 'unit-subtitle', text: t('Quán cấp {0}, chứa {1} anh hùng ({2} đã chiêu mộ). Khách mới sau {3}, hoặc khi nâng cấp quán.', overview.tavern.level, overview.tavern.slots, overview.heroes.length, formatDuration(overview.nextOffersInSeconds)) }));
    head.appendChild(title);
    view.appendChild(head);

    if (overview.tavern.level === 0) {
      view.appendChild(el('div', { className: 'empty-state', text: t('Xây Quán Rượu để mời thêm anh hùng.') }));
      return view;
    }
    if (overview.offers.length === 0) view.appendChild(el('div', { className: 'empty-state', text: t('Quán đang vắng khách.') }));
    const full = overview.heroes.length >= overview.tavern.slots;
    const grid = el('div', { className: 'hero-offers' });
    for (const offer of [...overview.offers].sort((a, b) => RARITY_ORDER.indexOf(b.rarity) - RARITY_ORDER.indexOf(a.rarity))) grid.appendChild(this.offer(offer, full, data));
    view.appendChild(grid);
    return view;
  }

  /** One guest at a glance: the mounted illustration beside their numbers and the price. */
  private offer(offer: HeroOffer, full: boolean, data: Data) {
    const rarity = offer.rarity.toLowerCase();
    const card = el('div', { className: `hero-offer rarity-${rarity}` });
    const portrait = el('div', { className: `hero-offer-portrait rarity-${rarity}` });
    const url = personArt('hero', offer.name, offer.gender);
    if (url) portrait.appendChild(el('img', { attrs: { src: url, alt: offer.name, draggable: 'false', loading: 'lazy' } }));
    card.appendChild(portrait);
    const info = el('div', { className: 'hero-offer-info' });
    info.appendChild(el('h4', { className: `rarity-${rarity}`, text: offer.name }));
    info.appendChild(el('p', { className: 'unit-subtitle', text: t('Phẩm {0} · +{1} điểm mỗi cấp', offer.rarityName, offer.pointsPerLevel) }));
    const attributes = el('div', { className: 'hero-offer-attrs' });
    for (const key of Object.keys(HERO_ATTRIBUTES) as HeroAttribute[]) {
      const cell = el('div');
      cell.appendChild(el('span', { text: HERO_ATTRIBUTES[key] }));
      cell.appendChild(el('strong', { text: String(offer.attributes[key]) }));
      attributes.appendChild(cell);
    }
    info.appendChild(attributes);
    info.appendChild(el('p', { className: 'unit-subtitle', text: t('Dẫn {0} lính', formatNumber(data.overview.rules.baseCapacity + offer.attributes.command * data.overview.rules.capacityPerCommand)) }));
    const hire = el('button', { className: 'small-btn primary', text: full ? t('Hết chỗ') : t('Chiêu mộ · {0} vàng', formatNumber(offer.gold)) }) as HTMLButtonElement;
    hire.disabled = full;
    hire.addEventListener('click', () => void this.act(hire, () => heroApi.recruit(offer.offerKey), () => undefined));
    info.appendChild(hire);
    card.appendChild(info);
    return card;
  }

  private async act(control: HTMLButtonElement | HTMLSelectElement, action: () => Promise<unknown>, done?: () => void) {
    control.disabled = true;
    try {
      await action();
      done?.();
      eventBus.emit('progress:refresh', undefined);
      eventBus.emit('heroes:changed', undefined);
      this.options.onChanged();
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : t('Không thể thực hiện'), 'error');
      control.disabled = false;
    }
    (document.activeElement as HTMLElement | null)?.blur();
    await this.refresh();
  }

  /** Opened from a building: the Tavern gets its own window, nothing else does. */
  focusBuilding(code: string) {
    this.mode = code === 'TAVERN' ? 'tavern' : 'manage';
    if (this.data && this.element.classList.contains('visible')) this.render();
  }

  /** Opens on this hero rather than the first one. */
  select(heroId: string) {
    this.selected = heroId;
  }

  show() {
    void revealPanel(this.element, () => this.refresh());
  }

  hide() {
    this.element.classList.remove('visible');
    this.openSlot = null;
    this.mode = 'manage';
  }
}
