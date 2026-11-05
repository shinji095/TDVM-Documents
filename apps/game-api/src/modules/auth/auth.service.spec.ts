import { JwtService } from '@nestjs/jwt';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuthService } from './auth.service';

/** Just enough of the refresh token table, keeping every row so reuse can be tested. */
function fakePrisma(status = 'ACTIVE') {
  const rows: any[] = [];
  return {
    rows,
    refreshToken: {
      create: async ({ data }) => {
        if (rows.some((row) => row.tokenHash === data.tokenHash)) throw new Error('unique violation');
        rows.push({ ...data, revokedAt: null });
      },
      updateMany: async ({ where, data }) => {
        const hits = rows.filter((row) => row.tokenHash === where.tokenHash && row.revokedAt === null
          && (!where.expiresAt || row.expiresAt > where.expiresAt.gt));
        hits.forEach((row) => Object.assign(row, data));
        return { count: hits.length };
      },
    },
    user: {
      findUnique: async () => ({ id: 'u1', status, role: 'PLAYER', email: 'a@b.test', player: { id: 'p1' } }),
    },
  };
}

const settings = {
  'jwt.secret': 'access-secret',
  'jwt.expiresIn': '3600s',
  'refreshToken.secret': 'refresh-secret',
  'refreshToken.expiresIn': '2592000s',
};

function service(prisma: any) {
  return new AuthService(prisma, new JwtService({}), { get: (key: string) => settings[key] } as any) as any;
}

describe('refresh tokens', () => {
  let prisma: ReturnType<typeof fakePrisma>;
  let auth: any;

  beforeEach(() => {
    prisma = fakePrisma();
    auth = service(prisma);
  });

  it('exchanges a token for a new pair, again and again', async () => {
    const first = await auth.generateTokens('u1', 'p1');
    const second = await auth.refreshToken(first.refreshToken);
    expect(second.accessToken).toBeTruthy();
    expect(second.refreshToken).not.toBe(first.refreshToken);
    await expect(auth.refreshToken(second.refreshToken)).resolves.toBeTruthy();
  });

  it('refuses a token that has already been spent', async () => {
    const first = await auth.generateTokens('u1', 'p1');
    await auth.refreshToken(first.refreshToken);
    await expect(auth.refreshToken(first.refreshToken)).rejects.toThrow();
  });

  it('lets only one of two simultaneous requests spend a token', async () => {
    const first = await auth.generateTokens('u1', 'p1');
    const results = await Promise.allSettled([auth.refreshToken(first.refreshToken), auth.refreshToken(first.refreshToken)]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
  });

  it('issues distinct tokens within the same second', async () => {
    const [a, b] = await Promise.all([auth.generateTokens('u1', 'p1'), auth.generateTokens('u1', 'p1')]);
    expect(a.refreshToken).not.toBe(b.refreshToken);
  });

  it('refuses a token after logout', async () => {
    const first = await auth.generateTokens('u1', 'p1');
    await auth.logout(first.refreshToken);
    await expect(auth.refreshToken(first.refreshToken)).rejects.toThrow();
  });

  it('refuses a token that was never issued, or signed with the wrong secret', async () => {
    const forged = await new JwtService({}).signAsync({ userId: 'u1', playerId: 'p1' }, { secret: 'wrong' });
    await expect(auth.refreshToken(forged)).rejects.toThrow();
    const unknown = await new JwtService({}).signAsync({ userId: 'u1', playerId: 'p1' }, { secret: 'refresh-secret' });
    await expect(auth.refreshToken(unknown)).rejects.toThrow();
  });

  it('refuses a token past its stored expiry', async () => {
    const first = await auth.generateTokens('u1', 'p1');
    prisma.rows[0].expiresAt = new Date(Date.now() - 1000);
    await expect(auth.refreshToken(first.refreshToken)).rejects.toThrow();
  });

  it('ends the sessions of a blocked account', async () => {
    const blocked = service(fakePrisma('BLOCKED'));
    const first = await blocked.generateTokens('u1', 'p1');
    await expect(blocked.refreshToken(first.refreshToken)).rejects.toThrow();
  });
});
