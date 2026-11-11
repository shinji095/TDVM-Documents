import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { autoBattle, rulesFromConfig, type SquadSetup } from './index';

/**
 * The same questions `battle.balance.spec.ts` asks of the old round-by-round resolver, asked of
 * the field: the counters and the tiers have to survive soldiers needing to walk to each other.
 */
const config = JSON.parse(readFileSync(fileURLToPath(new URL('../../../docs/GAME_CONFIG.seed.json', import.meta.url)), 'utf8'));
const rules = rulesFromConfig(config);
const unit = (code: string) => config.army.units.find((candidate: any) => candidate.code === code);
const RATE: Record<string, number> = { WOOD: 60, STONE: 45, FOOD: 75, GOLD: 20 };
const price = (u: any) => Object.entries<number>(u.training_cost).reduce((sum, [resource, amount]) => sum + amount / RATE[resource], 0);
const squad = (u: any, quantity: number): SquadSetup => ({ code: u.code, troopType: u.troop_type, quantity, hp: u.hp, attack: u.attack, defense: u.defense });

/** Survivors of `a` minus survivors of `b`, as fractions; positive means `a` won. Averaged over both seats. */
function duel(a: any, b: any, countA: number, countB: number) {
  const seat = (attacker: SquadSetup, defender: SquadSetup) => {
    const outcome = autoBattle({ seed: 'balance', attacker: [attacker], defender: [defender], rules });
    return outcome.attacker.units[0].left / attacker.quantity - outcome.defender.units[0].left / defender.quantity;
  };
  return (seat(squad(a, countA), squad(b, countB)) - seat(squad(b, countB), squad(a, countA))) / 2;
}
const atEqualBudget = (a: any, b: any, budget = 2000) => duel(a, b, Math.round(budget / price(a)), Math.round(budget / price(b)));

const TIERS = ['', '_ELITE', '_GUARD', '_IMPERIAL'];

describe('rules from the game config', () => {
  it('reads counters as permille and the luck range', () => {
    expect(rules.counters.CAVALRY.SIEGE).toBe(1500);
    expect(rules.counters.FOOT.ARCHER).toBe(800);
    expect([rules.randomMin, rules.randomMax]).toEqual([900, 1100]);
  });
});

describe('unit balance on the field at equal budget', () => {
  it.each(TIERS)('keeps the counters at tier %s', (tier) => {
    const [foot, pike, archer, cavalry] = ['INFANTRY', 'PIKE', 'ARCHER', 'CAVALRY'].map((line) => unit(line + tier));
    expect(atEqualBudget(foot, pike)).toBeGreaterThan(0.3);
    expect(atEqualBudget(pike, cavalry)).toBeGreaterThan(0.3);
    expect(atEqualBudget(cavalry, foot)).toBeGreaterThan(0.1);
    expect(atEqualBudget(cavalry, archer)).toBeGreaterThan(0.1);
    expect(atEqualBudget(archer, foot)).toBeGreaterThan(0.1);
  });

  it.each(['INFANTRY', 'PIKE', 'ARCHER', 'CAVALRY'])('makes each %s tier beat the one below, head for head', (line) => {
    for (let t = 1; t < 4; t++) expect(duel(unit(line + TIERS[t]), unit(line + TIERS[t - 1]), 100, 100)).toBeGreaterThan(0.3);
  });

  it('ends an even fight well inside the time limit, but not in a blink', () => {
    const foot = unit('INFANTRY');
    const outcome = autoBattle({ seed: 'pace', attacker: [squad(foot, 100)], defender: [squad(foot, 100)], rules });
    expect(outcome.ticks).toBeGreaterThan(20 * rules.ticksPerSecond);
    expect(outcome.ticks).toBeLessThan(rules.maxTicks);
  });
});
