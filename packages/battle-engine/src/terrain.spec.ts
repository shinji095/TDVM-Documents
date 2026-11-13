import { describe, expect, it } from 'vitest';
import { createBattle, stateHash, step } from './engine';
import { DEFAULT_RULES } from './rules';
import { terrainAreas, terrainBlocked, type EncounterTerrain } from './terrain';

function encounter(terrain: EncounterTerrain, x = 660, y = 250) {
  const unit = { code: 'INFANTRY', troopType: 'FOOT', quantity: 1, hp: 100, attack: 1, defense: 1 };
  return createBattle({
    seed: 'terrain',
    rules: { ...DEFAULT_RULES, terrain, aggroRadius: 0 },
    attacker: [{ ...unit, x, y }],
    defender: [{ ...unit, x: 1950, y: 1150 }],
  });
}

describe('NPC battlefield terrain', () => {
  it.each(['camp', 'hunt', 'boss'] as const)('takes a pass across %s without entering obstacles', terrain => {
    const state = encounter(terrain, 240, 250);
    const order = { type: 'MOVE', side: 0, squadIds: [0], x: 1690, y: 250 } as const;
    step(state, [{ ...order, squadIds: [0] }]);
    const copy = JSON.parse(JSON.stringify(state)) as typeof state;
    for (let tick = 0; tick < 450 && state.squads[0].order.type !== 'IDLE'; tick++) {
      step(state);
      step(copy);
      expect(terrainBlocked(state.rules, state.squads[0].x, state.squads[0].y)).toBe(false);
    }
    expect(state.squads[0]).toMatchObject({ x: 1690, y: 250, order: { type: 'IDLE' } });
    expect(stateHash(copy)).toBe(stateHash(state));
  });

  it('rejects a destination in deep water', () => {
    const state = encounter('hunt');
    const [river] = terrainAreas(state.rules);
    step(state, [{ type: 'MOVE', side: 0, squadIds: [0], x: river.left + 1, y: river.top + 1 }]);
    expect(state.squads[0]).toMatchObject({ x: 660, y: 250, order: { type: 'IDLE' } });
  });

  it('slows a squad on the boss ramp', () => {
    const state = encounter('boss', 1100, 600);
    step(state, [{ type: 'MOVE', side: 0, squadIds: [0], x: 1650, y: 600 }]);
    expect(state.squads[0].x).toBe(1105);
  });
});
