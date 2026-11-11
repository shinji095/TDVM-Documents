import { clamp, distance, hashString, nextRandom, stepToward } from './math';
import { counterPermille, profileOf } from './rules';
import { chooseOrders } from './ai';
import type {
  BattleEvent, BattleOutcome, BattleSetup, BattleState, Command, HeroOutcome, Side, SideOutcome, Squad, SquadSetup, UnitOutcome,
} from './types';

export function headCount(squad: Squad): number {
  return squad.hpPool <= 0 ? 0 : Math.ceil(squad.hpPool / squad.unitHp);
}

/** On the field and able to fight. */
export function isActive(squad: Squad): boolean {
  return squad.hpPool > 0 && !squad.escaped;
}

/** Full strength: what a heal can bring a squad back up to and never past. */
export function fullPool(squad: Squad): number {
  return squad.initialQuantity * squad.unitHp;
}

/** A stat with the skills in force on the squad applied, never below nothing. */
export function effectiveStat(squad: Squad, stat: 'attack' | 'defense'): number {
  let permille = 1000;
  for (const buff of squad.buffs ?? []) permille += stat === 'attack' ? buff.attackPermille : buff.defensePermille;
  return Math.max(0, Math.floor((squad[stat] * permille) / 1000));
}

/** Whether a hero could cast this skill right now, wherever it is aimed. */
export function canCast(squad: Squad, index: number): boolean {
  const skill = squad.skills?.[index];
  return Boolean(skill && squad.heroId && isActive(squad) && skill.cooldown === 0 && (squad.mp ?? 0) >= skill.mp);
}

/** Who a skill centred at (x, y) touches: friends in the circle, of its troop type if it has one. */
export function skillTargets(state: BattleState, hero: Squad, index: number, x: number, y: number): Squad[] {
  const skill = hero.skills?.[index];
  if (!skill) return [];
  return state.squads.filter((squad) => squad.side === hero.side && isActive(squad)
    && (!skill.troop || squad.troopType === skill.troop)
    && distance(squad.x, squad.y, x, y) <= skill.radius);
}

/**
 * Casts at once: mana is spent, the clock starts, and every friend in the circle gains the effect.
 * Aimed beyond the hero's reach, it lands at the edge of that reach in the same direction.
 */
