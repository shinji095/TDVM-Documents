import type { BattleOutcome, BattleResult, BattleSetup, BattleState, TimedCommand } from '@tdvm/battle-engine';
import type { LiveWar } from './live-api';
import { apiGet, apiPost } from './api-client';
import type { InitiateBattleResponse } from '../../types/api.types';

/** A battle the player commands, as the server holds it. */
export interface FieldBattle {
  id: string;
  status: 'OPEN' | 'DONE';
  setup: BattleSetup;
  /** The server's state at `tick`: the one that counts. */
  state: BattleState;
  log: TimedCommand[];
  tick: number;
  hash: string;
  result: BattleResult | null;
  outcome: BattleOutcome | null;
  openedAt: string;
  deadlineAt: string;
  /** Present once the battle is over. */
  report?: InitiateBattleResponse | null;
}

/** An order as it goes over the wire: the side is always the player's own. */
export interface WireCommand {
  tick: number;
  type: 'MOVE' | 'ADVANCE' | 'ATTACK' | 'HOLD' | 'STOP' | 'RETREAT' | 'CAST';
  squadIds: number[];
  formation?: true;
  /** For CAST: which of the hero's skills. */
  skill?: number;
  x?: number;
  y?: number;
  targetId?: number;
}

export const battleApi = {
  get(marchId: string) {
    return apiGet<{ marchStatus: string; choiceUntil: string | null; battle: FieldBattle | null; live?: LiveWar | null }>(`/world/marches/${marchId}/battle`);
  },
  /**
   * Take command. Safe to repeat: a battle already open comes back as it stands. A raid comes back
   * as `{ live }`, being fought over the socket so the city raided can command its side too.
   */
  open(marchId: string) {
    return apiPost<FieldBattle | { live: LiveWar }>(`/world/marches/${marchId}/battle`, {});
  },
  checkpoint(marchId: string, commands: WireCommand[], uptoTick: number, handOver = false) {
    return apiPost<FieldBattle>(`/world/marches/${marchId}/battle/commands`, { commands, uptoTick, handOver });
  },
  auto(marchId: string) {
    return apiPost<{ marchStatus: string; report: InitiateBattleResponse | null }>(`/world/marches/${marchId}/battle/auto`, {});
  },
};
