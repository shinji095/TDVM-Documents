import { apiGet, apiPost } from './api-client';
import type { PlayerProfile, SelectCivilizationResponse } from '../../types/api.types';

export const playerApi = {
  getProfile() {
    return apiGet<PlayerProfile>('/players/me');
  },

  selectCivilization(civilizationId: string) {
    return apiPost<SelectCivilizationResponse>('/players/civilization', { civilizationId });
  },
};
