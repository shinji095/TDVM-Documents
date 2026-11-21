import { describe, expect, it } from 'vitest';
import {
  ATTACKER, DEFENDER, DEFAULT_RULES, autoBattle, createBattle, headCount, outcomeOf, resumeBattle, runBattle, stateHash, step,
  type BattleEvent, type BattleSetup, type SquadSetup, type TimedCommand,
} from './index';

const rules = {
  ...DEFAULT_RULES,
  counters: { FOOT: { PIKE: 1250, ARCHER: 800 }, PIKE: { CAVALRY: 1250 }, ARCHER: { FOOT: 1250 }, CAVALRY: { FOOT: 1250, ARCHER: 1250, PIKE: 800 } },
};
const foot = (quantity: number): SquadSetup => ({ code: 'INFANTRY', troopType: 'FOOT', quantity, hp: 100, attack: 20, defense: 15 });
const archer = (quantity: number): SquadSetup => ({ code: 'ARCHER', troopType: 'ARCHER', quantity, hp: 60, attack: 25, defense: 5 });
const cavalry = (quantity: number): SquadSetup => ({ code: 'CAVALRY', troopType: 'CAVALRY', quantity, hp: 150, attack: 30, defense: 10 });
const setup = (attacker: SquadSetup[], defender: SquadSetup[], seed = 'seed'): BattleSetup => ({ seed, attacker, defender, rules });

const mixed = () => setup([foot(120), archer(80), cavalry(40)], [foot(100), archer(100), cavalry(30)]);
const log: TimedCommand[] = [
  { tick: 0, command: { side: ATTACKER, squadIds: [2], type: 'ATTACK', targetId: 4 } },
  { tick: 5, command: { side: ATTACKER, squadIds: [0], type: 'MOVE', x: 900, y: 300 } },
  { tick: 40, command: { side: ATTACKER, squadIds: [1], type: 'HOLD' } },
  { tick: 90, command: { side: ATTACKER, squadIds: [0], type: 'ATTACK', targetId: 3 } },
];

describe('determinism', () => {
  it('gives the same battle for the same seed and commands', () => {
    const first = runBattle(mixed(), log, { auto: [DEFENDER] });
    const second = runBattle(mixed(), log, { auto: [DEFENDER] });
    expect(second).toEqual(first);
  });

  it('agrees tick by tick, not just at the end', () => {
    const a = createBattle(mixed());
    const b = createBattle(mixed());
    for (let i = 0; i < 300 && !a.result; i++) {
      const now = log.filter((entry) => entry.tick === a.tick).map((entry) => entry.command);
      step(a, now, [DEFENDER]);
      step(b, now, [DEFENDER]);
      expect(stateHash(b)).toBe(stateHash(a));
    }
  });

  it('changes with the seed', () => {
    expect(autoBattle(setup([foot(100)], [foot(100)], 'one')).hash).not.toBe(autoBattle(setup([foot(100)], [foot(100)], 'two')).hash);
  });

  it('resumes from a stored checkpoint to the same end', () => {
    const whole = runBattle(mixed(), log, { auto: [DEFENDER] });
    const state = createBattle(mixed());
    while (state.tick < 60) step(state, log.filter((entry) => entry.tick === state.tick).map((entry) => entry.command), [DEFENDER]);
    const stored = JSON.parse(JSON.stringify(state));
    expect(outcomeOf(resumeBattle(stored, log, { auto: [DEFENDER] }))).toEqual(whole);
  });

  it('keeps every number whole', () => {
    const state = createBattle(mixed());
    for (let i = 0; i < 200 && !state.result; i++) step(state, [], [ATTACKER, DEFENDER]);
    for (const squad of state.squads) for (const value of [squad.x, squad.y, squad.hpPool, squad.cooldown]) expect(Number.isInteger(value)).toBe(true);
  });
});

