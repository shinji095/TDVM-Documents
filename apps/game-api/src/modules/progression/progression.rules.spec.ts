import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ageIndexForLevel, carnageFor, techMaxLevel, engineStats, resolveSiege, siegeCity, siegeGarrison, siegeHolder, unitPopulation, carnageRank, loyaltyNow, loyaltyProduction, populationCap, populationUsed, buildingLimit, defenseBonus, inDefenseArea, agentSlots, allMet, availableTo, buildingDefinition, buildingRequirements, guildCapacity, guildUpgradeCost, heroAttributes, heroBonus, heroCapacity, heroExpToNext, heroFoodDiscount, heroGainExp, marchFood, marchSeconds, maxLevelInAge, merchantCapacity, merchantReach, nationBonus, nearestPoint, nextAgeRequirements, outpostLimit, plunderBlock, plunderLoot, resolveWaves, speedUp, tavernSlots, techBonus, techDefinition, techRequirements, templeInfluence, templeLimit, templeRadius, territoryBonus, territoryMap, tileDistance, tradeSale, trainingDuration, unitRequirements, unitStats, warWave, withTerritory, zoneGarrison,
  nextRegionMineLevel, npcDefinition, regionDistance, regionMarchSeconds, regionLaunchPoint, inRegion,
  heroMaxVitals, heroVitals, heroSkillSlots, drinkPotion, heroAutoDrink, heroCastSkills, heroStrength, sixSlots, heroSkillList, skillEffect, skillMp, skillLevelNeed, heroPassives, sumBonus,
} from './progression.rules';

const config = JSON.parse(readFileSync(join(__dirname, '../../../../../docs/GAME_CONFIG.seed.json'), 'utf8'));
const def = (code: string) => buildingDefinition(config, code);
const city = (age: string, levels: Record<string, number>, research: Record<string, number> = {}) => ({
  age,
  buildings: Object.entries(levels).map(([buildingCode, level]) => ({ buildingCode, level })),
  research: Object.entries(research).map(([techCode, level]) => ({ techCode, level })),
});

describe('building levels and Ages', () => {
  it('gives each Age four levels, counted from the Age a building unlocks in', () => {
    expect(maxLevelInAge(config, def('FARM'), 'SAVAGE')).toBe(4);
    expect(maxLevelInAge(config, def('FARM'), 'EMPIRE')).toBe(20);
    expect(maxLevelInAge(config, def('STABLE'), 'DARK')).toBe(0);
    expect(maxLevelInAge(config, def('STABLE'), 'FEUDAL')).toBe(4);
    expect(ageIndexForLevel(config, def('ARCHERY_RANGE'), 5)).toBe(2);
  });

  it('refuses a level above the current Age', () => {
    const reqs = buildingRequirements(config, def('FARM'), 5, city('SAVAGE', { TOWN_HALL: 4, FARM: 4 }));
    expect(reqs.find((r) => r.type === 'AGE').met).toBe(false);
  });

  it('makes the Town Hall open a new Age before anything else is worked on', () => {
    const blocked = buildingRequirements(config, def('FARM'), 2, city('DARK', { TOWN_HALL: 4, FARM: 1 }));
    expect(blocked.find((r) => r.type === 'TOWN_HALL').required).toBe(5);
    expect(allMet(blocked)).toBe(false);
    expect(allMet(buildingRequirements(config, def('FARM'), 2, city('DARK', { TOWN_HALL: 5, FARM: 1 })))).toBe(true);
    expect(allMet(buildingRequirements(config, def('TOWN_HALL'), 5, city('DARK', { TOWN_HALL: 4 })))).toBe(true);
  });

  it('keeps Barracks level-for-level behind the Town Hall', () => {
    expect(allMet(buildingRequirements(config, def('BARRACKS'), 3, city('SAVAGE', { TOWN_HALL: 2 })))).toBe(false);
    expect(allMet(buildingRequirements(config, def('BARRACKS'), 3, city('SAVAGE', { TOWN_HALL: 3 })))).toBe(true);
  });

  it('matches the wiki for Archery Range and Stable first levels', () => {
    expect(allMet(buildingRequirements(config, def('ARCHERY_RANGE'), 1, city('DARK', { TOWN_HALL: 5, BARRACKS: 4 })))).toBe(false);
    expect(allMet(buildingRequirements(config, def('ARCHERY_RANGE'), 1, city('DARK', { TOWN_HALL: 5, BARRACKS: 5 })))).toBe(true);
    expect(allMet(buildingRequirements(config, def('STABLE'), 1, city('FEUDAL', { TOWN_HALL: 9, BARRACKS: 9 })))).toBe(true);
  });

  it('does not count a site still under construction', () => {
    expect(allMet(buildingRequirements(config, def('WAREHOUSE'), 1, city('SAVAGE', { TOWN_HALL: 1, FARM: 0 })))).toBe(false);
  });
});

describe('advancing an Age', () => {
  const ready = city('SAVAGE', { TOWN_HALL: 4 }, { HEAVY_PLOW: 4 });

  it('needs glory, player level, Town Hall and research together', () => {
    expect(allMet(nextAgeRequirements(config, ready, { glory: 600, level: 5 }))).toBe(true);
    expect(allMet(nextAgeRequirements(config, ready, { glory: 599, level: 5 }))).toBe(false);
    expect(allMet(nextAgeRequirements(config, ready, { glory: 600, level: 4 }))).toBe(false);
    expect(allMet(nextAgeRequirements(config, city('SAVAGE', { TOWN_HALL: 3 }, { HEAVY_PLOW: 4 }), { glory: 600, level: 5 }))).toBe(false);
    expect(allMet(nextAgeRequirements(config, city('SAVAGE', { TOWN_HALL: 4 }, { HEAVY_PLOW: 3 }), { glory: 600, level: 5 }))).toBe(false);
  });

  it('has nothing beyond Empire', () => {
    expect(nextAgeRequirements(config, city('EMPIRE', {}), { glory: 0, level: 1 })).toEqual([]);
  });
});

