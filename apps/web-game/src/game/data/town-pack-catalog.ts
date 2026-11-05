/**
 * Frame catalog for the CC0 Screaming Brain Studios Town Pack.
 * Each source sheet is 18 columns x 8 rows of 64x96 frames.
 * The frame choices are intentionally centralized so an art pass can swap
 * a building without touching IsoMap or gameplay code. Current choices are
 * PROVISIONAL and require visual art review before release.
 */
export interface TownPackFrame {
  sheet: 'town-buildings-1' | 'town-buildings-2' | 'town-buildings-3';
  frame: number;
  footprint: { width: number; height: number };
  anchor: 'south-center';
  review: 'PROVISIONAL' | 'APPROVED';
}

export const TOWN_PACK_BUILDINGS: Partial<Record<string, TownPackFrame>> = {
  TOWN_HALL: { sheet: 'town-buildings-2', frame: 4, footprint: { width: 2, height: 2 }, anchor: 'south-center', review: 'PROVISIONAL' },
  BARRACKS: { sheet: 'town-buildings-1', frame: 21, footprint: { width: 2, height: 2 }, anchor: 'south-center', review: 'PROVISIONAL' },
  ARCHERY_RANGE: { sheet: 'town-buildings-1', frame: 24, footprint: { width: 2, height: 2 }, anchor: 'south-center', review: 'PROVISIONAL' },
  STABLE: { sheet: 'town-buildings-3', frame: 13, footprint: { width: 2, height: 2 }, anchor: 'south-center', review: 'PROVISIONAL' },
  FARM: { sheet: 'town-buildings-3', frame: 31, footprint: { width: 1, height: 1 }, anchor: 'south-center', review: 'PROVISIONAL' },
  SAWMILL: { sheet: 'town-buildings-1', frame: 42, footprint: { width: 1, height: 1 }, anchor: 'south-center', review: 'PROVISIONAL' },
  QUARRY: { sheet: 'town-buildings-2', frame: 35, footprint: { width: 1, height: 1 }, anchor: 'south-center', review: 'PROVISIONAL' },
  GOLD_MINE: { sheet: 'town-buildings-2', frame: 39, footprint: { width: 1, height: 1 }, anchor: 'south-center', review: 'PROVISIONAL' },
  WAREHOUSE: { sheet: 'town-buildings-3', frame: 8, footprint: { width: 1, height: 1 }, anchor: 'south-center', review: 'PROVISIONAL' },
};
