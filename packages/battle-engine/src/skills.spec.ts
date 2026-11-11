import { describe, expect, it } from 'vitest';
import {
  ATTACKER, DEFENDER, DEFAULT_RULES, autoBattle, createBattle, effectiveStat, outcomeOf, runBattle, stateHash, step,
  type BattleSetup, type SkillSetup, type SquadSetup,
} from './index';

const rules = { ...DEFAULT_RULES, counters: {} };
const foot = (quantity: number): SquadSetup => ({ code: 'INFANTRY', troopType: 'FOOT', quantity, hp: 100, attack: 20, defense: 15 });
const charge: SkillSetup = { code: 'CHARGE', mp: 40, cooldownTicks: 300, durationTicks: 150, radius: 250, attackPermille: 500, defensePermille: 0, healPermille: 0 };
const medic: SkillSetup = { code: 'MEDIC', mp: 30, cooldownTicks: 300, durationTicks: 0, radius: 250, attackPermille: 0, defensePermille: 0, healPermille: 300 };
const hero = (skills: SkillSetup[], mp = 100): SquadSetup => ({
  code: 'HERO', troopType: 'HERO', quantity: 1, hp: 2000, attack: 40, defense: 10, heroId: 'h1', mp, maxMp: 100, skills,
});
const setup = (attacker: SquadSetup[], defender: SquadSetup[]): BattleSetup => ({ seed: 's', attacker, defender, rules });

describe('skills', () => {
  it('spends mana, starts the cooldown and buffs friends in the circle only', () => {
    const state = createBattle(setup([hero([charge]), foot(100), foot(100)], [foot(100)]));
    const [h, near, far] = state.squads;
    far.y = 0; far.x = 0; near.x = h.x; near.y = h.y + 100;
    const events = step(state, [{ side: ATTACKER, squadIds: [0], type: 'CAST', skill: 0, x: h.x, y: h.y }]);
    expect(events.find((event) => event.type === 'CAST')).toMatchObject({ heroSquadId: 0, skill: 'CHARGE' });
    expect(h.mp).toBe(60);
    expect(h.skills![0].cooldown).toBeGreaterThan(290);
    expect(effectiveStat(near, 'attack')).toBe(30);
    expect(effectiveStat(far, 'attack')).toBe(20);
  });

  it('refuses a cast on cooldown, without mana, or by the wrong side', () => {
    const state = createBattle(setup([hero([charge], 50)], [foot(100)]));
    step(state, [{ side: DEFENDER, squadIds: [0], type: 'CAST', skill: 0, x: 0, y: 0 }]);
    expect(state.squads[0].mp).toBe(50);
    step(state, [{ side: ATTACKER, squadIds: [0], type: 'CAST', skill: 0, x: 0, y: 0 }]);
    expect(state.squads[0].mp).toBe(10);
    const again = step(state, [{ side: ATTACKER, squadIds: [0], type: 'CAST', skill: 0, x: 0, y: 0 }]);
    expect(again.some((event) => event.type === 'CAST')).toBe(false);
    expect(step(state, [{ side: ATTACKER, squadIds: [0], type: 'CAST', skill: 7, x: 0, y: 0 }]).some((e) => e.type === 'CAST')).toBe(false);
  });

  it('wears off when its time is up', () => {
    const state = createBattle(setup([hero([charge]), foot(10)], [foot(10)]));
    state.squads[1].x = state.squads[0].x; state.squads[1].y = state.squads[0].y + 50;
    step(state, [{ side: ATTACKER, squadIds: [0], type: 'CAST', skill: 0, x: state.squads[0].x, y: state.squads[0].y }]);
    for (let i = 0; i < 149; i++) step(state, [{ side: ATTACKER, squadIds: [0, 1], type: 'HOLD' }]);
    expect(state.squads[1].buffs).toHaveLength(1);
    step(state);
    step(state);
    expect(state.squads[1].buffs).toHaveLength(0);
  });

  it('heals, but never past full strength', () => {
    const state = createBattle(setup([hero([medic]), foot(10)], [foot(10)]));
    const soldiers = state.squads[1];
    soldiers.x = state.squads[0].x; soldiers.y = state.squads[0].y;
    soldiers.hpPool = 500;
    step(state, [{ side: ATTACKER, squadIds: [0], type: 'CAST', skill: 0, x: soldiers.x, y: soldiers.y }]);
    expect(soldiers.hpPool).toBe(800);
    state.squads[0].skills![0].cooldown = 0;
    step(state, [{ side: ATTACKER, squadIds: [0], type: 'CAST', skill: 0, x: soldiers.x, y: soldiers.y }]);
    expect(soldiers.hpPool).toBe(1000);
  });

  it('lands at the edge of reach when aimed too far', () => {
    const state = createBattle(setup([hero([charge])], [foot(10)]));
    const events = step(state, [{ side: ATTACKER, squadIds: [0], type: 'CAST', skill: 0, x: 2000, y: state.squads[0].y }]);
    const event = events.find((e) => e.type === 'CAST');
    expect(event && event.type === 'CAST' && event.x - state.squads[0].x).toBeLessThanOrEqual(rules.castRange + 15);
  });

  it('makes a buffed army win more, and the computer casts for a side it commands', () => {
    // A hero who can't fight much himself, so only the skill tells the two apart.
    const weak = (skills: SkillSetup[]): SquadSetup => ({ ...hero(skills), hp: 5000, attack: 1, defense: 200 });
    const hard = (quantity: number): SquadSetup => ({ code: 'INFANTRY', troopType: 'FOOT', quantity, hp: 3, attack: 80, defense: 10 });
    const army = (skills: SkillSetup[]) => setup([weak(skills), hard(400)], [hard(440)]);
    const plain = autoBattle(army([]));
    const buffed = autoBattle(army([charge]));
    // The soldiers' first blow, once the computer has cast for them, lands half as hard again.
    const firstBlow = (skills: SkillSetup[]) => {
      const state = createBattle(army(skills));
      for (;;) {
        const blow = step(state, [], [ATTACKER, DEFENDER]).find((event) => event.type === 'STRIKE' && event.from === 1);
        if (blow && blow.type === 'STRIKE') return blow.damage;
      }
    };
    expect(firstBlow([charge])).toBeGreaterThan(firstBlow([]) * 1.4);
    expect(buffed.result).toBe('VICTORY');
    expect(plain.result).toBe('VICTORY');
    expect(buffed.attacker.heroes[0]).toMatchObject({ heroId: 'h1', down: false });
    expect(buffed.attacker.heroes[0].mp).toBeLessThan(100);
  });

  it('keeps casting battles deterministic and in the hash', () => {
    const one = () => runBattle(setup([hero([charge, medic]), foot(100)], [foot(120)]), [], { auto: [ATTACKER, DEFENDER] });
    expect(one()).toEqual(one());
    const a = createBattle(setup([hero([charge])], [foot(10)]));
    const b = createBattle(setup([hero([charge])], [foot(10)]));
    step(a, [{ side: ATTACKER, squadIds: [0], type: 'CAST', skill: 0, x: 0, y: 0 }]);
    step(b);
    expect(stateHash(a)).not.toBe(stateHash(b));
  });

  it('still plays a battle stored before skills existed', () => {
    const state = createBattle(setup([foot(50)], [foot(40)]));
    for (const squad of state.squads) { delete squad.buffs; }
    while (!state.result) step(state, [], [ATTACKER, DEFENDER]);
    expect(outcomeOf(state).result).toBe('VICTORY');
  });
});