describe('research', () => {
  it('caps a technology at the level of its building', () => {
    const tech = techDefinition(config, 'HEAVY_PLOW');
    expect(allMet(techRequirements(config, tech, 3, city('SAVAGE', { PRODUCTION_CENTER: 2 })))).toBe(false);
    expect(allMet(techRequirements(config, tech, 2, city('SAVAGE', { PRODUCTION_CENTER: 2 })))).toBe(true);
  });

  it('chains prerequisites the way the wiki does', () => {
    const tech = techDefinition(config, 'MELEE_ASSAULT');
    const center = { MILITARY_CENTER: 1 };
    expect(allMet(techRequirements(config, tech, 1, city('DARK', center, { MELEE_VIGOR: 4 })))).toBe(false);
    expect(allMet(techRequirements(config, tech, 1, city('DARK', center, { MELEE_VIGOR: 5 })))).toBe(true);
  });

  it('turns levels into bonuses for the right targets only', () => {
    const research = [{ techCode: 'MELEE_ASSAULT', level: 5 }, { techCode: 'HEAVY_PLOW', level: 3 }];
    expect(techBonus(config, research, 'unit_attack', 'INFANTRY')).toBeCloseTo(0.05);
    expect(techBonus(config, research, 'unit_attack', 'RANGED')).toBe(0);
    expect(techBonus(config, research, 'production', 'FOOD')).toBeCloseTo(0.06);
    expect(techBonus(config, research, 'production', 'WOOD')).toBe(0);
  });

  it('never lets speed bonuses erase a duration', () => {
    expect(speedUp(100, 0.1)).toBe(90);
    expect(speedUp(100, 5)).toBe(25);
  });
});

describe('recruitment', () => {
  const unit = (code: string) => config.army.units.find((u) => u.code === code);

  it('needs a finished training building and its research', () => {
    expect(allMet(unitRequirements(config, unit('INFANTRY'), city('SAVAGE', { BARRACKS: 0 })))).toBe(false);
    expect(allMet(unitRequirements(config, unit('INFANTRY'), city('SAVAGE', { BARRACKS: 1 })))).toBe(true);
    expect(allMet(unitRequirements(config, unit('ARCHER'), city('DARK', { ARCHERY_RANGE: 1 })))).toBe(false);
    expect(allMet(unitRequirements(config, unit('ARCHER'), city('DARK', { ARCHERY_RANGE: 1 }, { RANGE_VIGOR: 1 })))).toBe(true);
    expect(allMet(unitRequirements(config, unit('CAVALRY'), city('FEUDAL', { STABLE: 1 }, { MELEE_VIGOR: 5, MELEE_ASSAULT: 1 })))).toBe(true);
  });

  it('gates each tier on the wiki building level and research', () => {
    const elite = unit('INFANTRY_ELITE');
    expect(allMet(unitRequirements(config, elite, city('DARK', { BARRACKS: 5 }, { MELEE_VIGOR: 2 })))).toBe(false);
    expect(allMet(unitRequirements(config, elite, city('DARK', { BARRACKS: 6 }, { MELEE_VIGOR: 1 })))).toBe(false);
    expect(allMet(unitRequirements(config, elite, city('DARK', { BARRACKS: 6 }, { MELEE_VIGOR: 2 })))).toBe(true);
    const imperialPike = unit('PIKE_IMPERIAL');
    expect(allMet(unitRequirements(config, imperialPike, city('CASTLE', { BARRACKS: 15 }, { MELEE_ASSAULT: 6, MELEE_ARMOR: 1 })))).toBe(false);
    expect(allMet(unitRequirements(config, imperialPike, city('CASTLE', { BARRACKS: 15 }, { MELEE_ASSAULT: 6, MELEE_ARMOR: 2 })))).toBe(true);
  });

  it('defines four tiers for every line, each stronger than the last', () => {
    for (const line of ['foot', 'pike', 'archer', 'cavalry']) {
      const tiers = config.army.units.filter((u) => u.line === line).sort((a, b) => a.tier - b.tier);
      expect(tiers.map((u) => u.tier)).toEqual([1, 2, 3, 4]);
      for (let i = 1; i < 4; i++) {
        expect(tiers[i].hp).toBeGreaterThan(tiers[i - 1].hp);
        expect(tiers[i].attack).toBeGreaterThan(tiers[i - 1].attack);
        expect(tiers[i].training_cost.FOOD).toBeGreaterThan(tiers[i - 1].training_cost.FOOD);
      }
    }
  });

  it('gives every civilization its own two tier 5 units behind the Castle', () => {
    for (const civ of ['ROME', 'EGYPT', 'PERSIA', 'ZHONGGUO']) {
      const units = availableTo<any>(config.army.units, civ);
      expect(units.filter((u) => u.tier === 5)).toHaveLength(2);
      expect(units.filter((u) => u.tier <= 4 && u.class !== 'SIEGE')).toHaveLength(16);
      expect(units.filter((u) => u.class === 'SIEGE').map((u) => u.code)).toEqual(['GIANT_CROSSBOW', 'TREBUCHET']);
    }
    const knight = unit('ARMORED_KNIGHT');
    const research = { MELEE_ARMOR: 20, ARMORED_KNIGHT_REFINEMENT: 1 };
    expect(allMet(unitRequirements(config, knight, city('EMPIRE', { CASTLE: 0 }, research)))).toBe(false);
    expect(allMet(unitRequirements(config, knight, city('EMPIRE', { CASTLE: 1 }, { MELEE_ARMOR: 20 })))).toBe(false);
    expect(allMet(unitRequirements(config, knight, city('EMPIRE', { CASTLE: 1 }, research)))).toBe(true);
    expect(availableTo<any>(config.army.units, 'EGYPT').some((u) => u.code === 'ARMORED_KNIGHT')).toBe(false);
  });

  it('builds the Castle only at Town Hall and Barracks 17 in the Empire Age', () => {
    expect(allMet(buildingRequirements(config, def('CASTLE'), 1, city('CASTLE', { TOWN_HALL: 17, BARRACKS: 17 })))).toBe(false);
    expect(allMet(buildingRequirements(config, def('CASTLE'), 1, city('EMPIRE', { TOWN_HALL: 17, BARRACKS: 16 })))).toBe(false);
    expect(allMet(buildingRequirements(config, def('CASTLE'), 1, city('EMPIRE', { TOWN_HALL: 17, BARRACKS: 17 })))).toBe(true);
  });

  it('needs Military Center 20 from the first refinement level, and boosts only that unit', () => {
    const refinement = techDefinition(config, 'ARMORED_KNIGHT_REFINEMENT');
    expect(allMet(techRequirements(config, refinement, 1, city('EMPIRE', { MILITARY_CENTER: 19 })))).toBe(false);
    expect(allMet(techRequirements(config, refinement, 1, city('EMPIRE', { MILITARY_CENTER: 20 })))).toBe(true);
    const research = [{ techCode: 'ARMORED_KNIGHT_REFINEMENT', level: 20 }];
    expect(unitStats(config, unit('ARMORED_KNIGHT'), research, 'ROME').attack).toBe(Math.floor(unit('ARMORED_KNIGHT').attack * 1.3));
    expect(unitStats(config, unit('CAVALRY'), research, 'ROME').attack).toBe(unit('CAVALRY').attack);
  });

  it('applies research and the civilization bonus to a unit together', () => {
    const research = [{ techCode: 'MELEE_ASSAULT', level: 10 }];
    expect(unitStats(config, unit('INFANTRY'), research, 'ROME').attack).toBe(Math.floor(20 * 1.1 * 1.05));
    expect(unitStats(config, unit('INFANTRY'), research, 'EGYPT').attack).toBe(22);
  });

  it('speeds training with the building level and craft research', () => {
    const seconds = config.army.units.find((u) => u.code === 'INFANTRY').training_duration_seconds_per_unit;
    expect(trainingDuration(config, unit('INFANTRY'), 10, city('SAVAGE', { BARRACKS: 10 }))).toBe(Math.ceil(seconds * 10 * 0.9));
  });
});

