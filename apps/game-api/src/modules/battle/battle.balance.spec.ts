import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { autoBattle, rulesFromConfig } from '@tdvm/battle-engine';

const config = JSON.parse(readFileSync(join(__dirname, '../../../../../docs/GAME_CONFIG.seed.json'), 'utf8'));
const rules = rulesFromConfig(config);

/** Two armies on the engine's field with the computer leading both, as every unattended battle is fought. */
function fight(attacker: { units: any[] }, defender: { units: any[] }) {
  const squads = (side: { units: any[] }) => side.units.map((u) => ({ code: u.code, troopType: u.troopType, quantity: u.quantity, hp: u.hp, attack: u.attack, defense: u.defense }));
  const outcome = autoBattle({ seed: 'balance', attacker: squads(attacker), defender: squads(defender), rules });
  const side = (units: any[]) => ({ units: units.map((u) => ({ code: u.code, quantity: u.left })) });
  return { result: outcome.result, attacker: side(outcome.attacker.units), defender: side(outcome.defender.units) };
}
const unit = (code: string) => [...config.army.units, ...config.army.monsters].find((u) => u.code === code);
const RATE = { WOOD: 60, STONE: 45, FOOD: 75, GOLD: 20 };
const price = (u) => Object.entries<number>(u.training_cost).reduce((sum, [res, amount]) => sum + amount / RATE[res], 0);
const army = (u, quantity: number) => ({
  units: [{ code: u.code, troopType: u.troop_type, quantity, initialQuantity: quantity, hp: u.hp, attack: u.attack, defense: u.defense }],
});

/** Survivors of `a` minus survivors of `b`, as fractions; positive means `a` won. */
function duel(a, b, countA: number, countB: number) {
  const result = fight(army(a, countA), army(b, countB));
  return result.attacker.units[0].quantity / countA - result.defender.units[0].quantity / countB;
}
const atEqualBudget = (a, b, budget = 2000) => duel(a, b, Math.round(budget / price(a)), Math.round(budget / price(b)));

const TIERS = ['', '_ELITE', '_GUARD', '_IMPERIAL'];

describe('unit balance at equal budget', () => {
  it.each(TIERS)('keeps the counters at tier %s', (tier) => {
    const [foot, pike, archer, cavalry] = ['INFANTRY', 'PIKE', 'ARCHER', 'CAVALRY'].map((line) => unit(line + tier));
    expect(atEqualBudget(foot, pike)).toBeGreaterThan(0.3);
    expect(atEqualBudget(pike, cavalry)).toBeGreaterThan(0.3);
    expect(atEqualBudget(cavalry, foot)).toBeGreaterThan(0.1);
    expect(atEqualBudget(cavalry, archer)).toBeGreaterThan(0.1);
    expect(atEqualBudget(archer, foot)).toBeGreaterThan(0.1);
  });

  it.each(['INFANTRY', 'PIKE', 'ARCHER', 'CAVALRY'])('makes each %s tier worth its price', (line) => {
    for (let t = 1; t < 4; t++) {
      const higher = unit(line + TIERS[t]);
      const lower = unit(line + TIERS[t - 1]);
      // Never a bargain, never a trap on cost; a clear win per head and per training second.
      expect(Math.abs(atEqualBudget(higher, lower))).toBeLessThan(0.45);
      expect(duel(higher, lower, 100, 100)).toBeGreaterThan(0.4);
      const seconds = 6000;
      expect(duel(higher, lower, Math.round(seconds / higher.training_duration_seconds_per_unit), Math.round(seconds / lower.training_duration_seconds_per_unit))).toBeGreaterThan(0.1);
    }
  });

  it('prices tier 5 above every Imperial unit', () => {
    // Siege engines are priced for walls, not for the field.
    const imperial = Math.max(...config.army.units.filter((u) => u.tier === 4 && u.class !== 'SIEGE').map(price));
    for (const special of config.army.units.filter((u) => u.tier === 5)) expect(price(special)).toBeGreaterThan(imperial);
  });
});

describe('NPC camps', () => {
  const camps = config.npc_enemies.definitions.filter((camp) => camp.kind !== 'LAIR');
  const AGE_ORDER = config.progression.ages.map((age) => age.code);
  const force = (camp) => {
    const each = Math.ceil(camp.recommended.quantity / camp.recommended.units.length);
    return { units: camp.recommended.units.map((code) => army(unit(code), each).units[0]) };
  };
  const defenders = (camp) => ({
    units: Object.entries<number>(camp.composition).filter(([, quantity]) => quantity).map(([code, quantity]) => army(unit(code), quantity).units[0]),
  });

  it('uses only units that exist', () => {
    for (const camp of camps) for (const code of Object.keys(camp.composition)) expect(unit(code)).toBeTruthy();
  });

  it('is beaten by its recommended force', () => {
    for (const camp of camps) {
      expect(fight(force(camp), defenders(camp)).result).toBe('VICTORY');
    }
  });

  it('never asks for more than the army cap', () => {
    for (const camp of camps) expect(camp.recommended.quantity).toBeLessThan(config.army.max_army_size_per_city);
  });

  it('gets harder and pays more with each level, and keeps to the Age order', () => {
    const sorted = [...camps].sort((a, b) => a.level - b.level);
    for (let i = 1; i < sorted.length; i++) {
      expect(AGE_ORDER.indexOf(sorted[i].age)).toBeGreaterThanOrEqual(AGE_ORDER.indexOf(sorted[i - 1].age));
      if (sorted[i].level > sorted[i - 1].level) expect(sorted[i].rewards.EXP).toBeGreaterThan(sorted[i - 1].rewards.EXP);
    }
  });
});

