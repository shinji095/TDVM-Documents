#!/usr/bin/env node
/**
 * Creates three fully developed QA accounts (Persia, Rome, Egypt) on a local database: last Age, every
 * building at top level, every technology maxed, every soldier type, and full rosters of level 100
 * heroes, merchants and missionaries. Writes directly to the DB, and refuses to touch existing accounts.
 *
 * The password below is public, so this only runs against localhost.
 *
 * Usage (from apps/game-api):
 *   node --env-file=.env scripts/create-max-accounts.mjs
 */
import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';

const PASSWORD = 'MaxEmpire2026';
const ACCOUNTS = [
  { civilization: 'PERSIA', email: 'persia.max@test.com', username: 'Persia_Max' },
  { civilization: 'ROME', email: 'rome.max@test.com', username: 'Rome_Max' },
  { civilization: 'EGYPT', email: 'egypt.max@test.com', username: 'Egypt_Max' },
];

const PLAYER_LEVEL = 50;
const GLORY = 100000; // The top of religion.temple_glory, so no glory gate is left closed.
const SOLDIERS_PER_TYPE = 200; // 20 types per nation: 4000 of the 5000 cap, leaving room to train.
const AGENT_RARITY = 'PURPLE';
const DEFENSES = ['WALL', 'WATCH_TOWER', 'GATE'];
const HERO_ATTRIBUTES = ['power', 'command', 'physique', 'intelligence'];
const MISSIONARY_ATTRIBUTES = ['pray', 'missionize', 'defame', 'pious'];

const databaseHost = new URL(process.env.DATABASE_URL ?? 'postgresql://unset').hostname;
if (!['localhost', '127.0.0.1'].includes(databaseHost)) {
  console.error(`Refusing to run: DATABASE_URL points at "${databaseHost}", not localhost.`);
  process.exit(1);
}

const prisma = new PrismaClient();

/** The same tier lookup the game uses: the last entry whose threshold the level reaches. */
const tierAt = (tiers, level) => tiers.reduce((value, [from, count]) => (level >= from ? count : value), 0);

/** Splits level-up points evenly over attributes; what doesn't divide stays unspent. */
function spread(base, names, points) {
  const each = Math.floor(points / names.length);
  return { attributes: Object.fromEntries(names.map((name) => [name, base + each])), unspent: points - each * names.length };
}

/** Starter buildings keep their spots; everything else goes in the first free space, largest first. */
function layOutCity(config) {
  const { width, height } = config.city.map;
  const footprints = config.buildings.footprints;
  const taken = new Set();
  const fits = (x, y, w, h) => {
    if (x + w > width || y + h > height) return false;
    for (let dx = 0; dx < w; dx++) for (let dy = 0; dy < h; dy++) if (taken.has(`${x + dx}:${y + dy}`)) return false;
    return true;
  };
  const claim = (x, y, w, h) => {
    for (let dx = 0; dx < w; dx++) for (let dy = 0; dy < h; dy++) taken.add(`${x + dx}:${y + dy}`);
  };

  const starter = config.city.starter_state.buildings;
  const placed = starter.map((building) => {
    claim(building.grid_x, building.grid_y, footprints[building.code].width, footprints[building.code].height);
    return { code: building.code, gridX: building.grid_x, gridY: building.grid_y };
  });

  const remaining = config.buildings.definitions
    .filter((definition) => definition.area !== 'REGION' && !DEFENSES.includes(definition.code))
    .flatMap((definition) => {
      const count = definition.max_count ?? config.city.limits.max_same_building_type;
      const already = starter.filter((building) => building.code === definition.code).length;
      return Array.from({ length: count - already }, () => definition.code);
    })
    .sort((a, b) => footprints[b].width * footprints[b].height - footprints[a].width * footprints[a].height);

  for (const code of remaining) {
    const { width: w, height: h } = footprints[code];
    let spot = null;
    for (let y = 0; y < height && !spot; y++) for (let x = 0; x < width && !spot; x++) if (fits(x, y, w, h)) spot = { x, y };
    if (!spot) throw new Error(`No room on the city map for ${code}`);
    claim(spot.x, spot.y, w, h);
    placed.push({ code, gridX: spot.x, gridY: spot.y });
  }
  return placed;
}

function regionPlots(config, townHallLevel) {
  const allowed = config.region.mines_per_type.reduce((most, [level, count]) => (townHallLevel >= level ? count : most), 0);
  return config.buildings.definitions
    .filter((definition) => definition.area === 'REGION')
    .flatMap((definition) => config.region.deposits
      .filter((deposit) => deposit.building === definition.code)
      .slice(0, Math.min(definition.max_count, allowed))
      .map((deposit) => ({ code: definition.code, gridX: deposit.x, gridY: deposit.y })));
}

