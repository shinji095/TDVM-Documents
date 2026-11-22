import { describe, expect, it } from 'vitest';
import { applyCommand, createBattle, stateHash, step } from './engine';
import { czBuildingFootprint, czSiegeLayout, CZ_HIGHLANDS_SIZE } from './cz-siege';
import { DEFAULT_RULES } from './rules';
import { terrainBlocked, terrainCrossing, terrainPath } from './terrain';
import type { Command, SquadSetup } from './types';

const rules = { ...DEFAULT_RULES, ...CZ_HIGHLANDS_SIZE, terrain: 'cz-highlands' as const, aggroRadius: 0 };
const unit = (troopType: string, x: number, y: number, owner = 'march'): SquadSetup =>
  ({ code: troopType, troopType, x, y, owner, quantity: 12, hp: 200, attack: 20, defense: 10 });
function field() {
  return createBattle({ seed: 'west-formation', rules, attacker: [
    unit('FOOT', 280, 1460), unit('ARCHER', 215, 1450), unit('PIKE', 280, 1400), unit('SIEGE', 215, 1410),
    unit('FOOT', 285, 1540, 'allied-march'),
  ], defender: [unit('FOOT', 4550, 1330, 'enemy')] });
}

describe('group orders on siege terrain', () => {
  it('routes each leg through open ground and uses the same route after a snapshot', () => {
    const start = { x: 280, y: 900 }, end = { x: 2400, y: 1460 };
    expect(terrainCrossing(rules, start, end)).toBeTruthy();
    const path = terrainPath(rules, start, end);
    expect(path.length).toBeGreaterThan(2);
    let before = start;
    for (const point of path) {
      expect(terrainCrossing(rules, before, point)).toBeFalsy();
      before = point;
    }
    expect(before).toEqual(end);
    expect(terrainPath(structuredClone(rules), start, end)).toEqual(path);
  });

  it('advances melee first, leaves room for ranged troops and ignores unauthorized squads', () => {
    const state = field();
    applyCommand(state, { type: 'ADVANCE', side: 0, owner: 'march', squadIds: [2, 1, 2, 4, 0, 5, 3],
      x: 1700, y: 1430, formation: true });
    const slots = state.squads.slice(0, 4).map(s => {
      if (s.order.type !== 'ADVANCE') throw new Error('Missing advance');
      return s.order;
    });
    expect(Math.min(slots[0].x, slots[2].x)).toBeGreaterThan(Math.max(slots[1].x, slots[3].x));
    expect(new Set(slots.map(p => p.x + ',' + p.y)).size).toBe(slots.length);
    expect(state.squads.slice(4).every(s => s.order.type === 'IDLE')).toBe(true);
  });

  it.each([{ x: 2, y: 3 }, { x: 625, y: 1450 }])('separates destination slots at $x, $y and replays them identically', goal => {
    const state = field(), copy = structuredClone(state);
    const order: Command = { type: 'MOVE', side: 0, owner: 'march', squadIds: [0, 1, 2, 3], ...goal, formation: true };
    for (const battle of [state, copy]) {
      step(battle, [order]);
      for (let tick = 0; tick < 48; tick++) step(battle);
    }
    expect(stateHash(copy)).toBe(stateHash(state));
    // Inspect destinations before any squad reaches and clears its order.
    const first = field();
    applyCommand(first, order);
    const all = first.squads.slice(0, 4).map(s => {
      if (s.order.type !== 'MOVE') throw new Error('Missing move');
      return s.order;
    });
    for (const [i, p] of all.entries()) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(terrainBlocked(rules, p.x, p.y)).toBe(false);
      expect(terrainCrossing(rules, goal, p)).toBeFalsy();
      expect(all.slice(i + 1).every(q => Math.hypot(q.x - p.x, q.y - p.y) >= rules.spacing * .79)).toBe(true);
    }
  });

  it.each(czSiegeLayout(rules, 4).towers)('can attack the tower at $x, $y from the western approach', ({ x, y }) => {
    const state = createBattle({ seed: 'west-tower', rules: { ...rules, siegeFootprints: true },
      attacker: [unit('FOOT', 1060, 1250)],
      defender: [{ ...unit('TOWER', x, y), structure: 'TOWER' }, unit('FOOT', 4100, 1400)] });
    const tower = state.squads[1], hp = tower.hpPool;
    applyCommand(state, { type: 'ATTACK', side: 0, squadIds: [0], targetId: tower.id });
    for (let tick = 0; tick < 400 && tower.hpPool === hp; tick++) step(state, [], []);
    expect(tower.hpPool).toBeLessThan(hp);
  });

  it('can hit opposite sides of the keep without walking inside its painted footprint', () => {
    const fieldRules = { ...rules, siegeFootprints: true as const };
    const { keep } = czSiegeLayout(fieldRules, 4);
    const state = createBattle({ seed: 'keep-perimeter', rules: fieldRules, attacker: [
      unit('FOOT', keep.x - 650, keep.y - 40), unit('FOOT', keep.x + 650, keep.y - 40),
    ], defender: [{ ...unit('CENTER', keep.x, keep.y), structure: 'CENTER', quantity: 1, hp: 60000 },
      unit('FOOT', 4500, 1500)] });
    const goal = state.squads[2], base = czBuildingFootprint(state.rules, goal)!;
    const striking = new Set<number>();
    for (let tick = 0; tick < 150; tick++) {
      const commands: Command[] = tick === 0 ? [{ type: 'ATTACK', side: 0, squadIds: [0, 1], targetId: goal.id }] : [];
      for (const event of step(state, commands)) if (event.type === 'STRIKE' && event.to === goal.id) striking.add(event.from);
      for (const soldier of state.squads.slice(0, 2)) expect(Math.hypot((soldier.x - base.x) / base.rx, (soldier.y - base.y) / base.ry)).toBeGreaterThan(1);
    }
    expect(striking).toEqual(new Set([0, 1]));
    expect(state.squads[0].x).toBeLessThan(keep.x - base.rx);
    expect(state.squads[1].x).toBeGreaterThan(keep.x + base.rx);
  });

  it('replays existing shared-destination orders without allocating slots', () => {
    const state = field();
    applyCommand(state, { type: 'MOVE', side: 0, squadIds: [0, 1], x: 1700, y: 1430 });
    expect(state.squads[0].order).toEqual({ type: 'MOVE', x: 1700, y: 1430 });
    expect(state.squads[1].order).toEqual(state.squads[0].order);
  });
});
