import { clamp, distance, hashString, nextRandom, stepToward } from './math';
import { isCzSiegeTerrain } from './cz-siege';
import { marchToward, terrainBlocked, terrainCrossing, terrainSpeed } from './terrain';
import { counterPermille, profileOf } from './rules';
import { chooseOrders } from './ai';
import { stepAroundBodies } from './individual-melee';
import { formationDestinations } from './formation';
import { aimPoint, isBarrier, route, settle } from './walls';
import type {
  BattleEvent, BattleOutcome, BattleSetup, BattleState, Command, HeroOutcome, OwnerOutcome, Side, SideOutcome, Squad, SquadSetup, UnitOutcome,
} from './types';

export function headCount(squad: Squad): number {
  return squad.hpPool <= 0 ? 0 : Math.ceil(squad.hpPool / squad.unitHp);
}

/** A tower or the centre: on the field, but no army. */
export function isStructure(squad: Squad): boolean {
  return Boolean(squad.structure);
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
  if (skill.selfOnly) return isActive(hero) ? [hero] : [];
  return state.squads.filter((squad) => squad.side === hero.side && isActive(squad)
    && (!skill.troop || squad.troopType === skill.troop)
    && distance(squad.x, squad.y, x, y) <= skill.radius);
}

/** How far a hero's aid-on-cast gear reaches for a wounded squad of its own. */
const AID_RANGE = 250;

function heal(squad: Squad, permille: number): void {
  squad.hpPool = Math.min(fullPool(squad), squad.hpPool + Math.floor((fullPool(squad) * permille) / 1000));
}

/** The hurt soldier squad (not a hero or structure) of the same owner nearest to dying, within aid range. */
function mostWoundedOwnSquad(state: BattleState, hero: Squad): Squad | undefined {
  let patient: Squad | undefined;
  for (const unit of state.squads) {
    if (unit.side !== hero.side || unit.owner !== hero.owner || unit.heroId || isStructure(unit) || !isActive(unit)
      || unit.hpPool >= fullPool(unit) || distance(unit.x, unit.y, hero.x, hero.y) > AID_RANGE) continue;
    if (!patient || unit.hpPool * fullPool(patient) < patient.hpPool * fullPool(unit)) patient = unit;
  }
  return patient;
}

/**
 * Casts at once: mana is spent, the clock starts, and every friend in the circle gains the effect.
 * Aimed beyond the hero's reach, it lands at the edge of that reach in the same direction.
 */
