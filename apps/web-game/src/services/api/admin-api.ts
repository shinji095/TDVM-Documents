import { apiGet, apiPost, apiPut } from './api-client';
import type {
  AdminConfigVersion,
  AdminPlayerDetail,
  AdminPlayersResponse,
  AdminSummary,
} from '../../types/api.types';

export const adminApi = {
  summary() {
    return apiGet<AdminSummary>('/admin/summary');
  },
  players(search = '', page = 1, pageSize = 20) {
    return apiGet<AdminPlayersResponse>('/admin/players', { search, page, pageSize });
  },
  player(id: string) {
    return apiGet<AdminPlayerDetail>(`/admin/players/${id}`);
  },
  setResources(id: string, values: Record<string, number>) {
    return apiPut<AdminPlayerDetail>(`/admin/players/${id}/resources`, values);
  },
  grantResources(id: string, values: Record<string, number>) {
    return apiPost<AdminPlayerDetail>(`/admin/players/${id}/resources/grant`, values);
  },
  setProgress(id: string, values: Record<string, number>) {
    return apiPut<AdminPlayerDetail>(`/admin/players/${id}/progress`, values);
  },
  setArmy(id: string, unitCode: string, quantity: number) {
    return apiPut<AdminPlayerDetail>(`/admin/players/${id}/army`, { unitCode, quantity });
  },
  forceConstruction(id: string) {
    return apiPost<AdminPlayerDetail>(`/admin/players/${id}/construction/force-complete`);
  },
  forceTraining(id: string) {
    return apiPost<AdminPlayerDetail>(`/admin/players/${id}/training/force-complete`);
  },
  configs() {
    return apiGet<{ versions: AdminConfigVersion[] }>('/admin/game-config');
  },
  activateConfig(version: number) {
    return apiPost<{ versions: AdminConfigVersion[] }>('/admin/game-config/activate', { version });
  },
};