describe('ending a battle', () => {
  it('lets the bigger army win and keeps the books straight', () => {
    const outcome = autoBattle(setup([foot(200)], [foot(100)]));
    expect(outcome.result).toBe('VICTORY');
    expect(outcome.defender.units).toEqual([{ code: 'INFANTRY', initial: 100, left: 0, lost: 100 }]);
    const mine = outcome.attacker.units[0];
    expect(mine.left).toBeGreaterThan(100);
    expect(mine.left + mine.lost).toBe(200);
  });

  it('is a victory at once against an empty field', () => {
    expect(autoBattle(setup([foot(10)], [])).result).toBe('VICTORY');
    expect(autoBattle(setup([foot(10)], [])).ticks).toBe(0);
  });

  it('gives the field to the defender when time runs out', () => {
    const outcome = runBattle(setup([foot(50)], [foot(50)]), [
      { tick: 0, command: { side: ATTACKER, squadIds: [0], type: 'HOLD' } },
      { tick: 0, command: { side: DEFENDER, squadIds: [1], type: 'HOLD' } },
    ]);
    expect(outcome.result).toBe('DEFEAT');
    expect(outcome.ticks).toBe(rules.maxTicks);
    expect(outcome.attacker.units[0].lost).toBe(0);
  });

  it('saves a squad that retreats off the field', () => {
    const outcome = runBattle(setup([foot(50)], [foot(500)]), [{ tick: 0, command: { side: ATTACKER, squadIds: [0], type: 'RETREAT' } }], { auto: [DEFENDER] });
    expect(outcome.result).toBe('DEFEAT');
    expect(outcome.attacker.units[0].left).toBe(50);
  });

  it('never lets keeping apart hold a crowd of squads out of reach of one enemy', () => {
    // Four squads closing on one: on a ring inside melee range they'd be under 60 apart, and
    // being shoved outward each tick once held them all just out of reach until time ran out.
    const big: SquadSetup = { code: 'WILD', troopType: 'MONSTER', quantity: 1400, hp: 308, attack: 60, defense: 18 };
    const strong = (code: string, troopType: string): SquadSetup => ({ code, troopType, quantity: 150, hp: 800, attack: 300, defense: 80 });
    const crowd = [strong('A', 'CAVALRY'), strong('B', 'FOOT'), strong('C', 'CAVALRY'), strong('D', 'FOOT')];
    const outcome = autoBattle(setup(crowd, [big]));
    expect(outcome.result).toBe('VICTORY');
    expect(outcome.ticks).toBeLessThan(rules.maxTicks / 2);
  });

  it('lets a whole army retreat together, and keeps friends from standing in one spot', () => {
    const together = runBattle(setup([foot(50), archer(50), cavalry(20)], [foot(500)]), [{ tick: 0, command: { side: ATTACKER, squadIds: [0, 1, 2], type: 'RETREAT' } }], { auto: [DEFENDER] });
    expect(together.attacker.units.map((unit) => unit.left)).toEqual([50, 50, 20]);

    const state = createBattle(setup([foot(50), foot(50), foot(50)], [foot(400)]));
    step(state, [{ side: ATTACKER, squadIds: [0, 1, 2], type: 'MOVE', x: 900, y: 600 }]);
    for (let i = 0; i < 150; i++) step(state);
    const [a, b, c] = state.squads;
    for (const [p, q] of [[a, b], [a, c], [b, c]]) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(30);
  });

  it('kills both when they fall in the same tick', () => {
    const one: SquadSetup = { code: 'INFANTRY', troopType: 'FOOT', quantity: 1, hp: 1, attack: 50, defense: 0 };
    expect(autoBattle(setup([one], [one])).result).toBe('DRAW');
  });

  it('reports a hero who falls, apart from the soldiers', () => {
    const hero: SquadSetup = { code: 'HERO', troopType: 'HERO', quantity: 1, hp: 300, attack: 40, defense: 10, heroId: 'hero-1' };
    const outcome = autoBattle(setup([hero], [foot(200)]));
    expect(outcome.attacker.heroesDown).toEqual(['hero-1']);
    expect(outcome.attacker.units).toEqual([]);
  });

  it('hands a dropped player over to the computer', () => {
    const idle = runBattle(setup([foot(200)], [foot(100)]), [], { auto: [DEFENDER], autoFromTick: 30 });
    expect(idle.result).toBe('VICTORY');
  });
});

