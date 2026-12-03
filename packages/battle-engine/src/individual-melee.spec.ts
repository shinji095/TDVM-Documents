import { describe, expect, it } from 'vitest';
import { createBattle, DEFAULT_RULES, stateHash, step, type BattleSetup } from './index';

const pike = { code: 'PIKE', troopType: 'PIKE', quantity: 1, hp: 130, attack: 38, defense: 8, x: 700, y: 600 };
const rider = { ...pike, code: 'CAVALRY', troopType: 'CAVALRY', x: 747 };
const setup: BattleSetup = { attacker: [pike], defender: [rider], seed: 'contact',
  rules: { ...DEFAULT_RULES, individualMelee: true } };

describe('individual melee', () => {
  it('lands a blow two ticks after windup, including after a checkpoint', () => {
    const state = createBattle(setup);
    const events = step(state);
    expect(events).toContainEqual({ type: 'WINDUP', from: 0, to: 1 });
    const checkpoint = JSON.parse(JSON.stringify(state));
    expect(state.squads[1].hpPool).toBe(rider.hp);
    expect(step(state).some(e => e.type === 'STRIKE')).toBe(false);
    step(checkpoint);
    expect(step(state)).toEqual(step(checkpoint));
    expect(state.squads[1].hpPool).toBeLessThan(rider.hp);
    expect(stateHash(state)).toBe(stateHash(checkpoint));
  });

  it('cancels a winding attack when a soldier is ordered away', () => {
    const state = createBattle(setup);
    step(state);
    step(state, [{ side: 0, type: 'MOVE', squadIds: [0], x: 600, y: 600 }]);
    expect(step(state).some(e => e.type === 'STRIKE' && e.from === 0)).toBe(false);
  });

  it('keeps horses and foot soldiers apart while they close', () => {
    const state = createBattle({ ...setup, attacker: [pike, { ...pike, y: 562 }],
      defender: [{ ...rider, x: 920 }, { ...rider, x: 920, y: 562 }] });
    for (let i = 0; i < 80; i++) {
      step(state, [], [0, 1]);
      for (const a of state.squads) for (const b of state.squads.slice(a.id + 1)) {
        if (a.hpPool <= 0 || b.hpPool <= 0) continue;
        const radius = (s: typeof a) => s.troopType === 'CAVALRY' ? 17 : 13;
        expect(Math.hypot(a.x-b.x, a.y-b.y)).toBeGreaterThanOrEqual(radius(a)+radius(b));
      }
    }
  });
});

describe('rally standard', () => {
  const mission: BattleSetup = { ...setup, defender: [{ ...rider, x: 1600 }],
    rules: { ...setup.rules, rally: { x: 700, y: 600, radius: 70, required: 1, holdTicks: 3 } } };

  it('requires an uninterrupted hold and preserves progress through a replay checkpoint', () => {
    const state = createBattle(mission);
    step(state);
    expect(state.rallyTicks).toBe(1);
    state.squads[0].x = 610;
    step(state);
    expect(state.rallyTicks).toBe(0);
    state.squads[0].x = 700;
    step(state);
    const replay = structuredClone(state);
    for (const run of [state, replay]) {
      step(run);
      expect(run.result).toBeNull();
      step(run);
      expect(run.result).toBe('VICTORY');
    }
    expect(stateHash(state)).toBe(stateHash(replay));
  });

  it('requires the standard even if the enemy has been eliminated and ends when too few riders survive', () => {
    const state = createBattle(mission);
    state.squads[1].hpPool = 0;
    step(state);
    expect(state.result).toBeNull();
    state.squads[0].escaped = true;
    step(state);
    expect(state.result).toBe('DEFEAT');
  });
});
