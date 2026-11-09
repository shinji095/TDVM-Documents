/** Reject new static world objects over persistent private reservations; never move player data. */
class RegionConfigConflictError extends Error {}

async function assertRegionConfigCompatible(prisma, configs) {
  const spots = await prisma.regionSpot.findMany({ select: { key: true, x: true, y: true } });
  const reserved = new Set(spots.map(p => `${p.x}:${p.y}`));
  const reservedKeys = new Set(spots.map(p => p.key));
  const active = spots.length ? await prisma.gameConfigVersion.findFirst({
    where: { status: 'ACTIVE' }, orderBy: { version: 'desc' }, select: { config: true },
  }) : null;
  if (spots.length && !active) throw new RegionConfigConflictError('Cannot validate reserved Region deposits without an active config');
  // Buildings and queues still store logical coordinates, so these definitions are immutable
  // once reserved, even before a mine is built. New, unreserved keys may still be added/edited.
  const protectedDeposits = (active?.config?.region?.deposits ?? []).filter(p => reservedKeys.has(p.id));
  for (const config of configs) {
    const deposits = new Map((config.region?.deposits ?? []).map(p => [p.id, p]));
    for (const previous of protectedDeposits) {
      const proposed = deposits.get(previous.id);
      if (!proposed || proposed.x !== previous.x || proposed.y !== previous.y || proposed.building !== previous.building) {
        throw new RegionConfigConflictError(`Reserved Region deposit ${previous.id} cannot be removed or change logical x/y/building`);
      }
    }
    const keys = [...(config.region?.deposits ?? []).map(p => p.id), ...(config.region?.mobs ?? []).map(p => p.code)];
    if (new Set(keys).size !== keys.length) throw new RegionConfigConflictError('Duplicate Region spot key');
    const publicObjects = [...(config.npc_enemies?.definitions ?? []), ...(config.trade?.places ?? []), ...(config.sieges?.cities ?? [])];
    if (publicObjects.some(p => Number.isInteger(p.x) && Number.isInteger(p.y) && reserved.has(`${p.x}:${p.y}`))) {
      throw new RegionConfigConflictError('Config world object overlaps a persisted Region spot; relocate the configured object');
    }
  }
}
module.exports = { assertRegionConfigCompatible, RegionConfigConflictError };
