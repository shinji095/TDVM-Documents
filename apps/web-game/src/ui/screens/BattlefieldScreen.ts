import { ATTACKER, canCast, headCount, isActive, profileOf, stepToward, type BattleEvent, type BattleResult, type Squad } from '@tdvm/battle-engine';
import { BattleSession, type BattleTransport, type Checkpoint } from '../../game/battle/battle-session';
import type { InitiateBattleResponse } from '../../types/api.types';
import { UNIT_LABELS } from '../../types/game.types';
import { el, formatDuration, formatNumber } from '../dom';
import { t } from '../../i18n';

export interface BattlefieldOptions {
  /** Who the army is fighting, for the heading. */
  enemyName: string;
  battle: Checkpoint & { deadlineAt: string };
  transport: BattleTransport;
  onEnd: (result: BattleResult, report: InitiateBattleResponse | null) => void;
}

type Effect = { kind: 'arrow' | 'clash'; fromX: number; fromY: number; toX: number; toY: number; born: number; side: number };
type Floater = { x: number; y: number; text: string; born: number; side: number };
type Ring = { x: number; y: number; radius: number; born: number; side: number };
type SkillButton = { heroId: number; index: number; button: HTMLButtonElement; cooldown: HTMLElement };

const OWN = { fill: '#2f6d8a', edge: '#9fd6ee', text: '#eaf7ff' };
const ENEMY = { fill: '#8a3a2f', edge: '#f0a493', text: '#ffeeea' };
const EFFECT_MS = 450;
const FLOATER_MS = 900;
const RING_MS = 700;
/** Keys for the skills of every hero on the field, in order. R is retreat, so it is skipped. */
const SKILL_KEYS = ['q', 'w', 'e', 't', 'y', 'u', 'i', 'o', 'p'];
const TROOP_LABELS: Record<string, string> = { FOOT: 'Bộ binh', PIKE: 'Giáo binh', ARCHER: 'Cung thủ', CAVALRY: 'Kỵ binh', SIEGE: 'Công thành', MONSTER: 'Quái vật', HERO: 'Anh hùng' };

/**
 * The battle, drawn and commanded. Select squads by clicking or dragging a box, then click ground
 * to move or an enemy to attack; every squad and order is also a button, for keys and touch.
 * The session owns the simulation and the server link; this only draws it and turns input into orders.
 */
