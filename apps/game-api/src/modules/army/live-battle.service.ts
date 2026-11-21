import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { WebSocket, WebSocketServer } from 'ws';
import type { IncomingMessage } from 'http';
import {
  ATTACKER, DEFENDER, createBattle, outcomeOf, stateHash, step,
  type BattleSetup, type BattleState, type Command, type Side, type TimedCommand,
} from '@tdvm/battle-engine';
import { PrismaService } from '../../database/prisma.service';
import { WarService } from './war.service';
import { liveSettings } from './live-war';

const LOOP_MS = 100;
const HOUSEKEEPING_MS = 2000;
const ORDER_TYPES = new Set(['MOVE', 'ADVANCE', 'ATTACK', 'HOLD', 'STOP', 'RETREAT', 'CAST']);
const MAX_SQUADS_PER_ORDER = 64;

interface Member {
  socket: WebSocket;
  playerId: string;
  battleId: string | null;
  side: Side;
  owners: string[];
  orders: number[];
  /** Here to watch, with no army of their own in the battle: never gives an order. */
  watching?: boolean;
}

/** How a raid fought live is settled once it is over; the march service books it. */
export type RaidBooker = (marchId: string, state: BattleState, endedAt: Date) => Promise<void>;

/** The owner the defending city's own soldiers and heroes go by in a raid. */
export const cityOwner = (cityId: string) => `city:${cityId}`;

/** A battle the server is running now. Only the loop changes `state`, one tick at a time. */
export interface Running {
  id: string;
  /** The war being fought, or null for a raid. */
  war: any | null;
  /** The raid being fought, or null for a war. */
  raid: { marchId: string; cityId: string; targetCityId: string } | null;
  kind: 'ZONE' | 'SIEGE' | 'RAID';
  placeName: string;
  /** Guilds whose members may watch a war without an army in it, and the side each is on. */
  guilds: Map<string, Side>;
  state: BattleState;
  log: TimedCommand[];
  /** Applied at the next tick, in the order received. */
  pending: Command[];
  /** Applied since the last frame went out. */
  outbox: TimedCommand[];
  openedAt: number;
  endsAt: Date;
  savedAt: number;
  /** Every army on the field, by march id. */
  owners: Map<string, { playerId: string; side: Side }>;
  members: Set<Member>;
  finishing: boolean;
}

/**
 * Zone wars and sieges fought live. The server holds the clock: it runs each battle at ten ticks a
 * second, takes orders from every player in it over a WebSocket and applies them on the next tick,
 * and sends everyone what was applied, so each client runs the same battle in lockstep. An army
 * whose player isn't connected is fought by the computer; armies that arrive late join at their
 * edge; the server saves its place every few seconds and picks up from there after a restart.
 */
