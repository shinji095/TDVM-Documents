import type { Gender } from '../../types/api.types';
import { apiGet, apiPost } from './api-client';
import type { PlayerProfile, SelectCivilizationResponse } from '../../types/api.types';

export interface Tally {
  won: number;
  lost: number;
}

export interface PlayerOverview {
  mainHeroGender: Gender;
  name: string;
  cityName: string;
  civilization: { code: string; name: string } | null;
  level: number;
  exp: number;
  expRequired: number;
  glory: number;
  age: { code: string; name: string; index: number; of: number };
  rank: { position: number; of: number };
  guild: { name: string; role: string } | null;
  coordinates: { x: number; y: number } | null;
  territory: number;
  joinedAt: string;
  realm: { buildings: number; buildingLevels: number; defenses: number; outposts: number; temples: number; items: number };
  forces: { home: number; away: number; stationed: number; total: number; cap: number | null; heroes: number; heroesOut: number; topHeroLevel: number };
  record: { camps: Tally; raids: Tally; defenses: Tally };
  population: { used: number; cap: number; houses: number; maxHouses: number };
  loyalty: { value: number; production: number; fullAt: number; zeroAt: number; decayPerDay: number; donate: { gold: number; points: number; waitSeconds: number } };
  title: { index: number; name: string; from: number; carnage: number; next: { name: string; at: number } | null };
}

export const playerApi = {
  getOverview() {
    return apiGet<PlayerOverview>('/players/me/overview');
  },

  donateLoyalty() {
    return apiPost<{ ok: boolean }>('/players/me/loyalty/donate', {});
  },

  getProfile() {
    return apiGet<PlayerProfile>('/players/me');
  },

  selectCivilization(civilizationId: string, gender: Gender) {
    return apiPost<SelectCivilizationResponse>('/players/civilization', { civilizationId, gender });
  },
};
