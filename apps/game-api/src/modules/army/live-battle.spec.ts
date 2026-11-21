import { describe, expect, it, vi } from 'vitest';
import { ATTACKER, DEFENDER, DEFAULT_RULES, createBattle, stateHash, step, type BattleSetup, type SquadSetup, type TimedCommand } from '@tdvm/battle-engine';
import { LiveBattleService, cityOwner, type Running } from './live-battle.service';

const rules = { ...DEFAULT_RULES, counters: {}, maxTicks: 3000 };
const foot = (quantity: number, owner?: string): SquadSetup => ({ code: 'INFANTRY', troopType: 'FOOT', quantity, hp: 100, attack: 20, defense: 15, ...(owner ? { owner } : {}) });
const setup = (): BattleSetup => ({ seed: 'live', rules, attacker: [foot(120, 'm-a'), foot(80, 'm-b')], defender: [foot(60, 'm-d'), foot(100)] });
const OPENED = 1_000_000;

function fixture() {
  const prisma: any = {
    liveBattle: { update: vi.fn(async () => ({})) },
    march: { findMany: vi.fn(async () => []), update: vi.fn(async () => ({})) },
    guildMember: { findUnique: vi.fn(async ({ where }) => (({ p4: { guildId: 'g-def' }, p5: { guildId: 'g-other' } }) as any)[where.playerId] ?? null) },
  };
  const warService: any = {
    config: vi.fn(async () => ({ combat: { live: { enabled: true } } })),
    bookLive: vi.fn(async () => undefined),
    liveArmy: vi.fn(async (march: any) => [foot(40, march.id)]),
  };
  const service = new LiveBattleService(prisma, warService, undefined as any, { get: () => 'secret' } as any);
  const battle: Running = {
    id: 'b1', war: { id: 'w1', kind: 'ZONE' }, raid: null, kind: 'ZONE', guilds: new Map([['g-att', ATTACKER], ['g-def', DEFENDER]]), placeName: 'Đồi', state: createBattle(setup()), log: [], pending: [], outbox: [],
    openedAt: OPENED, endsAt: new Date(OPENED + 300000), savedAt: OPENED,
    owners: new Map([['m-a', { playerId: 'p1', side: ATTACKER }], ['m-b', { playerId: 'p2', side: ATTACKER }], ['m-d', { playerId: 'p3', side: DEFENDER }]]),
    members: new Set(), finishing: false,
  };
  (service as any).battles.set('b1', battle);
  const sent: Record<string, any[]> = {};
  const member = (playerId: string) => {
    sent[playerId] = [];
    const m: any = { playerId, battleId: null, side: ATTACKER, owners: [], orders: [], socket: { readyState: 1, send: (text: string) => sent[playerId].push(JSON.parse(text)) } };
    return m;
  };
  return { service, battle, prisma, warService, member, sent };
}

