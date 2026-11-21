import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import {
  ATTACKER, DEFENDER, createBattle, outcomeOf, resumeBattle, stateHash, step,
  type BattleOutcome, type BattleSetup, type BattleState, type Command, type TimedCommand,
} from '@tdvm/battle-engine';
import { PrismaService } from '../../database/prisma.service';

const MAX_COMMANDS_PER_REQUEST = 400;
const MAX_SQUADS_PER_COMMAND = 64;
const COMMAND_TYPES = new Set(['MOVE', 'ADVANCE', 'ATTACK', 'HOLD', 'STOP', 'RETREAT', 'CAST']);

/** How battles by hand are offered. Off unless the game config turns it on. */
export function fieldSettings(config: any): { enabled: boolean; choice_seconds: number; grace_seconds: number } {
  return { enabled: false, choice_seconds: 30, grace_seconds: 20, ...config?.combat?.field };
}

/** Until when a march that has arrived waits for its player to choose. */
export function choiceUntil(march: { arrivesAt: Date }, config: any): Date {
  return new Date(march.arrivesAt.getTime() + fieldSettings(config).choice_seconds * 1000);
}

/**
 * Keeps a battle the player is commanding. The client runs the same engine to draw the fight and
 * sends its commands here every few seconds; this replays them, so the state it holds is the only
 * one that counts. If the player stops sending, the computer finishes from the last checkpoint.
 */
@Injectable()
export class FieldBattleService {
  constructor(private prisma: PrismaService) {}

  find(marchId: string) {
    return this.prisma.fieldBattle.findUnique({ where: { marchId } });
  }

  /** Starts the clock. A second call for the same march gets the battle already open. */
  async open(march: { id: string; cityId: string }, setup: BattleSetup, config: any, now = new Date()) {
    const existing = await this.find(march.id);
    if (existing) return existing;
    const state = createBattle(setup);
    const seconds = setup.rules.maxTicks / setup.rules.ticksPerSecond + fieldSettings(config).grace_seconds;
    try {
      return await this.prisma.fieldBattle.create({
        data: {
          marchId: march.id, cityId: march.cityId, setup: setup as any, state: state as any,
          openedAt: now, deadlineAt: new Date(now.getTime() + seconds * 1000),
        },
      });
    } catch (error) {
      // Two requests at once: the unique march id lets one through, the other reads what it made.
      const raced = await this.find(march.id);
      if (raced) return raced;
      throw error;
    }
  }

  /**
   * Replays the player's commands up to `uptoTick` and stores where that leaves the battle.
   * History is closed: a command for a tick already replayed is refused, and the battle can't be
   * run ahead of the wall clock, so nobody can look at the future and then choose.
   */
  async advance(battle: any, raw: unknown, uptoTick: number, now = new Date()) {
    if (battle.status !== 'OPEN') throw new ConflictException('Trận đánh đã kết thúc');
    const state = battle.state as BattleState;
    const { rules } = state;
    if (!Number.isInteger(uptoTick) || uptoTick < 0) throw new BadRequestException('uptoTick không hợp lệ');
    const elapsed = Math.floor(((now.getTime() - new Date(battle.openedAt).getTime()) / 1000) * rules.ticksPerSecond);
    if (uptoTick > Math.min(rules.maxTicks, elapsed + rules.ticksPerSecond * 2)) throw new BadRequestException('Trận đánh chưa diễn ra tới đó');
    // A retry of a checkpoint already taken changes nothing.
    if (uptoTick <= battle.tick) return this.describe(battle);

    const commands = this.sanitize(raw, battle.tick, uptoTick);
    const byTick = new Map<number, Command[]>();
    for (const entry of commands) byTick.set(entry.tick, [...(byTick.get(entry.tick) ?? []), entry.command]);
    while (!state.result && state.tick < uptoTick) step(state, byTick.get(state.tick) ?? [], [DEFENDER]);

    const log = [...(battle.log as TimedCommand[]), ...commands.filter((entry) => entry.tick < state.tick)];
    const saved = await this.prisma.fieldBattle.updateMany({
      where: { id: battle.id, status: 'OPEN', tick: battle.tick },
      data: { state: state as any, log: log as any, tick: state.tick },
    });
    if (saved.count === 0) throw new ConflictException('Trận đánh vừa được cập nhật ở nơi khác');
    return this.describe({ ...battle, state, log, tick: state.tick });
  }

  /** The result from the last checkpoint on, with the computer commanding both sides if it isn't over yet. */
  conclude(battle: any): { outcome: BattleOutcome; state: BattleState } {
    const state = resumeBattle(JSON.parse(JSON.stringify(battle.state)) as BattleState, [], { auto: [ATTACKER, DEFENDER] });
    return { outcome: outcomeOf(state), state };
  }

  /** What the client needs to draw the battle, or to pick it up again after a reload. */
  describe(battle: any) {
    const state = battle.state as BattleState;
    return {
      id: battle.id,
      status: battle.status,
      setup: battle.setup,
      state,
      log: battle.log,
      tick: battle.tick,
      hash: stateHash(state),
      result: state.result,
      outcome: battle.outcome ?? null,
      openedAt: battle.openedAt,
      deadlineAt: battle.deadlineAt,
    };
  }

  /** Only well-formed orders for the player's own side, inside the window being replayed, in tick order. */
  private sanitize(raw: unknown, fromTick: number, uptoTick: number): TimedCommand[] {
    if (raw === undefined || raw === null) return [];
    if (!Array.isArray(raw) || raw.length > MAX_COMMANDS_PER_REQUEST) throw new BadRequestException('Danh sách lệnh không hợp lệ');
    const commands: TimedCommand[] = [];
    for (const entry of raw) {
      const tick = entry?.tick;
      if (!Number.isInteger(tick) || tick < fromTick || tick >= uptoTick) throw new BadRequestException('Lệnh nằm ngoài khoảng thời gian được gửi');
      if (!COMMAND_TYPES.has(entry.type) || !Array.isArray(entry.squadIds) || entry.squadIds.length > MAX_SQUADS_PER_COMMAND) throw new BadRequestException('Lệnh không hợp lệ');
      const squadIds = entry.squadIds.filter((id: unknown) => Number.isInteger(id));
      const base = { side: ATTACKER, squadIds };
      if (entry.type === 'MOVE' || entry.type === 'ADVANCE') commands.push({ tick, command: {
        ...base, type: entry.type, x: Number(entry.x), y: Number(entry.y), ...(entry.formation === true ? { formation: true } : {}),
      } });
      else if (entry.type === 'CAST') commands.push({ tick, command: { ...base, squadIds: squadIds.slice(0, 1), type: 'CAST', skill: Number(entry.skill), x: Number(entry.x), y: Number(entry.y) } });
      else if (entry.type === 'ATTACK') commands.push({ tick, command: { ...base, type: 'ATTACK', targetId: Number(entry.targetId) } });
      else commands.push({ tick, command: { ...base, type: entry.type } });
    }
    // Stable: commands for the same tick keep the order the player gave them in.
    return commands.map((entry, index) => ({ entry, index })).sort((a, b) => a.entry.tick - b.entry.tick || a.index - b.index).map(({ entry }) => entry);
  }
}
