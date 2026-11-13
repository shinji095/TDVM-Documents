/**
 * The battle, as a pure function of its setup and the commands given: fixed ticks, whole numbers,
 * a seeded generator. The client runs it to show a fight; the server runs it again to decide one.
 */
export * from './types';
export { DEFAULT_RULES, rulesFromConfig, profileOf, counterPermille } from './rules';
export { createBattle, step, applyCommand, stateHash, outcomeOf, headCount, isActive, fullPool, effectiveStat, canCast, skillTargets, isStructure, ownerOutcome } from './engine';
export { chooseOrders } from './ai';
export { runBattle, resumeBattle, autoBattle, type RunOptions } from './run';
export { distance, stepToward } from './math';
export { aimPoint, barrierAt, isBarrier, route } from './walls';
export { terrainAreas, terrainBlocked, type EncounterTerrain } from './terrain';