describe('marching', () => {
  it('measures distance in tiles', () => {
    expect(tileDistance(0, 0, 3, 4)).toBe(5);
  });

  it('takes longer with distance, but never less than the minimum', () => {
    const march = config.world.march;
    expect(marchSeconds(config, 1)).toBe(march.min_seconds);
    expect(marchSeconds(config, 100)).toBe(Math.ceil(100 * march.seconds_per_tile));
  });

  it('charges food for the round trip, by headcount and distance', () => {
    expect(marchFood(config, 100, 50)).toBe(Math.ceil(100 * 50 * 2 * config.world.march.food_per_unit_tile));
    expect(marchFood(config, 200, 50)).toBe(marchFood(config, 100, 100));
  });

  it('can reach every camp from every civilization with its recommended force', () => {
    const plots = JSON.parse(readFileSync(join(__dirname, '../army/world-plots.json'), 'utf8')).provinces;
    for (const owner of ['ROME', 'EGYPT', 'PERSIA', 'ZHONGGUO']) {
      const homes = Object.values<any>(plots).filter((province) => province.owner === owner).flatMap((province) => province.plots);
      const [hx, hy] = homes[Math.floor(homes.length / 2)];
      for (const camp of config.npc_enemies.definitions) {
        const food = marchFood(config, camp.recommended.quantity, tileDistance(hx, hy, camp.x, camp.y));
        expect(food, `${owner} to ${camp.code}`).toBeLessThanOrEqual(config.world.march.max_food * config.heroes.max_per_march);
      }
    }
  });

  it('places every camp on the grid, on separate tiles', () => {
    const seen = new Set();
    for (const camp of config.npc_enemies.definitions) {
      expect(camp.x).toBeLessThan(config.world.grid.width);
      expect(camp.y).toBeLessThan(config.world.grid.height);
      expect(seen.has(`${camp.x}:${camp.y}`)).toBe(false);
      seen.add(`${camp.x}:${camp.y}`);
    }
  });
});

describe('plundering', () => {
  const rome = (age: string) => ({ civilization: 'ROME', age });
  const egypt = (age: string) => ({ civilization: 'EGYPT', age });

  it('never allows raiding a Savage city, even from abroad', () => {
    expect(plunderBlock(rome('EMPIRE'), egypt('SAVAGE'))).toBeTruthy();
    expect(plunderBlock(rome('DARK'), rome('SAVAGE'))).toBeTruthy();
  });

  it('keeps Savage cities from raiding', () => {
    expect(plunderBlock(rome('SAVAGE'), egypt('DARK'))).toBeTruthy();
  });

  it('lets another civilization be raided at any other Age', () => {
    expect(plunderBlock(rome('DARK'), egypt('EMPIRE'))).toBeNull();
    expect(plunderBlock(rome('EMPIRE'), egypt('DARK'))).toBeNull();
  });

  it('limits raids within a civilization to the same Age', () => {
    expect(plunderBlock(rome('FEUDAL'), rome('FEUDAL'))).toBeNull();
    expect(plunderBlock(rome('FEUDAL'), rome('DARK'))).toBeTruthy();
    expect(plunderBlock(rome('CASTLE'), rome('FEUDAL'))).toBeTruthy();
  });

  it('lets Castle and Empire raid each other within a civilization', () => {
    expect(plunderBlock(rome('CASTLE'), rome('EMPIRE'))).toBeNull();
    expect(plunderBlock(rome('EMPIRE'), rome('CASTLE'))).toBeNull();
  });

  const testConfig = { world: { plunder: { protected_share: 0.3, carry_per_unit: 100 } } };

  it('leaves the protected share behind', () => {
    expect(plunderLoot(testConfig, { GOLD: 1000 }, 1000)).toEqual({ GOLD: 700 });
  });

  it('takes no more than the survivors can carry, in proportion', () => {
    const loot = plunderLoot(testConfig, { WOOD: 10000, GOLD: 10000 }, 10);
    expect(loot.WOOD + loot.GOLD).toBeLessThanOrEqual(1000);
    expect(loot.WOOD).toBe(loot.GOLD);
  });

  it('takes nothing with nobody left to carry it', () => {
    expect(plunderLoot(testConfig, { GOLD: 1000 }, 0)).toEqual({ GOLD: 0 });
  });
});

