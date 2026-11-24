import type { BattleRules, TroopProfile } from './types';

const MELEE: TroopProfile = { speed: 12, range: 40, attackInterval: 10 };

/** Used when the game config has no `combat.field.rules` section, and as the base it overrides. */
export const DEFAULT_RULES: BattleRules = {
  ticksPerSecond: 10,
  maxTicks: 1800,
  width: 2000,
  height: 1200,
  aggroRadius: 400,
  strikeDivisor: 4,
  spacing: 60,
  closeQuartersRange: 80,
  closeQuartersPermille: 800,
  randomMin: 900,
  randomMax: 1100,
  aiInterval: 10,
  defaultProfile: MELEE,
  profiles: {
    FOOT: { speed: 12, range: 40, attackInterval: 10 },
    PIKE: { speed: 11, range: 55, attackInterval: 10 },
    ARCHER: { speed: 12, range: 320, attackInterval: 10 },
    CAVALRY: { speed: 21, range: 40, attackInterval: 10 },
    SIEGE: { speed: 6, range: 420, attackInterval: 20 },
    MONSTER: { speed: 12, range: 40, attackInterval: 10 },
    HERO: { speed: 16, range: 40, attackInterval: 10 },
    TOWER: { speed: 0, range: 360, attackInterval: 15 },
    CENTER: { speed: 0, range: 0, attackInterval: 10 },
    WALL: { speed: 0, range: 0, attackInterval: 10 },
    GATE: { speed: 0, range: 0, attackInterval: 10 },
  },
  counters: {},
  castRange: 500,
  structureDivisor: 20,
  wallThickness: 30,
  wallDivisor: 1,
};

/**
 * The rules a battle runs under, read from the game config. Multipliers become permille here, once,
 * so the simulation itself never touches a fraction. `combat.field.rules` may override any default.
 */
export function rulesFromConfig(config: any): BattleRules {
  const field = config?.combat?.field?.rules ?? {};
  const counters: BattleRules['counters'] = {};
  for (const [from, row] of Object.entries<Record<string, number>>(config?.combat?.counter_multipliers ?? {})) {
    counters[from] = {};
    for (const [to, multiplier] of Object.entries(row)) counters[from][to] = Math.round(multiplier * 1000);
  }
  const random = config?.combat?.random_factor;
  return {
    ...DEFAULT_RULES,
    ...(random ? { randomMin: Math.round(random.min * 1000), randomMax: Math.round(random.max * 1000) } : {}),
    ...field,
    profiles: { ...DEFAULT_RULES.profiles, ...field.profiles },
    counters,
  };
}

export function profileOf(rules: BattleRules, troopType: string): TroopProfile {
  return rules.profiles[troopType] ?? rules.defaultProfile;
}

export function counterPermille(rules: BattleRules, from: string, to: string): number {
  return rules.counters[from]?.[to] ?? 1000;
}