function cast(state: BattleState, hero: Squad, index: number, x: number, y: number): BattleEvent | null {
  if (!canCast(hero, index) || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  const { rules } = state;
  const skill = hero.skills![index];
  const point = skill.selfOnly ? hero : stepToward(hero.x, hero.y, clamp(Math.floor(x), 0, rules.width), clamp(Math.floor(y), 0, rules.height), rules.castRange);
  const affected = skillTargets(state, hero, index, point.x, point.y);
  hero.mp = (hero.mp ?? 0) - skill.mp;
  skill.cooldown = skill.cooldownTicks;
  for (const squad of affected) {
    if (skill.attackPermille || skill.defensePermille) {
      squad.buffs = [...(squad.buffs ?? []).filter((buff) => buff.code !== skill.code), {
        code: skill.code, attackPermille: skill.attackPermille, defensePermille: skill.defensePermille, until: state.tick + skill.durationTicks,
      }];
    }
    if (skill.healPermille > 0) heal(squad, skill.healPermille);
  }
  const patient = hero.aidPermille ? mostWoundedOwnSquad(state, hero) : undefined;
  if (patient && hero.aidPermille) {
    heal(patient, hero.aidPermille);
    if (!affected.includes(patient)) affected.push(patient);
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
  const czSiege = isCzSiegeTerrain(rules.terrain);
  const front = Math.floor(rules.width * (czSiege ? .095 : .15));
  const rear = czSiege ? Math.floor(rules.width * .025) : 120;
  deploy(squads, rules, 0, setup.attacker, (profile) => front - (profile.range > 100 ? rear : 0));
  deploy(squads, rules, 1, setup.defender, (profile) => rules.width - front + (profile.range > 100 ? rear : 0));
  const state: BattleState = { tick: 0, rng: hashString(setup.seed), squads, result: null, rules };
  settleResult(state);
  return state;
}

/** Adds squads to the field, ids following on, spread down the given line unless placed. */
function deploy(squads: Squad[], rules: BattleSetup['rules'], side: Side, entries: SquadSetup[], lineX: (profile: ReturnType<typeof profileOf>) => number): number[] {
  const valid = entries.filter((entry) => entry && entry.quantity > 0 && entry.hp > 0 && Number.isFinite(entry.quantity) && Number.isFinite(entry.hp));
  const lined = valid.filter((entry) => !Number.isFinite(entry.x) || !Number.isFinite(entry.y));
  const [top, spread] = rules.terrain === 'cz-highlands' ? [.391, .102]
    : isCzSiegeTerrain(rules.terrain) ? [.438, .102] : [0, 1];
  const ids: number[] = [];
  valid.forEach((entry) => {
    const profile = profileOf(rules, entry.troopType);
    const index = lined.indexOf(entry);
    const placed = index < 0;
    const quantity = Math.floor(entry.quantity);
    const id = squads.length;
    ids.push(id);
    squads.push({
      id,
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
      x: placed ? clamp(Math.floor(entry.x!), 0, rules.width) : clamp(lineX(profile), 0, rules.width),
      y: placed ? clamp(Math.floor(entry.y!), 0, rules.height)
        : Math.floor(top * rules.height + rules.height * spread * (index + 1) / (lined.length + 1)),
      cooldown: 0,
      order: { type: 'IDLE' },
      escaped: false,
      buffs: [],
      ...(entry.owner ? { owner: entry.owner } : {}),
      ...(entry.civilizationCode ? { civilizationCode: entry.civilizationCode } : {}),
      ...(entry.structure ? { structure: entry.structure } : {}),
      ...(entry.structure && entry.span ? { span: Math.max(0, Math.floor(entry.span)) } : {}),
      ...(entry.buildingDamage ? { buildingDamage: Math.max(0, Math.floor(entry.buildingDamage)) } : {}),
      ...(entry.heroId ? {
        ...(entry.aidPermille ? { aidPermille: entry.aidPermille } : {}),
        ...(entry.lastStandPermille ? { lastStandPermille: entry.lastStandPermille } : {}),
        ...(entry.manaThirdHit ? { manaThirdHit: entry.manaThirdHit } : {}),
        mp: Math.max(0, Math.floor(entry.mp ?? 0)),
        maxMp: Math.max(0, Math.floor(entry.maxMp ?? entry.mp ?? 0)),
        skills: (entry.skills ?? []).map((skill) => ({ ...skill, cooldown: 0 })),
      } : {}),
    });
  });
  return ids;
}

/** Whether a command may move this squad: its side, its owner in a shared battle, and never a wall. */
function obeys(squad: Squad | undefined, command: Command): squad is Squad {
  return Boolean(squad && squad.side === command.side && !isStructure(squad) && (!squad.owner || command.owner === undefined || squad.owner === command.owner));
}

/**
 * Applies one command. Anything that isn't a legal order for that side is ignored, never an error.
 * A cast that lands returns what it did.
 */
export function applyCommand(state: BattleState, command: Command): BattleEvent | null {
  if (!command || !Array.isArray(command.squadIds)) return null;
  const { rules } = state;
  if (command.type === 'JOIN') {
    // Late arrivals march in at their own side's edge.
    if (!Array.isArray(command.squads) || (command.side !== 0 && command.side !== 1)) return null;
    const inset = isCzSiegeTerrain(rules.terrain) ? Math.floor(rules.width * .05) : 40;
    const edge = command.side === 0 ? inset : rules.width - inset;
    const squads = command.squads.map((entry) => ({ ...entry, owner: command.owner, x: undefined, y: undefined, structure: undefined, span: undefined }));
    const ids = deploy(state.squads, rules, command.side, squads, () => edge);
    return ids.length ? { type: 'JOINED', side: command.side, owner: command.owner ?? null, squadIds: ids } : null;
  }
  if (command.type === 'COMMAND') {
    if (!command.owner) return null;
    const others = (state.commanders ?? []).filter((owner) => owner !== command.owner);
    state.commanders = command.manual ? [...others, command.owner].sort() : others;
    return null;
  }
  if (command.type === 'CAST') {
    const hero = state.squads[command.squadIds[0]];
    if (command.squadIds.length !== 1 || !obeys(hero, command) || !Number.isInteger(command.skill)) return null;
    return cast(state, hero, command.skill, command.x, command.y);
  }
  if (command.type === 'MOVE' || command.type === 'ADVANCE') {
    if (!Number.isFinite(command.x) || !Number.isFinite(command.y)) return null;
    const x = clamp(Math.floor(command.x), 0, rules.width);
    const y = clamp(Math.floor(command.y), 0, rules.height);
    if (terrainBlocked(rules, x, y)) return null;
    const squads = [...new Set(command.squadIds)].map(id => state.squads[id])
      .filter(squad => obeys(squad, command) && isActive(squad));
    const slots = command.formation && formationDestinations(state, squads, { x, y }, command.type === 'ADVANCE');
    for (const squad of squads) squad.order = { type: command.type, ...(slots?.get(squad.id) ?? { x, y }) };
    return null;
  }
  for (const id of command.squadIds) {
    const squad = state.squads[id];
    if (!obeys(squad, command) || !isActive(squad)) continue;
    switch (command.type) {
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

function nearestEnemy(state: BattleState, squad: Squad, within: number, requireClearMelee = false): Squad | null {
  let best: Squad | null = null;
  let bestDistance = within + 1;
  for (const other of state.squads) {
    // Nobody goes for a wall unprompted: it is broken on the way somewhere, or when ordered.
    if (other.side === squad.side || !isActive(other) || isBarrier(other)) continue;
    const aim = aimPoint(other, squad.x, squad.y, state.rules);
    const d = distance(squad.x, squad.y, aim.x, aim.y);
    if (d < bestDistance && (!requireClearMelee || !terrainCrossing(state.rules, squad, aim))) {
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
    const speed = terrainSpeed(rules, squad, profile.speed);
    if (squad.cooldown > 0) squad.cooldown--;
    for (const skill of squad.skills ?? []) if (skill.cooldown > 0) skill.cooldown--;
    // The centre and the walls only stand there; a tower only shoots at whoever comes within its reach.
    if (squad.structure && squad.structure !== 'TOWER') continue;

    if (squad.windup && (squad.order.type === 'MOVE' || squad.order.type === 'RETREAT' ||
        !isActive(state.squads[squad.windup.targetId]))) delete squad.windup;
    if (squad.order.type === 'RETREAT') {
      const edge = squad.side === 0 ? 0 : rules.width;
      const way = route(state, squad, edge, squad.y);
      moves.push({ squad, ...marchToward(rules, squad, way, speed) });
      continue;
    }
    // Advance only engages enemies already in reach, then resumes the original route.
    const advancing = squad.order.type === 'ADVANCE';
    const localTarget = advancing
      ? nearestEnemy(state, squad, profile.range, Boolean(rules.terrain && profile.range <= rules.closeQuartersRange))
      : null;
    if (squad.order.type === 'MOVE' || (squad.order.type === 'ADVANCE' && !localTarget)) {
      const way = route(state, squad, squad.order.x, squad.order.y);
      const next = marchToward(rules, squad, way, speed);
      moves.push({ squad, ...next });
      if (!rules.individualMelee && next.x === squad.order.x && next.y === squad.order.y) squad.order = { type: 'IDLE' };
      continue;
    }

    let target: Squad | null = localTarget;
    if (squad.order.type === 'ATTACK') {
      const ordered = state.squads[squad.order.targetId];
      if (ordered && isActive(ordered)) target = ordered;
      else squad.order = { type: 'IDLE' };
    }
    const holding = advancing || squad.order.type === 'HOLD';
    if (!target) target = nearestEnemy(state, squad, holding ? profile.range : Math.max(rules.aggroRadius, profile.range));
    if (!target) continue;

    if (rules.individualMelee && !target.structure && squad.order.type === 'ATTACK') {
      // Soldiers can engage a reachable front rank while closing on the designated enemy.
      target = nearestEnemy(state, squad, profile.range, true) ?? target;
    }
    const aim = aimPoint(target, squad.x, squad.y, state.rules);
    let gap = distance(squad.x, squad.y, aim.x, aim.y);
    const blockedMelee = rules.terrain && profile.range <= rules.closeQuartersRange && terrainCrossing(rules, squad, aim);
    if (gap > profile.range || blockedMelee) {
      if (squad.windup) delete squad.windup;
      if (holding || speed <= 0) continue;
      const way = route(state, squad, aim.x, aim.y);
      const breach = way.wall ? aimPoint(way.wall, squad.x, squad.y) : null;
      if (way.wall && breach && distance(squad.x, squad.y, breach.x, breach.y) <= profile.range) {
        // Shut out with no way round and the wall within reach: break it.
        target = way.wall;
        gap = distance(squad.x, squad.y, breach.x, breach.y);
      } else {
        const direct = way.x === aim.x && way.y === aim.y;
        moves.push({ squad, ...marchToward(rules, squad, way, direct ? Math.min(speed, gap - profile.range) : speed) });
        continue;
      }
    }
    if (squad.cooldown > 0) continue;
    if (rules.individualMelee && !squad.structure) {
      if (!squad.windup || squad.windup.targetId !== target.id) {
        squad.windup = { targetId: target.id, contactTick: state.tick + 2 };
        events.push({ type: 'WINDUP', from: squad.id, to: target.id });
        continue;
      }
      if (state.tick < squad.windup.contactTick) continue;
      delete squad.windup;
    }
    squad.cooldown = profile.attackInterval;

    // Per soldier: max(1, attack x counter - defense / 2), kept doubled so the half stays whole.
    // Bows are no use at arm's length: shooters who let the enemy reach them hit weaker.
    const cramped = profile.range > rules.closeQuartersRange && gap <= rules.closeQuartersRange ? rules.closeQuartersPermille : 1000;
    const countered = Math.floor((effectiveStat(squad, 'attack') * counterPermille(rules, squad.troopType, target.troopType) * cramped) / 1000000);
    const doubled = Math.max(2, 2 * countered - effectiveStat(target, 'defense'));
    const draw = nextRandom(state.rng);
    state.rng = draw.state;
    const luck = rules.randomMin + (draw.value % (rules.randomMax - rules.randomMin + 1));
    // Walls give way to siege engines; anyone else only chips at them, and at stone hardest of all.
    const masonry = target.structure === 'WALL' || target.structure === 'GATE' || target.structure === 'CENTER' ? rules.wallDivisor ?? 1 : 1;
    const damage = target.structure && squad.buildingDamage
      ? Math.max(1, Math.floor((squad.buildingDamage * headCount(squad) * luck) / (1000 * (rules.structureDivisor ?? 20))))
      : Math.max(1, Math.floor((doubled * headCount(squad) * luck) / (2000 * rules.strikeDivisor * masonry)));
    strikes.push({ from: squad, to: target, damage });
  }

  for (const move of moves) {
    const to = settle(state, move.squad.x, move.squad.y, clamp(move.x, 0, rules.width), clamp(move.y, 0, rules.height));
    const point = rules.individualMelee ? stepAroundBodies(state, move.squad, to) : to;
    move.squad.x = point.x;
    move.squad.y = point.y;
    const order = move.squad.order;
    if (rules.individualMelee && (order.type === 'MOVE' || order.type === 'ADVANCE') &&
        point.x === order.x && point.y === order.y) move.squad.order = { type: rules.rally ? 'HOLD' : 'IDLE' };
  }
  // Friends standing on each other's toes shuffle apart a little each tick, lower id first. Not
  // a squad at grips with the enemy: several closing on one foe can't all keep their distance and
  // stay in reach, and being shoved apart once held a whole crowd just out of range until time ran
  // out. Nor one leaving the field, which must reach the edge exactly to get away.
  const free = rules.individualMelee ? [] : state.squads.map((squad) => isActive(squad) && squad.order.type !== 'RETREAT'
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
      // Never shoved into a wall: a step that would end in one stops short of it.
      const toA = settle(state, a.x, a.y, clamp(a.x - dx, 0, rules.width), clamp(a.y - dy, 0, rules.height));
      const toB = settle(state, b.x, b.y, clamp(b.x + dx, 0, rules.width), clamp(b.y + dy, 0, rules.height));
      a.x = toA.x;
      a.y = toA.y;
      b.x = toB.x;
      b.y = toB.y;
    }
  }
  const before = new Map<number, number>();
  for (const strike of strikes) {
    if (!before.has(strike.to.id)) before.set(strike.to.id, headCount(strike.to));
    const had = headCount(strike.to);
    if (strike.from.manaThirdHit && had > 0 && strike.damage > 0 && !isStructure(strike.to)) {
      strike.from.comboHits = ((strike.from.comboHits ?? 0) + 1) % 3;
      if (!strike.from.comboHits) strike.from.mp = Math.min(strike.from.maxMp ?? 0, (strike.from.mp ?? 0) + strike.from.manaThirdHit);
    }
    strike.to.hpPool = Math.max(0, strike.to.hpPool - strike.damage);
    const killed = had - headCount(strike.to);
    if (killed > 0 && !strike.to.structure && !strike.to.heroId) {
      strike.from.killed = { ...strike.from.killed, [strike.to.code]: (strike.from.killed?.[strike.to.code] ?? 0) + killed };
    }
    events.push({ type: 'STRIKE', from: strike.from.id, to: strike.to.id, damage: strike.damage, killed });
  }
  // Resolve the rescue once after all simultaneous hits, before deciding defeat.
  for (const id of before.keys()) {
    const target = state.squads[id];
    if (target.hpPool > 0) continue;
    if (target.lastStandPermille) {
      target.hpPool = Math.max(1, Math.floor(fullPool(target) * target.lastStandPermille / 1000));
      target.lastStandPermille = 0;
    } else events.push({ type: 'DESTROYED', squadId: id });
  }
  for (const squad of state.squads) {
    if (!isActive(squad) || squad.order.type !== 'RETREAT') continue;
    if (squad.x === (squad.side === 0 ? 0 : rules.width)) {
      squad.escaped = true;
      events.push({ type: 'ESCAPED', squadId: squad.id });
    }
  }

  state.tick++;
  const rally = rules.rally;
  if (rally) state.rallyTicks = rallyCount(state) >= rally.required ? (state.rallyTicks ?? 0) + 1 : 0;
  settleResult(state);
  return events;
}

export function rallyCount(state: BattleState): number {
  const rally = state.rules.rally;
  if (!rally) return 0;
  return state.squads.reduce((count, squad) => squad.side === 0 && isActive(squad) && !squad.structure &&
    (squad.x-rally.x)**2 + (squad.y-rally.y)**2 <= rally.radius**2 ? count + headCount(squad) : count, 0);
}

function settleResult(state: BattleState): void {
  const rally = state.rules.rally;
  if (rally) {
    const remaining = state.squads.reduce((sum, s) => sum + (s.side === 0 && isActive(s) && !s.structure ? headCount(s) : 0), 0);
    if ((state.rallyTicks ?? 0) >= rally.holdTicks) state.result = 'VICTORY';
    else if (remaining < rally.required || state.tick >= state.rules.maxTicks) state.result = 'DEFEAT';
    return;
  }
  // Towers don't hold a field on their own: the defence is its armies, or the centre while it stands.
  const attackers = state.squads.some((squad) => squad.side === 0 && isActive(squad) && !isStructure(squad));
  const defenders = state.squads.some((squad) => squad.side === 1 && isActive(squad) && !isStructure(squad));
  const centre = state.squads.find((squad) => squad.structure === 'CENTER');
  if (centre && centre.hpPool <= 0 && attackers) {
    state.result = 'VICTORY';
    return;
  }
  if (attackers && defenders) {
    // Out of time: whoever came to take the field has failed to.
    if (state.tick >= state.rules.maxTicks) state.result = 'DEFEAT';
  } else if (attackers) state.result = 'VICTORY';
  else if (defenders) state.result = 'DEFEAT';
  else state.result = 'DRAW';
}

/** A fingerprint of everything that decides what happens next. */
export function stateHash(state: BattleState): string {
  const parts = [state.tick, state.rng, state.result ?? '-', (state.commanders ?? []).join(',')];
  if (state.rules.terrain) parts.push(state.rules.terrain);
  if (state.rules.individualMelee) parts.push('individual-melee');
  const rally = state.rules.rally;
  if (rally) parts.push('rally', rally.x, rally.y, rally.radius, rally.required, rally.holdTicks, state.rallyTicks ?? 0);
  for (const s of state.squads) {
    const order = s.order.type === 'MOVE' ? `M${s.order.x},${s.order.y}` : s.order.type === 'ADVANCE' ? `V${s.order.x},${s.order.y}` : s.order.type === 'ATTACK' ? `A${s.order.targetId}` : s.order.type[0];
    const buffs = (s.buffs ?? []).map((buff) => `${buff.code}/${buff.attackPermille}/${buff.defensePermille}/${buff.until}`).join(',');
    if (s.aidPermille || s.lastStandPermille !== undefined || s.manaThirdHit) {
      parts.push(`gear:${s.aidPermille ?? 0}:${s.lastStandPermille ?? 0}:${s.manaThirdHit ?? 0}:${s.comboHits ?? 0}`);
    }
    if (s.windup) parts.push(`windup:${s.windup.targetId}:${s.windup.contactTick}`);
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
      if (squad.structure) continue;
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

/** One army's share of a shared battle, by its owner. */
export function ownerOutcome(state: BattleState, owner: string): OwnerOutcome {
  const units = new Map<string, UnitOutcome>();
  const killed: Record<string, number> = {};
  const heroes: HeroOutcome[] = [];
  for (const squad of state.squads) {
    if (squad.owner !== owner) continue;
    for (const [code, count] of Object.entries(squad.killed ?? {})) killed[code] = (killed[code] ?? 0) + count;
    if (squad.heroId) {
      heroes.push({ heroId: squad.heroId, hp: squad.hpPool, mp: squad.mp ?? 0, down: squad.hpPool <= 0 });
      continue;
    }
    const entry = units.get(squad.code) ?? { code: squad.code, initial: 0, left: 0, lost: 0 };
    entry.initial += squad.initialQuantity;
    entry.left += headCount(squad);
    entry.lost = entry.initial - entry.left;
    units.set(squad.code, entry);
  }
  return { units: [...units.values()], killed, heroes };
}
