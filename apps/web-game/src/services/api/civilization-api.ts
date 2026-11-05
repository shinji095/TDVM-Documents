import { apiGet } from './api-client';
import type { CivilizationListResponse, CivilizationSummary } from '../../types/api.types';

export const civilizationApi = {
  list() {
    return apiGet<CivilizationListResponse>('/civilizations');
  },

  getOne(id: string) {
    return apiGet<CivilizationSummary>(`/civilizations/${id}`);
  },
};
