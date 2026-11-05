import { apiGet } from './api-client';
import type { NPCDetailsResponse, NPCListResponse } from '../../types/api.types';

export const worldApi = {
  listNpcs(minLevel?: number, maxLevel?: number) {
    const params: Record<string, number> = {};
    if (minLevel !== undefined) params.minLevel = minLevel;
    if (maxLevel !== undefined) params.maxLevel = maxLevel;
    return apiGet<NPCListResponse>('/world/npcs', params);
  },

  getNpc(id: string) {
    return apiGet<NPCDetailsResponse>(`/world/npcs/${id}`);
  },
};
