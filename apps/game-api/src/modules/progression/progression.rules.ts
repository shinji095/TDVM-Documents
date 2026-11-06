/**
 * The rules of progression, as pure functions over the game config. Building, army, resource
 * and battle services all call these so one constraint can't drift between them. Structure
 * follows Ministry of War: five Ages, four building levels per Age, a Town Hall that must
 * lead every Age, and research gated by the building that performs it.
 */

export interface Requirement {
  type: 'AGE' | 'TOWN_HALL' | 'BUILDING_LEVEL' | 'TECH_LEVEL' | 'GLORY' | 'PLAYER_LEVEL' | 'RESEARCH_TOTAL';
  label: string;
  current: number | string;
  required: number | string;
  met: boolean;
}

export interface CityState {
  age: string;
  buildings: Array<{ buildingCode: string; level: number }>;
  research: Array<{ techCode: string; level: number }>;
  /** A share off research time, from a nation's territory bonus. */
  researchSpeed?: number;
}

export const BUILDING_NAMES: Record<string, string> = {
  TOWN_HALL: 'Tòa Thị Chính',
  SAWMILL: 'Xưởng Cưa',
  QUARRY: 'Mỏ Đá',
  FARM: 'Nông Trại',
  GOLD_MINE: 'Mỏ Vàng',
  BARRACKS: 'Doanh Trại',
  ARCHERY_RANGE: 'Trường Bắn',
  STABLE: 'Chuồng Ngựa',
  WAREHOUSE: 'Nhà Kho',
  PRODUCTION_CENTER: 'Trung Tâm Sản Xuất',
  MILITARY_CENTER: 'Trung Tâm Quân Sự',
  CASTLE: 'Lâu Đài',
  TAVERN: 'Quán Rượu',
  TRADE_POST: 'Trạm Buôn',
  HOLY_PLACE: 'Thánh Đường',
  WALL: 'Tường Thành',
  WATCH_TOWER: 'Tháp Canh',
  GATE: 'Cổng Thành',
};

const LEVELS_PER_AGE = 4;

export function ages(config: any): any[] {
  return config.progression.ages;
}

export function ageIndex(config: any, code: string): number {
  return Math.max(0, ages(config).findIndex((age) => age.code === code));
}

export function ageName(config: any, code: string): string {
  return ages(config)[ageIndex(config, code)].name;
}

export function buildingDefinition(config: any, code: string) {
  return config.buildings.definitions.find((definition) => definition.code === code);
}

export function techDefinition(config: any, code: string) {
  return config.research.technologies.find((tech) => tech.code === code);
}

/** Highest level among finished copies. A building still rising (level 0) counts for nothing. */
export function builtLevel(state: CityState, code: string): number {
  return state.buildings.filter((b) => b.buildingCode === code).reduce((max, b) => Math.max(max, b.level), 0);
}

export function techLevel(state: CityState, code: string): number {
  return state.research.find((r) => r.techCode === code)?.level ?? 0;
}

export function researchTotal(state: CityState): number {
  return state.research.reduce((sum, r) => sum + r.level, 0);
}

/** Which Age a building level belongs to, counted from the Age the building unlocks in. */
export function ageIndexForLevel(config: any, definition: any, level: number): number {
  const unlock = ageIndex(config, definition.unlock_age ?? 'SAVAGE');
  return Math.min(ages(config).length - 1, unlock + Math.floor((level - 1) / LEVELS_PER_AGE));
}

/** Highest level this building may reach in `age`; 0 while it is not yet unlocked. */
export function maxLevelInAge(config: any, definition: any, age: string): number {
  const span = ageIndex(config, age) - ageIndex(config, definition.unlock_age ?? 'SAVAGE') + 1;
  return span <= 0 ? 0 : Math.min(definition.max_level ?? config.buildings.max_level, span * LEVELS_PER_AGE);
}

