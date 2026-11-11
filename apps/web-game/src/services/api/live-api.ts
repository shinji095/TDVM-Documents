import { apiGet } from './api-client';

/**
 * A battle being fought live: a zone war or siege the player has an army in, a raid on or by their
 * city, or (`side: 'WATCH'`) a war their guild is fighting that they can only watch.
 */
export interface LiveWar {
  battleId: string;
  warId: string | null;
  marchId?: string | null;
  kind: 'ZONE' | 'SIEGE' | 'RAID';
  placeName: string;
  side: 'ATTACK' | 'DEFEND' | 'WATCH';
  /** The side the player sees the battle from; for a watcher, their guild's. */
  watchSide: 'ATTACK' | 'DEFEND';
  endsAt: string;
  tick: number;
  maxTicks: number;
}

export const liveApi = {
  list() {
    return apiGet<LiveWar[]>('/world/live');
  },
};

/** Where the live battle socket is: the API's own address, over ws(s). */
export function liveSocketUrl(token: string): string {
  const base = (import.meta.env.VITE_API_BASE_URL as string) || 'http://localhost:3000/api/v1';
  const url = new URL(`${base.replace(/\/$/, '')}/live`);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.searchParams.set('token', token);
  return url.toString();
}
