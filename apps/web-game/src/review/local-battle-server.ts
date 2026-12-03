import { ATTACKER, DEFENDER, createBattle, outcomeOf, resumeBattle, stateHash, step, type BattleSetup, type BattleState, type Command } from '@tdvm/battle-engine';
import type { BattleTransport, Checkpoint } from '../game/battle/battle-session';
import type { InitiateBattleResponse } from '../types/api.types';

/** Plays the API: keeps its own copy of the battle and only moves it by replaying what it is sent. */
export function localServer(setup: BattleSetup, name: string, title?: string, holdDefenders = false): { first: Checkpoint & { deadlineAt: string }; transport: BattleTransport } {
  let state: BattleState = createBattle(setup);
  if (setup.rules.individualMelee && !holdDefenders)
    for (const squad of state.squads) if (squad.side === ATTACKER) squad.order = { type: 'HOLD' };
  if (holdDefenders) for (const squad of state.squads) if (squad.side === DEFENDER) squad.order = { type: 'HOLD' };
  const report = (): InitiateBattleResponse => {
    const outcome = outcomeOf(state);
    const lost = (side: typeof outcome.attacker) => side.units.map((entry) => ({ unitCode: entry.code, lost: entry.lost }));
    return {
      battleId: 'review', result: outcome.result, totalRounds: 0, npcEnemy: { name, level: 0 },
      title,
      casualties: { attacker: lost(outcome.attacker), defender: lost(outcome.defender) },
      reward: outcome.result === 'VICTORY' ? { wood: '1200', food: '900', gold: '150' } : null,
    };
  };
  const reply = (): Checkpoint => ({ status: state.result ? 'DONE' : 'OPEN', tick: state.tick, hash: stateHash(state), result: state.result, state: structuredClone(state), report: state.result ? report() : null });
  const lag = <T>(value: T) => new Promise<T>((resolve) => window.setTimeout(() => resolve(value), 120));
  return {
    first: { ...reply(), deadlineAt: new Date(Date.now() + (setup.rules.maxTicks / setup.rules.ticksPerSecond + 20) * 1000).toISOString() },
    transport: {
      async checkpoint(commands, uptoTick, handOver) {
        while (!state.result && state.tick < uptoTick) {
          const now = commands.filter((entry) => entry.tick === state.tick).map(({ tick: _tick, ...order }) => ({ side: ATTACKER, ...order }) as Command);
          step(state, now, [DEFENDER]);
        }
        if (handOver && !state.result) state = resumeBattle(state, [], { auto: [ATTACKER, DEFENDER] });
        return lag(reply());
      },
      reload: async () => lag(reply()),
    },
  };
}