describe('heroes', () => {
  const hero = (over = {}) => ({ power: 10, command: 20, physique: 10, intelligence: 10, rarity: 'BLUE', level: 1, exp: 0, equipment: {}, ...over });

  it('leads more soldiers with more Command, and heroes add together', () => {
    const one = heroCapacity(config, [hero()]);
    expect(one).toBe(config.heroes.base_capacity + 20 * config.heroes.capacity_per_command);
    expect(heroCapacity(config, [hero(), hero()])).toBe(one * 2);
  });

  it('counts equipment toward attributes', () => {
    expect(heroAttributes(config, hero({ equipment: { HELM: 'HELM_G' } })).command).toBe(25);
    expect(heroCapacity(config, [hero({ equipment: { HELM: 'HELM_G' } })])).toBe(config.heroes.base_capacity + 25 * config.heroes.capacity_per_command);
  });

  it('turns attributes into an army bonus, capped', () => {
    expect(heroBonus(config, [hero({ power: 100 })]).attack).toBeCloseTo(100 * config.heroes.attack_per_power);
    expect(heroBonus(config, [hero({ power: 100000 })]).attack).toBe(config.heroes.max_army_bonus);
  });

  it('raises the stats of the soldiers they lead', () => {
    const unit = config.army.units.find((candidate) => candidate.code === 'INFANTRY');
    const plain = unitStats(config, unit, []);
    const led = unitStats(config, unit, [], null, heroBonus(config, [hero({ power: 100, physique: 100 })]));
    expect(led.attack).toBeGreaterThan(plain.attack);
    expect(led.hp).toBeGreaterThan(plain.hp);
    expect(led.defense).toBeGreaterThan(plain.defense);
  });

  it('caps the food a clever hero saves', () => {
    expect(heroFoodDiscount(config, [hero({ intelligence: 100000 })])).toBe(config.heroes.max_food_discount);
  });

  it('earns points by rarity, as on the wiki', () => {
    const needed = heroExpToNext(1) + heroExpToNext(2);
    expect(heroGainExp(config, hero({ rarity: 'WHITE' }), needed)).toEqual({ level: 3, exp: 0, points: 2 });
    expect(heroGainExp(config, hero({ rarity: 'GREEN' }), needed).points).toBe(3);
    expect(heroGainExp(config, hero({ rarity: 'BLUE' }), needed).points).toBe(4);
    expect(heroGainExp(config, hero({ rarity: 'PURPLE' }), needed).points).toBe(5);
  });

  it('stops at the level cap', () => {
    const top = heroGainExp(config, hero({ level: config.heroes.max_level - 1 }), 1e9);
    expect(top.level).toBe(config.heroes.max_level);
    expect(top.exp).toBe(0);
  });

  it('houses heroes by tavern level, from the wiki', () => {
    expect(tavernSlots(config, 0)).toBe(1);
    expect(tavernSlots(config, 1)).toBe(3);
    expect(tavernSlots(config, 5)).toBe(4);
    expect(tavernSlots(config, 20)).toBe(7);
  });
});

describe('zone wars', () => {
  // Each side kills what it outnumbers, one for one, so outcomes are easy to read.
  const duel = (a, d) => {
    const count = (units) => Object.values<number>(units).reduce((sum, quantity) => sum + quantity, 0);
    const losses = Math.min(count(a.units), count(d.units));
    const left = (units) => Object.fromEntries(Object.entries<number>(units).map(([code, quantity]) => [code, Math.max(0, quantity - losses)]));
    return { attackerLeft: left(a.units), defenderLeft: left(d.units) };
  };

  it('needs someone to turn up', () => {
    expect(resolveWaves([], [warWave({ X: 1 })], duel)).toBe(false);
  });

  it('lets a winner fight on with what it has left', () => {
    const attacker = warWave({ X: 10 });
    expect(resolveWaves([attacker], [warWave({ Y: 3 }), warWave({ Y: 3 })], duel)).toBe(true);
    expect(attacker.units.X).toBe(4);
    expect(attacker.lost.X).toBe(6);
    expect(attacker.killed.Y).toBe(6);
  });

  it('wears the defence down wave by wave', () => {
    const defender = warWave({ Y: 10 });
    expect(resolveWaves([warWave({ X: 6 }), warWave({ X: 6 })], [defender], duel)).toBe(true);
    expect(defender.units.Y).toBe(0);
  });

  it('gives a mutual wipe-out to the next attacker in line', () => {
    const second = warWave({ X: 5 });
    expect(resolveWaves([warWave({ X: 3 }), second], [warWave({ Y: 3 }), warWave({ Y: 2 })], duel)).toBe(true);
    expect(second.units.X).toBe(3);
  });

  it('holds if any defender is left', () => {
    expect(resolveWaves([warWave({ X: 2 })], [warWave({ Y: 3 })], duel)).toBe(false);
  });

  it('counts a stalemate for the defence', () => {
    const stalemate = (a, d) => ({ attackerLeft: a.units, defenderLeft: d.units });
    expect(resolveWaves([warWave({ X: 5 })], [warWave({ Y: 5 })], stalemate)).toBe(false);
  });
});

describe('zones and outposts', () => {
  it('defines a zone for every contested province, with a garrison', () => {
    const plots = JSON.parse(readFileSync(join(__dirname, '../army/world-plots.json'), 'utf8')).provinces;
    const contested = Object.keys(plots).filter((code) => plots[code].owner === 'CONTESTED').sort();
    expect(config.world.zones.definitions.map((zone) => zone.code).sort()).toEqual(contested);
    for (const zone of config.world.zones.definitions) {
      const total = Object.values<number>(zoneGarrison(config, zone.code, false)).reduce((sum, quantity) => sum + quantity, 0);
      expect(total, zone.code).toBeGreaterThan(0);
    }
  });

  it('keeps garrison units real', () => {
    for (const garrison of Object.values<any>(config.world.zones.garrisons)) {
      for (const code of Object.keys(garrison)) expect(config.army.units.some((unit) => unit.code === code), code).toBe(true);
    }
  });

  it('halves the garrison once a zone is held', () => {
    const code = config.world.zones.definitions[0].code;
    const count = (held) => Object.values<number>(zoneGarrison(config, code, held)).reduce((sum, quantity) => sum + quantity, 0);
    expect(count(true)).toBeLessThan(count(false));
  });

  it('allows outposts by the wiki\'s glory thresholds', () => {
    expect(outpostLimit(config, 0)).toBe(0);
    expect(outpostLimit(config, 5000)).toBe(1);
    expect(outpostLimit(config, 40000)).toBe(2);
    expect(outpostLimit(config, 1e9)).toBe(3);
  });

  it('grows guilds and their price with level', () => {
    expect(guildCapacity(config, 2)).toBeGreaterThan(guildCapacity(config, 1));
    expect(guildUpgradeCost(config, 2)).toBeGreaterThan(guildUpgradeCost(config, 1));
  });

  it('sets out from the nearest point', () => {
    expect(nearestPoint([{ x: 0, y: 0 }, { x: 10, y: 10 }], 9, 9)).toEqual({ x: 10, y: 10 });
  });
});

