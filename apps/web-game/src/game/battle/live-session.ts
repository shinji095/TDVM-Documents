import { ATTACKER, DEFENDER, stateHash, step, type BattleEvent, type BattleResult, type BattleState, type Side, type TimedCommand } from '@tdvm/battle-engine';
import type { InitiateBattleResponse } from '../../types/api.types';
import type { BattleDriver, Order } from './battle-session';

/** The server's picture of a live battle, sent on joining and whenever a client falls out of step. */
export interface LiveSnapshot {
  id: string;
  warId: string | null;
  marchId?: string | null;
  kind: 'ZONE' | 'SIEGE' | 'RAID';
  placeName: string;
  state: BattleState;
  hash: string;
  endsAt: string;
  mySide: Side;
  myOwners: string[];
  /** Only watching: no army of the player's own on the field. */
  watching?: boolean;
}

export interface LiveHooks {
  onEvents(events: BattleEvent[], state: BattleState): void;
  onEnd(result: BattleResult, report: InitiateBattleResponse | null): void;
  onConnection(ok: boolean): void;
  /** Another of the player's armies has reached the field. */
  onJoined?(owner: string): void;
}

/** Ticks a frame may cover before a hidden tab catches up in several frames instead of one. */
const MAX_STEPS_PER_FRAME = 60;

/**
 * A war shared with other players, in lockstep with the server. The server runs the clock and sends
 * every few ticks what it applied; this runs the same ticks with the same orders, so every client
 * sees the same battle, and asks for a fresh picture if its fingerprint ever disagrees. Orders go
 * straight to the server, which applies them on its next tick for everyone at once.
 */
export class LiveSession implements BattleDriver {
  state!: BattleState;
  readonly previous = new Map<number, { x: number; y: number }>();
  mySide: Side = ATTACKER;
  myOwners: string[] = [];
  watching = false;
  snapshot: LiveSnapshot | null = null;
  private hooks: LiveHooks | null = null;
  private socket: WebSocket | null = null;
  private frames: Array<{ upto: number; commands: TimedCommand[]; hash: string }> = [];
  private nextStepAt: number | null = null;
  private lastStepAt: number | null = null;
  private ended = false;
  private retry = 0;
  private ready: Promise<LiveSnapshot>;
  private resolveReady!: (snapshot: LiveSnapshot) => void;
  private rejectReady!: (error: Error) => void;

  constructor(private readonly url: () => string, private readonly battleId: string) {
    this.ready = new Promise((resolve, reject) => {
      this.resolveReady = resolve;
      this.rejectReady = reject;
    });
    this.connect();
  }

  /** Resolves with the first picture of the battle, or fails if the server won't let this player in. */
  whenReady() {
    return this.ready;
  }

  attach(hooks: LiveHooks) {
    this.hooks = hooks;
  }

  get over() {
    return this.ended;
  }

  get secondsLeft() {
    return Math.max(0, Math.ceil((this.state.rules.maxTicks - this.state.tick) / this.state.rules.ticksPerSecond));
  }

  update(now: number): number {
    if (this.ended || !this.state) return 1;
    const tickMs = 1000 / this.state.rules.ticksPerSecond;
    let steps = 0;
    while (this.frames.length && this.nextStepAt !== null && steps < MAX_STEPS_PER_FRAME) {
      const frame = this.frames[0];
      if (this.state.tick < frame.upto && !this.state.result) {
        const confirmed = this.frames[this.frames.length - 1].upto;
        // After a suspended tab, replay old confirmed ticks silently. Keep the
        // most recent ones at normal speed so the player sees current exchanges.
        const catchingUp = confirmed - this.state.tick > 6;
        if (!catchingUp && now < this.nextStepAt) break;
        for (const squad of this.state.squads) this.previous.set(squad.id, { x: squad.x, y: squad.y });
        const tick = this.state.tick;
        const commands = frame.commands.filter(entry => entry.tick === tick).map(entry => entry.command);
        const events = step(this.state, commands, [ATTACKER, DEFENDER]);
        this.hooks?.onEvents(catchingUp ? events.filter(event => event.type === 'JOINED' || event.type === 'DESTROYED' || event.type === 'ESCAPED') : events, this.state);
        this.lastStepAt = catchingUp ? now - tickMs : Math.max(now - tickMs, this.nextStepAt);
        this.nextStepAt = this.lastStepAt + tickMs;
        steps++;
      }
      if (this.state.tick < frame.upto && !this.state.result) continue;
      this.frames.shift();
      if (stateHash(this.state) !== frame.hash) {
        console.warn(`Live battle out of step at tick ${frame.upto}`);
        this.frames = [];
        this.send({ t: 'resync' });
        break;
      }
    }
    if (this.lastStepAt === null) return 1;
    return Math.max(0, Math.min(1, (now - this.lastStepAt) / tickMs));
  }

