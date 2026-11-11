import { describe, expect, it } from 'vitest';
import { createBattle, headCount, step, stateHash } from './engine';
import { DEFAULT_RULES } from './rules';
import { barrierAt } from './walls';
import type { BattleSetup, BattleState, SquadSetup } from './types';

const LINE = 1400;
const rules = { ...DEFAULT_RULES, maxTicks: 6000 };

/** Five stretches across the whole field at x 1400, the middle one the gate. */
function wall(hp = 50000, gateHp = 20000, fallen: number[] = []): SquadSetup[] {
  return [0, 1, 2, 3, 4].map((index) => ({
    code: index === 2 ? 'GATE' : 'WALL', troopType: index === 2 ? 'GATE' : 'WALL', structure: index === 2 ? 'GATE' : 'WALL',
    quantity: 1, hp: index === 2 ? gateHp : hp, attack: 0, defense: 60, x: LINE, y: 120 + index * 240, span: 120,
  }));
}
/** A handful kept back in a corner, so the defence still holds the field until the city is entered. */
const keep = (): SquadSetup => ({ code: 'GUARD', troopType: 'FOOT', quantity: 5, hp: 100, attack: 1, defense: 0, x: 1990, y: 1190 });
const centre: SquadSetup = { code: 'CENTER', troopType: 'CENTER', structure: 'CENTER', quantity: 1, hp: 2000, attack: 0, defense: 0, x: 1880, y: 600 };
const foot = (quantity: number, extra: Partial<SquadSetup> = {}): SquadSetup => ({ code: 'INFANTRY', troopType: 'FOOT', quantity, hp: 100, attack: 30, defense: 10, ...extra });
const archers = (quantity: number, extra: Partial<SquadSetup> = {}): SquadSetup => ({ code: 'ARCHER', troopType: 'ARCHER', quantity, hp: 60, attack: 30, defense: 5, ...extra });
const trebuchets = (quantity: number, extra: Partial<SquadSetup> = {}): SquadSetup => ({ code: 'TREBUCHET', troopType: 'SIEGE', quantity, hp: 300, attack: 20, defense: 10, buildingDamage: 150, ...extra });

function battle(attacker: SquadSetup[], defender: SquadSetup[]): BattleState {
  const setup: BattleSetup = { seed: 'walls', attacker, defender, rules };
  return createBattle(setup);
}
function run(state: BattleState, ticks: number, auto: Array<0 | 1> = [0, 1]) {
  for (let i = 0; i < ticks && !state.result; i++) step(state, [], auto);
  return state;
}
const named = (state: BattleState, code: string) => state.squads.filter((squad) => squad.code === code);

describe('walls and the gate', () => {
  it('stop an army at the wall face, from either side', () => {
    const state = battle([foot(50, { x: 1300, y: 300 })], [...wall(), foot(50, { x: 1500, y: 300 }), centre]);
    // Both told to walk straight through; neither gets into the wall.
    step(state, [
      { side: 0, squadIds: [0], type: 'MOVE', x: 1700, y: 300 },
      { side: 1, squadIds: [6], type: 'MOVE', x: 1100, y: 300 },
    ]);
    run(state, 60, []);
    expect(state.squads[0].x).toBe(LINE - 30);
    expect(state.squads[6].x).toBe(LINE + 30);
    for (const squad of state.squads) if (!squad.structure) expect(barrierAt(state, squad.x, squad.y)).toBeNull();
    // Pressed against opposite faces they can't reach each other.
    expect(headCount(state.squads[0])).toBe(50);
    expect(headCount(state.squads[6])).toBe(50);
  });

  it('let shots fly over them', () => {
    const state = battle([archers(80, { x: 1250, y: 300 })], [...wall(), foot(40, { x: 1480, y: 300 }), centre]);
    step(state, [{ side: 0, squadIds: [0], type: 'ATTACK', targetId: 6 }, { side: 1, squadIds: [6], type: 'HOLD' }]);
    run(state, 100, []);
    expect(headCount(state.squads[6])).toBeLessThan(40);
    expect(state.squads[0].x).toBeLessThan(LINE - 30);
  });

  it('send an army shut out with no way round to break the gate, then through it to the centre', () => {
    const state = run(battle([foot(400, { x: 900, y: 200 })], [...wall(50000, 3000), centre, keep()]), 4000);
    const gate = named(state, 'GATE')[0];
    expect(gate.hpPool).toBe(0);
    // Only the gate fell: the army went for the weakest point, not the stretch in front of it.
    for (const stretch of named(state, 'WALL')) expect(stretch.hpPool).toBe(stretch.initialQuantity * stretch.unitHp);
    expect(state.result).toBe('VICTORY');
  });

  it('let anyone through a stretch that has fallen', () => {
    const fallen = wall();
    fallen[4] = { ...fallen[4], hp: 1 };
    const state = battle([trebuchets(10, { x: 1100, y: 1080 }), foot(30, { x: 1000, y: 200 })], [...fallen, centre, keep()]);
    step(state, [{ side: 0, squadIds: [0], type: 'ATTACK', targetId: 6 }]);
    run(state, 200, []);
    expect(state.squads[6].hpPool).toBe(0);
    // Ordered to a point inside, the soldiers go round by the breach at the bottom and arrive.
    step(state, [{ side: 0, squadIds: [1], type: 'MOVE', x: 1700, y: 200 }]);
    run(state, 400, []);
    expect(state.squads[1].x).toBe(1700);
    expect(state.squads[1].y).toBe(200);
  });

  it('fall to siege engines far sooner than to soldiers', () => {
    const ticksToBreak = (attacker: SquadSetup) => {
      const state = battle([attacker], [...wall(20000, 20000), centre, keep()]);
      let ticks = 0;
      while (named(state, 'GATE')[0].hpPool > 0 && ticks < 5000) {
        step(state, [], [0, 1]);
        ticks++;
      }
      return ticks;
    };
    expect(ticksToBreak(trebuchets(40, { x: 1000, y: 600 }))).toBeLessThan(ticksToBreak(foot(40, { x: 1000, y: 600 })) / 3);
  });

  it('keep the defence inside: the garrison can be shot but not ridden down', () => {
    const state = run(battle([foot(300, { x: 1000, y: 600 })], [...wall(10 ** 7, 10 ** 7), foot(100, { x: 1700, y: 600 }), centre]), 7000);
    // Out of time with the walls holding and nobody able to reach anybody: the defence keeps the city.
    expect(state.result).toBe('DEFEAT');
    expect(headCount(state.squads[6])).toBe(100);
  });

  it('are the same battle on every machine', () => {
    const make = () => run(battle([trebuchets(20, { x: 900, y: 500 }), foot(200), archers(150)], [...wall(8000, 5000), foot(120), archers(80), centre]), 2500);
    expect(stateHash(make())).toBe(stateHash(make()));
  });
});