describe('merchants', () => {
  it('connects every trading place by hops a new merchant can make', () => {
    const places = config.trade.places;
    const reach = merchantReach(config, 1);
    const seen = new Set([places[0].code]);
    const queue = [places[0]];
    while (queue.length) {
      const here = queue.pop();
      for (const place of places) {
        if (!seen.has(place.code) && tileDistance(here.x, here.y, place.x, place.y) <= reach) {
          seen.add(place.code);
          queue.push(place);
        }
      }
    }
    expect(seen.size).toBe(places.length);
  });

  it('can reach somewhere from anywhere a city can stand', () => {
    const plots = JSON.parse(readFileSync(join(__dirname, '../army/world-plots.json'), 'utf8')).provinces;
    const reach = merchantReach(config, 1);
    for (const province of Object.values<any>(plots)) {
      for (const [x, y] of province.plots) {
        expect(config.trade.places.some((place) => tileDistance(x, y, place.x, place.y) <= reach), `${x}:${y}`).toBe(true);
      }
    }
  });

  it('only sells goods that exist, and famous cities and villages both have some', () => {
    const goods = new Set(config.trade.goods.map((good) => good.code));
    for (const place of config.trade.places) for (const good of place.goods) expect(goods.has(good), good).toBe(true);
    expect(config.trade.places.some((place) => place.kind === 'CITY')).toBe(true);
    expect(config.trade.places.some((place) => place.kind === 'VILLAGE')).toBe(true);
  });

  it('pays more for goods carried further, up to a limit', () => {
    expect(tradeSale(config, 100, 0)).toBe(100);
    expect(tradeSale(config, 100, 100)).toBeGreaterThan(100);
    expect(tradeSale(config, 100, 1e6)).toBe(100 * (1 + config.trade.max_profit));
  });

  it('reaches one hop further every 10 levels, as on the wiki', () => {
    expect(merchantReach(config, 10)).toBeGreaterThan(merchantReach(config, 9));
  });

  it('carries more with level, grade and a Persian bonus', () => {
    const base = merchantCapacity(config, { level: 10, rarity: 'WHITE' });
    expect(merchantCapacity(config, { level: 20, rarity: 'WHITE' })).toBeGreaterThan(base);
    expect(merchantCapacity(config, { level: 10, rarity: 'PURPLE' })).toBeGreaterThan(base);
    expect(merchantCapacity(config, { level: 10, rarity: 'WHITE' }, 0.1)).toBeGreaterThan(base);
  });

  it('gives rooms by building level', () => {
    expect(agentSlots(config, 0)).toBe(0);
    expect(agentSlots(config, 1)).toBe(1);
    expect(agentSlots(config, 20)).toBe(5);
  });
});

describe('territory', () => {
  const everywhere = () => true;
  const temple = (owner, x, y, radius, spirit) => ({ owner, x, y, radius, spirit });

  it('covers the wiki\'s 2r^2 + 2r + 1 squares', () => {
    for (const r of [0, 1, 3, 7]) expect(territoryMap([temple('a', 50, 50, r, 100)], everywhere).size).toBe(2 * r * r + 2 * r + 1);
  });

  it('counts only land', () => {
    expect(territoryMap([temple('a', 0, 0, 2, 100)], (x) => x > 0).size).toBeLessThan(13);
  });

  it('counts overlapping temples of one owner once', () => {
    const land = territoryMap([temple('a', 0, 0, 3, 100), temple('a', 1, 0, 3, 100)], everywhere);
    expect([...land.values()].every((owner) => owner === 'a')).toBe(true);
    expect(land.size).toBeLessThan(50);
  });

  it('gives contested ground to the stronger spirit', () => {
    const land = territoryMap([temple('a', 0, 0, 3, 100), temple('b', 2, 0, 3, 5000)], everywhere);
    expect(land.get('1:0')).toBe('b');
  });

  it('holds its own centre against a weaker neighbour', () => {
    const land = territoryMap([temple('a', 0, 0, 3, 500), temple('b', 3, 0, 3, 500)], everywhere);
    expect(land.get('0:0')).toBe('a');
    expect(land.get('3:0')).toBe('b');
  });

  it('grows with spirit, up to influence', () => {
    const per = config.religion.spirit_per_radius;
    expect(templeRadius(config, 0, 5)).toBe(0);
    expect(templeRadius(config, per * 2, 5)).toBe(2);
    expect(templeRadius(config, per * 100, 5)).toBe(5);
  });

  it('adds research and missionary skill to influence', () => {
    const base = templeInfluence(config, [], 0);
    expect(base).toBe(config.religion.base_influence);
    expect(templeInfluence(config, [{ techCode: 'PROSELYTIZE', level: 2 }], 0)).toBe(base + 2);
    expect(templeInfluence(config, [], config.religion.missionize_per_influence)).toBe(base + 1);
  });

  it('rewards land in the wiki\'s steps', () => {
    expect(territoryBonus(config, 99)).toBe(0);
    expect(territoryBonus(config, 100)).toBe(0.01);
    expect(territoryBonus(config, 391)).toBe(0.05);
    expect(territoryBonus(config, 75000)).toBe(0.1);
  });

  it('counts for HP always and for attack and defence in zone wars, with more HP for Rome', () => {
    const none = { attack: 0, hp: 0, defense: 0 };
    const egypt = { territory: 1000, civilization: { code: 'EGYPT' } };
    expect(withTerritory(config, none, egypt)).toEqual({ attack: 0, defense: 0, hp: 0.1 });
    expect(withTerritory(config, none, egypt, true)).toEqual({ attack: 0.1, defense: 0.1, hp: 0.1 });
    expect(withTerritory(config, none, { territory: 1000, civilization: { code: 'ROME' } }).hp).toBe(0.2);
  });

  it('gives each nation its own reward', () => {
    expect(nationBonus(config, { territory: 1000, civilization: { code: 'EGYPT' } }, 'EGYPT')).toBe(0.1);
    expect(nationBonus(config, { territory: 1000, civilization: { code: 'ROME' } }, 'EGYPT')).toBe(0);
  });

  it('allows temples by the wiki\'s glory table', () => {
    expect(templeLimit(config, 5000)).toBe(5);
    expect(templeLimit(config, 100000)).toBe(9);
  });
});

