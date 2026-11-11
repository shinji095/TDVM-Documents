import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_RULES, DEFENDER, createBattle, runBattle, stateHash, step, type BattleSetup } from '@tdvm/battle-engine';
import { FieldBattleService, choiceUntil, fieldSettings } from './field-battle.service';
import { MarchService } from './march.service';

const setup = (): BattleSetup => ({
  seed: 'spec',
  rules: { ...DEFAULT_RULES, counters: { CAVALRY: { FOOT: 1250 }, FOOT: { ARCHER: 800 } } },
  attacker: [
    { code: 'INFANTRY', troopType: 'FOOT', quantity: 120, hp: 100, attack: 20, defense: 15 },
    { code: 'CAVALRY', troopType: 'CAVALRY', quantity: 40, hp: 150, attack: 30, defense: 10 },
  ],
  defender: [
    { code: 'INFANTRY', troopType: 'FOOT', quantity: 90, hp: 100, attack: 20, defense: 15 },
    { code: 'ARCHER', troopType: 'ARCHER', quantity: 60, hp: 60, attack: 25, defense: 5 },
  ],
});
const config = { combat: { field: { enabled: true } } };
const OPENED = new Date('2026-11-10T10:00:00Z');
const after = (seconds: number) => new Date(OPENED.getTime() + seconds * 1000);

/** A one-row table that behaves like Prisma where the service relies on it. */
function fixture() {
  let row: any = null;
  const db: any = {
    fieldBattle: {
      findUnique: vi.fn(async () => (row ? structuredClone(row) : null)),
      create: vi.fn(async ({ data }) => (row = structuredClone({ id: 'battle-1', status: 'OPEN', log: [], tick: 0, outcome: null, ...data }))),
      updateMany: vi.fn(async ({ where, data }) => {
        if (!row || row.status !== where.status || row.tick !== where.tick) return { count: 0 };
        row = structuredClone({ ...row, ...data });
        return { count: 1 };
      }),
    },
  };
  return { db, service: new FieldBattleService(db), row: () => row };
}
async function opened() {
  const f = fixture();
  await f.service.open({ id: 'march-1', cityId: 'city-1' }, setup(), config, OPENED);
  return f;
}

describe('settings', () => {
  it('keeps battles by hand off unless the config turns them on', () => {
    expect(fieldSettings({})).toEqual({ enabled: false, choice_seconds: 30, grace_seconds: 20 });
    expect(fieldSettings({ combat: { field: { enabled: true, choice_seconds: 45 } } })).toMatchObject({ enabled: true, choice_seconds: 45 });
    expect(choiceUntil({ arrivesAt: OPENED }, {})).toEqual(after(30));
  });
});

describe('opening', () => {
  it('lines the armies up and gives the battle its time limit plus grace', async () => {
    const { service, row } = await opened();
    expect(row().tick).toBe(0);
    expect(row().state.squads).toHaveLength(4);
    expect(row().deadlineAt).toEqual(after(180 + 20));
    expect(service.describe(row()).hash).toBe(stateHash(createBattle(setup())));
  });

  it('gives a second request the battle already open', async () => {
    const { service, db } = await opened();
    const again = await service.open({ id: 'march-1', cityId: 'city-1' }, { ...setup(), seed: 'other' }, config, after(5));
    expect((again.setup as any).seed).toBe('spec');
    expect(db.fieldBattle.create).toHaveBeenCalledTimes(1);
  });
});

