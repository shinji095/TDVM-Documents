import { apiGet, apiPost } from './api-client';
import type { InitiateBattleResponse } from '../../types/api.types';
import type { LiveWar } from './live-api';

export interface March {
  coordinateSpace: 'WORLD' | 'REGION' | 'REGION_LEGACY';
  id: string;
  campName: string;
  kind: 'NPC' | 'PLUNDER' | 'WAR' | 'OUTPOST' | 'ENCAMP';
  /** Set when this army was sent to a declared zone war or siege. */
  zoneWarId?: string | null;
  npcEnemyId: string | null;
  targetCityId: string | null;
  loot: Record<string, number> | null;
  heroIds: string[];
  status: 'MARCHING' | 'ENGAGED' | 'RALLIED' | 'RETURNING' | 'DONE';
  /** While ENGAGED: until when the player may still take command of the battle. */
  choiceUntil?: string | null;
  units: Record<string, number>;
  survivors: Record<string, number> | null;
  foodSpent: number;
  from: { x: number; y: number };
  to: { x: number; y: number };
  departedAt: string;
  arrivesAt: string;
  returnsAt: string | null;
  /** The battle's result until the player has been shown it. */
  report: InitiateBattleResponse | null;
  secondsOneWay: number;
}

export interface MarchRules {
  seconds_per_tile: number;
  min_seconds: number;
  food_per_unit_tile: number;
  max_food: number;
}

export interface HeroRules {
  base_capacity: number;
  capacity_per_command: number;
  max_per_march: number;
  food_discount_per_intelligence: number;
  max_food_discount: number;
  march_speed_cap?: number;
  food_passive_cap?: number;
}

export interface PlunderRules {
  protected_share: number;
  carry_per_unit: number;
  repeat_cooldown_seconds: number;
}

export interface IncomingMarch {
  id: string;
  kind?: March['kind'];
  status?: 'MARCHING' | 'ENGAGED';
  /** The raider's city. */
  attackerCity?: string | null;
  /** While a raid waits at the gates: until when the city may still take command of its defence. */
  choiceUntil?: string | null;
  /** Set while the raid is being fought live, for the city to join. */
  liveBattleId?: string | null;
  canDefend?: boolean;
  from: { x: number; y: number };
  to: { x: number; y: number };
  departedAt: string;
  arrivesAt: string;
}

export interface MarchOverview {
  me: { x: number; y: number };
  launchPoints: { x: number; y: number; name: string }[];
  params: MarchRules;
  plunder: PlunderRules;
  heroRules: HeroRules;
  marches: March[];
  defenses: { id: string; report: InitiateBattleResponse }[];
  incoming: IncomingMarch[];
}

export interface WorldCity {
  id: string;
  name: string;
  x: number;
  y: number;
  username: string;
  level: number;
  age: string;
  civilization: string | null;
  guildName?: string | null;
  activity: 'ACTIVE' | 'AWAY' | 'INACTIVE';
  /** Why the viewer can't raid this city, if they can't. */
  block: string | null;
  cooldownSeconds: number;
}

export interface RaidTarget extends WorldCity {
  distance: number;
  secondsOneWay: number;
}

export const marchApi = {
  overview() {
    return apiGet<MarchOverview>('/world/marches');
  },
  send(npcEnemyId: string, units: Record<string, number>, heroIds: string[], regionSpotId?: string) {
    return apiPost<March>('/world/marches', { npcEnemyId, units, heroIds, regionSpotId });
  },
  plunder(targetCityId: string, units: Record<string, number>, heroIds: string[]) {
    return apiPost<March>('/world/marches', { targetCityId, units, heroIds });
  },
  rally(zoneWarId: string, units: Record<string, number>, heroIds: string[]) {
    return apiPost<March>('/world/marches', { zoneWarId, units, heroIds });
  },
  attackOutpost(outpostId: string, units: Record<string, number>, heroIds: string[]) {
    return apiPost<March>('/world/marches', { outpostId, units, heroIds });
  },
  /** Camp an army on a world tile until it is recalled. */
  encamp(x: number, y: number, units: Record<string, number>, heroIds: string[]) {
    return apiPost<March>('/world/marches/encamp', { x, y, units, heroIds });
  },
  recall(id: string) {
    return apiPost<March>(`/world/marches/${id}/recall`, {});
  },
  targets() {
    return apiGet<{ targets: RaidTarget[] }>('/world/marches/targets');
  },
  /** Command the city's own defence against a raid at its gates: it is fought live, both players commanding. */
  defend(id: string) {
    return apiPost<LiveWar>(`/world/marches/${id}/defend`, {});
  },
  markSeen(id: string) {
    return apiPost<{ ok: boolean }>(`/world/marches/${id}/seen`, {});
  },
  cities(x0: number, y0: number, x1: number, y1: number) {
    return apiGet<{ cities: WorldCity[] }>('/world/cities', { x0, y0, x1, y1 });
  },
};