export function buildingRequirements(config: any, definition: any, targetLevel: number, state: CityState): Requirement[] {
  const requirements: Requirement[] = [];
  const list = ages(config);
  const neededIndex = ageIndexForLevel(config, definition, targetLevel);
  const needed = list[neededIndex];
  const currentIndex = ageIndex(config, state.age);
  requirements.push({
    type: 'AGE',
    label: `Đạt thời kỳ ${needed.name}`,
    current: list[currentIndex].name,
    required: needed.name,
    met: currentIndex >= neededIndex,
  });

  const townHall = builtLevel(state, 'TOWN_HALL');
  if (definition.code !== 'TOWN_HALL') {
    // Each Age must be opened by the Town Hall before anything else may be worked on.
    const opening = list[currentIndex].first_level;
    const floor = definition.town_hall_rule === 'match' ? targetLevel : needed.first_level;
    const required = Math.max(opening, floor);
    requirements.push({
      type: 'TOWN_HALL',
      label: `${BUILDING_NAMES.TOWN_HALL} cấp ${required}`,
      current: townHall,
      required,
      met: townHall >= required,
    });
  }

  for (const code of definition.floor_buildings ?? []) {
    const level = builtLevel(state, code);
    requirements.push({
      type: 'BUILDING_LEVEL',
      label: `${BUILDING_NAMES[code] ?? code} cấp ${needed.first_level}`,
      current: level,
      required: needed.first_level,
      met: level >= needed.first_level,
    });
  }
  return requirements;
}

export function techRequirements(config: any, tech: any, targetLevel: number, state: CityState): Requirement[] {
  const center = builtLevel(state, tech.building);
  const centerLevel = Math.max(targetLevel, tech.min_building_level ?? 0);
  const requirements: Requirement[] = [{
    type: 'BUILDING_LEVEL',
    label: `${BUILDING_NAMES[tech.building] ?? tech.building} cấp ${centerLevel}`,
    current: center,
    required: centerLevel,
    met: center >= centerLevel,
  }];
  for (const [code, level] of Object.entries<number>(tech.requires ?? {})) {
    const current = techLevel(state, code);
    requirements.push({
      type: 'TECH_LEVEL',
      label: `${techDefinition(config, code)?.name ?? code} cấp ${level}`,
      current,
      required: level,
      met: current >= level,
    });
  }
  return requirements;
}

export function unitRequirements(config: any, unit: any, state: CityState): Requirement[] {
  const building = builtLevel(state, unit.training_building);
  const required = unit.training_building_level ?? 1;
  const requirements: Requirement[] = [{
    type: 'BUILDING_LEVEL',
    label: `${BUILDING_NAMES[unit.training_building] ?? unit.training_building} cấp ${required}`,
    current: building,
    required,
    met: building >= required,
  }];
  for (const [code, level] of Object.entries<number>(unit.requires_tech ?? {})) {
    const current = techLevel(state, code);
    requirements.push({
      type: 'TECH_LEVEL',
      label: `${techDefinition(config, code)?.name ?? code} cấp ${level}`,
      current,
      required: level,
      met: current >= level,
    });
  }
  return requirements;
}

export function nextAgeRequirements(config: any, state: CityState, player: { glory: number; level: number }): Requirement[] {
  const next = ages(config)[ageIndex(config, state.age) + 1];
  if (!next) return [];
  const townHall = builtLevel(state, 'TOWN_HALL');
  const total = researchTotal(state);
  return [
    { type: 'GLORY', label: `${next.glory} Vinh quang`, current: player.glory, required: next.glory, met: player.glory >= next.glory },
    { type: 'PLAYER_LEVEL', label: `Người chơi cấp ${next.player_level}`, current: player.level, required: next.player_level, met: player.level >= next.player_level },
    { type: 'TOWN_HALL', label: `${BUILDING_NAMES.TOWN_HALL} cấp ${next.town_hall_level}`, current: townHall, required: next.town_hall_level, met: townHall >= next.town_hall_level },
    { type: 'RESEARCH_TOTAL', label: `Tổng ${next.research_total} cấp nghiên cứu`, current: total, required: next.research_total, met: total >= next.research_total },
  ];
}

export function allMet(requirements: Requirement[]): boolean {
  return requirements.every((requirement) => requirement.met);
}

export function unmetLabels(requirements: Requirement[]): string {
  return requirements.filter((requirement) => !requirement.met).map((requirement) => requirement.label).join(', ');
}

/** Units and technologies with a `civilization` belong to that civilization alone. */
export function availableTo<T extends { civilization?: string }>(items: T[], civilizationCode?: string | null): T[] {
  return items.filter((item) => !item.civilization || item.civilization === civilizationCode);
}

/**
 * Sum of a research effect, as a fraction: `effect('production', 'FOOD')` -> 0.1 for +10%.
 * `targets` match a class or resource; `units` restrict an effect to named units, as tier 5
 * refinements do.
 */
