import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { GENDERS, pickIdentity } from './character-names';

const config = JSON.parse(readFileSync(join(__dirname, '../../../../../docs/GAME_CONFIG.seed.json'), 'utf8'));
const ROLES = ['HERO', 'MERCHANT', 'MISSIONARY'] as const;

describe('character names', () => {
  it('gives each role and gender of each civilization its own names', () => {
    for (const [civ, pools] of Object.entries<any>(config.heroes.names)) {
      const all = ROLES.flatMap((role) => GENDERS.flatMap((gender) => pools[role][gender] as string[]));
      expect(new Set(all).size, civ).toBe(all.length);
      for (const role of ROLES) for (const gender of GENDERS) expect(pools[role][gender].length, `${civ} ${role} ${gender}`).toBeGreaterThanOrEqual(8);
    }
  });

  it('draws the name from the pool of the role and gender it picked', () => {
    for (let index = 0; index < 200; index++) {
      for (const role of ROLES) {
        const { name, gender } = pickIdentity(config, 'EGYPT', role, `city:${index}`, new Set());
        expect(config.heroes.names.EGYPT[role][gender]).toContain(name);
      }
    }
  });

  it('never repeats a name in one city, even past the end of the list', () => {
    const used = new Set<string>();
    const names = Array.from({ length: 60 }, (_, index) => pickIdentity(config, 'ROME', 'HERO', `city:${index}`, used).name);
    expect(new Set(names).size).toBe(60);
  });

  it('keeps the other offers named the same after one is hired', () => {
    const list = (owned: string[], skip?: number) => {
      const used = new Set(owned);
      return [0, 1, 2].map((index) => (index === skip ? null : pickIdentity(config, 'PERSIA', 'HERO', `same:${index}`, used).name));
    };
    const before = list([]);
    const after = list([before[0] as string], 0);
    expect(after.slice(1)).toEqual(before.slice(1));
  });
});