describe('checkpoints', () => {
  const orders = [
    { tick: 0, type: 'ATTACK', squadIds: [1], targetId: 3 },
    { tick: 12, type: 'MOVE', squadIds: [0], x: 800, y: 500 },
  ];

  it('reaches the state the client reached with the same commands', async () => {
    const { service, row } = await opened();
    const checkpoint = await service.advance(row(), orders, 50, after(5));
    const client = createBattle(setup());
    while (client.tick < 50) {
      step(client, orders.filter((order) => order.tick === client.tick).map(({ tick, ...order }) => ({ side: 0, ...order }) as any), [DEFENDER]);
    }
    expect(checkpoint.tick).toBe(50);
    expect(checkpoint.hash).toBe(stateHash(client));
    expect(row().log).toHaveLength(2);
  });

  it('replays a hero casting a skill, and only from the one hero named', async () => {
    const withHero = (): BattleSetup => ({
      ...setup(),
      attacker: [...setup().attacker, {
        code: 'HERO', troopType: 'HERO', quantity: 1, hp: 3000, attack: 60, defense: 15, heroId: 'h1', mp: 100, maxMp: 100,
        skills: [{ code: 'CHARGE', mp: 40, cooldownTicks: 300, durationTicks: 150, radius: 250, attackPermille: 150, defensePermille: 0, healPermille: 0 }],
      }],
    });
    const f = fixture();
    await f.service.open({ id: 'march-1', cityId: 'city-1' }, withHero(), config, OPENED);
    const cast = { tick: 3, type: 'CAST', squadIds: [2, 0, 1], skill: 0, x: 300, y: 600 };
    const checkpoint = await f.service.advance(f.row(), [cast], 20, after(2));
    const client = createBattle(withHero());
    while (client.tick < 20) {
      step(client, client.tick === 3 ? [{ side: 0, type: 'CAST', squadIds: [2], skill: 0, x: 300, y: 600 }] : [], [DEFENDER]);
    }
    expect(checkpoint.hash).toBe(stateHash(client));
    expect(f.row().state.squads[2].mp).toBe(60);
  });

  it('only ever commands the side that marched in', async () => {
    const quiet = await opened();
    const meddling = await opened();
    await quiet.service.advance(quiet.row(), [], 40, after(4));
    await meddling.service.advance(meddling.row(), [{ tick: 0, type: 'RETREAT', squadIds: [2, 3], side: 1 }], 40, after(4));
    expect(meddling.service.describe(meddling.row()).hash).toBe(quiet.service.describe(quiet.row()).hash);
  });

  it('refuses to rewrite ticks already replayed', async () => {
    const { service, row } = await opened();
    await service.advance(row(), [], 30, after(3));
    await expect(service.advance(row(), [{ tick: 10, type: 'HOLD', squadIds: [0] }], 60, after(6))).rejects.toThrow('ngoài khoảng');
    expect(row().tick).toBe(30);
  });

  it('refuses to run ahead of the clock', async () => {
    const { service, row } = await opened();
    await expect(service.advance(row(), [], 500, after(10))).rejects.toThrow('chưa diễn ra');
    await expect(service.advance(row(), [], 120, after(10))).resolves.toMatchObject({ tick: 120 });
  });

  it('refuses malformed orders', async () => {
    const { service, row } = await opened();
    await expect(service.advance(row(), [{ tick: 0, type: 'NUKE', squadIds: [0] }], 10, after(2))).rejects.toThrow('không hợp lệ');
    await expect(service.advance(row(), 'x', 10, after(2))).rejects.toThrow('không hợp lệ');
    await expect(service.advance(row(), [{ tick: 0, type: 'HOLD', squadIds: 'all' }], 10, after(2))).rejects.toThrow('không hợp lệ');
    await expect(service.advance(row(), [], 1.5, after(2))).rejects.toThrow('uptoTick');
  });

  it('treats a repeated checkpoint as already taken', async () => {
    const { service, row, db } = await opened();
    const first = await service.advance(row(), orders, 50, after(5));
    const retry = await service.advance(row(), [], 50, after(6));
    expect(retry.hash).toBe(first.hash);
    expect(db.fieldBattle.updateMany).toHaveBeenCalledTimes(1);
  });

  it('lets only one of two racing checkpoints through', async () => {
    const { service, row } = await opened();
    const stale = row();
    await service.advance(row(), [], 30, after(5));
    await expect(service.advance(stale, [], 40, after(5))).rejects.toThrow('nơi khác');
  });

  it('stops at the result when the commands decide the battle', async () => {
    const { service, row } = await opened();
    let checkpoint = await service.advance(row(), [{ tick: 0, type: 'RETREAT', squadIds: [0, 1] }], 100, after(10));
    for (let seconds = 20; !checkpoint.result; seconds += 10) checkpoint = await service.advance(row(), [], seconds * 10, after(seconds));
    expect(checkpoint.result).toBe('DEFEAT');
    expect(service.conclude(row()).outcome.attacker.units.map((unit) => unit.lost)).toEqual([0, 0]);
  });
});