  order(order: Order) {
    if (this.ended || this.watching || !this.state) return;
    const byOwner = new Map<string, number[]>();
    for (const id of order.squadIds) {
      const owner = this.state.squads[id]?.owner;
      if (!owner || !this.myOwners.includes(owner)) continue;
      const group = byOwner.get(owner) ?? [];
      group.push(id);
      byOwner.set(owner, group);
    }
    for (const [owner, ids] of byOwner) {
      for (let i = 0; i < ids.length; i += 64) {
        this.send({ t: 'order', order: { ...order, owner, squadIds: ids.slice(i, i + 64) } });
      }
    }
  }

  handOver() {
    if (this.ended) return;
    if (!this.watching) this.send({ t: 'release' });
    this.close();
    this.hooks?.onEnd(this.state.result ?? 'DRAW', null);
  }

  close() {
    this.ended = true;
    this.socket?.close();
    this.socket = null;
  }

  private connect() {
    if (this.ended) return;
    const socket = new WebSocket(this.url());
    this.socket = socket;
    socket.addEventListener('open', () => {
      this.retry = 0;
      this.hooks?.onConnection(true);
      socket.send(JSON.stringify({ t: 'watch', battleId: this.battleId }));
    });
    socket.addEventListener('message', (event) => this.receive(JSON.parse(String(event.data))));
    socket.addEventListener('close', (event) => {
      if (this.socket !== socket || this.ended) return;
      if (event.code === 4001) return this.fail(new Error('unauthorized'));
      this.hooks?.onConnection(false);
      // Back again shortly; the server's next picture puts the battle right.
      window.setTimeout(() => this.connect(), Math.min(5000, 500 * 2 ** this.retry++));
    });
  }

  private receive(message: any) {
    if (message.t === 'snapshot') {
      const snapshot = message.battle as LiveSnapshot;
      this.snapshot = snapshot;
      this.state = structuredClone(snapshot.state);
      this.mySide = snapshot.mySide;
      this.myOwners = snapshot.myOwners;
      this.watching = Boolean(snapshot.watching);
      this.previous.clear();
      this.frames = [];
      this.nextStepAt = this.lastStepAt = null;
      this.resolveReady(snapshot);
    } else if (message.t === 'frame') {
      if (!this.state || message.upto <= this.state.tick) return;
      if (this.frames.length && message.upto <= this.frames[this.frames.length - 1].upto) return;
      const now = performance.now(), tickMs = 1000 / this.state.rules.ticksPerSecond;
      if (this.nextStepAt === null) this.nextStepAt = now + tickMs * .4;
      else if (!this.frames.length && this.nextStepAt < now - tickMs) this.nextStepAt = now;
      this.frames.push({ upto: message.upto, commands: message.commands, hash: message.hash });
    } else if (message.t === 'joined') {
      if (!this.myOwners.includes(message.owner)) this.myOwners = [...this.myOwners, message.owner];
      this.hooks?.onJoined?.(message.owner);
    } else if (message.t === 'end') {
      // Let the last frames play out before the result covers the field.
      const reports = Object.values(message.reports ?? {}) as Array<InitiateBattleResponse | null>;
      const finish = () => {
        if (this.frames.length) return void window.setTimeout(finish, 100);
        this.ended = true;
        this.socket?.close();
        // Back only after the end, the server says which side the player was on.
        const side = message.side ?? this.mySide;
        const mine = side === ATTACKER ? message.result : message.result === 'VICTORY' ? 'DEFEAT' : message.result === 'DEFEAT' ? 'VICTORY' : 'DRAW';
        this.hooks?.onEnd(mine, reports.find(Boolean) ?? null);
      };
      finish();
    } else if (message.t === 'error') {
      this.fail(new Error(message.message));
    }
  }

  private fail(error: Error) {
    this.ended = true;
    this.socket?.close();
    this.rejectReady(error);
  }

  private send(message: unknown) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }
}
