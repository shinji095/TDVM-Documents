import { ATTACKER, DEFENDER, stateHash, step, type BattleEvent, type BattleResult, type BattleState, type Command } from '@tdvm/battle-engine';
import type { WireCommand } from '../../services/api/battle-api';
import type { InitiateBattleResponse } from '../../types/api.types';

/** What the server says about a battle after a checkpoint or a reload. */
export interface Checkpoint {
  status?: 'OPEN' | 'DONE';
  tick: number;
  hash: string;
  result: BattleResult | null;
  state: BattleState;
  report?: InitiateBattleResponse | null;
}

/** How a session reaches whoever has the last word on the battle: the API, or a stand-in for previews. */
export interface BattleTransport {
  checkpoint(commands: WireCommand[], uptoTick: number, handOver: boolean): Promise<Checkpoint>;
  reload(): Promise<Checkpoint>;
}

export interface SessionHooks {
  /** What happened in one tick, for drawing. `state` is as it stands after the tick. */
  onEvents(events: BattleEvent[], state: BattleState): void;
  /** The server has a result. The report may be missing if it could not be read back. */
  onEnd(result: BattleResult, report: InitiateBattleResponse | null): void;
  onConnection(ok: boolean): void;
}

export type Order = Omit<WireCommand, 'tick'>;

/**
 * What the battlefield needs from whatever runs the battle: a battle fought alone against the
 * checkpointing API, or a war shared with other players and run by the server's clock.
 */
export interface BattleDriver {
  readonly state: BattleState;
  readonly previous: Map<number, { x: number; y: number }>;
  readonly over: boolean;
  readonly secondsLeft: number;
  /** Steps the battle to now; returns how far into the current tick it is, 0 to 1. */
  update(now: number): number;
  order(order: Order): void;
  /** Gives the rest of the fight to the computer. */
  handOver(): void;
}

const CHECKPOINT_TICKS = 30;
/** A tab that was hidden catches up this fast and no faster, so the fight stays watchable. */
const MAX_STEPS_PER_FRAME = 30;

/**
 * Runs the battle on the player's machine so it can be drawn and commanded without waiting on the
 * network, and keeps the server in step: every few seconds it sends the orders given since the
 * last checkpoint and compares fingerprints. The server's state always wins a disagreement.
 */
export class BattleSession implements BattleDriver {
  state: BattleState;
  /** Where each squad stood one tick ago, to draw movement smoothly between ticks. */
  readonly previous = new Map<number, { x: number; y: number }>();
  private readonly tickMs: number;
  private baseTick: number;
  private startedAt: number;
  private unacked: WireCommand[] = [];
  private sending = false;
  private sendAgain = false;
  private ended = false;
  private handedOver = false;

  constructor(start: Checkpoint, private readonly deadlineAt: number, private readonly transport: BattleTransport, private readonly hooks: SessionHooks) {
    this.state = structuredClone(start.state);
    this.tickMs = 1000 / this.state.rules.ticksPerSecond;
    this.baseTick = this.state.tick;
    this.startedAt = performance.now();
  }

  get over() {
    return this.ended;
  }

  /** Seconds left before the camp is counted as having held. */
  get secondsLeft() {
    return Math.max(0, Math.ceil((this.state.rules.maxTicks - this.state.tick) / this.state.rules.ticksPerSecond));
  }

  /** Gives an order. It takes effect on the next tick, here and on the server alike. */
  order(order: Order) {
    if (this.ended || this.handedOver || this.state.result || order.squadIds.length === 0) return;
    this.unacked.push({ ...order, tick: this.state.tick });
  }

  /** Lets the computer fight the rest. The server decides from the last checkpoint on. */
  handOver() {
    if (this.ended || this.handedOver) return;
    this.handedOver = true;
    void this.flush();
  }

  /**
   * Advances to where the clock says the battle should be. Returns how far into the current tick
   * the moment is, 0 to 1, for interpolating positions.
   */
  update(now: number): number {
    if (this.ended || this.handedOver) return 1;
    const target = this.baseTick + Math.floor((now - this.startedAt) / this.tickMs);
    let steps = 0;
    while (!this.state.result && this.state.tick < target && steps++ < MAX_STEPS_PER_FRAME) {
      for (const squad of this.state.squads) this.previous.set(squad.id, { x: squad.x, y: squad.y });
      const tick = this.state.tick;
      const commands = this.unacked.filter((entry) => entry.tick === tick).map(({ tick: _tick, ...order }) => ({ side: ATTACKER, ...order }) as Command);
      this.hooks.onEvents(step(this.state, commands, [DEFENDER]), this.state);
      if (this.state.result || this.state.tick % CHECKPOINT_TICKS === 0) void this.flush();
    }
    // Past the server's deadline it has already finished the fight itself.
    if (!this.state.result && Date.now() > this.deadlineAt + 2000) void this.resync();
    return this.state.result ? 1 : Math.min(1, ((now - this.startedAt) % this.tickMs) / this.tickMs);
  }

  private async flush() {
    if (this.ended) return;
    if (this.sending) {
      this.sendAgain = true;
      return;
    }
    this.sending = true;
    const uptoTick = this.state.tick;
    const mine = stateHash(this.state);
    const handOver = this.handedOver;
    try {
      const reply = await this.transport.checkpoint(this.unacked.filter((entry) => entry.tick < uptoTick), uptoTick, handOver);
      this.hooks.onConnection(true);
      this.unacked = this.unacked.filter((entry) => entry.tick >= uptoTick);
      if (reply.result && (reply.status === 'DONE' || handOver)) this.end(reply);
      else if (reply.tick !== uptoTick || reply.hash !== mine) {
        // Should never happen between two honest copies of the engine; worth knowing about if it does.
        console.warn(`Battle out of step at tick ${uptoTick}: server ${reply.tick}/${reply.hash}, client ${mine}`);
        this.adopt(reply);
      }
    } catch {
      // Refused or unreachable: ask where the battle really stands and carry on from there.
      this.sending = false;
      await this.resync();
      return;
    }
    this.sending = false;
    if (this.sendAgain) {
      this.sendAgain = false;
      void this.flush();
    }
  }

  private async resync() {
    if (this.sending || this.ended) return;
    this.sending = true;
    try {
      const reply = await this.transport.reload();
      this.hooks.onConnection(true);
      if (reply.status === 'DONE' && reply.result) this.end(reply);
      else this.adopt(reply);
    } catch {
      this.hooks.onConnection(false);
      // Give the network a moment before the next tick tries again.
      await new Promise((resolve) => window.setTimeout(resolve, 2000));
    } finally {
      this.sending = false;
    }
  }

  /** Takes the server's state as the truth. Orders it hasn't seen yet are replayed on top. */
  private adopt(reply: Checkpoint) {
    this.state = structuredClone(reply.state);
    this.previous.clear();
    this.unacked = this.unacked.filter((entry) => entry.tick >= reply.tick);
    if (this.state.result && reply.status !== 'DONE') void this.flush();
  }

  private end(reply: Checkpoint) {
    if (this.ended) return;
    this.ended = true;
    this.state = structuredClone(reply.state);
    this.hooks.onEnd(reply.result!, reply.report ?? null);
  }
}