describe('building limits and defences', () => {
  const definition = (code) => config.buildings.definitions.find((candidate) => candidate.code === code);

  it('allows one of each ordinary building, as on the wiki', () => {
    // Civilian Houses are the wiki's one exception, at ten; mines live in the Region.
    for (const candidate of config.buildings.definitions.filter((item) => !item.instant && item.code !== 'CIVILIAN_HOUSE' && item.area !== 'REGION')) {
      expect(buildingLimit(config, candidate), candidate.code).toBe(1);
    }
  });

  it('spreads mines through the Region as the Town Hall grows', () => {
    const sawmill = definition('SAWMILL');
    const at = (level: number) => buildingLimit(config, sawmill, { age: 'SAVAGE', buildings: [{ buildingCode: 'TOWN_HALL', level }], research: [] });
    expect(at(1)).toBe(1);
    expect(at(3)).toBe(2);
    expect(at(20)).toBe(5);
    for (let level = 2; level <= 20; level++) expect(at(level)).toBeGreaterThanOrEqual(at(level - 1));
    expect(nextRegionMineLevel(config, 1)).toBe(3);
    expect(nextRegionMineLevel(config, 20)).toBeNull();
  });

  it('allows many pieces of wall', () => {
    expect(buildingLimit(config, definition('WALL'))).toBeGreaterThan(50);
    expect(buildingLimit(config, definition('WATCH_TOWER'))).toBeGreaterThan(1);
  });

  it('builds defences only on the city and the ring around it', () => {
    const ring = config.city.outer_ring;
    expect(inDefenseArea(config, -ring, -ring)).toBe(true);
    expect(inDefenseArea(config, 9 + ring, 9 + ring)).toBe(true);
    expect(inDefenseArea(config, -ring - 1, 0)).toBe(false);
    expect(inDefenseArea(config, 10 + ring, 0)).toBe(false);
  });

  it('gives each footprint and art kit a piece', () => {
    for (const code of ['WALL', 'WATCH_TOWER', 'GATE']) expect(config.buildings.footprints[code]).toEqual({ width: 1, height: 1 });
  });

  it('adds walls to defence and towers to attack, up to a cap', () => {
    const pieces = (code, count) => Array.from({ length: count }, () => ({ buildingCode: code }));
    const rules = config.buildings.defense;
    expect(defenseBonus(config, [])).toEqual({ attack: 0, defense: 0, hp: 0 });
    expect(defenseBonus(config, pieces('WALL', 50)).defense).toBeCloseTo(50 * rules.defense_per_wall);
    expect(defenseBonus(config, pieces('WATCH_TOWER', 10)).attack).toBeCloseTo(10 * rules.attack_per_tower);
    expect(defenseBonus(config, pieces('WALL', 100000)).defense).toBe(rules.max_bonus);
    expect(defenseBonus(config, pieces('FARM', 5))).toEqual({ attack: 0, defense: 0, hp: 0 });
  });
});

describe('population, loyalty and military rank', () => {
  const b = (buildingCode, level) => ({ buildingCode, level });

  it('makes room with the Town Hall and Civilian Houses, by the wiki\'s house table', () => {
    const base = populationCap(config, []);
    expect(populationCap(config, [b('TOWN_HALL', 2)])).toBe(base + 2 * config.population.per_town_hall_level);
    expect(populationCap(config, [b('CIVILIAN_HOUSE', 1)])).toBe(base + 56);
    expect(populationCap(config, [b('CIVILIAN_HOUSE', 10), b('CIVILIAN_HOUSE', 20)])).toBe(base + 4000);
    expect(populationCap(config, [b('CIVILIAN_HOUSE', 0)])).toBe(base);
  });

  it('allows ten Civilian Houses, as on the wiki', () => {
    expect(config.buildings.definitions.find((d) => d.code === 'CIVILIAN_HOUSE').max_count).toBe(10);
  });

  it('uses people for building levels and soldiers, but not for houses or walls', () => {
    const per = config.population.per_building_level;
    expect(populationUsed(config, [b('FARM', 3), b('CIVILIAN_HOUSE', 5), b('WALL', 1)], 10)).toBe(3 * per + 10 * config.population.per_soldier);
  });

  it('asks for room before a building goes up', () => {
    const farm = config.buildings.definitions.find((d) => d.code === 'FARM');
    const state = (used, cap) => ({ age: 'SAVAGE', buildings: [b('TOWN_HALL', 1)], research: [], population: { used, cap } });
    const room = (used, cap) => buildingRequirements(config, farm, 1, state(used, cap)).find((r) => r.type === 'POPULATION');
    expect(room(0, 100).met).toBe(true);
    expect(room(100, 100).met).toBe(false);
    const house = config.buildings.definitions.find((d) => d.code === 'CIVILIAN_HOUSE');
    expect(buildingRequirements(config, house, 1, state(100, 100)).some((r) => r.type === 'POPULATION')).toBe(false);
  });

  it('drifts loyalty down a few points a day, never below zero', () => {
    const since = new Date('2026-01-01T00:00:00Z');
    expect(loyaltyNow(config, 100, since, new Date('2026-01-02T00:00:00Z'))).toBeCloseTo(100 - config.loyalty.decay_per_day);
    expect(loyaltyNow(config, 5, since, new Date('2027-01-01T00:00:00Z'))).toBe(0);
  });

  it('cuts production below 90 loyalty and stops it at 40, as on the wiki', () => {
    expect(loyaltyProduction(config, 100)).toBe(1);
    expect(loyaltyProduction(config, 90)).toBe(1);
    expect(loyaltyProduction(config, 65)).toBeCloseTo(0.5);
    expect(loyaltyProduction(config, 40)).toBe(0);
    expect(loyaltyProduction(config, 10)).toBe(0);
  });

  it('scores Carnage by tier, a third within one\'s own civilization', () => {
    const killed = { INFANTRY: 10, INFANTRY_IMPERIAL: 10 };
    const points = carnageFor(config, killed, false);
    expect(points).toBeCloseTo(10 * config.carnage.per_tier['1'] + 10 * config.carnage.per_tier['4']);
    expect(carnageFor(config, killed, true)).toBeCloseTo(points * config.carnage.same_civilization_share);
  });

  it('names the rank Carnage has reached', () => {
    expect(carnageRank(config, 0).name).toBe('Tân Binh');
    const second = config.carnage.ranks[1];
    expect(carnageRank(config, second[0]).name).toBe(second[1]);
    expect(carnageRank(config, 1e9).next).toBeNull();
  });
});

