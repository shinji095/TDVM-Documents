import { el, formatDuration, formatNumber } from '../dom';
import { showToast } from './Toast';
import { artFrame, personArt } from '../art';
import { ApiRequestError } from '../../services/api/api-client';
import { eventBus } from '../../app/event-bus';
import { UNIT_LABELS } from '../../types/game.types';
import type { ArmyUnitEntry } from '../../types/api.types';
import type { HeroRules, MarchRules } from '../../services/api/march-api';
import type { Hero } from '../../services/api/hero-api';
import { t, locale } from '../../i18n';

/** What the form needs to know about the city: who can go, and the rules for going. */
export interface MarchContext {
  army: ArmyUnitEntry[];
  heroes: Hero[];
  rules: MarchRules | null;
  heroRules: HeroRules | null;
  /** Kept by the caller so a choice survives the form being redrawn. */
  pickedHeroes: Set<string>;
  sendAmounts: Map<string, number>;
}

export interface MarchTarget {
  distance: number;
  secondsOneWay: number;
  cooldownSeconds: number;
  cooldownLabel: string;
  forLair?: boolean;
  blocked?: string;
  /** Seconds until the army must have arrived, checked against the chosen heroes' speed. */
  deadlineSeconds?: () => number;
  /** Heroes and soldiers come from the army screen's formation; the form shows no pickers. */
  autoFormation?: boolean;
  underway: boolean;
  spent: boolean;
  verb: string;
  send: (units: Record<string, number>, heroIds: string[]) => Promise<unknown>;
}

/**
 * Choose who goes: heroes to lead, soldiers to send. Time and food update as the numbers change,
 * and the order goes to the server through `target.send`, by way of `sendMarch`.
 */
