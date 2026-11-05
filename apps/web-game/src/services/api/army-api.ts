import { apiGet, apiPost } from './api-client';
import type { ArmyResponse, TrainingQueueResponse, TrainUnitsResponse } from '../../types/api.types';

export const armyApi = {
  getAll() {
    return apiGet<ArmyResponse>('/army');
  },

  train(unitCode: string, quantity: number) {
    return apiPost<TrainUnitsResponse>('/army/train', { unitCode, quantity });
  },

  getTrainingQueue() {
    return apiGet<TrainingQueueResponse>('/army/training-queue');
  },
};