describe('a live war battle', () => {
  it('runs on the server clock and sends frames that replay to the same battle', async () => {
    const { service, battle, member, sent } = fixture();
    const p1 = member('p1');
    service.watch(p1, 'b1');
    const snapshot = sent.p1[0].battle;
    expect(snapshot).toMatchObject({ mySide: ATTACKER, myOwners: ['m-a'] });
    service.order(p1, battle, { type: 'HOLD', squadIds: [0] });
    await service.advance(battle, OPENED + 2000);
    service.order(p1, battle, { type: 'ATTACK', squadIds: [0], targetId: 3 });
    await service.advance(battle, OPENED + 5000);
    expect(battle.state.tick).toBe(50);

    // A client that only follows the frames, from the snapshot it was given.
    const client = structuredClone(snapshot.state);
    for (const frame of sent.p1.filter((message) => message.t === 'frame')) {
      while (client.tick < frame.upto) {
        step(client, frame.commands.filter((entry: TimedCommand) => entry.tick === client.tick).map((entry: TimedCommand) => entry.command), [ATTACKER, DEFENDER]);
      }
      expect(stateHash(client)).toBe(frame.hash);
    }
    expect(battle.log.map((entry) => entry.command.type)).toEqual(['COMMAND', 'HOLD', 'ATTACK']);
  });

  it('broadcasts the formation flag with an advance for the authorized march', async () => {
    const { service, battle, member, sent } = fixture();
    const player = member('p1');
    service.watch(player, 'b1');
    service.order(player, battle, { type: 'ADVANCE', squadIds: [0, 1], x: 700, y: 400, formation: true });
    await service.advance(battle, OPENED + 500);
    const frame = sent.p1.find(message => message.t === 'frame');
    expect(frame.commands.map((entry: TimedCommand) => entry.command)).toContainEqual(expect.objectContaining({
      type: 'ADVANCE', owner: 'm-a', formation: true, x: 700, y: 400,
    }));
    expect(battle.state.squads[1].order.type).not.toBe('ADVANCE');
  });

  it('lets a player command only their own army, on their own side', async () => {
    const { service, battle, member } = fixture();
    const p1 = member('p1');
    service.watch(p1, 'b1');
    service.order(p1, battle, { type: 'HOLD', squadIds: [0, 1, 2, 3], owner: 'm-b' });
    await service.advance(battle, OPENED + 300);
    expect(battle.state.squads.map((squad) => squad.order.type)).toEqual(['HOLD', expect.not.stringMatching('HOLD'), expect.not.stringMatching('HOLD'), expect.not.stringMatching('HOLD')]);
  });

  it('refuses anyone without an army in the battle, and orders past the rate limit', async () => {
    const { service, battle, member, sent } = fixture();
    const stranger = member('p9');
    await service.watch(stranger, 'b1');
    expect(sent.p9[0]).toMatchObject({ t: 'error' });
    // In a guild, but not one fighting this war.
    const outsider = member('p5');
    await service.watch(outsider, 'b1');
    expect(sent.p5[0]).toMatchObject({ t: 'error' });
    const p1 = member('p1');
    service.watch(p1, 'b1');
    for (let i = 0; i < 50; i++) service.order(p1, battle, { type: 'STOP', squadIds: [0] });
    expect(battle.pending.filter((command) => command.type === 'STOP')).toHaveLength(20);
  });

  it('gives the computer an army whose player leaves, and the player back the next time they look', async () => {
    const { service, battle, member } = fixture();
    const p1 = member('p1');
    service.watch(p1, 'b1');
    await service.advance(battle, OPENED + 200);
    expect(battle.state.commanders).toEqual(['m-a']);
    (service as any).leave(p1);
    await service.advance(battle, OPENED + 300);
    expect(battle.state.commanders).toEqual([]);
  });

  it('marches a late army in and hands it to its player if they are watching', async () => {
    const { service, battle, prisma, member, sent } = fixture();
    const p2 = member('p2');
    service.watch(p2, 'b1');
    prisma.march.findMany = vi.fn(async () => [{ id: 'm-late', warSide: 'ATTACK', city: { playerId: 'p2' } }]);
    await service.joinArrivals(battle, {}, new Date(OPENED + 1000));
    await service.advance(battle, OPENED + 1100);
    expect(battle.state.squads.at(-1)).toMatchObject({ owner: 'm-late', side: ATTACKER, initialQuantity: 40 });
    expect(p2.owners).toEqual(['m-b', 'm-late']);
    expect(battle.state.commanders).toEqual(['m-b', 'm-late']);
    expect(sent.p2.some((message) => message.t === 'joined')).toBe(true);
    expect(prisma.march.update).toHaveBeenCalledWith({ where: { id: 'm-late' }, data: { status: 'RALLIED' } });
  });

  it('books the war once it is decided and tells everyone watching', async () => {
    const { service, battle, warService, prisma, member, sent } = fixture();
    const p3 = member('p3');
    service.watch(p3, 'b1');
    prisma.march.findMany = vi.fn(async () => [{ id: 'm-d', report: { result: 'DEFEAT' } }]);
    await service.advance(battle, OPENED + 300000);
    expect(battle.state.result).not.toBeNull();
    expect(warService.bookLive).toHaveBeenCalledTimes(1);
    expect(sent.p3.at(-1)).toMatchObject({ t: 'end', reports: { 'm-d': { result: 'DEFEAT' } } });
    expect((service as any).battles.has('b1')).toBe(false);
  });

  it('gives the result to a player who comes back after the end, and nothing to anyone else', async () => {
    const { service, prisma, member, sent } = fixture();
    const id = '0d7ddcbe-4f24-4c84-bcea-6f4ea589f3fe';
    prisma.liveBattle.findUnique = vi.fn(async () => ({ id, warId: 'w1', status: 'DONE', outcome: { result: 'VICTORY' } }));
    prisma.march.findMany = vi.fn(async ({ where }) => (where.city.playerId === 'p1' ? [{ id: 'm-a', report: { result: 'VICTORY' } }] : []));
    const back = member('p1');
    await service.watch(back, id);
    expect(sent.p1).toEqual([{ t: 'end', result: 'VICTORY', reports: { 'm-a': { result: 'VICTORY' } } }]);
    const stranger = member('p9');
    await service.watch(stranger, id);
    expect(sent.p9).toEqual([{ t: 'error', message: 'Trận đánh không còn diễn ra' }]);
  });

  it('lets a member of a guild in the war watch from their side, without commanding anything', async () => {
    const { service, battle, member, sent } = fixture();
    const watcher = member('p4');
    await service.watch(watcher, 'b1');
    expect(sent.p4[0].battle).toMatchObject({ mySide: DEFENDER, myOwners: [], watching: true });
    expect(battle.pending).toHaveLength(0);
    service.order(watcher, battle, { type: 'MOVE', squadIds: [2], x: 10, y: 10, owner: 'm-d' });
    service.receive(watcher, { t: 'release' });
    expect(battle.pending).toHaveLength(0);
    // Offered to them only as something to watch.
    expect(await service.listFor('p4')).toEqual([expect.objectContaining({ battleId: 'b1', side: 'WATCH', watchSide: 'DEFEND' })]);
    expect(await service.listFor('p5')).toEqual([]);
  });
});

