import { describe, expect, it } from 'vitest';
import { createBattle, stateHash, step } from './engine';
import { CZ_HIGHLANDS_SIZE, czSiegeLayout } from './cz-siege';
import { CZ_HIGHLANDS_STAIRS, czStairAt, czStairPoint } from './cz-stairs';
import { DEFAULT_RULES } from './rules';
import { terrainAreas, terrainBlocked, terrainCrossing, terrainSpeed, type EncounterTerrain } from './terrain';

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
    expect(state.squads[0].x).toBe(1100 + Math.floor(DEFAULT_RULES.profiles.FOOT.speed * .65));
  });

  it('starts at the two ends of the legacy CZ field and passes the gates only as they open', () => {
    const unit = { code: 'INFANTRY', troopType: 'FOOT', quantity: 1, hp: 100, attack: 1, defense: 1 };
    const rules = { ...DEFAULT_RULES, terrain: 'cz-siege' as const, aggroRadius: 0 };
    const fort = czSiegeLayout(rules, 4);
    const state = createBattle({
      seed: 'cz-siege', rules, attacker: [unit],
      defender: [
        ...fort.gates.map((gate) => ({ ...unit, ...gate, code: 'GATE', troopType: 'GATE', structure: 'GATE' as const, attack: 0 })),
        { ...unit, ...fort.keep, code: 'CENTER', troopType: 'CENTER', structure: 'CENTER', attack: 0 }, unit,
      ],
    });
    const [army, outer, inner, , defenders] = state.squads;
    expect(army.x).toBeLessThan(outer.x);
    expect(defenders.x).toBeGreaterThan(rules.width * .855);
    const finish = { x: fort.keep.x - 80, y: outer.y };
    step(state, [{ type: 'MOVE', side: 0, squadIds: [0], ...finish }]);
    for (const gate of [outer, inner]) {
      for (let tick = 0; tick < 200; tick++) {
        step(state);
        expect(terrainBlocked(rules, army.x, army.y)).toBe(false);
      }
      expect(army).toMatchObject({ x: gate.x - (rules.wallThickness ?? 30), y: gate.y });
      gate.hpPool = 0;
    }
    for (let tick = 0; tick < 200; tick++) step(state);
    expect(army).toMatchObject({ ...finish, order: { type: 'IDLE' } });
  });

  it.each([
    { side: 'north', x: .6, y: .06 },
    { side: 'south', x: .37, y: .94 },
    { side: 'east', x: .94, y: .385 },
    { side: 'west', x: .06, y: .512 },
  ])('passes the staggered outer opening and inner stairs in both directions from $side', ({ x, y, side }) => {
    const army = { code: 'INFANTRY', troopType: 'FOOT', quantity: 1, hp: 100, attack: 1, defense: 1 };
    const rules = { ...DEFAULT_RULES, ...CZ_HIGHLANDS_SIZE, terrain: 'cz-highlands' as const, aggroRadius: 0 };
    const start = { x: Math.round(rules.width * x), y: Math.round(rules.height * y) };
    const inner = { x: rules.width / 2, y: Math.round(rules.height * .51) };
    const state = createBattle({
      seed: 'highland-stairs', rules, attacker: [{ ...army, ...start }],
      defender: [{ ...army, x: rules.width - 80, y: rules.height - 80 }],
    });
    for (const destination of [inner, start]) {
      let usedStairs = false;
      step(state, [{ type: 'MOVE', side: 0, squadIds: [0], ...destination }]);
      for (let tick = 0; tick < 550 && state.squads[0].order.type !== 'IDLE'; tick++) {
        step(state);
        const { x, y } = state.squads[0];
        expect(terrainBlocked(rules, x, y)).toBe(false);
        usedStairs ||= czStairAt(rules, x, y)?.stair.side === side;
      }
      expect(state.squads[0]).toMatchObject({ ...destination, order: { type: 'IDLE' } });
      expect(usedStairs).toBe(true);
    }
  });

  it.each(CZ_HIGHLANDS_STAIRS)('keeps three lanes walkable along the whole painted $side flight', stair => {
    const rules = { ...DEFAULT_RULES, ...CZ_HIGHLANDS_SIZE, terrain: 'cz-highlands' as const };
    const world = (t: number, lane: number) => {
      const p = czStairPoint(stair, t, lane);
      return { x: p.x * 4, y: p.y * 4 };
    };
    for (const lane of [-.6, 0, .6]) {
      expect(terrainCrossing(rules, world(0, lane), world(1, lane))).toBe(false);
      for (const progress of [.05, .35, .75, .95]) {
        const p = world(progress, lane);
        expect(czStairAt(rules, p.x, p.y)?.progress).toBeCloseTo(progress, 7);
        expect(terrainBlocked(rules, p.x, p.y)).toBe(false);
      }
    }
    if (!stair.apronX) return;
    expect(terrainCrossing(rules, world(.5, 0), world(.5, 2))).toBe(true);
    const squad = encounter('cz-highlands').squads[0];
    expect(terrainSpeed(rules, { ...squad, ...world(.5, .6) }, 20)).toBe(13);
    const yard = { x: (stair.side === 'west' ? 301 : 886) * 4, y: 312 * 4 };
    expect(terrainSpeed(rules, { ...squad, ...yard }, 20)).toBe(20);
  });

  it.each(['keep', 0, 1, 2, 3] as const)('lets a commanded hero reach and repeatedly strike highland target %s', target => {
    const rules = { ...DEFAULT_RULES, ...CZ_HIGHLANDS_SIZE, terrain: 'cz-highlands' as const, aggroRadius: 0 };
    const fort = czSiegeLayout(rules, 4);
    const position = target === 'keep' ? fort.keep : fort.towers[target];
    const state = createBattle({
      seed: 'hero-siege', rules,
      attacker: [{ code: 'HERO', troopType: 'HERO', heroId: 'h1', quantity: 1, hp: 5100, attack: 300, defense: 55 }],
      defender: [
        { code: 'TARGET', troopType: target === 'keep' ? 'CENTER' : 'TOWER', structure: target === 'keep' ? 'CENTER' : 'TOWER',
          quantity: 1, hp: 100000, attack: 0, defense: 60, ...position },
        { code: 'GUARD', troopType: 'FOOT', quantity: 1, hp: 100000, attack: 0, defense: 0, x: 4700, y: 2800 },
      ],
    });
    const startHp = state.squads[1].hpPool;
    let strikes = 0;
    for (let tick = 0; tick < 600; tick++) {
      const commands = tick === 0 ? [{ type: 'ATTACK' as const, side: 0 as const, squadIds: [0], targetId: 1 }] : [];
      strikes += step(state, commands).filter(event => event.type === 'STRIKE' && event.from === 0 && event.to === 1).length;
      expect(terrainBlocked(rules, state.squads[0].x, state.squads[0].y)).toBe(false);
    }
    expect(strikes).toBeGreaterThan(3);
    expect(state.squads[1].hpPool).toBeLessThan(startHp);
    expect(state.squads[0].order).toEqual({ type: 'ATTACK', targetId: 1 });
  });

  it.each([[335, 280, 364], [854, 794, 881]])('routes through the boss bridge near y=%i', (y, deckTop, deckBottom) => {
    const state = encounter('boss-river', 240, y + 90);
    step(state, [{ type: 'MOVE', side: 0, squadIds: [0], x: 1690, y: y + 90 }]);
    const crossedAt: number[] = [];
    for (let tick = 0; tick < 470 && state.squads[0].order.type !== 'IDLE'; tick++) {
      const previousX = state.squads[0].x;
      step(state);
      const { x, y: positionY } = state.squads[0];
      expect(terrainBlocked(state.rules, x, positionY)).toBe(false);
      if (previousX < 960 && x >= 960) crossedAt.push(positionY);
    }
    expect(crossedAt).toHaveLength(1);
    expect(crossedAt[0]).toBeGreaterThan(deckTop);
    expect(crossedAt[0]).toBeLessThan(deckBottom);
    expect(state.squads[0]).toMatchObject({ x: 1690, y: y + 90, order: { type: 'IDLE' } });
  });
});