export function techBonus(config: any, research: CityState['research'], effect: string, target?: string, unitCode?: string): number {
  let bonus = 0;
  for (const tech of config.research.technologies) {
    if (tech.effect?.type !== effect) continue;
    if (target && tech.effect.targets && !tech.effect.targets.includes(target)) continue;
    if (tech.effect.units && !tech.effect.units.includes(unitCode)) continue;
    const level = research.find((r) => r.techCode === tech.code)?.level ?? 0;
    bonus += level * tech.effect.per_level;
  }
  return bonus;
}

/** Applies a speed bonus to a duration, never below a quarter of the base. */
export function speedUp(seconds: number, bonus: number): number {
  return Math.ceil(seconds * Math.max(0.25, 1 - bonus));
}

export interface HeroBonus {
  attack: number;
  hp: number;
  defense: number;
}

const NO_HEROES: HeroBonus = { attack: 0, hp: 0, defense: 0 };

/** A hero's attributes with equipment on. */
export function heroAttributes(config: any, hero: any) {
  const totals = { power: hero.power, command: hero.command, physique: hero.physique, intelligence: hero.intelligence };
  for (const code of Object.values<string>(hero.equipment ?? {})) {
    const item = config.items.definitions.find((definition) => definition.code === code);
    for (const [attribute, amount] of Object.entries<number>(item?.bonus ?? {})) totals[attribute] += amount;
  }
  return totals;
}

/** How many soldiers some heroes can lead together. */
export function heroCapacity(config: any, heroes: any[]): number {
  const rules = config.heroes;
  return heroes.reduce((sum, hero) => sum + rules.base_capacity + heroAttributes(config, hero).command * rules.capacity_per_command, 0);
}

/** What heroes add to their whole army, as fractions, added together and capped. */
export function heroBonus(config: any, heroes: any[]): HeroBonus {
  const rules = config.heroes;
  const sum = (per: number, attribute: string) => Math.min(
    rules.max_army_bonus,
    heroes.reduce((total, hero) => total + heroAttributes(config, hero)[attribute] * per, 0),
  );
  return { attack: sum(rules.attack_per_power, 'power'), hp: sum(rules.hp_per_physique, 'physique'), defense: sum(rules.defense_per_physique, 'physique') };
}

export function heroFoodDiscount(config: any, heroes: any[]): number {
  const rules = config.heroes;
  const total = heroes.reduce((sum, hero) => sum + heroAttributes(config, hero).intelligence * rules.food_discount_per_intelligence, 0);
  return Math.min(rules.max_food_discount, total);
}

/** Experience to go from `level` to the next. */
export function heroExpToNext(level: number): number {
  return Math.ceil(100 * Math.pow(level, 1.5));
}

/** Levels gained and attribute points earned from experience. Points may be fractional, as on the wiki. */
export function heroGainExp(config: any, hero: { level: number; exp: number; rarity: string }, gained: number) {
  const perLevel = config.heroes.rarities[hero.rarity].points_per_level;
  let { level, exp } = hero;
  exp += gained;
  let points = 0;
  while (level < config.heroes.max_level && exp >= heroExpToNext(level)) {
    exp -= heroExpToNext(level);
    level += 1;
    points += perLevel;
  }
  if (level >= config.heroes.max_level) exp = 0;
  return { level, exp, points };
}

/** Heroes a tavern of this level houses, from the wiki's table. Without one, only the main hero. */
export function tavernSlots(config: any, level: number): number {
  let slots = 1;
  if (level <= 0) return slots;
  for (const [from, count] of config.heroes.tavern_slots) if (level >= from) slots = count;
  return slots;
}

export function guildCapacity(config: any, level: number): number {
  return config.guilds.base_capacity + config.guilds.capacity_per_level * (level - 1);
}

export function guildUpgradeCost(config: any, level: number): number {
  return config.guilds.upgrade_gold_base * level * level;
}

/** How many outposts this much glory allows, by the wiki's thresholds. */
export function outpostLimit(config: any, glory: number): number {
  return config.outposts.glory_required.filter((required: number) => glory >= required).length;
}

/** Troops guarding a zone: all of them while neutral, a share once someone holds it. */
export function zoneGarrison(config: any, zoneCode: string, held: boolean): Record<string, number> {
  const zones = config.world.zones;
  const zone = zones.definitions.find((definition) => definition.code === zoneCode);
  const share = held ? zones.owned_garrison_share : 1;
  return Object.fromEntries(Object.entries<number>(zones.garrisons[zone.difficulty]).map(([code, quantity]) => [code, Math.ceil(quantity * share)]));
}