async function createAccount(tx, account, config, passwordHash) {
  const civilization = await tx.civilization.findUnique({ where: { code: account.civilization } });
  if (!civilization) throw new Error(`Civilization ${account.civilization} is not seeded`);
  const lastAge = config.progression.ages.at(-1).code;
  const buildingLevel = config.buildings.max_level ?? config.game_limits.max_building_level;

  const user = await tx.user.create({ data: { email: account.email, passwordHash, status: 'ACTIVE' } });
  const player = await tx.player.create({
    data: { userId: user.id, username: account.username, level: PLAYER_LEVEL, civilizationId: civilization.id, age: lastAge, glory: GLORY },
  });
  const city = await tx.city.create({
    data: { playerId: player.id, name: `${account.username}'s City`, mapWidth: config.city.map.width, mapHeight: config.city.map.height },
  });
  const cityId = city.id;

  await tx.playerResource.createMany({
    data: Object.entries(config.city.starter_state.initial_resources).map(([resourceCode, amount]) => ({ cityId, resourceCode, amount, productionRemainder: 0 })),
  });

  await tx.building.createMany({
    data: [
      ...layOutCity(config).map(({ code, gridX, gridY }) => ({ cityId, buildingCode: code, level: buildingLevel, gridX, gridY, area: 'CITY' })),
      ...regionPlots(config, buildingLevel).map(({ code, gridX, gridY }) => ({ cityId, buildingCode: code, level: buildingLevel, gridX, gridY, area: 'REGION' })),
    ],
  });

  const availableToNation = (rows) => rows.filter((row) => !row.civilization || row.civilization === account.civilization);
  await tx.playerResearch.createMany({
    data: availableToNation(config.research.technologies).map((tech) => ({ cityId, techCode: tech.code, level: tech.max_level ?? config.research.max_level })),
  });
  await tx.armyUnit.createMany({
    data: availableToNation(config.army.units).map((unit) => ({ cityId, unitCode: unit.code, quantity: SOLDIERS_PER_TYPE })),
  });

  // Each hero fills all six slots with a different run of skills, at the top skill level.
  const rules = config.heroes;
  const loadout = (index) => Array.from({ length: 6 }, (_, slot) => ({
    code: rules.skills[(index * 6 + slot) % rules.skills.length].code,
    level: rules.skill_max_level,
  }));
  const names = rules.names[account.civilization];
  const levelsGained = rules.max_level - 1;
  const best = rules.rarities[AGENT_RARITY];
  const heroCount = tierAt(rules.tavern_slots, buildingLevel);
  const agentCount = tierAt(config.agents.slots, buildingLevel);

  const mainPoints = spread(0, HERO_ATTRIBUTES, levelsGained * rules.rarities[rules.main.rarity].points_per_level);
  await tx.hero.create({
    data: {
      cityId, name: account.username, rarity: rules.main.rarity, isMain: true, level: rules.max_level,
      ...Object.fromEntries(HERO_ATTRIBUTES.map((name) => [name, rules.main.attributes[name] + mainPoints.attributes[name]])),
      unspent: mainPoints.unspent, skills: loadout(0),
    },
  });
  let nameIndex = 0;
  const nextName = () => names[nameIndex++ % names.length];
  const hired = spread(best.attributes[1], HERO_ATTRIBUTES, levelsGained * best.points_per_level);
  await tx.hero.createMany({
    data: Array.from({ length: heroCount - 1 }, (_, index) => ({
      cityId, name: nextName(), rarity: AGENT_RARITY, level: rules.max_level, ...hired.attributes, unspent: hired.unspent, skills: loadout(index + 1),
    })),
  });

  const agentLevels = config.agents.max_level - 1;
  const missionary = spread(best.attributes[1], MISSIONARY_ATTRIBUTES, agentLevels * best.points_per_level);
  await tx.agent.createMany({
    data: [
      ...Array.from({ length: agentCount }, () => ({ cityId, kind: 'MERCHANT', name: nextName(), rarity: AGENT_RARITY, level: config.agents.max_level })),
      ...Array.from({ length: agentCount }, () => ({
        cityId, kind: 'MISSIONARY', name: nextName(), rarity: AGENT_RARITY, level: config.agents.max_level, attributes: missionary.attributes, unspent: missionary.unspent,
      })),
    ],
  });
}

try {
  const version = await prisma.gameConfigVersion.findFirst({ where: { status: 'ACTIVE' }, orderBy: { version: 'desc' } });
  if (!version) throw new Error('No active game config. Run the seed first.');

  const clashes = await prisma.user.findMany({ where: { email: { in: ACCOUNTS.map((account) => account.email) } }, select: { email: true } });
  const nameClashes = await prisma.player.findMany({ where: { username: { in: ACCOUNTS.map((account) => account.username) } }, select: { username: true } });
  if (clashes.length || nameClashes.length) {
    throw new Error(`Already exists, nothing changed: ${[...clashes.map((row) => row.email), ...nameClashes.map((row) => row.username)].join(', ')}`);
  }

  const passwordHash = await argon2.hash(PASSWORD);
  await prisma.$transaction(async (tx) => {
    for (const account of ACCOUNTS) await createAccount(tx, account, version.config, passwordHash);
  }, { timeout: 60000 });

  for (const account of ACCOUNTS) console.log(`Created ${account.civilization}: ${account.email} (${account.username})`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