describe('city sieges', () => {
  // Each side's units kill each other one for one, so the outcome is easy to read.
  const duel = (attacker, defender) => {
    const a = Object.values<number>(attacker.units).reduce((sum, n) => sum + n, 0);
    const d = Object.values<number>(defender.units).reduce((sum, n) => sum + n, 0);
    const shrink = (units, by) => {
      let left = by;
      return Object.fromEntries(Object.entries<number>(units).map(([code, n]) => { const cut = Math.min(n, left); left -= cut; return [code, n - cut]; }));
    };
    return { attackerLeft: shrink(attacker.units, Math.min(a, d)), defenderLeft: shrink(defender.units, Math.min(a, d)) };
  };
  const trebuchet = config.army.units.find((u) => u.code === 'TREBUCHET');
  const engines = { TREBUCHET: engineStats(config, trebuchet, [], 'ROME') };
  const army = (units: Record<string, number>) => ({ ...warWave(units), engines });
  const famous = siegeCity(config, 'C_LONDINIUM');
  const tower = config.sieges.tower;

  it('describes every famous city and capital from the trade map', () => {
    expect(config.sieges.cities).toHaveLength(17);
    expect(famous).toMatchObject({ name: 'Londinium', civilization: 'ROME', size: 'FAMOUS' });
    expect(siegeCity(config, 'C_ROMA').size).toBe('CAPITAL');
    expect(siegeCity(config, 'NOWHERE')).toBeNull();
    expect(siegeHolder(config, 'C_CAIRO', null)).toBe('EGYPT');
    expect(siegeHolder(config, 'C_CAIRO', { civilizationCode: 'PERSIA' })).toBe('PERSIA');
    const full = siegeGarrison(config, 'C_ROMA', false);
    const held = siegeGarrison(config, 'C_ROMA', true);
    expect(held.INFANTRY_IMPERIAL).toBe(Math.ceil(full.INFANTRY_IMPERIAL * config.sieges.owned_garrison_share));
  });

  it('counts siege engines as several people', () => {
    expect(unitPopulation(config, 'TREBUCHET')).toBe(3);
    expect(unitPopulation(config, 'INFANTRY')).toBe(1);
    const state = { ...city('CASTLE', { ARSENAL: 2 }, { SIEGE_VIGOR: 2 }), population: { used: 98, cap: 100 } };
    expect(allMet(unitRequirements(config, trebuchet, state))).toBe(false);
    expect(allMet(unitRequirements(config, trebuchet, { ...state, population: { used: 97, cap: 100 } }))).toBe(true);
  });

  it('makes siege engines hit harder with research and for Egypt', () => {
    const plain = engineStats(config, trebuchet, [], 'ROME').damage;
    expect(plain).toBe(trebuchet.building_damage);
    expect(engineStats(config, trebuchet, [{ techCode: 'SIEGE_ASSAULT', level: 10 }] as any, 'ROME').damage).toBeCloseTo(plain * 1.1);
    expect(engineStats(config, trebuchet, [], 'EGYPT').damage).toBeCloseTo(plain * config.sieges.civ_building_damage.EGYPT);
  });

  it('lets the towers shoot engines before they fire, then knocks towers down before the centre', () => {
    const volley = famous.towers * tower.attack * tower.volleys;
    const killed = Math.floor((volley * 100) / (100 + engines.TREBUCHET.defense) / engines.TREBUCHET.hp);
    const wave = army({ TREBUCHET: killed + 10, X: 1 });
    const outcome = resolveSiege(config, 'C_LONDINIUM', [wave], [warWave({ Y: 5 })], duel);
    expect(wave.lost.TREBUCHET).toBe(killed + 10);
    expect(outcome.damage).toBe(Math.round(10 * engines.TREBUCHET.damage));
    expect(outcome.centerLeft).toBe(famous.center_hp);
    expect(outcome.won).toBe(false);
  });

  it('takes the city when the engines bring the centre down, whatever defenders are left', () => {
    const needed = Math.ceil((famous.towers * tower.hp + famous.center_hp) / engines.TREBUCHET.damage) + 400;
    const outcome = resolveSiege(config, 'C_LONDINIUM', [army({ TREBUCHET: needed, X: 1 })], [warWave({ Y: 1000 })], duel);
    expect(outcome).toMatchObject({ won: true, cause: 'CENTER', towersLeft: 0, centerLeft: 0 });
  });

  it('takes the city when every defender falls, and loses engines whose escort fell', () => {
    const outcome = resolveSiege(config, 'C_LONDINIUM', [army({ X: 10 })], [warWave({ Y: 4 }), warWave({ Y: 3 })], duel);
    expect(outcome).toMatchObject({ won: true, cause: 'DEFENDERS' });
    const exposed = army({ TREBUCHET: 200, X: 1 });
    const lost = resolveSiege(config, 'C_LONDINIUM', [exposed], [warWave({ Y: 5 })], duel);
    expect(lost.won).toBe(false);
    expect(exposed.units.TREBUCHET).toBe(0);
    const alone = army({ TREBUCHET: 200 });
    resolveSiege(config, 'C_LONDINIUM', [alone], [warWave({ Y: 5 })], duel);
    expect(alone.units.TREBUCHET).toBe(0);
    expect(resolveSiege(config, 'C_LONDINIUM', [], [warWave({ Y: 1 })], duel).won).toBe(false);
  });
});

describe('technology caps', () => {
  it('uses a technology\'s own max level before the research-wide one', () => {
    const proselytize = config.research.technologies.find((t) => t.code === 'PROSELYTIZE');
    const plow = config.research.technologies.find((t) => t.code === 'HEAVY_PLOW');
    expect(techMaxLevel(config, proselytize)).toBe(5);
    expect(techMaxLevel(config, plow)).toBe(config.research.max_level);
  });
});

