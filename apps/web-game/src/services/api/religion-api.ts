import type { Gender } from '../../types/api.types';
import { apiGet, apiPost } from './api-client';
import type { AgentOffer } from './trade-api';
import { t } from '../../i18n';

export const MISSIONARY_ATTRIBUTES = { pray: t('Cầu nguyện'), missionize: t('Truyền giáo'), defame: t('Phỉ báng'), pious: t('Sùng đạo') } as const;
export type MissionaryAttribute = keyof typeof MISSIONARY_ATTRIBUTES;

export interface Missionary {
  id: string;
  name: string;
  gender: Gender;
  rarity: string;
  rarityName: string;
  level: number;
  exp: number;
  expToNext: number;
  unspent: number;
  attributes: Record<MissionaryAttribute, number>;
  templeId: string | null;
  busySeconds: number;
}

export interface OwnTemple {
  id: string;
  x: number;
  y: number;
  isHome: boolean;
  spirit: number;
  influence: number;
  radius: number;
  worshipType: string | null;
  worshipSeconds: number;
  defamedBy: string | null;
  defamedAt: string | null;
}

export interface WorldTemple {
  id: string;
  x: number;
  y: number;
  radius: number;
  mine: boolean;
  isHome: boolean;
  owner: string;
  civilization: string | null;
  spirit: number;
  defameBlock: string | null;
  destroyBlock: string | null;
}

export interface ReligionOverview {
  level: number;
  slots: number;
  territory: number;
  bonus: number;
  nextTier: [number, number] | null;
  templeLimit: number;
  templeCount: number;
  templeGold: number;
  worshipSeconds: number;
  worship: Record<string, { name: string; gold: number; spirit_per_hour: number }>;
  nextOffersInSeconds: number;
  offers: AgentOffer[];
  missionaries: Missionary[];
  temples: OwnTemple[];
  world: WorldTemple[];
  taxable: { cityId: string; name: string; owner: string; x: number; y: number; ready: boolean }[];
  taxGold: number;
}

export const religionApi = {
  overview: () => apiGet<ReligionOverview>('/religion'),
  hire: (offerKey: string) => apiPost<unknown>('/religion/hire', { offerKey }),
  points: (id: string, points: Partial<Record<MissionaryAttribute, number>>) => apiPost<unknown>(`/religion/missionaries/${id}/assign`, points),
  build: (x: number, y: number, missionaryId: string) => apiPost<{ id: string }>('/religion/temples', { x, y, missionaryId }),
  assign: (templeId: string, missionaryId: string | null) => apiPost<unknown>(`/religion/temples/${templeId}/assign`, { missionaryId }),
  worship: (templeId: string, type: string) => apiPost<unknown>(`/religion/temples/${templeId}/worship`, { type }),
  defame: (templeId: string, missionaryId: string) => apiPost<unknown>(`/religion/temples/${templeId}/defame`, { missionaryId }),
  destroy: (templeId: string) => apiPost<unknown>(`/religion/temples/${templeId}/destroy`, {}),
  tax: (cityId: string) => apiPost<{ gold: number }>(`/religion/tax/${cityId}`, {}),
};
