import type { MarchRules, HeroRules } from './march-api';
import { apiGet } from './api-client';
import type { NPCEnemySummary } from '../../types/api.types';
import type { ResourceCode } from '../../types/game.types';

/** A plot in the Region, for one kind of mine. Mines are built through buildingApi.build. */
export interface RegionDeposit {
  id: string;
  resource: ResourceCode;
  buildingCode: string;
  x: number;
  y: number;
  /** Deprecated compatibility alias for owner-local x/y; never a World position. */
  world: { x: number; y: number };
  worldSpotId: string;
  building: {
    id: string;
    buildingCode: string;
    level: number;
    construction: { targetLevel: number; startedAt: string; completesAt: string } | null;
  } | null;
}

/** One of the city's own mobs: a camp in all but where it stands. */
export interface RegionMob extends Omit<NPCEnemySummary, 'x' | 'y'> {
  /** Its place in the Region's own layout. */
  x: number;
  y: number;
  /** Deprecated compatibility alias for owner-local x/y; never a World position. */
  world: { x: number; y: number };
  worldSpotId: string;
  distance: number;
  secondsOneWay: number;
  /** When a march on its way there arrives, if one is. */
  marchArrivesAt: string | null;
}

export interface RegionOverview {
  coordinateSpace: 'REGION';
  params: MarchRules;
  heroRules: Partial<HeroRules>;
  width: number;
  height: number;
  /** The city's own block, in Region tiles. */
  city: { x: number; y: number; width: number; height: number };
  /** The city's own tile on the world map. */
  home: { x: number; y: number };
  owner: { cityId: string; playerId: string };
  permissions: { visibility: 'PRIVATE'; canView: boolean; canInteract: boolean };
  mines: {
    townHallLevel: number;
    /** Mines of each kind allowed now. */
    perType: number;
    max: number;
    /** Town Hall level that allows one more of each, or null at the top. */
    nextAt: number | null;
    nextLabel: string | null;
    counts: Record<string, number>;
  };
  deposits: RegionDeposit[];
  mobs: RegionMob[];
}

export const regionApi = {
  overview() {
    return apiGet<RegionOverview>('/region');
  },
};
