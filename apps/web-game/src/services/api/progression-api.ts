import { apiGet, apiPost } from './api-client';

export interface Requirement {
  type: string;
  label: string;
  current: number | string;
  required: number | string;
  met: boolean;
}

export interface QueueEntry {
  id: string;
  name: string;
  startedAt: string;
  completesAt: string;
  remainingSeconds: number;
  targetLevel?: number;
  buildingCode?: string;
  unitCode?: string;
  quantity?: number;
  phase?: 'MARCHING' | 'ENGAGED' | 'RALLIED' | 'RETURNING' | 'INCOMING';
}

export interface TrainableUnit {
  code: string;
  name: string;
  line: string;
  tier: number;
  /** Sprite id in the civilization's units.json. */
  art: string;
  stats: { hp: number; attack: number; defense: number };
  cost: Record<string, number>;
  durationPerUnit: number;
  /** People each one takes: siege engines take several. */
  population: number;
  /** Damage each does to towers and a city's centre, for siege engines. */
  buildingDamage: number | null;
  requirements: Requirement[];
  canTrain: boolean;
}

export interface ProgressionState {
  age: { code: string; name: string; index: number; total: number; maxBuildingLevel: number };
  glory: number;
  ages: Array<{ code: string; name: string; glory: number; unlocks: string[] }>;
  nextAge: { code: string; name: string; requirements: Requirement[]; canAdvance: boolean; unlocks: string[] } | null;
  buildings: Array<{
    code: string;
    footprint: { width: number; height: number };
    unlockAge: string;
    cost: Record<string, number>;
    duration: number;
    requirements: Requirement[];
    count: number;
    limit: number;
    canBuild: boolean;
    instant: boolean;
    category: string;
    /** REGION: a mine, built on a plot in the Region rather than in the city. */
    area: 'CITY' | 'REGION';
  }>;
  units: TrainableUnit[];
  queues: { construction: QueueEntry | null; research: QueueEntry | null; training: QueueEntry | null; marches: QueueEntry[] };
}

export interface Technology {
  code: string;
  name: string;
  building: string;
  description: string;
  level: number;
  maxLevel: number;
  bonusPerLevel: number;
  art: string | null;
  cost: Record<string, number> | null;
  duration: number | null;
  requirements: Requirement[];
  canResearch: boolean;
}

export const progressionApi = {
  getState() {
    return apiGet<ProgressionState>('/progression');
  },

  advanceAge() {
    return apiPost<{ age: string; name: string; unlocks: string[] }>('/progression/advance');
  },

  getResearch() {
    return apiGet<{ technologies: Technology[]; queue: QueueEntry | null }>('/research');
  },

  startResearch(code: string) {
    return apiPost<unknown>(`/research/${code}`);
  },
};
