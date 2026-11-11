import { describe, expect, it } from 'vitest';
import {
  ATTACKER, DEFENDER, DEFAULT_RULES, createBattle, ownerOutcome, stateHash, step,
  type BattleSetup, type BattleState, type SquadSetup,
} from './index';

const rules = { ...DEFAULT_RULES, counters: {} };
const foot = (quantity: number, owner?: string): SquadSetup => ({ code: 'INFANTRY', troopType: 'FOOT', quantity, hp: 100, attack: 20, defense: 15, ...(owner ? { owner } : {}) });
const ram = (quantity: number, owner: string): SquadSetup => ({ code: 'TREBUCHET', troopType: 'SIEGE', quantity, hp: 260, attack: 30, defense: 15, buildingDamage: 150, owner });
const tower = (y: number): SquadSetup => ({ code: 'TOWER', troopType: 'TOWER', structure: 'TOWER', quantity: 1, hp: 4000, attack: 300, defense: 40, x: 1700, y });
const centre: SquadSetup = { code: 'CENTER', troopType: 'CENTER', structure: 'CENTER', quantity: 1, hp: 3000, attack: 0, defense: 60, x: 1900, y: 600 };
const run = (state: BattleState, limit = 6000) => { while (!state.result && state.tick < limit) step(state, [], [ATTACKER, DEFENDER]); return state; };

describe('a battle several players share', () => {
  it('lets each player move only their own army', () => {
    const state = createBattle({ seed: 's', rules, attacker: [foot(50, 'a'), foot(50, 'b')], defender: [foot(50)] });
    step(state, [{ side: ATTACKER, owner: 'a', squadIds: [0, 1], type: 'HOLD' }]);
    expect(state.squads[0].order.type).toBe('HOLD');
    expect(state.squads[1].order.type).toBe('IDLE');
  });

  it('brings a late army in at its own edge, numbered after everyone', () => {
    const state = createBattle({ seed: 's', rules, attacker: [foot(50, 'a')], defender: [foot(50)] });
    const events = step(state, [{ side: DEFENDER, owner: 'late', squadIds: [], type: 'JOIN', squads: [foot(30), foot(20)] }]);
    expect(events.find((event) => event.type === 'JOINED')).toMatchObject({ side: DEFENDER, owner: 'late', squadIds: [2, 3] });
    expect(state.squads[2]).toMatchObject({ side: DEFENDER, owner: 'late', initialQuantity: 30 });
    expect(state.squads[2].x).toBeGreaterThan(rules.width - 100);
  });

  it('leaves an army alone while its player commands it, and fights it for them otherwise', () => {
    const state = createBattle({ seed: 's', rules, attacker: [foot(50, 'a'), foot(50, 'b')], defender: [foot(50)] });
    step(state, [{ side: ATTACKER, owner: 'a', squadIds: [], type: 'COMMAND', manual: true }], [ATTACKER, DEFENDER]);
    expect(state.commanders).toEqual(['a']);
    expect(state.squads[0].order.type).toBe('IDLE');
    expect(state.squads[1].order.type).toBe('ATTACK');
    const before = stateHash(state);
    step(state, [{ side: ATTACKER, owner: 'a', squadIds: [], type: 'COMMAND', manual: false }]);
    expect(state.commanders).toEqual([]);
    expect(stateHash(state)).not.toBe(before);
  });

  it('counts each army its own kills and losses', () => {
    const state = run(createBattle({ seed: 's', rules, attacker: [foot(150, 'a'), foot(150, 'b')], defender: [foot(120)] }));
    expect(state.result).toBe('VICTORY');
    const a = ownerOutcome(state, 'a');
    const b = ownerOutcome(state, 'b');
    expect((a.killed.INFANTRY ?? 0) + (b.killed.INFANTRY ?? 0)).toBe(120);
    expect(a.units[0].initial).toBe(150);
  });
});

describe('a siege', () => {
  const siege = (attacker: SquadSetup[], defender: SquadSetup[]): BattleSetup => ({ seed: 'siege', rules: { ...rules, maxTicks: 6000 }, attacker, defender: [...defender, tower(400), tower(800), centre] });

  it('is won by knocking down the centre, armies or not', () => {
    const state = run(createBattle(siege([ram(20, 'a'), foot(400, 'a')], [foot(300)])));
    const middle = state.squads.find((squad) => squad.structure === 'CENTER')!;
    expect(state.result).toBe('VICTORY');
    expect(middle.hpPool === 0 || state.squads.filter((squad) => squad.side === DEFENDER && !squad.structure).every((squad) => squad.hpPool === 0)).toBe(true);
  });

  it('is won by killing every defender even with the towers standing', () => {
    const state = run(createBattle(siege([foot(800, 'a')], [foot(60)])));
    expect(state.result).toBe('VICTORY');
    expect(state.squads.some((squad) => squad.structure === 'TOWER' && squad.hpPool > 0)).toBe(true);
  });

  it('has towers that shoot and never move, and walls nobody can order about', () => {
    const state = createBattle(siege([foot(100, 'a')], [foot(10)]));
    const [x, y] = [state.squads[2].x, state.squads[2].y];
    step(state, [{ side: DEFENDER, squadIds: [2, 4], type: 'MOVE', x: 0, y: 0 }]);
    expect(state.squads[2].order.type).toBe('IDLE');
    state.squads[0].x = 1500; state.squads[0].y = 400;
    let shot = false;
    for (let i = 0; i < 30 && !shot; i++) shot = step(state, [{ side: ATTACKER, owner: 'a', squadIds: [0], type: 'HOLD' }]).some((event) => event.type === 'STRIKE' && event.from === 2);
    expect(shot).toBe(true);
    expect([state.squads[2].x, state.squads[2].y]).toEqual([x, y]);
  });

  it('goes to the defence when time runs out', () => {
    const setup = siege([foot(50, 'a')], [foot(50)]);
    setup.rules.maxTicks = 100;
    const state = createBattle(setup);
    while (!state.result) step(state, [{ side: ATTACKER, owner: 'a', squadIds: [0], type: 'HOLD' }, { side: DEFENDER, squadIds: [1], type: 'HOLD' }]);
    expect(state.result).toBe('DEFEAT');
  });
});