export class BattlefieldScreen {
  readonly element = el('div', { className: 'battlefield-overlay', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': t('Chiến trường') } });
  private session: BattleSession;
  private canvas = el('canvas', { className: 'battlefield-canvas', attrs: { 'aria-label': t('Chiến trường: quân ta bên trái, quân địch bên phải'), role: 'img' } });
  private context = this.canvas.getContext('2d')!;
  private stage = el('div', { className: 'battlefield-stage' });
  private timer = el('span', { className: 'battlefield-timer' });
  private status = el('p', { className: 'battlefield-status', attrs: { role: 'status', 'aria-live': 'polite' } });
  private ownBar = el('span', { className: 'battlefield-force-fill own' });
  private enemyBar = el('span', { className: 'battlefield-force-fill enemy' });
  private ownCount = el('span');
  private enemyCount = el('span');
  private ownCards = el('div', { className: 'battlefield-cards', attrs: { role: 'group', 'aria-label': t('Quân của bạn') } });
  private enemyCards = el('div', { className: 'battlefield-cards enemy', attrs: { role: 'group', 'aria-label': t('Quân địch') } });
  private cards = new Map<number, { button: HTMLButtonElement; count: HTMLElement; bar: HTMLElement }>();
  private commandButtons: HTMLButtonElement[] = [];
  private handOverButton!: HTMLButtonElement;
  private handOverArmed = 0;
  private selected = new Set<number>();
  private effects: Effect[] = [];
  private floaters: Floater[] = [];
  private rings: Ring[] = [];
  private skillButtons: SkillButton[] = [];
  private skillBar = el('div', { className: 'battlefield-skills', attrs: { role: 'group', 'aria-label': t('Kỹ năng tướng') } });
  /** A skill picked and waiting for the player to choose where it lands. */
  private aiming: { heroId: number; index: number } | null = null;
  private hover: { x: number; y: number } | null = null;
  private drag: { startX: number; startY: number; x: number; y: number; moved: boolean } | null = null;
  private frame = 0;
  private lastHud = 0;
  private view = { scale: 1, offsetX: 0, offsetY: 0, ratio: 1 };
  private resizeObserver = new ResizeObserver(() => this.fit());
  private onKey = (event: KeyboardEvent) => this.handleKey(event);
  private previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  constructor(private readonly options: BattlefieldOptions) {
    this.session = new BattleSession(options.battle, Date.parse(options.battle.deadlineAt), options.transport, {
      onEvents: (events, state) => this.absorb(events, state.squads),
      onEnd: (result, report) => this.finish(result, report),
      onConnection: (ok) => { this.status.textContent = ok ? '' : t('Mất kết nối, đang thử lại…'); },
    });
    this.build();
    this.resizeObserver.observe(this.stage);
    document.addEventListener('keydown', this.onKey, true);
    this.frame = requestAnimationFrame((now) => this.loop(now));
    queueMicrotask(() => this.cards.get(this.own()[0]?.id ?? -1)?.button.focus());
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    document.removeEventListener('keydown', this.onKey, true);
    this.element.remove();
    if (this.previousFocus?.isConnected) this.previousFocus.focus();
  }

  // ---- layout -----------------------------------------------------------------------------

  private build() {
    const top = el('header', { className: 'battlefield-top' });
    const force = (label: string, count: HTMLElement, fill: HTMLElement, side: string) => {
      const box = el('div', { className: `battlefield-force ${side}` });
      const head = el('div', { className: 'battlefield-force-head' });
      head.append(el('strong', { text: label }), count);
      const track = el('span', { className: 'battlefield-force-track' });
      track.appendChild(fill);
      box.append(head, track);
      return box;
    };
    const middle = el('div', { className: 'battlefield-clock' });
    middle.append(el('span', { className: 'battlefield-clock-label', text: t('Còn lại') }), this.timer);
    top.append(force(t('Quân ta'), this.ownCount, this.ownBar, 'own'), middle, force(this.options.enemyName, this.enemyCount, this.enemyBar, 'enemy'));

    this.stage.appendChild(this.canvas);
    this.canvas.addEventListener('pointerdown', (event) => this.pointerDown(event));
    this.canvas.addEventListener('pointermove', (event) => this.pointerMove(event));
    this.canvas.addEventListener('pointerup', (event) => this.pointerUp(event));
    this.canvas.addEventListener('pointercancel', () => { this.drag = null; });
    this.canvas.addEventListener('contextmenu', (event) => event.preventDefault());

    for (const squad of this.session.state.squads) this.addCard(squad);

    const commands = el('div', { className: 'battlefield-commands', attrs: { role: 'group', 'aria-label': t('Mệnh lệnh') } });
    const command = (label: string, key: string, act: () => void, needsSelection = true) => {
      const button = el('button', { className: 'small-btn battlefield-command', attrs: { type: 'button', title: t('Phím {0}', key) } });
      button.append(el('span', { text: label }), el('kbd', { text: key }));
      button.addEventListener('click', act);
      if (needsSelection) this.commandButtons.push(button);
      commands.appendChild(button);
      return button;
    };
    command(t('Chọn tất cả'), 'A', () => this.selectAll(), false);
    command(t('Giữ vị trí'), 'H', () => this.orderSelected('HOLD'));
    command(t('Dừng'), 'S', () => this.orderSelected('STOP'));
    command(t('Rút lui'), 'R', () => this.orderSelected('RETREAT'));
    this.handOverButton = command(t('Giao cho máy'), 'G', () => this.handOver(), false);
    this.handOverButton.classList.add('battlefield-handover');

    this.buildSkills();
    const bottom = el('footer', { className: 'battlefield-bottom' });
    bottom.append(this.ownCards, this.skillBar, commands);
    const hint = el('p', { className: 'battlefield-hint', text: t('Chọn quân rồi bấm vào đất để di chuyển, bấm vào địch để tấn công. Kéo để chọn nhiều đạo.') });
    this.element.append(top, this.enemyCards, this.stage, this.status, hint, bottom);
    this.refreshHud();
  }

  /** One button per skill of every hero of ours, with its mana and how long until it can be cast again. */
  private buildSkills() {
    for (const hero of this.own().filter((squad) => squad.heroId && squad.skills?.length)) {
      hero.skills!.forEach((skill, index) => {
        const key = SKILL_KEYS[this.skillButtons.length];
        const button = el('button', {
          className: 'small-btn battlefield-skill',
          attrs: { type: 'button', title: [skill.name ?? skill.code, this.describeSkill(skill), key ? t('Phím {0}', key.toUpperCase()) : ''].filter(Boolean).join(' · ') },
        }) as HTMLButtonElement;
        const cooldown = el('span', { className: 'battlefield-skill-cooldown' });
        button.append(el('span', { className: 'battlefield-skill-name', text: skill.name ?? skill.code }), el('span', { className: 'battlefield-skill-mp', text: `${skill.mp} MP` }), cooldown);
        if (key) button.appendChild(el('kbd', { text: key.toUpperCase() }));
        button.addEventListener('click', () => this.pickSkill(hero.id, index));
        this.skillBar.appendChild(button);
        this.skillButtons.push({ heroId: hero.id, index, button, cooldown });
      });
    }
    if (this.skillButtons.length === 0) this.skillBar.hidden = true;
  }

  private describeSkill(skill: NonNullable<Squad['skills']>[number]) {
    const parts: string[] = [];
    if (skill.attackPermille) parts.push(t('công {0}%', (skill.attackPermille > 0 ? '+' : '') + skill.attackPermille / 10));
    if (skill.defensePermille) parts.push(t('thủ {0}%', (skill.defensePermille > 0 ? '+' : '') + skill.defensePermille / 10));
    if (skill.healPermille) parts.push(t('hồi {0}% quân', skill.healPermille / 10));
    if (skill.troop) parts.push(t('chỉ {0}', t(TROOP_LABELS[skill.troop] ?? skill.troop)));
    return parts.join(', ');
  }

  /**
   * Picks a skill to aim. Picking the same one again casts it where the hero stands, so it can be
   * used from the keyboard alone.
   */
  private pickSkill(heroId: number, index: number) {
    const hero = this.session.state.squads[heroId];
    const skill = hero?.skills?.[index];
    if (!hero || !skill) return;
    if (!isActive(hero)) return this.say(t('{0} đã ngã', this.nameOf(hero)));
    if (skill.cooldown > 0) return this.say(t('{0} còn {1} giây nữa', skill.name ?? skill.code, Math.ceil(skill.cooldown / this.session.state.rules.ticksPerSecond)));
    if ((hero.mp ?? 0) < skill.mp) return this.say(t('Không đủ mana cho {0}', skill.name ?? skill.code));
    if (this.aiming?.heroId === heroId && this.aiming.index === index) return this.cast(hero.x, hero.y);
    this.aiming = { heroId, index };
    this.say(t('Bấm vào chiến trường để thi triển {0}. Bấm lại để dùng ngay chỗ tướng đứng, Esc để thôi.', skill.name ?? skill.code));
    this.refreshHud();
  }

  private cast(x: number, y: number) {
    const aiming = this.aiming;
    this.aiming = null;
    if (!aiming) return;
    const hero = this.session.state.squads[aiming.heroId];
    if (!canCast(hero, aiming.index)) return this.refreshHud();
    this.session.order({ type: 'CAST', squadIds: [hero.id], skill: aiming.index, x: Math.round(x), y: Math.round(y) });
    this.refreshHud();
  }

  /** Where an aimed skill would land: the pointer, or as far toward it as the hero can reach. */
  private landing(): { x: number; y: number; radius: number } | null {
    if (!this.aiming || !this.hover) return null;
    const hero = this.session.state.squads[this.aiming.heroId];
    const skill = hero?.skills?.[this.aiming.index];
    if (!hero || !skill) return null;
    const point = stepToward(hero.x, hero.y, Math.round(this.hover.x), Math.round(this.hover.y), this.session.state.rules.castRange);
    return { ...point, radius: skill.radius };
  }

  private addCard(squad: Squad) {
    const mine = squad.side === ATTACKER;
    const button = el('button', { className: `battlefield-card ${mine ? 'own' : 'enemy'}`, attrs: { type: 'button', 'aria-pressed': 'false' } }) as HTMLButtonElement;
    const count = el('span', { className: 'battlefield-card-count' });
    const bar = el('span', { className: 'battlefield-card-bar' });
    const track = el('span', { className: 'battlefield-card-track' });
    track.appendChild(bar);
    const head = el('span', { className: 'battlefield-card-head' });
    if (mine) head.appendChild(el('kbd', { text: String(this.own().indexOf(squad) + 1) }));
    head.appendChild(el('span', { className: 'battlefield-card-name', text: this.nameOf(squad) }));
    button.append(head, el('span', { className: 'battlefield-card-type', text: t(TROOP_LABELS[squad.troopType] ?? squad.troopType) }), count, track);
    button.addEventListener('click', (event) => {
      if (mine) this.select([squad.id], event.shiftKey || event.ctrlKey || event.metaKey);
      else this.attack(squad.id);
    });
    (mine ? this.ownCards : this.enemyCards).appendChild(button);
    this.cards.set(squad.id, { button, count, bar });
  }

  private nameOf(squad: Squad) {
    return UNIT_LABELS[squad.code] ?? squad.name ?? squad.code;
  }

  private own() {
    return this.session.state.squads.filter((squad) => squad.side === ATTACKER);
  }

  // ---- orders -----------------------------------------------------------------------------

  private select(ids: number[], add = false) {
    if (!add) this.selected.clear();
    for (const id of ids) {
      const squad = this.session.state.squads[id];
      if (!squad || squad.side !== ATTACKER || !isActive(squad)) continue;
      if (add && this.selected.has(id) && ids.length === 1) this.selected.delete(id);
      else this.selected.add(id);
    }
    this.refreshHud();
  }

  private selectAll() {
    this.select(this.own().filter(isActive).map((squad) => squad.id));
  }

  private live(): number[] {
    return [...this.selected].filter((id) => isActive(this.session.state.squads[id]));
  }

  private orderSelected(type: 'HOLD' | 'STOP' | 'RETREAT') {
    const squadIds = this.live();
    if (squadIds.length === 0) return this.say(t('Hãy chọn quân trước'));
    this.session.order({ type, squadIds });
    this.say(type === 'HOLD' ? t('Giữ vị trí') : type === 'STOP' ? t('Dừng lại') : t('Rút lui khỏi chiến trường'));
  }

  private attack(targetId: number) {
    const squadIds = this.live();
    if (squadIds.length === 0) return this.say(t('Hãy chọn quân trước'));
    const target = this.session.state.squads[targetId];
    if (!target || !isActive(target)) return;
    this.session.order({ type: 'ATTACK', squadIds, targetId });
    this.say(t('Tấn công {0}', this.nameOf(target)));
  }

  /** Squads sent together keep the shape they stand in, so they don't arrive in one heap. */
  private move(x: number, y: number) {
    const squads = this.live().map((id) => this.session.state.squads[id]);
    if (squads.length === 0) return;
    const centreX = squads.reduce((sum, squad) => sum + squad.x, 0) / squads.length;
    const centreY = squads.reduce((sum, squad) => sum + squad.y, 0) / squads.length;
    for (const squad of squads) {
      this.session.order({ type: 'MOVE', squadIds: [squad.id], x: Math.round(x + squad.x - centreX), y: Math.round(y + squad.y - centreY) });
    }
    this.say(t('Di chuyển'));
  }

  private handOver() {
    // A second press within a few seconds: giving up command can't be undone.
    if (performance.now() - this.handOverArmed > 4000) {
      this.handOverArmed = performance.now();
      this.say(t('Bấm lần nữa để giao phần còn lại cho máy'));
      this.handOverButton.classList.add('armed');
      window.setTimeout(() => this.handOverButton.classList.remove('armed'), 4000);
      return;
    }
    this.handOverButton.disabled = true;
    this.aiming = null;
    for (const button of this.commandButtons) button.disabled = true;
    this.say(t('Máy đang đánh nốt trận…'));
    this.session.handOver();
  }

  private say(text: string) {
    this.status.textContent = text;
  }

  private handleKey(event: KeyboardEvent) {
    if (!this.element.isConnected || event.altKey || event.ctrlKey || event.metaKey) return;
    const key = event.key.toLowerCase();
    const digit = Number(event.key);
    if (Number.isInteger(digit) && digit >= 1) {
      const squad = this.own()[digit - 1];
      if (squad) this.select([squad.id], event.shiftKey);
    } else if (key === 'a') this.selectAll();
    else if (key === 'h') this.orderSelected('HOLD');
    else if (key === 's') this.orderSelected('STOP');
    else if (key === 'r') this.orderSelected('RETREAT');
    else if (key === 'g') this.handOver();
    else if (SKILL_KEYS.includes(key) && this.skillButtons[SKILL_KEYS.indexOf(key)]) {
      const { heroId, index } = this.skillButtons[SKILL_KEYS.indexOf(key)];
      this.pickSkill(heroId, index);
    } else if (key === 'escape') {
      if (this.aiming) {
        this.aiming = null;
        this.say('');
        this.refreshHud();
      } else this.select([]);
    } else return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  // ---- pointer ----------------------------------------------------------------------------

  private toField(event: PointerEvent) {
    const box = this.canvas.getBoundingClientRect();
    const px = (event.clientX - box.left) * this.view.ratio;
    const py = (event.clientY - box.top) * this.view.ratio;
    return { px, py, x: (px - this.view.offsetX) / this.view.scale, y: (py - this.view.offsetY) / this.view.scale };
  }

  private radius(squad: Squad) {
    // Smaller on a small field, so neighbours in a line don't cover each other.
    const fit = Math.min(1.2, Math.max(0.55, this.view.scale / this.view.ratio / 0.42));
    return Math.min(44, 14 + Math.sqrt(headCount(squad)) * 1.4) * fit * this.view.ratio;
  }

  private squadAt(px: number, py: number): Squad | null {
    let best: Squad | null = null;
    let bestDistance = Infinity;
    for (const squad of this.session.state.squads) {
      if (!isActive(squad)) continue;
      const distance = Math.hypot(squad.x * this.view.scale + this.view.offsetX - px, squad.y * this.view.scale + this.view.offsetY - py);
      if (distance <= this.radius(squad) + 8 * this.view.ratio && distance < bestDistance) {
        best = squad;
        bestDistance = distance;
      }
    }
    return best;
  }

  private pointerDown(event: PointerEvent) {
    const point = this.toField(event);
    this.canvas.setPointerCapture(event.pointerId);
    this.drag = { startX: point.px, startY: point.py, x: point.px, y: point.py, moved: false };
  }

  private pointerMove(event: PointerEvent) {
    const point = this.toField(event);
    this.hover = { x: point.x, y: point.y };
    if (!this.drag) return;
    this.drag.x = point.px;
    this.drag.y = point.py;
    if (Math.hypot(point.px - this.drag.startX, point.py - this.drag.startY) > 8 * this.view.ratio) this.drag.moved = true;
  }

  private pointerUp(event: PointerEvent) {
    const drag = this.drag;
    this.drag = null;
    if (!drag) return;
    const point = this.toField(event);
    if (this.aiming) {
      // While aiming, a click anywhere places the skill; a right click lets go of it.
      if (event.button === 0) {
        this.hover = { x: point.x, y: point.y };
        const landing = this.landing();
        if (landing) this.cast(landing.x, landing.y);
      } else {
        this.aiming = null;
        this.refreshHud();
      }
      return;
    }
    if (drag.moved && event.button === 0) {
      const [left, right] = [Math.min(drag.startX, point.px), Math.max(drag.startX, point.px)];
      const [top, bottom] = [Math.min(drag.startY, point.py), Math.max(drag.startY, point.py)];
      const inside = this.own().filter((squad) => {
        const x = squad.x * this.view.scale + this.view.offsetX;
        const y = squad.y * this.view.scale + this.view.offsetY;
        return isActive(squad) && x >= left && x <= right && y >= top && y <= bottom;
      });
      this.select(inside.map((squad) => squad.id), event.shiftKey);
      return;
    }
    const hit = this.squadAt(point.px, point.py);
    if (hit?.side === ATTACKER) {
      if (event.button === 0) this.select([hit.id], event.shiftKey);
    } else if (hit) this.attack(hit.id);
    else if (this.selected.size) this.move(point.x, point.y);
  }

  // ---- drawing ----------------------------------------------------------------------------

  private fit() {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.floor(this.stage.clientWidth * ratio));
    const height = Math.max(1, Math.floor(this.stage.clientHeight * ratio));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    const { rules } = this.session.state;
    const scale = Math.min(width / rules.width, height / rules.height);
    this.view = { scale, ratio, offsetX: (width - rules.width * scale) / 2, offsetY: (height - rules.height * scale) / 2 };
  }

  private absorb(events: BattleEvent[], squads: Squad[]) {
    const now = performance.now();
    for (const event of events) {
      if (event.type === 'STRIKE') {
        const from = squads[event.from];
        const to = squads[event.to];
        const ranged = profileOf(this.session.state.rules, from.troopType).range > this.session.state.rules.closeQuartersRange * 2;
        this.effects.push({ kind: ranged ? 'arrow' : 'clash', fromX: from.x, fromY: from.y, toX: to.x, toY: to.y, born: now, side: from.side });
        if (event.killed > 0) this.floaters.push({ x: to.x, y: to.y, text: `-${event.killed}`, born: now, side: to.side });
      } else if (event.type === 'DESTROYED') {
        const squad = squads[event.squadId];
        this.selected.delete(squad.id);
        this.say(squad.side === ATTACKER ? t('{0} của ta đã bị tiêu diệt', this.nameOf(squad)) : t('Đã tiêu diệt {0}', this.nameOf(squad)));
      } else if (event.type === 'CAST') {
        const hero = squads[event.heroSquadId];
        const skill = hero.skills?.find((entry) => entry.code === event.skill);
        this.rings.push({ x: event.x, y: event.y, radius: event.radius, born: now, side: hero.side });
        this.floaters.push({ x: event.x, y: event.y, text: skill?.name ?? event.skill, born: now, side: hero.side === ATTACKER ? 1 : 0 });
        const name = skill?.name ?? event.skill;
        this.say(hero.side === ATTACKER ? t('{0} thi triển {1}: {2} đạo quân được tiếp sức', this.nameOf(hero), name, event.affected.length) : t('Tướng địch thi triển {0}', name));
      } else if (event.type === 'ESCAPED') {
        this.selected.delete(event.squadId);
        if (squads[event.squadId].side === ATTACKER) this.say(t('{0} đã rút khỏi chiến trường', this.nameOf(squads[event.squadId])));
      }
    }
  }

  private loop(now: number) {
    const alpha = this.session.update(now);
    this.draw(now, alpha);
    if (now - this.lastHud > 200) {
      this.lastHud = now;
      this.refreshHud();
    }
    if (!this.session.over) this.frame = requestAnimationFrame((next) => this.loop(next));
  }

  private screenOf(squad: Squad, alpha: number) {
    const before = this.session.previous.get(squad.id) ?? squad;
    const x = before.x + (squad.x - before.x) * alpha;
    const y = before.y + (squad.y - before.y) * alpha;
    return { x: x * this.view.scale + this.view.offsetX, y: y * this.view.scale + this.view.offsetY };
  }

  private draw(now: number, alpha: number) {
    const c = this.context;
    const { scale, offsetX, offsetY, ratio } = this.view;
    const { rules, squads } = this.session.state;
    c.fillStyle = '#0b1515';
    c.fillRect(0, 0, this.canvas.width, this.canvas.height);
    const ground = c.createLinearGradient(offsetX, 0, offsetX + rules.width * scale, 0);
    ground.addColorStop(0, '#24402e');
    ground.addColorStop(0.5, '#2f4a2c');
    ground.addColorStop(1, '#40382a');
    c.fillStyle = ground;
    c.fillRect(offsetX, offsetY, rules.width * scale, rules.height * scale);
    c.strokeStyle = '#ffffff0f';
    c.lineWidth = ratio;
    c.beginPath();
    for (let x = 200; x < rules.width; x += 200) { c.moveTo(offsetX + x * scale, offsetY); c.lineTo(offsetX + x * scale, offsetY + rules.height * scale); }
    for (let y = 200; y < rules.height; y += 200) { c.moveTo(offsetX, offsetY + y * scale); c.lineTo(offsetX + rules.width * scale, offsetY + y * scale); }
    c.stroke();
    c.strokeStyle = '#826536';
    c.lineWidth = 2 * ratio;
    c.strokeRect(offsetX, offsetY, rules.width * scale, rules.height * scale);

    // Where the selected squads are headed.
    c.setLineDash([6 * ratio, 6 * ratio]);
    c.lineWidth = 1.5 * ratio;
    for (const id of this.selected) {
      const squad = squads[id];
      if (!squad || !isActive(squad)) continue;
      const from = this.screenOf(squad, alpha);
      let to: { x: number; y: number } | null = null;
      if (squad.order.type === 'MOVE') to = { x: squad.order.x * scale + offsetX, y: squad.order.y * scale + offsetY };
      else if (squad.order.type === 'ATTACK' && isActive(squads[squad.order.targetId])) to = this.screenOf(squads[squad.order.targetId], alpha);
      else if (squad.order.type === 'RETREAT') to = { x: offsetX, y: from.y };
      if (!to) continue;
      c.strokeStyle = squad.order.type === 'ATTACK' ? '#f0a493' : '#f4d68c';
      c.beginPath();
      c.moveTo(from.x, from.y);
      c.lineTo(to.x, to.y);
      c.stroke();
    }
    c.setLineDash([]);

    // Where an aimed skill would land, and how far its hero can reach.
    const landing = this.landing();
    if (this.aiming) {
      const hero = squads[this.aiming.heroId];
      const from = this.screenOf(hero, alpha);
      c.strokeStyle = '#f4d68c55';
      c.setLineDash([4 * ratio, 6 * ratio]);
      c.lineWidth = ratio;
      c.beginPath();
      c.arc(from.x, from.y, rules.castRange * scale, 0, Math.PI * 2);
      c.stroke();
      c.setLineDash([]);
    }
    if (landing) {
      c.fillStyle = '#f4d68c22';
      c.strokeStyle = '#f4d68c';
      c.lineWidth = 2 * ratio;
      c.beginPath();
      c.arc(landing.x * scale + offsetX, landing.y * scale + offsetY, landing.radius * scale, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }

    for (const squad of squads) if (isActive(squad)) this.drawSquad(squad, alpha);

    this.rings = this.rings.filter((ring) => now - ring.born < RING_MS);
    for (const ring of this.rings) {
      const life = (now - ring.born) / RING_MS;
      c.globalAlpha = 1 - life;
      c.strokeStyle = ring.side === ATTACKER ? '#f4d68c' : '#f0a493';
      c.lineWidth = (4 - 3 * life) * ratio;
      c.beginPath();
      c.arc(ring.x * scale + offsetX, ring.y * scale + offsetY, ring.radius * scale * (0.3 + 0.7 * life), 0, Math.PI * 2);
      c.stroke();
    }
    c.globalAlpha = 1;

    this.effects = this.effects.filter((effect) => now - effect.born < EFFECT_MS);
    for (const effect of this.effects) {
      const life = (now - effect.born) / EFFECT_MS;
      const palette = effect.side === ATTACKER ? OWN : ENEMY;
      const fromX = effect.fromX * scale + offsetX, fromY = effect.fromY * scale + offsetY;
      const toX = effect.toX * scale + offsetX, toY = effect.toY * scale + offsetY;
      c.globalAlpha = 1 - life;
      c.strokeStyle = palette.edge;
      if (effect.kind === 'arrow') {
        // A short streak flying from shooter to target.
        const head = Math.min(1, life * 1.6), tail = Math.max(0, head - 0.25);
        c.lineWidth = 2 * ratio;
        c.beginPath();
        c.moveTo(fromX + (toX - fromX) * tail, fromY + (toY - fromY) * tail);
        c.lineTo(fromX + (toX - fromX) * head, fromY + (toY - fromY) * head);
        c.stroke();
      } else {
        c.lineWidth = 3 * ratio;
        const midX = (fromX + toX) / 2, midY = (fromY + toY) / 2, size = (6 + 10 * life) * ratio;
        c.beginPath();
        c.moveTo(midX - size, midY - size); c.lineTo(midX + size, midY + size);
        c.moveTo(midX + size, midY - size); c.lineTo(midX - size, midY + size);
        c.stroke();
      }
    }
    c.globalAlpha = 1;

    this.floaters = this.floaters.filter((floater) => now - floater.born < FLOATER_MS);
    c.font = `700 ${13 * ratio}px 'Be Vietnam Pro', system-ui, sans-serif`;
    c.textAlign = 'center';
    for (const floater of this.floaters) {
      const life = (now - floater.born) / FLOATER_MS;
      c.globalAlpha = 1 - life;
      c.fillStyle = floater.side === ATTACKER ? '#f09380' : '#f4d68c';
      c.fillText(floater.text, floater.x * scale + offsetX, floater.y * scale + offsetY - (30 + 26 * life) * ratio);
    }
    c.globalAlpha = 1;

    if (this.drag?.moved) {
      c.strokeStyle = '#f4d68c';
      c.fillStyle = '#f4d68c22';
      c.lineWidth = ratio;
      const width = this.drag.x - this.drag.startX, height = this.drag.y - this.drag.startY;
      c.fillRect(this.drag.startX, this.drag.startY, width, height);
      c.strokeRect(this.drag.startX, this.drag.startY, width, height);
    }
  }

  private drawSquad(squad: Squad, alpha: number) {
    const c = this.context;
    const { ratio } = this.view;
    const { x, y } = this.screenOf(squad, alpha);
    const radius = this.radius(squad);
    const palette = squad.side === ATTACKER ? OWN : ENEMY;
    if (this.selected.has(squad.id)) {
      c.strokeStyle = '#f4d68c';
      c.lineWidth = 3 * ratio;
      c.beginPath();
      c.arc(x, y, radius + 5 * ratio, 0, Math.PI * 2);
      c.stroke();
    }
    if (squad.buffs?.length) {
      // A skill in force: a soft glow the squad carries until it wears off.
      c.strokeStyle = squad.side === ATTACKER ? '#f4d68caa' : '#f0a493aa';
      c.lineWidth = 2 * ratio;
      c.setLineDash([3 * ratio, 3 * ratio]);
      c.beginPath();
      c.arc(x, y, radius + 9 * ratio, 0, Math.PI * 2);
      c.stroke();
      c.setLineDash([]);
    }
    c.fillStyle = palette.fill;
    c.strokeStyle = palette.edge;
    c.lineWidth = 2 * ratio;
    c.beginPath();
    c.arc(x, y, radius, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    this.drawGlyph(squad.troopType, x, y, radius * 0.55, palette.text);

    // Strength left, then the head count: the two things a commander reads at a glance.
    const share = squad.hpPool / (squad.initialQuantity * squad.unitHp);
    const barWidth = radius * 2, barY = y + radius + 5 * ratio;
    c.fillStyle = '#00000099';
    c.fillRect(x - radius, barY, barWidth, 4 * ratio);
    c.fillStyle = share > 0.5 ? '#9acb8a' : share > 0.25 ? '#f4d68c' : '#f09380';
    c.fillRect(x - radius, barY, barWidth * share, 4 * ratio);
    if (squad.heroId && squad.maxMp) {
      c.fillStyle = '#00000099';
      c.fillRect(x - radius, barY + 5 * ratio, barWidth, 3 * ratio);
      c.fillStyle = '#7fb2ff';
      c.fillRect(x - radius, barY + 5 * ratio, barWidth * Math.min(1, (squad.mp ?? 0) / squad.maxMp), 3 * ratio);
    }
    c.font = `600 ${11 * ratio}px 'Be Vietnam Pro', system-ui, sans-serif`;
    c.textAlign = 'center';
    c.lineWidth = 3 * ratio;
    c.strokeStyle = '#000000b0';
    const label = squad.heroId ? this.nameOf(squad) : formatNumber(headCount(squad));
    c.strokeText(label, x, barY + 16 * ratio);
    c.fillStyle = '#f0dbad';
    c.fillText(label, x, barY + 16 * ratio);
  }

  /** One plain mark per troop type, so squads read apart without relying on colour. */
  private drawGlyph(troopType: string, x: number, y: number, size: number, colour: string) {
    const c = this.context;
    c.strokeStyle = colour;
    c.fillStyle = colour;
    c.lineWidth = Math.max(2, size * 0.18);
    c.lineCap = 'round';
    c.beginPath();
    if (troopType === 'FOOT') {
      c.moveTo(x, y - size); c.lineTo(x, y + size * 0.7);
      c.moveTo(x - size * 0.5, y + size * 0.3); c.lineTo(x + size * 0.5, y + size * 0.3);
    } else if (troopType === 'PIKE') {
      c.moveTo(x - size * 0.7, y + size); c.lineTo(x + size * 0.7, y - size);
      c.moveTo(x + size * 0.7, y - size); c.lineTo(x + size * 0.2, y - size * 0.8);
      c.moveTo(x + size * 0.7, y - size); c.lineTo(x + size * 0.55, y - size * 0.45);
    } else if (troopType === 'ARCHER') {
      c.arc(x - size * 0.3, y, size, -Math.PI / 2.4, Math.PI / 2.4);
      c.moveTo(x - size * 0.9, y); c.lineTo(x + size * 0.9, y);
    } else if (troopType === 'CAVALRY') {
      c.arc(x, y + size * 0.1, size * 0.8, Math.PI, 0);
      c.moveTo(x - size * 0.8, y + size * 0.1); c.lineTo(x - size * 0.8, y + size * 0.9);
      c.moveTo(x + size * 0.8, y + size * 0.1); c.lineTo(x + size * 0.8, y + size * 0.9);
    } else if (troopType === 'SIEGE') {
      c.rect(x - size * 0.8, y - size * 0.1, size * 1.6, size * 0.7);
      c.moveTo(x - size * 0.5, y - size * 0.1); c.lineTo(x + size * 0.7, y - size);
    } else if (troopType === 'HERO') {
      for (let i = 0; i < 5; i++) {
        const angle = -Math.PI / 2 + (i * 4 * Math.PI) / 5;
        c[i === 0 ? 'moveTo' : 'lineTo'](x + Math.cos(angle) * size, y + Math.sin(angle) * size);
      }
      c.closePath();
    } else {
      c.moveTo(x, y - size); c.lineTo(x + size * 0.8, y); c.lineTo(x, y + size); c.lineTo(x - size * 0.8, y); c.closePath();
    }
    c.stroke();
    c.lineCap = 'butt';
  }

  private refreshHud() {
    const { squads } = this.session.state;
    this.timer.textContent = formatDuration(this.session.secondsLeft);
    this.timer.classList.toggle('low', this.session.secondsLeft <= 30);
    for (const [side, count, bar] of [[0, this.ownCount, this.ownBar], [1, this.enemyCount, this.enemyBar]] as const) {
      // Soldiers only: a hero's bodyguard isn't part of the army's head count.
      const mine = squads.filter((squad) => squad.side === side && !squad.heroId);
      const left = mine.reduce((sum, squad) => sum + (squad.escaped ? 0 : headCount(squad)), 0);
      const initial = mine.reduce((sum, squad) => sum + squad.initialQuantity, 0);
      count.textContent = `${formatNumber(left)} / ${formatNumber(initial)}`;
      bar.style.width = `${initial ? (left / initial) * 100 : 0}%`;
    }
    for (const squad of squads) {
      const card = this.cards.get(squad.id)!;
      const gone = !isActive(squad);
      card.count.textContent = squad.escaped ? t('Đã rút') : gone ? (squad.heroId ? t('Đã ngã') : t('Đã mất'))
        : squad.heroId ? `${Math.ceil((squad.hpPool / (squad.initialQuantity * squad.unitHp)) * 100)}% · ${squad.mp ?? 0} MP` : formatNumber(headCount(squad));
      card.bar.style.width = `${gone ? 0 : (squad.hpPool / (squad.initialQuantity * squad.unitHp)) * 100}%`;
      card.button.disabled = gone;
      card.button.classList.toggle('selected', this.selected.has(squad.id));
      if (squad.side === ATTACKER) card.button.setAttribute('aria-pressed', String(this.selected.has(squad.id)));
    }
    const ticksPerSecond = this.session.state.rules.ticksPerSecond;
    for (const { heroId, index, button, cooldown } of this.skillButtons) {
      const hero = squads[heroId];
      const skill = hero.skills![index];
      const ready = canCast(hero, index) && !this.handOverButton.disabled;
      button.disabled = !isActive(hero) || this.handOverButton.disabled;
      button.classList.toggle('unready', !ready);
      button.classList.toggle('aiming', this.aiming?.heroId === heroId && this.aiming.index === index);
      cooldown.textContent = skill.cooldown > 0 ? `${Math.ceil(skill.cooldown / ticksPerSecond)}s` : '';
    }
    const none = this.live().length === 0;
    for (const button of this.commandButtons) if (!this.handOverButton.disabled) button.disabled = none;
  }

  private finish(result: BattleResult, report: InitiateBattleResponse | null) {
    this.refreshHud();
    this.draw(performance.now(), 1);
    const banner = el('div', { className: `battlefield-result ${result.toLowerCase()}`, text: result === 'VICTORY' ? t('CHIẾN THẮNG') : result === 'DEFEAT' ? t('THẤT BẠI') : t('HÒA') });
    this.stage.appendChild(banner);
    this.say(banner.textContent ?? '');
    // A beat to take the field in before the report covers it.
    window.setTimeout(() => this.options.onEnd(result, report), 1400);
  }
}