export interface WarWave {
  units: Record<string, number>;
  lost: Record<string, number>;
  killed: Record<string, number>;
}

export function warWave(units: Record<string, number>): WarWave {
  return { units: { ...units }, lost: {}, killed: {} };
}

const headcount = (units: Record<string, number>) => Object.values(units).reduce((sum, quantity) => sum + quantity, 0);

/**
 * Armies meet in turn, one pair at a time, and a winner fights on with what it has left, as the
 * wiki's queue of heroes does. The attacker has to clear every defender: a tie goes to the defence.
 */
export function resolveWaves(
  attackers: WarWave[],
  defenders: WarWave[],
  duel: (attacker: WarWave, defender: WarWave) => { attackerLeft: Record<string, number>; defenderLeft: Record<string, number> },
): boolean {
  const apply = (wave: WarWave, left: Record<string, number>, foe: WarWave) => {
    for (const [code, before] of Object.entries(wave.units)) {
      const now = left[code] ?? 0;
      wave.units[code] = now;
      if (before > now) {
        wave.lost[code] = (wave.lost[code] ?? 0) + before - now;
        foe.killed[code] = (foe.killed[code] ?? 0) + before - now;
      }
    }
  };
  let a = 0;
  let d = 0;
  while (a < attackers.length && d < defenders.length) {
    const attacker = attackers[a];
    const defender = defenders[d];
    if (headcount(defender.units) === 0) { d++; continue; }
    const outcome = duel(attacker, defender);
    apply(attacker, outcome.attackerLeft, defender);
    apply(defender, outcome.defenderLeft, attacker);
    const brokeThrough = headcount(defender.units) === 0;
    if (brokeThrough) d++;
    // An attacker who won't break through in the time allowed gives way to the next, like one who fell.
    if (!brokeThrough || headcount(attacker.units) === 0) a++;
  }
  return attackers.length > 0 && defenders.slice(d).every((defender) => headcount(defender.units) === 0);
}

/** Experience for kills in fights between armies. */
export function killExp(config: any, killed: Record<string, number>): number {
  return Object.entries(killed).reduce((sum, [code, lost]) => {
    const unit = config.army.units.find((candidate) => candidate.code === code);
    return sum + lost * (unit?.tier ?? 1) * config.heroes.pvp_exp_per_kill_tier;
  }, 0);
}

export function nearestPoint<T extends { x: number; y: number }>(points: T[], x: number, y: number): T {
  return points.reduce((best, point) => (tileDistance(point.x, point.y, x, y) < tileDistance(best.x, best.y, x, y) ? point : best));
}

/** How many of a building a city may have: one of most, as on the wiki; many pieces of wall. */
export function buildingLimit(config: any, definition: any): number {
  return definition.max_count ?? config.city.limits.max_same_building_type;
}

/** Whether a tile can take a piece of defences: the city's own ground and the ring around it. */
export function inDefenseArea(config: any, x: number, y: number): boolean {
  const { width, height } = config.city.map;
  const ring = config.city.outer_ring;
  return x >= -ring && y >= -ring && x < width + ring && y < height + ring;
}

export function sumBonus(a: HeroBonus, b: HeroBonus): HeroBonus {
  return { attack: a.attack + b.attack, hp: a.hp + b.hp, defense: a.defense + b.defense };
}

/** What a city's own walls, gates and towers add to the soldiers defending it. */
export function defenseBonus(config: any, buildings: { buildingCode: string }[]): HeroBonus {
  const rules = config.buildings.defense;
  const count = (code: string) => buildings.filter((building) => building.buildingCode === code).length;
  return {
    attack: Math.min(rules.max_bonus, count('WATCH_TOWER') * rules.attack_per_tower),
    defense: Math.min(rules.max_bonus, count('WALL') * rules.defense_per_wall + count('GATE') * rules.gate_defense),
    hp: 0,
  };
}

/** Agents a building of this level has room for, by the wiki's kind of table. */
export function agentSlots(config: any, level: number): number {
  let slots = 0;
  for (const [from, count] of config.agents.slots) if (level >= from) slots = count;
  return slots;
}

/** How far a merchant goes in one trip: the wiki's one city more every 10 levels, in tiles. */
export function merchantReach(config: any, level: number): number {
  return config.trade.base_hop_tiles + config.trade.hop_tiles_per_10_levels * Math.floor(level / 10);
}

