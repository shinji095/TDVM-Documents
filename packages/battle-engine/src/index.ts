/**
 * The battle, as a pure function of its setup and the commands given: fixed ticks, whole numbers,
 * a seeded generator. The client runs it to show a fight; the server runs it again to decide one.
 */
export * from './types';
export { DEFAULT_RULES, rulesFromConfig, profileOf, counterPermille } from './rules';
export { createBattle, step, applyCommand, stateHash, rallyCount, outcomeOf, headCount, isActive, fullPool, effectiveStat, canCast, skillTargets, isStructure, ownerOutcome } from './engine';
export { chooseOrders } from './ai';
export { runBattle, resumeBattle, autoBattle, type RunOptions } from './run';
export { distance, stepToward } from './math';
export { aimPoint, barrierAt, isBarrier, route } from './walls';
export { terrainAreas, terrainBlocked, terrainCrossing, terrainPath, type EncounterTerrain } from './terrain';
export { czSiegeLayout, CZ_HIGHLANDS_SIZE, CZ_HIGHLANDS_LANDMARKS, czBuildingFootprint, isCzSiegeTerrain } from './cz-siege';
export { CZ_HIGHLANDS_STAIRS, CZ_TERRAIN_PLATE, czStairAt, czStairPoint } from './cz-stairs';
