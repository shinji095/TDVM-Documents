import { apiGet, apiPost } from './api-client';

export interface InventoryItem {
  code: string;
  name: string;
  kind: 'CHEST' | 'SPEEDUP' | 'EQUIPMENT' | 'POTION' | 'SKILL';
  description: string;
  seconds: number | null;
  quantity: number;
}

export const itemApi = {
  list() {
    return apiGet<{ items: InventoryItem[] }>('/items');
  },
  use(code: string, target?: string) {
    return apiPost<{ granted?: Record<string, number>; completesAt?: string }>(`/items/${code}/use`, { target });
  },
};