export function merchantCapacity(config: any, merchant: { level: number; rarity: string }, extraShare = 0): number {
  const points = config.heroes.rarities[merchant.rarity].points_per_level;
  return Math.floor((config.trade.base_capacity + config.trade.capacity_per_level_point * points * (merchant.level - 1)) * (1 + extraShare));
}

/** What goods fetch: their price plus a share for the road, as "the total distance is part of the profit". */
export function tradeSale(config: any, price: number, distance: number): number {
  return Math.floor(price * (1 + Math.min(config.trade.max_profit, distance * config.trade.profit_per_tile)));
}

export function tradeSeconds(config: any, distance: number): number {
  return Math.ceil(Math.max(config.trade.min_seconds, distance * config.trade.seconds_per_tile));
}

/** Tiles a temple can reach at most: its civilization's base, research and its missionary's skill. */
export function templeInfluence(config: any, research: CityState['research'], missionize: number): number {
  return config.religion.base_influence + techBonus(config, research, 'influence') + Math.floor(missionize / config.religion.missionize_per_influence);
}

/** A temple's land grows with its spirit, up to its influence. */
export function templeRadius(config: any, spirit: number, influence: number): number {
  return Math.min(influence, Math.floor(spirit / config.religion.spirit_per_radius));
}

export interface TempleField {
  owner: string;
  x: number;
  y: number;
  radius: number;
  spirit: number;
}

/**
 * Who holds each land tile, the wiki's squares in a diamond around each temple (2r^2 + 2r + 1 of
 * them). Where temples overlap, the stronger spirit nearer its temple wins, so territory is contested.
 */
export function territoryMap(temples: TempleField[], isLand: (x: number, y: number) => boolean): Map<string, string> {
  const best = new Map<string, { owner: string; score: number }>();
  for (const temple of temples) {
    const { x: cx, y: cy, radius } = temple;
    for (let dy = -radius; dy <= radius; dy++) {
      const span = radius - Math.abs(dy);
      for (let dx = -span; dx <= span; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (!isLand(x, y)) continue;
        const score = (temple.spirit + 1) * (radius + 1 - Math.abs(dx) - Math.abs(dy)) / (radius + 1);
        const key = `${x}:${y}`;
        const held = best.get(key);
        if (!held || score > held.score) best.set(key, { owner: temple.owner, score });
      }
    }
  }
  return new Map([...best].map(([key, value]) => [key, value.owner]));
}

/** The wiki's steps: more land, a bigger bonus, with nothing more past 1000 tiles. */
export function territoryBonus(config: any, territory: number): number {
  let bonus = 0;
  for (const [from, share] of config.religion.territory_tiers) if (territory >= from) bonus = share;
  return bonus;
}

export function templeLimit(config: any, glory: number): number {
  return config.religion.temple_glory.filter((required: number) => glory >= required).length;
}

/** Adds land to an army's strength: HP everywhere, doubled for Rome, and attack and defence in zone wars. */
export function withTerritory(config: any, bonus: HeroBonus, player: { territory?: number; civilization?: { code: string } | null }, war = false): HeroBonus {
  const share = territoryBonus(config, player.territory ?? 0);
  return {
    attack: bonus.attack + (war ? share : 0),
    defense: bonus.defense + (war ? share : 0),
    hp: bonus.hp + share * (player.civilization?.code === 'ROME' ? 2 : 1),
  };
}

/** A nation's own reward for land: time off for China's building and Egypt's research, room for Persia's merchants. */
export function nationBonus(config: any, player: { territory?: number; civilization?: { code: string } | null }, nation: string): number {
  return player.civilization?.code === nation ? territoryBonus(config, player.territory ?? 0) : 0;
}

/** A unit's fighting stats after this city's research, its civilization's bonus and any heroes. */
export function unitStats(config: any, unit: any, research: CityState['research'], civilizationCode?: string | null, heroes: HeroBonus = NO_HEROES) {
  const heroPart = { unit_hp: heroes.hp, unit_attack: heroes.attack, unit_defense: heroes.defense };
  const boosted = (value: number, effect: string) =>
    value * (1 + techBonus(config, research, effect, unit.class, unit.code) + heroPart[effect]);
  const civilization = config.civilizations.find((civ) => civ.code === civilizationCode);
  const attackBonus = civilization?.bonuses?.unit_attack_multipliers?.[unit.class] ?? 1;
  return {
    hp: Math.floor(boosted(unit.hp, 'unit_hp')),
    attack: Math.floor(boosted(unit.attack, 'unit_attack') * attackBonus),
    defense: Math.floor(boosted(unit.defense, 'unit_defense')),
  };
}