function cast(state: BattleState, hero: Squad, index: number, x: number, y: number): BattleEvent | null {
  if (!canCast(hero, index) || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  const { rules } = state;
  const skill = hero.skills![index];
  const point = stepToward(hero.x, hero.y, clamp(Math.floor(x), 0, rules.width), clamp(Math.floor(y), 0, rules.height), rules.castRange);
  const affected = skillTargets(state, hero, index, point.x, point.y);
  hero.mp = (hero.mp ?? 0) - skill.mp;
  skill.cooldown = skill.cooldownTicks;
  for (const squad of affected) {
    if (skill.attackPermille || skill.defensePermille) {
      squad.buffs = [...(squad.buffs ?? []).filter((buff) => buff.code !== skill.code), {
        code: skill.code, attackPermille: skill.attackPermille, defensePermille: skill.defensePermille, until: state.tick + skill.durationTicks,
      }];
    }
    if (skill.healPermille > 0) squad.hpPool = Math.min(fullPool(squad), squad.hpPool + Math.floor((fullPool(squad) * skill.healPermille) / 1000));
  }
  return { type: 'CAST', heroSquadId: hero.id, skill: skill.code, x: point.x, y: point.y, radius: skill.radius, affected: affected.map((squad) => squad.id) };
}

/**
 * Lines the two sides up facing each other: the attacker on the left, the defender on the right,
 * shooters a step behind the line. Squad ids follow setup order, attacker first, so both ends of a
 * connection number them the same way.
 */
export function createBattle(setup: BattleSetup): BattleState {
  const { rules } = setup;
  const squads: Squad[] = [];
  const deploy = (side: Side, entries: SquadSetup[]) => {
    const valid = entries.filter((entry) => entry.quantity > 0 && entry.hp > 0);
    valid.forEach((entry, index) => {
      const profile = profileOf(rules, entry.troopType);
      const back = profile.range > 100 ? 120 : 0;
      const front = Math.floor(rules.width * 15 / 100);
      const quantity = Math.floor(entry.quantity);
      squads.push({
        id: squads.length,
        side,
        code: entry.code,
        troopType: entry.troopType,
        name: entry.name ?? null,
        heroId: entry.heroId ?? null,
        initialQuantity: quantity,
        unitHp: Math.floor(entry.hp),
        attack: Math.floor(entry.attack),
        defense: Math.floor(entry.defense),
        hpPool: quantity * Math.floor(entry.hp),
        x: side === 0 ? front - back : rules.width - front + back,
        y: Math.floor((rules.height * (index + 1)) / (valid.length + 1)),
        cooldown: 0,
        order: { type: 'IDLE' },
        escaped: false,
        buffs: [],
        ...(entry.heroId ? {
          mp: Math.max(0, Math.floor(entry.mp ?? 0)),
          maxMp: Math.max(0, Math.floor(entry.maxMp ?? entry.mp ?? 0)),
          skills: (entry.skills ?? []).map((skill) => ({ ...skill, cooldown: 0 })),
        } : {}),
      });
    });
  };
  deploy(0, setup.attacker);
  deploy(1, setup.defender);
  const state: BattleState = { tick: 0, rng: hashString(setup.seed), squads, result: null, rules };
  settleResult(state);
  return state;
}

/**
 * Applies one command. Anything that isn't a legal order for that side is ignored, never an error.
 * A cast that lands returns what it did.
 */
export function applyCommand(state: BattleState, command: Command): BattleEvent | null {
  if (!command || !Array.isArray(command.squadIds)) return null;
  const { rules } = state;
  if (command.type === 'CAST') {
    const hero = state.squads[command.squadIds[0]];
    if (command.squadIds.length !== 1 || !hero || hero.side !== command.side || !Number.isInteger(command.skill)) return null;
    return cast(state, hero, command.skill, command.x, command.y);
  }
  for (const id of command.squadIds) {
    const squad = state.squads[id];
    if (!squad || squad.side !== command.side || !isActive(squad)) continue;
    switch (command.type) {
      case 'MOVE':
        if (!Number.isFinite(command.x) || !Number.isFinite(command.y)) break;
        squad.order = { type: 'MOVE', x: clamp(Math.floor(command.x), 0, rules.width), y: clamp(Math.floor(command.y), 0, rules.height) };
        break;
      case 'ATTACK': {
        const target = state.squads[command.targetId];
        if (target && target.side !== squad.side && isActive(target)) squad.order = { type: 'ATTACK', targetId: target.id };
        break;
      }
      case 'HOLD':
        squad.order = { type: 'HOLD' };
        break;
      case 'STOP':
        squad.order = { type: 'IDLE' };
        break;
      case 'RETREAT':
        squad.order = { type: 'RETREAT' };
        break;
    }
  }
  return null;
}

function nearestEnemy(state: BattleState, squad: Squad, within: number): Squad | null {
  let best: Squad | null = null;
  let bestDistance = within + 1;
  for (const other of state.squads) {
    if (other.side === squad.side || !isActive(other)) continue;
    const d = distance(squad.x, squad.y, other.x, other.y);
    if (d < bestDistance) {
      best = other;
      bestDistance = d;
    }
  }
  return best;
}

/**
 * Advances the battle one tick. Commands land first, then every squad decides from the positions
 * as they stood at the start of the tick, then all movement and all damage apply together, so two
 * squads that kill each other in the same tick both die and the order of the list never matters.
 *
 * `auto` lists the sides the computer commands this tick.
 */
export function step(state: BattleState, commands: Command[] = [], auto: Side[] = []): BattleEvent[] {
  const events: BattleEvent[] = [];
  if (state.result) return events;
  const { rules } = state;

  // What wore off last tick is gone before anyone acts on this one.
  for (const squad of state.squads) {
    if (squad.buffs?.length) squad.buffs = squad.buffs.filter((buff) => buff.until > state.tick);
  }
  const done = (event: BattleEvent | null) => { if (event) events.push(event); };
  for (const command of commands) done(applyCommand(state, command));
  if (state.tick % rules.aiInterval === 0) {
    for (const side of auto) for (const command of chooseOrders(state, side)) done(applyCommand(state, command));
  }

  const moves: Array<{ squad: Squad; x: number; y: number }> = [];
  const strikes: Array<{ from: Squad; to: Squad; damage: number }> = [];

  for (const squad of state.squads) {
    if (!isActive(squad)) continue;
    const profile = profileOf(rules, squad.troopType);
    if (squad.cooldown > 0) squad.cooldown--;
    for (const skill of squad.skills ?? []) if (skill.cooldown > 0) skill.cooldown--;

    if (squad.order.type === 'RETREAT') {
      const edge = squad.side === 0 ? 0 : rules.width;
      moves.push({ squad, ...stepToward(squad.x, squad.y, edge, squad.y, profile.speed) });
      continue;
    }
    if (squad.order.type === 'MOVE') {
      const next = stepToward(squad.x, squad.y, squad.order.x, squad.order.y, profile.speed);
      moves.push({ squad, ...next });
      if (next.x === squad.order.x && next.y === squad.order.y) squad.order = { type: 'IDLE' };
      continue;
    }

    let target: Squad | null = null;
    if (squad.order.type === 'ATTACK') {
      const ordered = state.squads[squad.order.targetId];
      if (ordered && isActive(ordered)) target = ordered;
      else squad.order = { type: 'IDLE' };
    }
    const holding = squad.order.type === 'HOLD';
    if (!target) target = nearestEnemy(state, squad, holding ? profile.range : Math.max(rules.aggroRadius, profile.range));
    if (!target) continue;

    const gap = distance(squad.x, squad.y, target.x, target.y);
    if (gap > profile.range) {
      if (!holding) moves.push({ squad, ...stepToward(squad.x, squad.y, target.x, target.y, Math.min(profile.speed, gap - profile.range)) });
      continue;
    }
    if (squad.cooldown > 0) continue;
    squad.cooldown = profile.attackInterval;

    // Per soldier: max(1, attack x counter - defense / 2), kept doubled so the half stays whole.
    // Bows are no use at arm's length: shooters who let the enemy reach them hit weaker.
    const cramped = profile.range > rules.closeQuartersRange && gap <= rules.closeQuartersRange ? rules.closeQuartersPermille : 1000;
    const countered = Math.floor((effectiveStat(squad, 'attack') * counterPermille(rules, squad.troopType, target.troopType) * cramped) / 1000000);
    const doubled = Math.max(2, 2 * countered - effectiveStat(target, 'defense'));
    const draw = nextRandom(state.rng);
    state.rng = draw.state;
    const luck = rules.randomMin + (draw.value % (rules.randomMax - rules.randomMin + 1));
    const damage = Math.max(1, Math.floor((doubled * headCount(squad) * luck) / (2000 * rules.strikeDivisor)));
    strikes.push({ from: squad, to: target, damage });
  }

  for (const move of moves) {
    move.squad.x = clamp(move.x, 0, rules.width);
    move.squad.y = clamp(move.y, 0, rules.height);
  }
  // Friends standing on each other's toes shuffle apart a little each tick, lower id first. Not
  // a squad at grips with the enemy: several closing on one foe can't all keep their distance and
  // stay in reach, and being shoved apart once held a whole crowd just out of range until time ran
  // out. Nor one leaving the field, which must reach the edge exactly to get away.
  const free = state.squads.map((squad) => isActive(squad) && squad.order.type !== 'RETREAT'
    && !nearestEnemy(state, squad, profileOf(rules, squad.troopType).range + rules.spacing));
  for (let i = 0; i < state.squads.length; i++) {
    const a = state.squads[i];
    if (!free[i]) continue;
    for (let j = i + 1; j < state.squads.length; j++) {
      const b = state.squads[j];
      if (b.side !== a.side || !free[j]) continue;
      const gap = distance(a.x, a.y, b.x, b.y);
      if (gap >= rules.spacing) continue;
      const push = Math.min(3, Math.ceil((rules.spacing - gap) / 2));
      // Exactly on top of each other there is no direction to part in, so part along the line.
      const dx = gap === 0 ? 0 : Math.trunc(((b.x - a.x) * push) / gap);
      const dy = gap === 0 ? push : Math.trunc(((b.y - a.y) * push) / gap);
      a.x = clamp(a.x - dx, 0, rules.width);
      a.y = clamp(a.y - dy, 0, rules.height);
      b.x = clamp(b.x + dx, 0, rules.width);
      b.y = clamp(b.y + dy, 0, rules.height);
    }
  }
  const before = new Map<number, number>();
  for (const strike of strikes) {
    if (!before.has(strike.to.id)) before.set(strike.to.id, headCount(strike.to));
    const had = headCount(strike.to);
    strike.to.hpPool = Math.max(0, strike.to.hpPool - strike.damage);
    events.push({ type: 'STRIKE', from: strike.from.id, to: strike.to.id, damage: strike.damage, killed: had - headCount(strike.to) });
  }
  for (const id of before.keys()) if (state.squads[id].hpPool === 0) events.push({ type: 'DESTROYED', squadId: id });
  for (const squad of state.squads) {
    if (!isActive(squad) || squad.order.type !== 'RETREAT') continue;
    if (squad.x === (squad.side === 0 ? 0 : rules.width)) {
      squad.escaped = true;
      events.push({ type: 'ESCAPED', squadId: squad.id });
    }
  }

  state.tick++;
  settleResult(state);
  return events;
}

function settleResult(state: BattleState): void {
  const attackers = state.squads.some((squad) => squad.side === 0 && isActive(squad));
  const defenders = state.squads.some((squad) => squad.side === 1 && isActive(squad));
  if (attackers && defenders) {
    // Out of time: whoever came to take the field has failed to.
    if (state.tick >= state.rules.maxTicks) state.result = 'DEFEAT';
  } else if (attackers) state.result = 'VICTORY';
  else if (defenders) state.result = 'DEFEAT';
  else state.result = 'DRAW';
}

/** A fingerprint of everything that decides what happens next. */
export function stateHash(state: BattleState): string {
  const parts = [state.tick, state.rng, state.result ?? '-'];
  for (const s of state.squads) {
    const order = s.order.type === 'MOVE' ? `M${s.order.x},${s.order.y}` : s.order.type === 'ATTACK' ? `A${s.order.targetId}` : s.order.type[0];
    const buffs = (s.buffs ?? []).map((buff) => `${buff.code}/${buff.attackPermille}/${buff.defensePermille}/${buff.until}`).join(',');
    const skills = (s.skills ?? []).map((skill) => skill.cooldown).join(',');
    parts.push(`${s.id}:${s.hpPool}:${s.x}:${s.y}:${s.cooldown}:${order}:${s.escaped ? 1 : 0}:${buffs}:${s.mp ?? ''}:${skills}`);
  }
  return hashString(parts.join('|')).toString(16).padStart(8, '0');
}

/** Who is left, per unit code, once the battle is over (or as it stands now). */
export function outcomeOf(state: BattleState): BattleOutcome {
  const side = (which: Side): SideOutcome => {
    const units = new Map<string, UnitOutcome>();
    const heroesDown: string[] = [];
    const heroes: HeroOutcome[] = [];
    for (const squad of state.squads) {
      if (squad.side !== which) continue;
      if (squad.heroId) {
        if (squad.hpPool <= 0) heroesDown.push(squad.heroId);
        heroes.push({ heroId: squad.heroId, hp: squad.hpPool, mp: squad.mp ?? 0, down: squad.hpPool <= 0 });
        continue;
      }
      const entry = units.get(squad.code) ?? { code: squad.code, initial: 0, left: 0, lost: 0 };
      entry.initial += squad.initialQuantity;
      entry.left += headCount(squad);
      entry.lost = entry.initial - entry.left;
      units.set(squad.code, entry);
    }
    return { units: [...units.values()], heroesDown, heroes };
  };
  return { result: state.result ?? 'DRAW', ticks: state.tick, attacker: side(0), defender: side(1), hash: stateHash(state) };
}
