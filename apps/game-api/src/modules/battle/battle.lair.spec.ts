import { describe, expect, it } from 'vitest';
import { BattleService } from './battle.service';

const config = {
  npc_enemies: {
    lair_cooldown_seconds: 900,
    lair_daily_limit: 10,
    definitions: [{ code: 'LAIR_A', kind: 'LAIR' }, { code: 'CAMP_A', kind: 'CAMP' }],
  },
};

function status(usedToday: number) {
  const prisma = { battle: { count: async ({ where }) => { expect(where.npcEnemy.code.in).toEqual(['LAIR_A']); return usedToday; } } };
  return new BattleService(prisma as any, null).lairStatus('city', config);
}

describe('lair limits', () => {
  it('counts only lair battles toward the day', async () => {
    expect(await status(0)).toEqual({ usedToday: 0, dailyLimit: 10 });
  });

  it('reports how many of the day\'s attempts are used', async () => {
    expect((await status(10)).usedToday).toBe(10);
  });
});