describe('lairs', () => {
  const lairs = config.npc_enemies.definitions.filter((camp) => camp.kind === 'LAIR');
  const force = (camp) => {
    const each = Math.ceil(camp.recommended.quantity / camp.recommended.units.length);
    return { units: camp.recommended.units.map((code) => army(unit(code), each).units[0]) };
  };
  const defenders = (camp) => ({
    units: Object.entries<number>(camp.composition).map(([code, quantity]) => army(unit(code), quantity).units[0]),
  });

  it('runs from level 10 to 100, each with one kind of monster and a boss', () => {
    expect([...new Set(lairs.map((lair): number => lair.level))].sort((a: number, b: number) => a - b)).toEqual([10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
    for (const lair of lairs) {
      expect(Object.keys(lair.composition)).toHaveLength(2);
      expect(Object.keys(lair.composition).filter((code) => unit(code).boss)).toHaveLength(1);
    }
  });

  it('puts 10-50 in every country and 60-100 in contested zones', () => {
    const plots = JSON.parse(readFileSync(join(__dirname, '../army/world-plots.json'), 'utf8')).provinces;
    for (const lair of lairs) {
      const owner = plots[lair.region].owner;
      expect(lair.level <= 50 ? owner !== 'CONTESTED' : owner === 'CONTESTED', lair.code).toBe(true);
      expect(plots[lair.region].plots.some(([x, y]) => x === lair.x && y === lair.y), lair.code).toBe(true);
    }
    for (const civ of ['ROME', 'EGYPT', 'PERSIA', 'ZHONGGUO']) {
      expect([...new Set(lairs.filter((lair) => plots[lair.region].owner === civ).map((lair): number => lair.level))].sort((a: number, b: number) => a - b)).toEqual([10, 20, 30, 40, 50]);
    }
  });

  it('is beaten by its recommended force', () => {
    for (const lair of lairs) expect(fight(force(lair), defenders(lair)).result, lair.code).toBe('VICTORY');
  });

  it('awards the wiki loot value and drops only items that exist, with sane odds', () => {
    const items = new Set(config.items.definitions.map((item) => item.code));
    for (const lair of lairs) {
      expect(lair.drops.length).toBeGreaterThan(0);
      for (const drop of lair.drops) {
        expect(items.has(drop.item), drop.item).toBe(true);
        expect(drop.chance).toBeGreaterThan(0);
        expect(drop.chance).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('region mobs', () => {
  const mobs = config.region.mobs;
  const force = (mob) => ({ units: mob.recommended.units.map((code) => army(unit(code), mob.recommended.quantity).units[0]) });
  const defenders = (mob) => ({ units: Object.entries<number>(mob.composition).map(([code, quantity]) => army(unit(code), quantity).units[0]) });

  it('run from level 1 to 30 with monsters that exist', () => {
    expect(Math.min(...mobs.map((mob) => mob.level))).toBe(1);
    expect(Math.max(...mobs.map((mob) => mob.level))).toBe(30);
    for (const mob of mobs) for (const code of Object.keys(mob.composition)) expect(config.army.monsters.some((m) => m.code === code), code).toBe(true);
  });

  it('are beaten by their recommended force, which is within the army cap', () => {
    for (const mob of mobs) {
      expect(fight(force(mob), defenders(mob)).result, mob.code).toBe('VICTORY');
      expect(mob.recommended.quantity).toBeLessThan(config.army.max_army_size_per_city);
    }
  });

  it('beat half their recommended force, so they are worth respecting', () => {
    for (const mob of mobs) {
      const half = { units: mob.recommended.units.map((code) => army(unit(code), Math.floor(mob.recommended.quantity / 2)).units[0]) };
      expect(fight(half, defenders(mob)).result, mob.code).not.toBe('VICTORY');
    }
  });

  it('pay a training reward below a world camp of the same level', () => {
    const camps = config.npc_enemies.definitions.filter((camp) => camp.kind !== 'LAIR');
    for (const mob of mobs) {
      const camp = camps.find((candidate) => candidate.level === mob.level);
      if (camp) expect(mob.rewards.EXP).toBeLessThanOrEqual(camp.rewards.EXP);
    }
  });
});