describe('concluding', () => {
  it('has the computer finish from the last checkpoint, exactly as a replay would', async () => {
    const { service, row } = await opened();
    const orders = [{ tick: 3, type: 'ATTACK', squadIds: [0, 1], targetId: 3 }];
    await service.advance(row(), orders, 60, after(6));
    const replay = runBattle(setup(), [{ tick: 3, command: { side: 0, squadIds: [0, 1], type: 'ATTACK', targetId: 3 } }], { auto: [DEFENDER], autoFromTick: 60 });
    expect(service.conclude(row()).outcome).toEqual(replay);
    // Concluding reads the checkpoint; it never moves it.
    expect(row().tick).toBe(60);
  });
});

describe('a march arriving at a camp', () => {
  const NOW = Date.now();
  const march = (secondsAgo: number) => ({ id: 'march-1', cityId: 'city-1', kind: 'NPC', status: 'MARCHING', arrivesAt: new Date(NOW - secondsAgo * 1000) });
  function arriving(row: any, field: object) {
    const db: any = {
      march: {
        findMany: vi.fn(async ({ where }) => (where.status === 'MARCHING' ? [row] : [])),
        updateMany: vi.fn(async () => ({ count: 1 })),
      },
      gameConfigVersion: { findFirst: vi.fn(async () => ({ config: { combat: { field } } })) },
    };
    const service: any = new MarchService(db, {} as any, {} as any, {} as any, {} as any, { resolveDue: vi.fn() } as any, {} as any);
    service.fightOnArrival = vi.fn();
    service.raidOnArrival = vi.fn();
    return { db, service };
  }

  it('waits for its player when battles by hand are on', async () => {
    const { db, service } = arriving(march(5), { enabled: true });
    await service.settle('city-1');
    expect(db.march.updateMany).toHaveBeenCalledWith({ where: { id: 'march-1', status: 'MARCHING' }, data: { status: 'ENGAGED' } });
    expect(service.fightOnArrival).not.toHaveBeenCalled();
  });

  it('fights at once when they are off, as before', async () => {
    const { db, service } = arriving(march(5), { enabled: false });
    await service.settle('city-1');
    expect(service.fightOnArrival).toHaveBeenCalledTimes(1);
    expect(db.march.updateMany).not.toHaveBeenCalled();
  });

  it('fights at once when the player was away for the whole choice', async () => {
    const { service } = arriving(march(120), { enabled: true });
    await service.settle('city-1');
    expect(service.fightOnArrival).toHaveBeenCalledTimes(1);
  });

  it('never waits on behalf of another city looking on', async () => {
    const { service } = arriving({ ...march(5), cityId: 'someone-else' }, { enabled: true });
    await service.settle('city-1');
    expect(service.fightOnArrival).toHaveBeenCalledTimes(1);
  });

  it('waits on a raid too, for the raider only; the city raided looking first gets the fight', async () => {
    const raid = { ...march(5), kind: 'PLUNDER', targetCityId: 'city-2' };
    const mine = arriving(raid, { enabled: true });
    await mine.service.settle('city-1');
    expect(mine.db.march.updateMany).toHaveBeenCalledWith({ where: { id: 'march-1', status: 'MARCHING' }, data: { status: 'ENGAGED' } });
    expect(mine.service.raidOnArrival).not.toHaveBeenCalled();

    const theirs = arriving(raid, { enabled: true });
    await theirs.service.settle('city-2');
    expect(theirs.service.raidOnArrival).toHaveBeenCalledTimes(1);
    expect(theirs.service.fightOnArrival).not.toHaveBeenCalled();
  });

  it('lets the city raided settle a raid whose raider never chose', async () => {
    const waiting = { ...march(120), kind: 'PLUNDER', status: 'ENGAGED', targetCityId: 'city-2' };
    const { db, service } = arriving(waiting, { enabled: true });
    db.march.findMany = vi.fn(async ({ where }) => (where.status === 'ENGAGED' && where.OR?.some((or: any) => or.targetCityId === 'city-2') ? [waiting] : []));
    service.fieldBattles = { find: vi.fn(async () => null) };
    await service.settle('city-2');
    expect(service.raidOnArrival).toHaveBeenCalledTimes(1);
  });
});
