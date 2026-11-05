import { apiGet, apiPost } from './api-client';
import type { ClaimQuestResponse, QuestListResponse } from '../../types/api.types';

export const questApi = {
  getAll() {
    return apiGet<QuestListResponse>('/quests');
  },

  claim(questCode: string) {
    return apiPost<ClaimQuestResponse>('/quests/claim', { questCode });
  },
};
