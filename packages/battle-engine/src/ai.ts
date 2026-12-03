import { distance } from './math';
import { counterPermille, profileOf } from './rules';
import { canCast, fullPool, isActive, isStructure, skillTargets } from './engine';
import type { BattleState, Command, Side, Squad } from './types';
import { aimPoint } from './walls';

/**
 * Orders for a side nobody is commanding. Every squad without a live target goes for the enemy
 * that is cheapest to reach, counting an enemy it counters as closer than it is. Squads that were
 * told to hold, move or retreat are left alone, so a player who hands over mid-battle keeps those.
 */
export function chooseOrders(state: BattleState, side: Side): Command[] {
  const commands: Command[] = [];
  const enemies = state.squads.filter((squad) => squad.side !== side && isActive(squad));
  if (enemies.length === 0) return commands;
  const armies = enemies.filter((enemy) => !isStructure(enemy));
  const walls = enemies.filter(isStructure);
  const commanded = new Set(state.commanders ?? []);
  for (const squad of state.squads) {
    if (squad.side !== side || !isActive(squad) || isStructure(squad)) continue;
    // A player is commanding this one.
    if (squad.owner && commanded.has(squad.owner)) continue;
    if (squad.order.type === 'ATTACK') {
      const current = state.squads[squad.order.targetId];
      if (current && isActive(current)) continue;
    } else if (squad.order.type !== 'IDLE') continue;

    // Siege engines go for the walls, towers and gate; everyone else for the armies, and the
    // structures once those are gone. A wall in the way of an army is broken on the way (see route).
    if (state.rules.rally && side === 1 && !enemies.some(enemy =>
      distance(squad.x, squad.y, enemy.x, enemy.y) <= state.rules.aggroRadius)) continue;
    const pool = squad.buildingDamage && walls.length ? walls : armies.length ? armies : walls;
    let best = pool[0];
    let bestCost = Infinity;
    for (const enemy of pool) {
      const aim = aimPoint(enemy, squad.x, squad.y, state.rules);
      const reach = distance(squad.x, squad.y, aim.x, aim.y) + 100;
      const cost = Math.floor((reach * 1000) / counterPermille(state.rules, squad.troopType, enemy.troopType));
      if (cost < bestCost) {
        best = enemy;
        bestCost = cost;
      }
    }
    commands.push({ side, squadIds: [squad.id], type: 'ATTACK', targetId: best.id });
  }
  for (const hero of state.squads) {
    if (hero.side !== side || !hero.heroId || !isActive(hero) || (hero.owner && commanded.has(hero.owner))) continue;
    const spell = chooseCast(state, hero);
    if (spell) commands.push({ side, squadIds: [hero.id], type: 'CAST', ...spell });
  }
  return commands;
}

/**
 * One skill a hero left to the computer casts this round, if any is worth it: a heal on the
 * worst-hurt friend within reach once someone is below 70%, otherwise a bonus on whichever friend
 * in the thick of it would carry it to the most soldiers. Nothing while nobody is fighting.
 */
function chooseCast(state: BattleState, hero: Squad): { skill: number; x: number; y: number } | null {
  const { rules } = state;
  const reach = (squad: Squad) => distance(hero.x, hero.y, squad.x, squad.y) <= rules.castRange;
  const fighting = (squad: Squad) => state.squads.some((enemy) => enemy.side !== squad.side && isActive(enemy)
    && distance(squad.x, squad.y, enemy.x, enemy.y) <= profileOf(rules, squad.troopType).range + rules.spacing);
  const friends = state.squads.filter((squad) => squad.side === hero.side && isActive(squad) && reach(squad));
  for (let index = 0; index < (hero.skills?.length ?? 0); index++) {
    if (!canCast(hero, index)) continue;
    const skill = hero.skills![index];
    const eligible = skill.selfOnly ? [hero] : friends.filter((squad) => !skill.troop || squad.troopType === skill.troop);
    if (skill.healPermille > 0) {
      const hurt = eligible.filter((squad) => squad.hpPool * 10 < fullPool(squad) * 7)
        .sort((a, b) => a.hpPool * fullPool(b) - b.hpPool * fullPool(a) || a.id - b.id)[0];
      if (hurt) return { skill: index, x: hurt.x, y: hurt.y };
      continue;
    }
    let best: Squad | null = null;
    let bestHeads = 0;
    for (const centre of eligible.filter(fighting)) {
      const heads = skillTargets(state, hero, index, centre.x, centre.y)
        .filter((squad) => !(squad.buffs ?? []).some((buff) => buff.code === skill.code))
        .reduce((sum, squad) => sum + squad.initialQuantity, 0);
      if (heads > bestHeads) {
        best = centre;
        bestHeads = heads;
      }
    }
    if (best) return { skill: index, x: best.x, y: best.y };
  }
  return null;
}
