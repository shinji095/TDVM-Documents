import { apiGet, apiPost } from './api-client';
import type { BattleDetailsResponse, BattleHistoryResponse, InitiateBattleResponse } from '../../types/api.types';

export const battleApi = {
  getHistory(limit = 10) {
    return apiGet<BattleHistoryResponse>('/battles', { limit });
  },

  getDetails(id: string) {
    return apiGet<BattleDetailsResponse>(`/battles/${id}`);
  },
};