@Injectable()
export class LiveBattleService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(LiveBattleService.name);
  private readonly battles = new Map<string, Running>();
  private wss: WebSocketServer | null = null;
  private timer: NodeJS.Timeout | null = null;
  private busy = false;
  private lastHousekeeping = 0;
  private readonly jwt: JwtService;
  private settings = liveSettings({});
  private raidBooker: RaidBooker | null = null;

  constructor(
    private prisma: PrismaService,
    private warService: WarService,
    private adapterHost: HttpAdapterHost,
    private configService: ConfigService,
  ) {
    this.jwt = new JwtService({ secret: this.configService.get('jwt.secret') });
  }

  async onApplicationBootstrap() {
    if (process.env.LIVE_BATTLES === 'off') return;
    const server = this.adapterHost?.httpAdapter?.getHttpServer();
    if (server) {
      this.wss = new WebSocketServer({ server, path: `/${this.configService.get('apiPrefix') ?? 'api/v1'}/live` });
      this.wss.on('connection', (socket, request) => this.connect(socket, request));
    }
    for (const row of await this.prisma.liveBattle.findMany({ where: { status: 'OPEN' } })) await this.hydrate(row);
    this.timer = setInterval(() => void this.loop(), LOOP_MS);
  }

  /** Whether battles can be fought live here at all: the socket is up. */
  get available() {
    return this.wss !== null;
  }

  /** Whether this process is running that battle now. */
  running(battleId: string) {
    return this.battles.has(battleId);
  }

  /** The march service books raids fought here; it says how once, at start-up. */
  onRaidEnd(booker: RaidBooker) {
    this.raidBooker = booker;
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.wss?.close();
  }

  /**
   * The live battles a player has an army in, for the game to offer a way onto the field, and the
   * wars their guild is fighting that they can only watch (`side: 'WATCH'`).
   */
  async listFor(playerId: string) {
    const guildId = (await this.prisma.guildMember.findUnique({ where: { playerId } }))?.guildId ?? null;
    const out = [];
    for (const battle of this.battles.values()) {
      if (battle.finishing) continue;
      const mine = [...battle.owners.entries()].filter(([, owner]) => owner.playerId === playerId);
      const watching = mine.length === 0 && guildId !== null && battle.guilds.has(guildId);
      if (mine.length === 0 && !watching) continue;
      const side = watching ? battle.guilds.get(guildId) : mine[0][1].side;
      out.push({
        battleId: battle.id, warId: battle.war?.id ?? null, marchId: battle.raid?.marchId ?? null,
        kind: battle.kind, placeName: battle.placeName,
        side: watching ? 'WATCH' : side === ATTACKER ? 'ATTACK' : 'DEFEND',
        watchSide: side === ATTACKER ? 'ATTACK' : 'DEFEND',
        endsAt: battle.endsAt, tick: battle.state.tick, maxTicks: battle.state.rules.maxTicks,
      });
    }
    return out;
  }

  // ---- the loop ---------------------------------------------------------------------------

  async loop(now = Date.now()) {
    if (this.busy) return;
    this.busy = true;
    try {
      if (now - this.lastHousekeeping >= HOUSEKEEPING_MS) {
        this.lastHousekeeping = now;
        await this.housekeeping(new Date(now));
      }
      for (const battle of [...this.battles.values()]) await this.advance(battle, now);
    } catch (error) {
      this.logger.error(error instanceof Error ? error.stack : String(error));
    } finally {
      this.busy = false;
    }
  }

  /** Runs one battle up to where the clock says it should be, then tells everyone in it. */
  async advance(battle: Running, now: number) {
    if (battle.finishing) return;
    const { state } = battle;
    const target = Math.min(state.rules.maxTicks, Math.floor((now - battle.openedAt) / (1000 / state.rules.ticksPerSecond)));
    const from = state.tick;
    while (!state.result && state.tick < target) {
      const tick = state.tick;
      const commands = battle.pending.splice(0);
      step(state, commands, [ATTACKER, DEFENDER]);
      for (const command of commands) {
        const entry = { tick, command };
        battle.log.push(entry);
        battle.outbox.push(entry);
      }
    }
    if (state.tick !== from || battle.outbox.length) {
      this.broadcast(battle, { t: 'frame', upto: state.tick, commands: battle.outbox, hash: stateHash(state) });
      battle.outbox = [];
    }
    if (state.result) return this.finish(battle);
    if (now - battle.savedAt >= this.settings.save_every_seconds * 1000) await this.save(battle, now);
  }

  private async save(battle: Running, now = Date.now()) {
    battle.savedAt = now;
    await this.prisma.liveBattle.update({ where: { id: battle.id }, data: { state: battle.state as any, log: battle.log as any, tick: battle.state.tick } });
  }

  /** Opens wars that are due and brings in armies that have arrived at ones being fought. */
  async housekeeping(now: Date) {
    const config = await this.warService.config();
    this.settings = liveSettings(config);
    if (this.settings.enabled) {
      const due = await this.prisma.zoneWar.findMany({ where: { status: 'DECLARED', startsAt: { lte: now } }, orderBy: { startsAt: 'asc' } });
      for (const war of due) await this.open(war, config, now);
    }
    for (const battle of this.battles.values()) if (!battle.finishing && battle.war) await this.joinArrivals(battle, config, now);
  }

  /** The war starts: everyone already there takes the field, and the clock begins. */
  async open(war: any, config: any, now = new Date()) {
    const claimed = await this.prisma.zoneWar.updateMany({ where: { id: war.id, status: 'DECLARED' }, data: { status: 'LIVE' } });
    if (claimed.count === 0) return null;
    const { setup, owners } = await this.warService.liveSetup(war, config, now);
    const state = createBattle(setup);
    const seconds = setup.rules.maxTicks / setup.rules.ticksPerSecond;
    const row = await this.prisma.liveBattle.create({
      data: { warId: war.id, setup: setup as any, state: state as any, openedAt: now, endsAt: new Date(now.getTime() + seconds * 1000) },
    });
    if (owners.length) await this.prisma.march.updateMany({ where: { id: { in: owners } }, data: { status: 'RALLIED' } });
    return this.hydrate(row);
  }

  /**
   * A raid either player has taken command of: the raider's army against the city, each side its
   * own player's to command and the computer's while they're away. A second call gets the same battle.
   */
  async openRaid(march: { id: string; cityId: string; targetCityId: string }, setup: BattleSetup, now = new Date()): Promise<Running> {
    const existing = await this.prisma.liveBattle.findUnique({ where: { marchId: march.id } });
    if (existing) return this.battles.get(existing.id) ?? (existing.status === 'OPEN' ? this.hydrate(existing) : null);
    const defender = cityOwner(march.targetCityId);
    const owned: BattleSetup = {
      ...setup,
      attacker: setup.attacker.map((squad) => ({ ...squad, owner: march.id })),
      // The walls and towers fight for themselves; everyone else at home is the defender's.
      defender: setup.defender.map((squad) => (squad.structure ? squad : { ...squad, owner: defender })),
    };
    const state = createBattle(owned);
    const seconds = owned.rules.maxTicks / owned.rules.ticksPerSecond;
    let row: any;
    try {
      row = await this.prisma.liveBattle.create({
        data: { marchId: march.id, setup: owned as any, state: state as any, openedAt: now, endsAt: new Date(now.getTime() + seconds * 1000) },
      });
    } catch (error) {
      // Both players at once: the unique march lets one through, the other joins what it made.
      const raced = await this.prisma.liveBattle.findUnique({ where: { marchId: march.id } });
      if (!raced) throw error;
      return this.battles.get(raced.id) ?? this.hydrate(raced);
    }
    return this.hydrate(row);
  }

  async hydrate(row: any) {
    if (row.marchId) return this.hydrateRaid(row);
    const war = await this.prisma.zoneWar.findUnique({ where: { id: row.warId } });
    const config = await this.warService.config();
    const placeName = war.kind === 'SIEGE'
      ? config.trade.places.find((place) => place.code === war.zoneCode)?.name ?? war.zoneCode
      : config.world.zones.definitions.find((zone) => zone.code === war.zoneCode)?.name ?? war.zoneCode;
    const state = row.state as BattleState;
    const ids = [...new Set(state.squads.map((squad) => squad.owner).filter(Boolean))] as string[];
    const marches = await this.prisma.march.findMany({ where: { id: { in: ids } }, include: { city: { select: { playerId: true } } } });
    // Whoever holds the place defends it; their guild may watch from that side, the attackers' from theirs.
    const held = war.kind === 'SIEGE'
      ? await this.prisma.siegeCity.findUnique({ where: { code: war.zoneCode } })
      : await this.prisma.zone.findUnique({ where: { code: war.zoneCode } });
    const guilds = new Map<string, Side>();
    if (held?.guildId) guilds.set(held.guildId, DEFENDER);
    guilds.set(war.attackerGuildId, ATTACKER);
    return this.track({
      id: row.id, war, raid: null, kind: war.kind === 'SIEGE' ? 'SIEGE' : 'ZONE', placeName, guilds, state,
      log: (row.log ?? []) as TimedCommand[], pending: [], outbox: [],
      openedAt: new Date(row.openedAt).getTime(), endsAt: new Date(row.endsAt), savedAt: Date.now(),
      owners: new Map(marches.map((march) => [march.id, { playerId: march.city.playerId, side: march.warSide === 'ATTACK' ? ATTACKER : DEFENDER }])),
      members: new Set(), finishing: false,
    });
  }

  private async hydrateRaid(row: any) {
    const march = await this.prisma.march.findUnique({ where: { id: row.marchId }, include: { city: { select: { playerId: true } } } });
    const target = march ? await this.prisma.city.findUnique({ where: { id: march.targetCityId }, select: { id: true, name: true, playerId: true } }) : null;
    const state = row.state as BattleState;
    return this.track({
      id: row.id, war: null, raid: march && { marchId: march.id, cityId: march.cityId, targetCityId: march.targetCityId },
      kind: 'RAID', placeName: target ? `Thành ${target.name}` : '', guilds: new Map(), state,
      log: (row.log ?? []) as TimedCommand[], pending: [], outbox: [],
      openedAt: new Date(row.openedAt).getTime(), endsAt: new Date(row.endsAt), savedAt: Date.now(),
      owners: new Map(march && target ? [
        [march.id, { playerId: march.city.playerId, side: ATTACKER }],
        [cityOwner(target.id), { playerId: target.playerId, side: DEFENDER }],
      ] : []),
      members: new Set(), finishing: false,
    });
  }

  private track(battle: Running) {
    // Nobody is connected yet: the computer fights every army until its player comes back.
    const { state } = battle;
    if (state.commanders?.length) battle.pending.push(...state.commanders.map((owner) => ({ side: ATTACKER, owner, squadIds: [], type: 'COMMAND', manual: false }) as Command));
    this.battles.set(battle.id, battle);
    return battle;
  }

  /** Armies that reached the field since the battle began march in at their side's edge. */
  async joinArrivals(battle: Running, config: any, now: Date) {
    const arrived = await this.prisma.march.findMany({
      where: { zoneWarId: battle.war.id, kind: 'WAR', status: { in: ['MARCHING', 'RALLIED'] }, arrivesAt: { lte: now }, id: { notIn: [...battle.owners.keys()] } },
      include: { city: { include: { research: true, player: { include: { civilization: true } } } } },
    });
    for (const march of arrived) {
      const side: Side = march.warSide === 'ATTACK' ? ATTACKER : DEFENDER;
      const squads = await this.warService.liveArmy(march, config, battle.war.kind === 'SIEGE');
      battle.owners.set(march.id, { playerId: march.city.playerId, side });
      battle.pending.push({ side, owner: march.id, squadIds: [], type: 'JOIN', squads });
      await this.prisma.march.update({ where: { id: march.id }, data: { status: 'RALLIED' } });
      // A player already watching takes command of the newcomer at once.
      for (const member of battle.members) {
        if (member.playerId !== march.city.playerId || member.side !== side) continue;
        member.owners.push(march.id);
        battle.pending.push({ side, owner: march.id, squadIds: [], type: 'COMMAND', manual: true });
        this.send(member, { t: 'joined', owner: march.id });
      }
    }
  }

  /** Over: every army is booked, the place changes hands or not, and everyone watching is told. */
  async finish(battle: Running) {
    battle.finishing = true;
    try {
      await this.save(battle);
      const endedAt = new Date();
      if (battle.war) await this.warService.bookLive(battle.war, battle.state, await this.warService.config(), endedAt);
      else if (battle.raid && this.raidBooker) await this.raidBooker(battle.raid.marchId, battle.state, endedAt);
      await this.prisma.liveBattle.update({ where: { id: battle.id }, data: { status: 'DONE', outcome: outcomeOf(battle.state) as any, completedAt: endedAt } });
      const reports = await this.reports(battle.raid?.marchId ?? null, [...battle.owners.keys()]);
      for (const member of battle.members) {
        this.send(member, { t: 'end', result: battle.state.result, reports: Object.fromEntries(member.owners.map((owner) => [owner, reports.get(owner) ?? null])) });
      }
    } finally {
      this.battles.delete(battle.id);
    }
  }

  /** Each army's report once it is booked: a raid has the raider's and the city's, a war one per march. */
  private async reports(raidId: string | null, owners: string[]): Promise<Map<string, unknown>> {
    if (raidId) {
      const march = await this.prisma.march.findUnique({ where: { id: raidId } });
      return new Map(march ? [[march.id, march.report], [cityOwner(march.targetCityId), march.defenderReport]] : []);
    }
    return new Map((await this.prisma.march.findMany({ where: { id: { in: owners.filter((owner) => !owner.startsWith('city:')) } } })).map((march) => [march.id, march.report]));
  }

  // ---- players ----------------------------------------------------------------------------

  /** Sends the end of a battle already over to a player who was in it, or could watch it. Whether it did. */
  private async ended(member: Member, battleId: string): Promise<boolean> {
    if (!/^[0-9a-f-]{36}$/i.test(battleId)) return false;
    const row = await this.prisma.liveBattle.findUnique({ where: { id: battleId } });
    if (!row || row.status !== 'DONE') return false;
    const result = (row.outcome as any)?.result ?? (row.state as any)?.result ?? 'DRAW';
    if (row.marchId) {
      const march = await this.prisma.march.findUnique({ where: { id: row.marchId }, include: { city: { select: { playerId: true } } } });
      if (!march) return false;
      const target = await this.prisma.city.findUnique({ where: { id: march.targetCityId }, select: { playerId: true } });
      if (march.city.playerId === member.playerId) this.send(member, { t: 'end', result, reports: { [march.id]: march.report ?? null } });
      else if (target?.playerId === member.playerId) this.send(member, { t: 'end', result, side: DEFENDER, reports: { [cityOwner(march.targetCityId)]: march.defenderReport ?? null } });
      else return false;
      return true;
    }
    const marches = await this.prisma.march.findMany({ where: { zoneWarId: row.warId, kind: 'WAR', city: { playerId: member.playerId } } });
    if (marches.length === 0) {
      // A guild member who was only watching gets the result, with no army of theirs to report on.
      const war = await this.prisma.zoneWar.findUnique({ where: { id: row.warId } });
      const guildId = (await this.prisma.guildMember.findUnique({ where: { playerId: member.playerId } }))?.guildId;
      if (!war || !guildId || guildId !== war.attackerGuildId) return false;
      this.send(member, { t: 'end', result, reports: {} });
      return true;
    }
    this.send(member, { t: 'end', result, reports: Object.fromEntries(marches.map((march) => [march.id, march.report ?? null])) });
    return true;
  }

  private connect(socket: WebSocket, request: IncomingMessage) {
    const token = new URL(request.url ?? '', 'http://localhost').searchParams.get('token');
    let playerId: string | null = null;
    try {
      playerId = token ? (this.jwt.verify(token) as any)?.playerId ?? null : null;
    } catch {
      playerId = null;
    }
    if (!playerId) {
      socket.close(4001, 'unauthorized');
      return;
    }
    const member: Member = { socket, playerId, battleId: null, side: ATTACKER, owners: [], orders: [] };
    socket.on('message', (data) => {
      let message: any;
      try {
        message = JSON.parse(String(data));
      } catch {
        return;
      }
      this.receive(member, message);
    });
    socket.on('close', () => this.leave(member));
  }

  /** What a connected player may send: which battle to watch, orders, and letting go of command. */
  receive(member: Member, message: any) {
    if (message?.t === 'watch') return this.watch(member, String(message.battleId ?? ''));
    const battle = member.battleId ? this.battles.get(member.battleId) : null;
    if (!battle || battle.finishing) return;
    if (message?.t === 'order') return this.order(member, battle, message.order);
    if (message?.t === 'release') {
      for (const owner of member.owners) battle.pending.push({ side: member.side, owner, squadIds: [], type: 'COMMAND', manual: false });
      member.owners = [];
    }
    if (message?.t === 'resync') this.snapshot(member, battle);
  }

  async watch(member: Member, battleId: string) {
    const battle = this.battles.get(battleId);
    if (!battle || battle.finishing) {
      // Dropped just as it ended: they still get the result, never just "gone".
      if (!battle && await this.ended(member, battleId).catch(() => false)) return;
      return this.send(member, { t: 'error', message: 'Trận đánh không còn diễn ra' });
    }
    const mine = [...battle.owners.entries()].filter(([, owner]) => owner.playerId === member.playerId);
    // No army here: a member of a guild fighting the war may still watch, from their guild's side.
    let watchingFrom: Side | undefined;
    if (mine.length === 0) {
      const guildId = (await this.prisma.guildMember.findUnique({ where: { playerId: member.playerId } }))?.guildId;
      watchingFrom = guildId ? battle.guilds.get(guildId) : undefined;
      if (watchingFrom === undefined) return this.send(member, { t: 'error', message: 'Bạn không có quân trong trận này' });
    }
    if (member.battleId) this.leave(member);
    member.battleId = battle.id;
    member.watching = watchingFrom !== undefined;
    member.side = watchingFrom ?? mine[0][1].side;
    member.owners = mine.filter(([, owner]) => owner.side === member.side).map(([id]) => id);
    battle.members.add(member);
    for (const owner of member.owners) battle.pending.push({ side: member.side, owner, squadIds: [], type: 'COMMAND', manual: true });
    this.snapshot(member, battle);
  }

  private snapshot(member: Member, battle: Running) {
    this.send(member, {
      t: 'snapshot',
      battle: {
        id: battle.id, warId: battle.war?.id ?? null, marchId: battle.raid?.marchId ?? null, kind: battle.kind, placeName: battle.placeName,
        state: battle.state, hash: stateHash(battle.state), openedAt: new Date(battle.openedAt), endsAt: battle.endsAt,
        serverNow: new Date(), mySide: member.side, myOwners: member.owners, watching: Boolean(member.watching),
      },
    });
  }

  /** An order from a player for their own army, on their own side; the engine drops anything else. */
  order(member: Member, battle: Running, raw: any) {
    const now = Date.now();
    if (member.watching) return;
    member.orders = member.orders.filter((at) => now - at < 1000);
    if (member.orders.length >= this.settings.orders_per_second || !raw || !ORDER_TYPES.has(raw.type) || !Array.isArray(raw.squadIds)) return;
    member.orders.push(now);
    const owner = member.owners.includes(raw.owner) ? raw.owner : member.owners[0];
    if (!owner) return;
    const squadIds = raw.squadIds.filter((id: unknown) => Number.isInteger(id)).slice(0, MAX_SQUADS_PER_ORDER);
    const base = { side: member.side, owner, squadIds };
    let command: Command;
    if (raw.type === 'MOVE' || raw.type === 'ADVANCE') command = {
      ...base, type: raw.type, x: Number(raw.x), y: Number(raw.y), ...(raw.formation === true ? { formation: true } : {}),
    };
    else if (raw.type === 'ATTACK') command = { ...base, type: 'ATTACK', targetId: Number(raw.targetId) };
    else if (raw.type === 'CAST') command = { ...base, squadIds: squadIds.slice(0, 1), type: 'CAST', skill: Number(raw.skill), x: Number(raw.x), y: Number(raw.y) };
    else command = { ...base, type: raw.type };
    battle.pending.push(command);
  }

  /** A player who goes away hands their army to the computer, unless they're still here elsewhere. */
  private leave(member: Member) {
    const battle = member.battleId ? this.battles.get(member.battleId) : null;
    member.battleId = null;
    if (!battle) return;
    battle.members.delete(member);
    for (const owner of member.owners) {
      const still = [...battle.members].some((other) => other.owners.includes(owner));
      if (!still) battle.pending.push({ side: member.side, owner, squadIds: [], type: 'COMMAND', manual: false });
    }
  }

  private broadcast(battle: Running, message: unknown) {
    const text = JSON.stringify(message);
    for (const member of battle.members) if (member.socket.readyState === WebSocket.OPEN) member.socket.send(text);
  }

  private send(member: Member, message: unknown) {
    if (member.socket.readyState === WebSocket.OPEN) member.socket.send(JSON.stringify(message));
  }
}