describe('hero vitals, potions and skills', () => {
  const hero = { level: 10, physique: 5, intelligence: 5, power: 0, command: 0, equipment: {} };
  it('fills HP and MP from level and attributes, and regains them over time', () => {
    const { maxHp, maxMp } = heroMaxVitals(config, hero);
    expect(maxHp).toBeGreaterThan(config.heroes.vitals.hp_base);
    expect(maxMp).toBeGreaterThan(config.heroes.vitals.mp_base);
    expect(heroVitals(config, hero).hp).toBe(maxHp);
    const hurt = { ...hero, hp: 0, mp: 0, vitalsAt: new Date(0) };
    expect(heroVitals(config, hurt, new Date(3600000)).hp).toBeCloseTo(maxHp * config.heroes.vitals.regen_per_hour);
  });
  it('opens skill slots by level', () => {
    expect(heroSkillSlots(config, 1)).toBe(1);
    expect(heroSkillSlots(config, 20)).toBe(3);
    expect(heroSkillSlots(config, 70)).toBe(6);
  });
  it('drinks from the belt when hurt, and casts skills while mana lasts', () => {
    const vitals = { hp: 10, mp: 0, maxHp: 1000, maxMp: 200 };
    const belt = sixSlots<any>([{ code: 'HP_POTION_S', quantity: 5 }, { code: 'MP_POTION_S', quantity: 1 }]);
    const learned = heroSkillList([{ code: 'CHARGE', level: 1 }, 'IRON_WALL']);
    const drunk = heroAutoDrink(config, vitals, belt, learned);
    expect(drunk.vitals.hp).toBeGreaterThanOrEqual(500);
    expect(drunk.vitals.mp).toBe(100);
    expect(drunk.belt[1]).toBeNull();
    const cast = heroCastSkills(config, drunk.vitals.mp, learned);
    expect(cast.cast).toEqual(['CHARGE', 'IRON_WALL']);
    expect(cast.mp).toBe(20);
    expect(cast.bonus.attack).toBeCloseTo(0.03);
    expect(drinkPotion(config, vitals, 'HP_POTION_L').hp).toBe(1000);
  });
  it('makes higher skill levels stronger, dearer, and later to reach', () => {
    const charge = config.heroes.skills.find((skill) => skill.code === 'CHARGE');
    expect(skillEffect(charge, 5).attack).toBeCloseTo(0.15);
    expect(skillMp(config, charge, 1)).toBe(40);
    expect(skillMp(config, charge, 5)).toBe(80);
    expect(skillLevelNeed(config, charge, 5)).toBe(41);
    expect(config.heroes.skills).toHaveLength(18);
  });
  it('gives troop skills to that troop type only', () => {
    const cast = heroCastSkills(config, 500, heroSkillList([{ code: 'CAVALRY_RAID', level: 2 }]));
    expect(cast.bonus.attack).toBe(0);
    expect(cast.bonus.troops.CAVALRY.attack).toBeCloseTo(0.1);
    const horse = config.army.units.find((unit) => unit.troop_type === 'CAVALRY');
    const foot = config.army.units.find((unit) => unit.troop_type === 'FOOT');
    expect(unitStats(config, horse, [], null, cast.bonus).attack).toBeGreaterThan(unitStats(config, horse, []).attack);
    expect(unitStats(config, foot, [], null, cast.bonus).attack).toBe(unitStats(config, foot, []).attack);
    expect(sumBonus(cast.bonus, cast.bonus).troops.CAVALRY.attack).toBeCloseTo(0.2);
  });
  it('applies passive skills without mana: faster marches, more soldiers, less food', () => {
    const hero = { level: 50, power: 10, command: 10, physique: 10, intelligence: 0, equipment: {}, skills: [{ code: 'FORCED_MARCH', level: 5 }, { code: 'LEADERSHIP', level: 3 }, { code: 'SUPPLY', level: 2 }] };
    const passives = heroPassives(config, [hero]);
    expect(passives.march_speed).toBeCloseTo(0.2);
    expect(heroCastSkills(config, 0, heroSkillList(hero.skills)).cast).toEqual([]);
    expect(heroCapacity(config, [hero])).toBe(Math.floor(heroCapacity(config, [{ ...hero, skills: [] }]) * 1.09));
    expect(heroFoodDiscount(config, [hero])).toBeCloseTo(0.08);
    expect(marchSeconds(config, 100, passives.march_speed)).toBeLessThan(marchSeconds(config, 100));
  });
  it('weakens a hero with no health left', () => {
    expect(heroStrength(config, { hp: 0, mp: 0, maxHp: 100, maxMp: 1 })).toBe(config.heroes.vitals.strength_at_zero_hp);
    expect(heroStrength(config, { hp: 100, mp: 0, maxHp: 100, maxMp: 1 })).toBe(1);
  });
});

describe('the Region', () => {
  const region = config.region;

  it('launches local expeditions at the nearest gate without any World projection', () => {
    for (const mob of region.mobs) {
      const gate = regionLaunchPoint(config, mob.x, mob.y);
      expect(gate.x).toBeGreaterThanOrEqual(region.city.x);
      expect(gate.x).toBeLessThan(region.city.x + region.city.width);
      expect(gate.y).toBeGreaterThanOrEqual(region.city.y);
      expect(gate.y).toBeLessThan(region.city.y + region.city.height);
      expect(regionDistance(config, mob.x, mob.y)).toBe(Math.hypot(mob.x - gate.x, mob.y - gate.y));
    }
  });
  const inCity = (x: number, y: number) => x >= region.city.x && x < region.city.x + region.city.width && y >= region.city.y && y < region.city.y + region.city.height;

  it('has five plots of each resource, each for its own mine, inside the grid and off the city', () => {
    const seen = new Set<string>();
    for (const resource of ['WOOD', 'STONE', 'FOOD', 'GOLD']) expect(region.deposits.filter((d) => d.resource === resource)).toHaveLength(5);
    for (const plot of [...region.deposits, ...region.mobs]) {
      expect(plot.x).toBeGreaterThanOrEqual(0);
      expect(plot.y).toBeGreaterThanOrEqual(0);
      expect(plot.x).toBeLessThan(region.width);
      expect(plot.y).toBeLessThan(region.height);
      expect(inCity(plot.x, plot.y)).toBe(false);
      expect(seen.has(`${plot.x}:${plot.y}`)).toBe(false);
      seen.add(`${plot.x}:${plot.y}`);
    }
    for (const plot of region.deposits) expect(inRegion(config, plot.building)).toBe(true);
    expect(inRegion(config, 'BARRACKS')).toBe(false);
  });

  it('starts every city with its mines on Region plots, none on the city ground', () => {
    const starter = config.city.starter_state;
    expect(starter.buildings.some((b) => inRegion(config, b.code))).toBe(false);
    for (const building of starter.region_buildings) {
      expect(region.deposits.find((d) => d.id === building.deposit)?.building).toBe(building.code);
    }
  });

  it('finds Region mobs alongside world camps, and marches to them quickly', () => {
    expect(npcDefinition(config, region.mobs[0].code)?.kind).toBe('REGION');
    expect(npcDefinition(config, config.npc_enemies.definitions[0].code)).toBe(config.npc_enemies.definitions[0]);
    for (const mob of region.mobs) {
      const distance = regionDistance(config, mob.x, mob.y);
      expect(distance).toBeGreaterThanOrEqual(1);
      expect(regionMarchSeconds(config, distance)).toBeLessThan(marchSeconds(config, 1) * 2);
    }
    // The further out, the harder.
    const near = region.mobs.find((mob) => mob.level === 1);
    const far = region.mobs.find((mob) => mob.level === 30);
    expect(regionDistance(config, far.x, far.y)).toBeGreaterThan(regionDistance(config, near.x, near.y));
  });
});
