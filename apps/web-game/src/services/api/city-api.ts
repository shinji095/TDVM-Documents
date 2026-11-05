import { apiGet } from './api-client';
import type { CityMapResponse, CityOverview } from '../../types/api.types';

export const cityApi = {
  getOverview() {
    return apiGet<CityOverview>('/city');
  },

  getMap() {
    return apiGet<CityMapResponse>('/city/map');
  },
};
