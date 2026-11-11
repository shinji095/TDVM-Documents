import { createBattle, outcomeOf, step } from './engine';
import type { BattleOutcome, BattleSetup, BattleState, Command, Side, TimedCommand } from './types';

export interface RunOptions {
  /** Sides the computer commands. A side not listed only does what the log tells it. */
  auto?: Side[];
  /** From this tick on the computer commands every side: a player who dropped out mid-battle. */
  autoFromTick?: number;
}

/**
 * Plays a battle to its end from a setup and a command log. This is what makes a client-run battle
 * trustworthy: the server replays the log it was sent and uses its own result. Commands are taken
 * in log order within a tick; ones stamped with a tick already past are dropped.
 */
export function runBattle(setup: BattleSetup, log: TimedCommand[] = [], options: RunOptions = {}): BattleOutcome {
  return outcomeOf(resumeBattle(createBattle(setup), log, options));
}

/** Same, from a state already in progress (a stored checkpoint). Mutates and returns it. */
export function resumeBattle(state: BattleState, log: TimedCommand[] = [], options: RunOptions = {}): BattleState {
  const byTick = new Map<number, Command[]>();
  for (const entry of log) {
    if (!entry || !Number.isInteger(entry.tick) || entry.tick < state.tick) continue;
    const list = byTick.get(entry.tick);
    if (list) list.push(entry.command);
    else byTick.set(entry.tick, [entry.command]);
  }
  const everyone: Side[] = [0, 1];
  while (!state.result) {
    const handedOver = options.autoFromTick !== undefined && state.tick >= options.autoFromTick;
    step(state, byTick.get(state.tick) ?? [], handedOver ? everyone : options.auto ?? []);
  }
  return state;
}

/** A battle nobody commands: both sides left to the computer. */
export function autoBattle(setup: BattleSetup): BattleOutcome {
  return runBattle(setup, [], { auto: [0, 1] });
}
