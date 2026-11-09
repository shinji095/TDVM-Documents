import { apiDelete, apiGet, apiPost } from './api-client';
import type { CityMapBuilding } from '../../types/api.types';
import type {
  BuildBuildingResponse,
  BuildingDetailsResponse,
  BuildingsListResponse,
  ConstructionQueueResponse,
} from '../../types/api.types';

export const buildingApi = {
  getAll() {
    return apiGet<BuildingsListResponse>('/buildings');
  },

  getOne(id: string) {
    return apiGet<BuildingDetailsResponse>(`/buildings/${id}`);
  },

  build(buildingCode: string, gridX: number, gridY: number, regionSpotId?: string) {
    return apiPost<BuildBuildingResponse>('/buildings', { buildingCode, gridX, gridY, regionSpotId });
  },

  /** A piece of wall, tower or gate: standing at once, with no queue. */
  buildDefense(buildingCode: string, gridX: number, gridY: number) {
    return apiPost<{ building: CityMapBuilding & { gridX: number; gridY: number } }>('/buildings/defense', { buildingCode, gridX, gridY });
  },

  move(id: string, gridX: number, gridY: number) {
    return apiPost<{ building: CityMapBuilding }>(`/buildings/${id}/move`, { gridX, gridY });
  },

  demolish(id: string) {
    return apiDelete<{ refund: Record<string, number> }>(`/buildings/${id}`);
  },

  upgrade(id: string) {
    return apiPost<BuildBuildingResponse>(`/buildings/${id}/upgrade`);
  },

  getConstructionQueue() {
    return apiGet<ConstructionQueueResponse>('/buildings/construction-queue');
  },
};