/** Seconds to train `quantity`, sped up by the training building's level and craft research. */
export function trainingDuration(config: any, unit: any, quantity: number, state: CityState): number {
  const building = builtLevel(state, unit.training_building) * (config.army.training_speed_per_building_level ?? 0);
  const research = techBonus(config, state.research, 'training_speed', unit.class);
  return speedUp(unit.training_duration_seconds_per_unit * quantity, building + research);
}

export function tileDistance(x0: number, y0: number, x1: number, y1: number): number {
  return Math.hypot(x1 - x0, y1 - y0);
}

/** One-way marching time. Speed doesn't vary by unit: on the wiki only siege weapons slow a march. */
export function marchSeconds(config: any, distance: number): number {
  const march = config.world.march;
  return Math.ceil(Math.max(march.min_seconds, distance * march.seconds_per_tile));
}

/** Food for the round trip, paid on departure, as on the wiki's world map. */
export function marchFood(config: any, headcount: number, distance: number, discount = 0): number {
  return Math.ceil(headcount * distance * 2 * config.world.march.food_per_unit_tile * (1 - discount));
}

/**
 * Why this city can't be plundered, or null if it can. From the wiki: nobody in the Savage Age can be
 * attacked; another civilization's cities can be raided at any other Age; within a civilization only
 * the same Age, except that Castle and Empire may raid each other.
 */
export function plunderBlock(
  attacker: { civilization?: string | null; age: string },
  target: { civilization?: string | null; age: string },
): string | null {
  if (!target.civilization) return 'Thành này chưa thuộc nước nào';
  if (target.age === 'SAVAGE') return 'Thành ở thời kỳ Hoang Dã được bảo vệ';
  if (attacker.age === 'SAVAGE') return 'Phải qua thời kỳ Hoang Dã mới được cướp phá';
  if (attacker.civilization === target.civilization && attacker.age !== target.age) {
    const late = ['CASTLE', 'EMPIRE'];
    if (!(late.includes(attacker.age) && late.includes(target.age))) return 'Trong cùng một nước chỉ được cướp thành cùng thời kỳ';
  }
  return null;
}

/**
 * What an army carries off: the unprotected part of the target's stock, limited by how much the
 * surviving soldiers can carry, shared across resources in proportion to what's there.
 */
export function plunderLoot(config: any, stock: Record<string, number>, carriers: number): Record<string, number> {
  const rules = config.world.plunder;
  const open = Object.entries(stock).map(([code, amount]) => [code, Math.floor(amount * (1 - rules.protected_share))] as [string, number]);
  const total = open.reduce((sum, [, amount]) => sum + amount, 0);
  const capacity = carriers * rules.carry_per_unit;
  const share = total > capacity ? capacity / Math.max(total, 1) : 1;
  return Object.fromEntries(open.map(([code, amount]) => [code, Math.floor(amount * share)]));
}

export function gloryForBuilding(config: any, code: string, level: number): number {
  const rule = config.progression.glory;
  const factor = code === 'TOWN_HALL' ? rule.town_hall_factor : 1;
  return Math.ceil(rule.building_base * Math.pow(rule.building_multiplier, level - 1) * factor);
}

export function gloryForTech(config: any, level: number): number {
  const rule = config.progression.glory;
  return Math.ceil(rule.research_base * Math.pow(rule.research_multiplier, level - 1));
}

export function techCost(config: any, tech: any, level: number): Record<string, number> {
  const multiplier = Math.pow(tech.cost_multiplier ?? config.research.cost_multiplier, level - 1);
  const cost: Record<string, number> = {};
  for (const [resource, amount] of Object.entries<number>(tech.base_cost)) {
    if (amount > 0) cost[resource] = Math.ceil((amount * multiplier) / 10) * 10;
  }
  return cost;
}

/** Research runs 1% faster per level of the building performing it. */
export function techDuration(config: any, tech: any, level: number, state: CityState): number {
  const base = Math.ceil(tech.base_duration_seconds * Math.pow(config.research.duration_multiplier, level - 1));
  return speedUp(base, builtLevel(state, tech.building) * config.research.building_speed_per_level + (state.researchSpeed ?? 0));
}
