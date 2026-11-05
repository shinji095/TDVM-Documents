import { apiGet } from './api-client';
import type { ResourcesResponse } from '../../types/api.types';

export const resourceApi = {
  getAll() {
    return apiGet<ResourcesResponse>('/resources');
  },
};
