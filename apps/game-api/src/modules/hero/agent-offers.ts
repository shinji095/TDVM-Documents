import { createHash } from 'crypto';

function roll(key: string): number {
  return createHash('sha256').update(key).digest().readUInt32BE(0) / 0xffffffff;
}

const HOUR = 60 * 60 * 1000;

export const nextOffersInSeconds = () => Math.ceil((HOUR - (Date.now() % HOUR)) / 1000);

/**
 * Merchants and missionaries for hire. Like the tavern's heroes, the list is fixed per city, kind,
 * hour and building level, and changes when the hour turns or the building is upgraded.
 */
export function agentOffers(config: any, city: { id: string; player: { civilization?: { code: string } | null } }, kind: string, level: number, taken: Set<string>, attributeNames: string[] = []) {
  const rules = config.heroes;
  const hour = Math.floor(Date.now() / HOUR);
  const list = [];
  for (let index = 0; index < 3; index++) {
    const offerKey = `${kind}:${hour}:${level}:${index}`;
    if (taken.has(offerKey)) continue;
    const seed = `${city.id}:${offerKey}`;
    const weights = Object.entries<any>(rules.rarities).map(([code, rarity]) => [code, rarity.weight * (code === 'WHITE' ? 1 : 1 + level / 20)] as [string, number]);
    const total = weights.reduce((sum, [, weight]) => sum + weight, 0);
    let pick = roll(`${seed}:rarity`) * total;
    let rarity = weights[0][0];
    for (const [code, weight] of weights) {
      if (pick < weight) { rarity = code; break; }
      pick -= weight;
    }
    const definition = rules.rarities[rarity];
    const [low, high] = definition.attributes;
    const names = rules.names[city.player.civilization?.code] ?? rules.names.ROME;
    list.push({
      offerKey,
      name: names[Math.floor(roll(`${seed}:name`) * names.length)],
      rarity,
      rarityName: definition.name,
      pointsPerLevel: definition.points_per_level,
      gold: definition.gold,
      attributes: Object.fromEntries(attributeNames.map((name) => [name, low + Math.floor(roll(`${seed}:${name}`) * (high - low + 1))])),
    });
  }
  return list;
}