export function marchForm(ctx: MarchContext, target: MarchTarget, onSend: (button: HTMLButtonElement) => void): HTMLElement {
  const { cooldownSeconds, underway, spent } = target;
  const cooling = cooldownSeconds > 0;
  const form = el('div', { className: 'world-march-form' });
  if (ctx.army.length === 0) form.appendChild(el('p', { className: 'unit-subtitle', text: t('Không có lính trong thành để gửi đi.') }));
  const summary = el('p', { className: 'world-march-summary', attrs: { role: 'status', 'aria-live': 'polite' } });
  form.appendChild(el('p', { className: 'unit-subtitle', text: t('Khoảng cách thực: {0} ô', new Intl.NumberFormat(locale(), { maximumFractionDigits: 2 }).format(target.distance)) }));
  const send = el('button', { className: 'small-btn primary world-attack', text: target.verb }) as HTMLButtonElement;

  // Why a hero can't go on this march, if they can't.
  const unavailable = (hero: Hero) => {
    if (hero.busy) return t('đang đi đánh');
    if (hero.woundedSeconds > 0) return t('bị thương {0}', formatDuration(hero.woundedSeconds));
    if (target.forLair && hero.lairRestSeconds > 0) return t('nghỉ {0}', formatDuration(hero.lairRestSeconds));
    return null;
  };
  for (const id of [...ctx.pickedHeroes]) {
    const hero = ctx.heroes.find((candidate) => candidate.id === id);
    if (!hero || unavailable(hero)) ctx.pickedHeroes.delete(id);
  }
  if (target.autoFormation && ctx.pickedHeroes.size === 0) {
    // Default leaders: heroes with troops assigned in the army screen (else the first free hero, below).
    const max = ctx.heroRules?.max_per_march ?? 3;
    for (const hero of ctx.heroes) {
      if (ctx.pickedHeroes.size >= max) break;
      if (!unavailable(hero) && Object.values(hero.troops ?? {}).some((quantity) => quantity > 0)) ctx.pickedHeroes.add(hero.id);
    }
  }
  if (ctx.pickedHeroes.size === 0) {
    const free = ctx.heroes.find((hero) => !unavailable(hero));
    if (free) ctx.pickedHeroes.add(free.id);
  }

  const update = () => {
    const heads = ctx.army.reduce((sum, unit) => sum + (ctx.sendAmounts.get(unit.unitCode) ?? 0), 0);
    const leaders = ctx.heroes.filter((hero) => ctx.pickedHeroes.has(hero.id));
    const capacity = leaders.reduce((sum, hero) => sum + hero.capacity, 0);
    const rules = ctx.heroRules;
    const passiveFood = Math.min(rules?.food_passive_cap ?? Infinity, leaders.reduce((sum, hero) => sum + (hero.passives?.food ?? 0), 0));
    const intelligenceFood = leaders.reduce((sum, hero) => sum + hero.attributes.intelligence * (rules?.food_discount_per_intelligence ?? 0), 0);
    const discount = Math.min(rules?.max_food_discount ?? 0, intelligenceFood + passiveFood);
    const speed = Math.min(rules?.march_speed_cap ?? 0, leaders.reduce((sum, hero) => sum + (hero.passives?.march_speed ?? 0), 0));
    const seconds = ctx.rules ? Math.ceil(Math.max(ctx.rules.min_seconds, target.distance * ctx.rules.seconds_per_tile * (1 - speed))) : target.secondsOneWay;
    const food = ctx.rules ? Math.ceil(heads * target.distance * 2 * ctx.rules.food_per_unit_tile * (1 - discount)) : 0;
    const maxFood = (ctx.rules?.max_food ?? 0) * leaders.length;
    const tooMuch = leaders.length > 0 && food > maxFood;
    const tooMany = heads > capacity;
    summary.textContent = t('{0}/{1} lính · {2} mỗi chiều · {3} lương thực', formatNumber(heads), formatNumber(capacity), formatDuration(seconds), formatNumber(food))
      + (tooMuch ? t(' (tối đa {0})', formatNumber(maxFood)) : '')
      + (leaders.length === 0 ? t(' · cần anh hùng dẫn quân') : tooMany ? t(' · quá sức chỉ huy') : heads === 0 && target.autoFormation ? t(' · chưa gán lính cho tướng, hãy gán trong phần Quân đội') : '');
    const tooLate = target.deadlineSeconds !== undefined && seconds > target.deadlineSeconds();
    if (tooLate) summary.textContent += t(' · không kịp đến trước giờ giao tranh');
    summary.classList.toggle('over', tooMuch || tooMany || leaders.length === 0 || tooLate);
    send.disabled = heads === 0 || leaders.length === 0 || tooMany || tooMuch || cooling || underway || spent || tooLate || Boolean(target.blocked);
  };

  const assigned = (hero: { troops?: Record<string, number> }) => Object.values(hero.troops ?? {}).reduce((sum, quantity) => sum + quantity, 0);
  const picker = el('div', { className: 'hero-picker' });
  for (const hero of ctx.heroes) {
    const reason = unavailable(hero);
    const chip = el('button', {
      className: `hero-pick rarity-${hero.rarity.toLowerCase()}${ctx.pickedHeroes.has(hero.id) ? ' picked' : ''}`,
      text: `${hero.name} Lv.${hero.level}${reason ? ` (${reason})` : assigned(hero) > 0 ? t(' · biên chế {0}/{1}', formatNumber(assigned(hero)), formatNumber(hero.capacity)) : t(' · chỉ huy tối đa {0}', formatNumber(hero.capacity))}`,
    }) as HTMLButtonElement;
    chip.disabled = reason !== null;
    chip.prepend(artFrame(personArt('hero', hero.name, hero.gender, hero.isMain), { size: 'tiny', portrait: true, rarity: hero.rarity }));
    chip.addEventListener('click', () => {
      if (ctx.pickedHeroes.has(hero.id)) ctx.pickedHeroes.delete(hero.id);
      else if (ctx.pickedHeroes.size < (ctx.heroRules?.max_per_march ?? 3)) ctx.pickedHeroes.add(hero.id);
      else return showToast(t('Mỗi đạo quân có tối đa {0} anh hùng', ctx.heroRules?.max_per_march), 'error');
      chip.classList.toggle('picked', ctx.pickedHeroes.has(hero.id));
      if (target.autoFormation) fill();
      update();
    });
    picker.appendChild(chip);
  }
  form.appendChild(picker);

  // Takes the troops assigned to the chosen heroes, as far as the city has them.
  const inputs = new Map<string, HTMLInputElement>();
  const fill = () => {
    const leaders = ctx.heroes.filter((hero) => ctx.pickedHeroes.has(hero.id));
    // Heroes with troops assigned bring those, as far as the city has them.
    const planned = new Map<string, number>();
    for (const hero of leaders) for (const [code, quantity] of Object.entries<number>(hero.troops ?? {})) planned.set(code, (planned.get(code) ?? 0) + quantity);
    // No assigned troops means none go: the army screen decides who marches with each hero.
    for (const unit of ctx.army) {
      const amount = Math.min(unit.quantity, planned.get(unit.unitCode) ?? 0);
      ctx.sendAmounts.set(unit.unitCode, amount);
      const input = inputs.get(unit.unitCode);
      if (input) input.value = String(amount);
    }
  };
  if (ctx.sendAmounts.size === 0 || target.autoFormation) fill();
  if (target.autoFormation) form.appendChild(el('p', { className: 'unit-subtitle', text: t('Chọn tướng dẫn quân; lính đi theo biên chế trong phần Quân đội.') }));

  if (ctx.army.length > 0 && !target.autoFormation) {
    const fillButton = el('button', { className: 'small-btn hero-fill', text: t('Lấy quân theo biên chế') });
    fillButton.addEventListener('click', () => {
      fill();
      update();
    });
    form.appendChild(fillButton);
  }

  for (const unit of target.autoFormation ? [] : ctx.army) {
    if (!ctx.sendAmounts.has(unit.unitCode)) ctx.sendAmounts.set(unit.unitCode, 0);
    const amount = Math.min(ctx.sendAmounts.get(unit.unitCode) ?? 0, unit.quantity);
    ctx.sendAmounts.set(unit.unitCode, amount);
    const row = el('label', { className: 'world-march-row' });
    row.appendChild(el('span', { text: `${UNIT_LABELS[unit.unitCode] ?? unit.name} (${formatNumber(unit.quantity)})` }));
    const input = el('input', { attrs: { type: 'number', min: '0', step: '1', max: String(unit.quantity), value: String(amount), 'aria-label': t('Số lính {0}', UNIT_LABELS[unit.unitCode] ?? unit.name) } }) as HTMLInputElement;
    input.addEventListener('input', () => {
      const value = Math.floor(Number(input.value) || 0);
      ctx.sendAmounts.set(unit.unitCode, Math.max(0, Math.min(unit.quantity, value)));
      update();
    });
    inputs.set(unit.unitCode, input);
    row.appendChild(input);
    form.appendChild(row);
  }
  form.appendChild(summary);
  if (target.blocked) send.textContent = target.blocked;
  else if (spent) send.textContent = t('Hôm nay đã đánh đủ');
  else if (cooling) send.textContent = `${target.cooldownLabel}: ${formatDuration(cooldownSeconds)}`;
  else if (underway) send.textContent = t('Quân đang trên đường');
  send.addEventListener('click', () => onSend(send));
  form.appendChild(send);
  update();
  return form;
}


/** Sends the march the form describes, then clears the choice for the next one. */
export async function sendMarch(ctx: MarchContext, order: MarchTarget['send']): Promise<boolean> {
  const units = Object.fromEntries([...ctx.sendAmounts].filter(([, quantity]) => quantity > 0));
  try {
    await order(units, [...ctx.pickedHeroes]);
    showToast(t('Quân đã lên đường!'), 'success');
    ctx.sendAmounts.clear();
    ctx.pickedHeroes.clear();
    eventBus.emit('progress:refresh', undefined);
    return true;
  } catch (error) {
    showToast(error instanceof ApiRequestError ? error.message : t('Không thể hành quân'), 'error');
    return false;
  }
}