describe('commands', () => {
  it('ignores orders for the other side, for the dead and for nonsense', () => {
    const state = createBattle(setup([foot(10)], [foot(10)]));
    const before = stateHash(state);
    step(state, [
      { side: ATTACKER, squadIds: [1], type: 'RETREAT' },
      { side: ATTACKER, squadIds: [0], type: 'ATTACK', targetId: 0 },
      { side: ATTACKER, squadIds: [0], type: 'ATTACK', targetId: 99 },
      { side: ATTACKER, squadIds: [0], type: 'MOVE', x: NaN, y: 3 },
      { side: ATTACKER, squadIds: [42, -1], type: 'HOLD' },
      null as any,
      { side: ATTACKER } as any,
    ]);
    const untouched = createBattle(setup([foot(10)], [foot(10)]));
    step(untouched);
    expect(stateHash(state)).toBe(stateHash(untouched));
    expect(stateHash(state)).not.toBe(before);
  });

  it('keeps a moving squad inside the field', () => {
    const state = createBattle(setup([cavalry(10)], [foot(10)]));
    step(state, [{ side: ATTACKER, squadIds: [0], type: 'MOVE', x: -500, y: 99999 }]);
    expect(state.squads[0].order).toEqual({ type: 'MOVE', x: 0, y: rules.height });
  });

  it('sends a squad at the enemy it was told to attack, not the one it would pick', () => {
    const firstHit = (commands: TimedCommand[]) => {
      const state = createBattle(setup([cavalry(60)], [foot(100), archer(100)]));
      for (;;) {
        const now = commands.filter((entry) => entry.tick === state.tick).map((entry) => entry.command);
        const strike = step(state, now, [ATTACKER]).find((event) => event.type === 'STRIKE' && event.from === 0);
        if (strike && strike.type === 'STRIKE') return strike.to;
      }
    };
    // Left alone the cavalry ride for the foot; ordered, they go wherever they are sent.
    expect(firstHit([])).toBe(1);
    expect(firstHit([{ tick: 0, command: { side: ATTACKER, squadIds: [0], type: 'ATTACK', targetId: 2 } }])).toBe(2);
    expect(runBattle(setup([cavalry(60)], [foot(100), archer(100)]), [{ tick: 0, command: { side: ATTACKER, squadIds: [0], type: 'ATTACK', targetId: 2 } }], { auto: [ATTACKER] }).hash)
      .not.toBe(autoBattle(setup([cavalry(60)], [foot(100), archer(100)])).hash);
  });
});

describe('the field', () => {
  it('lets shooters hit before the enemy reaches them, and cavalry outrun foot', () => {
    const state = createBattle(setup([archer(50), cavalry(50), foot(50)], [foot(300)]));
    const start = state.squads.map((squad) => squad.x);
    for (let i = 0; i < 40; i++) step(state, [{ side: ATTACKER, squadIds: [1, 2], type: 'MOVE', x: 1000, y: 600 }]);
    expect(state.squads[1].x - start[1]).toBeGreaterThan(state.squads[2].x - start[2]);

    const volley = createBattle(setup([archer(50)], [foot(300)]));
    let first: BattleEvent | undefined;
    while (!first && !volley.result) first = step(volley, [], [ATTACKER, DEFENDER]).find((event) => event.type === 'STRIKE');
    expect(first).toMatchObject({ type: 'STRIKE', from: 0, to: 1 });
    expect(volley.squads[0].hpPool).toBe(50 * 60);
  });

  it('counts heads as health rounded up', () => {
    const state = createBattle(setup([foot(10)], [foot(10)]));
    state.squads[0].hpPool = 901;
    expect(headCount(state.squads[0])).toBe(10);
    state.squads[0].hpPool = 900;
    expect(headCount(state.squads[0])).toBe(9);
  });
});

describe('closing in', () => {
  it('closes the last pace on a slant instead of standing one out of reach', () => {
    const state = createBattle(setup([foot(10)], [foot(10)]));
    const [a, b] = state.squads;
    a.x = 1071; a.y = 536; b.x = 1105; b.y = 513;
    step(state, [{ side: ATTACKER, squadIds: [0], type: 'ATTACK', targetId: 1 }, { side: DEFENDER, squadIds: [1], type: 'HOLD' }]);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(41.1);
  });
});

describe('advance orders', () => {
  it('engages in range without discarding the destination and resumes after the enemy falls', () => {
    const state = createBattle(setup(
      [{ ...foot(50), x: 400, y: 400, attack: 1000 }],
      [{ ...foot(1), x: 410, y: 400 }, { ...foot(1), x: 1800, y: 1100 }],
    ));
    const squad = state.squads[0];
    const destination = { x: 560, y: 400 };
    const events = step(state, [{ side: ATTACKER, squadIds: [0], type: 'ADVANCE', ...destination }]);
    expect(events).toContainEqual(expect.objectContaining({ type: 'STRIKE', from: 0, to: 1 }));
    expect(squad).toMatchObject({ x: 400, order: { type: 'ADVANCE', ...destination } });
    const replay = JSON.parse(JSON.stringify(state)) as typeof state;
    for (let tick = 0; tick < 100 && squad.order.type !== 'IDLE'; tick++) {
      step(state);
      step(replay);
    }
    expect(squad).toMatchObject({ ...destination, order: { type: 'IDLE' } });
    expect(stateHash(replay)).toBe(stateHash(state));
  });
});
