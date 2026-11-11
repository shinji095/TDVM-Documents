import { carnageFor, loyaltyNow, populationCap, populationUsed, unitPopulation } from '../progression/progression.rules';

/**
 * Population, loyalty and Carnage for code that already holds a Prisma client or transaction.
 * Kept as plain functions so the many services that touch them don't all need each other.
 */

/** Room the city's soldiers take, wherever they are: a siege engine takes more than one person. At home,
 * marching or waiting at a war, stationed in outposts, or still training. */
export async function soldierCount(db: any, config: any, cityId: string): Promise<number> {
  const weigh = (units: any) => Object.entries<number>(units ?? {}).reduce((sum, [code, quantity]) => sum + (quantity || 0) * unitPopulation(config, code), 0);
  const [units, marches, outposts, training] = await Promise.all([
    db.armyUnit.findMany({ where: { cityId }, select: { unitCode: true, quantity: true } }),
    db.march.findMany({ where: { cityId, status: { in: ['MARCHING', 'ENGAGED', 'FIGHTING', 'RALLIED', 'RETURNING'] } }, select: { status: true, units: true, survivors: true } }),
    db.outpost.findMany({ where: { cityId }, select: { garrison: true } }),
    db.trainingQueue.findMany({ where: { cityId, status: 'IN_PROGRESS' }, select: { unitCode: true, quantity: true } }),
  ]);
  return units.reduce((sum, unit) => sum + unit.quantity * unitPopulation(config, unit.unitCode), 0)
    + marches.reduce((sum, march) => sum + weigh(march.status === 'RETURNING' ? march.survivors : march.units), 0)
    + outposts.reduce((sum, outpost) => sum + weigh(outpost.garrison), 0)
    + training.reduce((sum, queue) => sum + queue.quantity * unitPopulation(config, queue.unitCode), 0);
}

export async function population(db: any, config: any, cityId: string, buildings: { buildingCode: string; level: number }[]) {
  return { used: populationUsed(config, buildings, await soldierCount(db, config, cityId)), cap: populationCap(config, buildings) };
}

/** Moves loyalty by `delta` from where it has drifted to now. */
export async function adjustLoyalty(db: any, config: any, cityId: string, delta: number) {
  if (!delta) return;
  const city = await db.city.findUnique({ where: { id: cityId }, select: { loyalty: true, loyaltyAt: true } });
  if (!city) return;
  const now = new Date();
  const value = Math.max(0, Math.min(config.loyalty.max, loyaltyNow(config, city.loyalty, city.loyaltyAt, now) + delta));
  await db.city.update({ where: { id: cityId }, data: { loyalty: value, loyaltyAt: now } });
}

/** Soldiers lost cost loyalty, a point per so many. */
export async function loseSoldiers(db: any, config: any, cityId: string, lost: number) {
  if (lost > 0) await adjustLoyalty(db, config, cityId, -lost / config.loyalty.soldiers_lost_per_point);
}

export async function addCarnage(db: any, config: any, playerId: string, killed: Record<string, number>, sameCivilization: boolean) {
  const points = carnageFor(config, killed, sameCivilization);
  if (points > 0) await db.player.update({ where: { id: playerId }, data: { carnage: { increment: points } } });
}

/** Turns a battle's casualty list into counts by unit. */
export function asCounts(losses: { unitCode: string; lost: number }[] = []): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const loss of losses) counts[loss.unitCode] = (counts[loss.unitCode] ?? 0) + loss.lost;
  return counts;
}

export const total = (counts: Record<string, number>) => Object.values(counts).reduce((sum, quantity) => sum + quantity, 0);
