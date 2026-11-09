import { apiGet } from './api-client';
import type { NPCDetailsResponse, NPCListResponse } from '../../types/api.types';

export const worldApi = {
  listNpcs(minLevel?: number, maxLevel?: number, bounds?: {x0:number;y0:number;x1:number;y1:number}) {
    const params: Record<string, number> = {};
    if (minLevel !== undefined) params.minLevel = minLevel;
    if (maxLevel !== undefined) params.maxLevel = maxLevel;
    if (bounds) Object.assign(params,bounds);
    return apiGet<NPCListResponse>('/world/npcs', params);
  },

  getNpc(id: string) {
    return apiGet<NPCDetailsResponse>(`/world/npcs/${id}`);
  },
};
