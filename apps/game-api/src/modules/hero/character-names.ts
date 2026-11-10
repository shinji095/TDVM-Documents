import { createHash } from 'crypto';

export type Gender = 'MALE' | 'FEMALE';
export const GENDERS: Gender[] = ['MALE', 'FEMALE'];
export type CharacterRole = 'HERO' | 'MERCHANT' | 'MISSIONARY';

export function roll(key: string): number {
  return createHash('sha256').update(key).digest().readUInt32BE(0) / 0xffffffff;
}

type PeopleTables = {
  hero: { findMany(args: { where: { cityId: string }; select: { name: true } }): Promise<{ name: string }[]> };
  agent: { findMany(args: { where: { cityId: string }; select: { name: true } }): Promise<{ name: string }[]> };
};

/** Every name a city's heroes, merchants and missionaries already carry. */
export async function namesInCity(db: PeopleTables, cityId: string): Promise<Set<string>> {
  const query = { where: { cityId }, select: { name: true as const } };
  const [heroes, agents] = await Promise.all([db.hero.findMany(query), db.agent.findMany(query)]);
  return new Set([...heroes, ...agents].map((person) => person.name));
}

/**
 * Picks the gender and name of someone for hire from their civilization's list for that role. The
 * pick depends only on the seed, and probes past names in `used`, then adds its own, so a city never
 * has two people of one name and a listed offer keeps its name after another offer is hired.
 */
export function pickIdentity(config: any, civilization: string | undefined, role: CharacterRole, seed: string, used: Set<string>): { name: string; gender: Gender } {
  const pools = config.heroes.names[civilization ?? ''] ?? config.heroes.names.ROME;
  const gender: Gender = roll(`${seed}:gender`) < 0.5 ? 'FEMALE' : 'MALE';
  const pool: string[] = pools[role][gender];
  const start = Math.floor(roll(`${seed}:name`) * pool.length);
  for (let round = 1; ; round++) {
    for (let step = 0; step < pool.length; step++) {
      const base = pool[(start + step) % pool.length];
      const name = round === 1 ? base : `${base} ${round}`;
      if (used.has(name)) continue;
      used.add(name);
      return { name, gender };
    }
  }
}
