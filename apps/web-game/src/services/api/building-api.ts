import { apiGet, apiPost } from './api-client';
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

  build(buildingCode: string, gridX: number, gridY: number) {
    return apiPost<BuildBuildingResponse>('/buildings', { buildingCode, gridX, gridY });
  },

  upgrade(id: string) {
    return apiPost<BuildBuildingResponse>(`/buildings/${id}/upgrade`);
  },

  getConstructionQueue() {
    return apiGet<ConstructionQueueResponse>('/buildings/construction-queue');
  },
};
