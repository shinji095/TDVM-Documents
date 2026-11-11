import { apiGet, apiPost } from './api-client';

export interface GuildMemberRow {
  playerId: string;
  username: string;
  level: number;
  glory: number;
  role: 'LEADER' | 'MEMBER';
  contribution: number;
}

export interface MyGuild {
  id: string;
  name: string;
  level: number;
  maxLevel: number;
  treasury: number;
  capacity: number;
  upgradeCost: number;
  glory: number;
  myRole: 'LEADER' | 'MEMBER';
  members: GuildMemberRow[];
  zones: { code: string; name: string }[];
  cities: { code: string; name: string; size: 'FAMOUS' | 'CAPITAL' }[];
  wars: { id: string; kind: 'ZONE' | 'SIEGE'; zoneCode: string; name: string; startsInSeconds: number }[];
  events: { id: string; text: string; createdAt: string }[];
}

export interface GuildOverview {
  guild: MyGuild | null;
  rules: { createGold: number; minMembers: number; minGlory: number; declareGold: number };
  guilds: { id: string; name: string; level: number; members: number; capacity: number }[];
}

export interface ZoneInfo {
  code: string;
  name: string;
  difficulty: number;
  x: number;
  y: number;
  garrison: Record<string, number>;
  owner: { civilization: string; guildId: string; guildName: string } | null;
  war: { id: string; attackerGuild: string; attackerCiv: string; startsInSeconds: number; mySide: 'ATTACK' | 'DEFEND' | null } | null;
  declareBlock: string | null;
  outpostBlock: string | null;
}

export interface OutpostInfo {
  id: string;
  name: string;
  x: number;
  y: number;
  zoneCode: string;
  loyalty: number;
  owner: string;
  civilization: string | null;
  mine: boolean;
  garrison: Record<string, number> | null;
  stored: Record<string, number> | null;
  reinforceGoldPerPoint: number;
  attackBlock: string | null;
}

/** How a siege ended: what was left of the city's wall, towers and centre. */
export interface SiegeResult {
  won: boolean;
  cause: 'DEFENDERS' | 'CENTER' | null;
  towers: number;
  towersLeft: number;
  centerHp: number;
  centerLeft: number;
  damage: number;
  /** Stretches of wall (the gate among them) and how many were left in ruins. Absent before walls. */
  walls?: number;
  breaches?: number;
  gateDown?: boolean;
}

export interface SiegeCityInfo {
  code: string;
  name: string;
  x: number;
  y: number;
  size: 'FAMOUS' | 'CAPITAL';
  label: string;
  civilization: string;
  holder: { civilization: string; guildId: string | null; guildName: string | null; since: string | null };
  garrison: Record<string, number>;
  towers: { count: number; hp: number; attack: number };
  centerHp: number;
  treasuryPerHour: number;
  war: { id: string; attackerGuild: string; attackerCiv: string; startsInSeconds: number; mySide: 'ATTACK' | 'DEFEND' | null } | null;
  last: { result: 'WON' | 'LOST'; at: string; attackerGuild: string; attackerCiv: string; siege: SiegeResult | null } | null;
  declareBlock: string | null;
}

export interface SiegeOverview {
  cities: SiegeCityInfo[];
  rules: { declareGold: number; prepSeconds: number; winGlory: number; capitalRequiresHeld: number };
}

export interface ZonesOverview {
  zones: ZoneInfo[];
  outposts: OutpostInfo[];
  outpostCost: number;
  declareGold: number;
  /** How long after a declaration the battle is fought. */
  prepSeconds: number;
}

export const guildApi = {
  overview: () => apiGet<GuildOverview>('/guilds'),
  create: (name: string) => apiPost<{ id: string }>('/guilds', { name }),
  join: (id: string) => apiPost<{ ok: boolean }>(`/guilds/${id}/join`, {}),
  leave: () => apiPost<{ ok: boolean; closed: boolean }>('/guilds/leave', {}),
  kick: (playerId: string) => apiPost<{ ok: boolean }>(`/guilds/kick/${playerId}`, {}),
  donate: (amount: number) => apiPost<{ ok: boolean }>('/guilds/donate', { amount }),
  upgrade: () => apiPost<{ ok: boolean }>('/guilds/upgrade', {}),
  zones: () => apiGet<ZonesOverview>('/zones'),
  declare: (code: string) => apiPost<{ id: string }>(`/zones/${code}/declare`, {}),
  sieges: () => apiGet<SiegeOverview>('/sieges'),
  declareSiege: (code: string) => apiPost<{ id: string }>(`/sieges/${encodeURIComponent(code)}/declare`, {}),
  buildOutpost: (zoneCode: string) => apiPost<{ id: string }>('/outposts', { zoneCode }),
  collect: (id: string) => apiPost<{ granted: Record<string, number> }>(`/outposts/${id}/collect`, {}),
  reinforce: (id: string, amount: number) => apiPost<{ loyalty: number }>(`/outposts/${id}/reinforce`, { amount }),
  station: (id: string, units: Record<string, number>) => apiPost<unknown>(`/outposts/${id}/garrison`, { units }),
  recall: (id: string, units: Record<string, number>) => apiPost<unknown>(`/outposts/${id}/recall`, { units }),
};