describe('a raid fought live', () => {
  const raidSetup = (): BattleSetup => ({
    seed: 'raid', rules,
    attacker: [foot(150)],
    defender: [foot(60), { code: 'WALL', troopType: 'WALL', structure: 'WALL', quantity: 1, hp: 500, attack: 0, defense: 0, x: 1400, y: 600, span: 600 }],
  });
  function raid() {
    const { service, prisma, member, sent } = fixture();
    const rows: any[] = [];
    prisma.liveBattle.findUnique = vi.fn(async ({ where }) => rows.find((row) => row.marchId === where.marchId || row.id === where.id) ?? null);
    prisma.liveBattle.create = vi.fn(async ({ data }) => { const row = { id: 'r1', status: 'OPEN', log: [], ...data }; rows.push(row); return row; });
    prisma.march.findUnique = vi.fn(async () => ({ id: 'raid-1', cityId: 'c-raider', targetCityId: 'c-home', city: { playerId: 'raider' }, report: { kind: 'PLUNDER' }, defenderReport: { kind: 'DEFENSE' } }));
    prisma.city = { findUnique: vi.fn(async () => ({ id: 'c-home', name: 'Nhà', playerId: 'home' })) };
    const booker = vi.fn(async () => undefined);
    service.onRaidEnd(booker);
    return { service, prisma, member, sent, booker, rows };
  }

  it('gives each player their own side to command, the walls to nobody', async () => {
    const { service, member, sent } = raid();
    const battle = await service.openRaid({ id: 'raid-1', cityId: 'c-raider', targetCityId: 'c-home' }, raidSetup(), new Date(OPENED));
    expect(battle.kind).toBe('RAID');
    expect(battle.state.squads.map((squad) => squad.owner)).toEqual(['raid-1', cityOwner('c-home'), undefined]);
    // A second call, from the other player, joins the same battle.
    expect(await service.openRaid({ id: 'raid-1', cityId: 'c-raider', targetCityId: 'c-home' }, raidSetup())).toBe(battle);
    const home = member('home');
    await service.watch(home, battle.id);
    expect(sent.home[0].battle).toMatchObject({ mySide: DEFENDER, myOwners: [cityOwner('c-home')], kind: 'RAID', placeName: 'Thành Nhà' });
    service.order(home, battle, { type: 'HOLD', squadIds: [1] });
    expect(battle.pending.at(-1)).toMatchObject({ side: DEFENDER, owner: cityOwner('c-home'), type: 'HOLD' });
  });

  it('is booked by the march service when it ends, each side told its own report', async () => {
    const { service, member, sent, booker } = raid();
    const battle = await service.openRaid({ id: 'raid-1', cityId: 'c-raider', targetCityId: 'c-home' }, raidSetup(), new Date(OPENED));
    const raider = member('raider');
    const home = member('home');
    await service.watch(raider, battle.id);
    await service.watch(home, battle.id);
    await service.advance(battle, OPENED + 300000);
    expect(battle.state.result).not.toBeNull();
    expect(booker).toHaveBeenCalledWith('raid-1', battle.state, expect.any(Date));
    expect(sent.raider.at(-1)).toMatchObject({ t: 'end', reports: { 'raid-1': { kind: 'PLUNDER' } } });
    expect(sent.home.at(-1)).toMatchObject({ t: 'end', reports: { [cityOwner('c-home')]: { kind: 'DEFENSE' } } });
  });
});

