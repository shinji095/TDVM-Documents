/** In-memory review only: every API method is replaced before any UI is mounted. */
import { authApi } from '../services/api/auth-api';
import { armyApi } from '../services/api/army-api';
import { buildingApi } from '../services/api/building-api';
import { cityApi } from '../services/api/city-api';
import { civilizationApi } from '../services/api/civilization-api';
import { guildApi } from '../services/api/guild-api';
import { heroApi } from '../services/api/hero-api';
import { itemApi } from '../services/api/item-api';
import { marchApi } from '../services/api/march-api';
import { playerApi } from '../services/api/player-api';
import { progressionApi } from '../services/api/progression-api';
import { questApi } from '../services/api/quest-api';
import { religionApi } from '../services/api/religion-api';
import { resourceApi } from '../services/api/resource-api';
import { tradeApi } from '../services/api/trade-api';
import { worldApi } from '../services/api/world-api';
import { regionApi } from '../services/api/region-api';
import { ApiRequestError } from '../services/api/api-client';
import { makeOverview } from './hero-fixtures';
import soldiers from './soldier-fixtures.json';
import catalog from './interface-fixtures.json';
import { t } from '../i18n';

export type ReviewState = 'ready' | 'empty' | 'error';
const CIVS = ['ROME', 'EGYPT', 'PERSIA', 'ZHONGGUO'];
const NAMES = ['La Mã', 'Ai Cập', 'Ba Tư', 'Trung Hoa'];

export function installReviewApi(civ: string, state: ReviewState) {
  const empty = state === 'empty';
  const now = new Date().toISOString();
  const units = soldiers[civ as keyof typeof soldiers];
  const civilization = { id: civ, code: civ, name: NAMES[CIVS.indexOf(civ)] };
  const coordinates = catalog.worldHomes[civ as keyof typeof catalog.worldHomes];
  const heroes = makeOverview(civ);
  if (empty) heroes.heroes = [];
  const queue = { id: 'sample-construction', name: 'Nhà kho', buildingCode: 'WAREHOUSE', targetLevel: 4, remainingSeconds: 180,
    startedAt: new Date(Date.now() - 60000).toISOString(), completesAt: new Date(Date.now() + 180000).toISOString() };
  const progression = { age: { code: 'EMPIRE', name: 'Đế Chế', index: 4, total: 5, maxBuildingLevel: 20 },
    glory: 45000, ages: catalog.ages, nextAge: null, buildings: catalog.buildings.map(b => ({ ...b, area: ['SAWMILL','QUARRY','FARM','GOLD_MINE'].includes(b.code) ? 'REGION' : 'CITY' })), units,
    queues: { construction: empty ? null : queue, research: null, training: null, marches: [] } };
  const profile = { name: 'Aurelia', mainHeroGender: 'FEMALE' as const, cityName: 'Thành Bình Minh', civilization, level: 25, exp: 12500, expRequired: 20000, glory: 45000,
    age: { code: 'EMPIRE', name: 'Đế Chế', index: 4, of: 5 }, rank: { position: 8, of: 320 }, guild: { name: 'Đại Bàng', role: 'LEADER' },
    coordinates: { x: coordinates.x, y: coordinates.y }, territory: 240, joinedAt: '2026-01-01T00:00:00Z',
    realm: { buildings: 14, buildingLevels: 128, defenses: 24, outposts: 2, temples: 3, items: 14 },
    forces: { home: 2400, away: 400, stationed: 200, total: 3000, cap: 10000, heroes: 6, heroesOut: 0, topHeroLevel: 75 },
    record: { camps: { won: 24, lost: 2 }, raids: { won: 8, lost: 1 }, defenses: { won: 3, lost: 0 } },
    population: { used: 340, cap: 1000, houses: 6, maxHouses: 12 },
    loyalty: { value: 92, production: 1, fullAt: 80, zeroAt: 10, decayPerDay: 1, donate: { gold: 500, points: 10, waitSeconds: 0 } },
    title: { index: 3, name: 'Đại Tướng', from: 10000, carnage: 24000, next: { name: 'Thống Soái', at: 50000 } } };
  const goods = [{ code: 'LINEN', name: 'Vải lanh', price: 40, weight: 1 }, { code: 'AGATE', name: 'Mã não', price: 120, weight: 2 }];
  const offer = { offerKey: 'sample-offer', name: 'Cassia', gender: 'FEMALE', rarity: 'PURPLE', rarityName: 'Tím', pointsPerLevel: 4, gold: 500, attributes: { pray: 30, missionize: 20, defame: 15, pious: 40 } };
  const trade = { level: empty ? 0 : 4, slots: 4, home: profile.coordinates, goods, places: [{ code: 'village', name: 'Thị trấn ven sông', kind: 'VILLAGE', x: coordinates.x, y: coordinates.y, goods: ['LINEN', 'AGATE'] }],
    offers: [offer], nextOffersInSeconds: 300, merchants: empty ? [] : [
      { id: 'merchant-1', name: 'Lucius', gender: 'MALE', rarity: 'PURPLE', rarityName: 'Tím', level: 20, exp: 400, expToNext: 1000, gold: 3500,
        capacity: 800, load: 100, cargo: [{ good: 'LINEN', name: 'Vải lanh', quantity: 100, price: 40, saleEach: 60 }], location: 'village', locationName: 'Thị trấn ven sông', canSell: true,
        travelling: null, x: coordinates.x, y: coordinates.y, destinations: [{ code: 'city', name: 'Thành Bình Minh', kind: 'CITY', distance: 12, seconds: 360 }] },
    ] };
  const religion = { level: empty ? 0 : 4, slots: 4, territory: 240, bonus: .08, nextTier: [500, .12], templeLimit: 5, templeCount: 1, templeGold: 1000,
    worshipSeconds: 3600, worship: { DAILY: { name: 'Lễ cầu phúc', gold: 200, spirit_per_hour: 50 }, GRAND: { name: 'Đại lễ', gold: 1000, spirit_per_hour: 300 } },
    nextOffersInSeconds: 300, offers: [offer], missionaries: empty ? [] : [{ id: 'missionary-1', name: 'Selene', gender: 'FEMALE', rarity: 'PURPLE', rarityName: 'Tím', level: 18, exp: 400, expToNext: 1000,
      unspent: 0, attributes: { pray: 60, missionize: 45, defame: 20, pious: 80 }, templeId: 'temple-1', busySeconds: 0 }],
    temples: empty ? [] : [{ id: 'temple-1', x: coordinates.x, y: coordinates.y, isHome: true, spirit: 2400, influence: 40, radius: 12, worshipType: null, worshipSeconds: 0, defamedBy: null, defamedAt: null }],
    world: empty ? [] : [{ id: 'temple-1', x: coordinates.x, y: coordinates.y, isHome: true, spirit: 2400, radius: 5, mine: true, owner: 'Aurelia', civilization: civ, defameBlock: null, destroyBlock: null }, { id: 'temple-neighbor', x: coordinates.x + 48, y: coordinates.y + 24, isHome: false, spirit: 2800, radius: 5, mine: false, owner: 'Cassius', civilization: 'PERSIA', defameBlock: 'Dữ liệu xem trước', destroyBlock: 'Dữ liệu xem trước' }], taxable: [], taxGold: 500 };
  const guild = { guild: empty ? null : { id: 'guild-1', name: 'Đại Bàng', level: 3, maxLevel: 10, treasury: 45000, capacity: 30, upgradeCost: 10000, glory: 200000,
    myRole: 'LEADER', members: [{ playerId: 'sample-player', username: 'Aurelia', level: 25, glory: 45000, role: 'LEADER', contribution: 12000 },
      { playerId: 'm2', username: 'Cassius', level: 22, glory: 31000, role: 'MEMBER', contribution: 9400 }, { playerId: 'm3', username: 'Livia', level: 20, glory: 18000, role: 'MEMBER', contribution: 6100 },
      { playerId: 'm4', username: 'Octavian', level: 18, glory: 9000, role: 'MEMBER', contribution: 2300 }],
    zones: [{ code: 'zone-1', name: 'Thung lũng phía Bắc' }], cities: [{ code: 'c1', name: 'Alexandria', size: 'FAMOUS' }], wars: [{ id: 'w1', kind: 'ZONE', zoneCode: 'z2', name: 'Đồi Tây', startsInSeconds: 5400 }, { id: 'w2', kind: 'SIEGE', zoneCode: 'c2', name: 'Carthago', startsInSeconds: 86400 }], events: [{ id: 'event-1', text: 'Bang hội đã được nâng cấp.', createdAt: now }, { id: 'event-2', text: 'Cassius gia nhập bang.', createdAt: now }] },
    rules: { createGold: 1000, minMembers: 3, minGlory: 5000, declareGold: 10000 }, guilds: [{ id: 'g1', name: 'Bất Tử', level: 5, members: 28, capacity: 30 }, { id: 'g2', name: 'Thiên Long', level: 3, members: 30, capacity: 30 }, { id: 'g3', name: 'Sông Nile', level: 2, members: 9, capacity: 20 }] };
  const marches = { me: profile.coordinates, launchPoints: [], params: { seconds_per_tile: 30, min_seconds: 10, food_per_unit_tile: .1, max_food: 100000 },
    plunder: { protected_share: .2, carry_per_unit: 10, repeat_cooldown_seconds: 600 },
    heroRules: { base_capacity: 100, capacity_per_command: 50, max_per_march: 3, food_discount_per_intelligence: .001, max_food_discount: .5, march_speed_cap: .6, food_passive_cap: .3 }, marches: [], defenses: [], incoming: [] };
  const npcs = { lairs: { cooldownSeconds: 0, usedToday: 0, dailyLimit: 10 }, enemies: empty ? [] : catalog.npcs };
  const zones = empty ? [] : catalog.zones.map((zone, index) => ({ ...zone,
    garrison: { INFANTRY: 600 }, owner: index % 5 === 4 ? null : { civilization: CIVS[index % 4], guildId: `sample-guild-${index % 4}`, guildName: ['Đại Bàng', 'Sông Nile', 'Bất Tử', 'Thiên Long'][index % 4] },
    war: index === 1 ? { id: 'sample-zone-war', attackerGuild: 'Đại Bàng', attackerCiv: 'ROME', startsInSeconds: 3600, mySide: 'ATTACK' } : null,
    declareBlock: index === 2 ? null : 'Bản xem trước không thay đổi dữ liệu game.', outpostBlock: 'Bản xem trước không thay đổi dữ liệu game.',
  }));
  const siegeCities = empty ? [] : catalog.sieges.map((city, index) => ({ ...city,
    holder: { civilization: city.civilization, guildId: index === 1 ? 'sample-guild' : null, guildName: index === 1 ? 'Đại Bàng' : null, since: null },
    towers: { count: city.size === 'CAPITAL' ? 8 : 4, hp: 10000, attack: 100 },
    war: null, last: null, declareBlock: 'Bản xem trước không thay đổi dữ liệu game.',
  }));
  // The Region around the city: a plot of each kind, one mine built, a few mobs.
  const plots: Array<[string, string, string, number, number]> = [['wood-1', 'WOOD', 'SAWMILL', 3, 4], ['stone-1', 'STONE', 'QUARRY', 18, 3], ['food-1', 'FOOD', 'FARM', 3, 14], ['gold-1', 'GOLD', 'GOLD_MINE', 18, 17]];
  const home = profile.coordinates ?? { x: 200, y: 100 };
  const onWorld = (x: number, y: number) => ({ x, y });
  const localDistance = (x: number, y: number) => Math.max(1, Math.hypot(Math.max(8-x,0,x-15),Math.max(8-y,0,y-15)));
  const region = { coordinateSpace: 'REGION', params: { ...marches.params, min_seconds: 15, seconds_per_tile: 3 }, heroRules: marches.heroRules, width: 24, height: 24, city: { x: 8, y: 8, width: 8, height: 8 }, home, owner: { cityId: 'sample-city', playerId: 'sample-player' }, permissions: { visibility: 'PRIVATE', canView: true, canInteract: true },
    mines: { townHallLevel: 4, perType: 2, max: 5, nextAt: 6, nextLabel: null, counts: empty ? {} : { SAWMILL: 1 } },
    deposits: plots.map(([id, resource, buildingCode, x, y]) => ({ id, resource, buildingCode, x, y, world: onWorld(x, y), worldSpotId: `sample-spot-${id}`,
      building: !empty && id === 'wood-1' ? { id: 'sample-SAWMILL', buildingCode, level: 3, construction: null } : null })),
    mobs: empty ? [] : [[1, 'Heo Rừng Nhỏ', 11, 5], [5, 'Sói Hoang', 1, 11], [12, 'Voi Hoang', 1, 1]].map(([level, name, x, y]) => ({
      id: `sample-mob-${level}`, code: `REGION_MOB_LV${level}`, name, level, description: 'Quái quanh thành', composition: { [level === 12 ? 'WILD_ELEPHANT' : level === 5 ? 'WILD_WOLF' : 'SMALL_BOAR']: Number(level) * 5 },
      rewards: { WOOD: 100, FOOD: 120, EXP: 40 }, drops: [], region: null, createdAt: now, glory: Number(level) * 3, kind: 'REGION', age: 'SAVAGE', recommended: { units: ['INFANTRY'], quantity: 20 },
      worldSpotId: `sample-mob-spot-${level}`, cooldownRemainingSeconds: level === 5 ? 300 : 0, x, y, world: onWorld(Number(x), Number(y)), distance: localDistance(Number(x), Number(y)), secondsOneWay: Math.ceil(Math.max(15, localDistance(Number(x), Number(y)) * 3)), marchArrivesAt: null })) };
  const reads: Array<[object, Record<string, (...args: unknown[]) => unknown>]> = [
    [authApi, {}], [civilizationApi, { list: () => ({ civilizations: CIVS.map((code, i) => ({ id: code, code, name: NAMES[i], isActive: true })) }) }],
    [playerApi, { getOverview: () => profile, getProfile: () => ({ id: 'sample-player', username: profile.name, civilization, city: { id: 'sample-city', name: profile.cityName } }) }],
    [progressionApi, { getState: () => progression, getResearch: () => ({ technologies: empty ? [] : catalog.technologies, queue: null }) }],
    [armyApi, { getAll: () => ({ units: empty ? [] : units.map(unit => ({ unitCode: unit.code, name: unit.name, class: unit.line, quantity: 120, stats: unit.stats, updatedAt: now })), totalSize: empty ? 0 : 2400, marching: 0, maxSize: 10000 }), getTrainingQueue: () => ({ queue: null }) }],
    [heroApi, { overview: () => heroes }], [itemApi, { list: () => ({ items: empty ? [] : catalog.items }) }], [questApi, { getAll: () => ({ quests: empty ? [] : catalog.quests }) }],
    [worldApi, { listNpcs: (min: any, max: any, bounds: any) => ({...npcs,total:catalog.worldNpcTotal,enemies:npcs.enemies.filter(n=>(min===undefined||n.level>=min)&&(max===undefined||n.level<=max)&&(!bounds || (n.x>=bounds.x0&&n.x<=bounds.x1&&n.y>=bounds.y0&&n.y<=bounds.y1))).slice(0,300)}) }], [regionApi, { overview: () => region }], [tradeApi, { overview: () => trade }], [religionApi, { overview: () => religion }],
    [guildApi, { overview: () => guild, zones: () => ({ zones, outposts: [], outpostCost: 1000, declareGold: 10000, prepSeconds: 7200 }), sieges: () => ({ cities: siegeCities, rules: { declareGold: 10000, prepSeconds: 3600, winGlory: 1000, capitalRequiresHeld: 2 } }) }],
    [marchApi, { overview: () => marches, targets: () => ({ targets: [] }), cities: () => ({ cities: [] }) }],
    [resourceApi, { getAll: () => ({ resources: ['WOOD', 'STONE', 'FOOD', 'GOLD'].map(resourceCode => ({ resourceCode, amount: 45000, productionPerHour: 1200, storageCapacity: 100000, productionRemainder: 0, updatedAt: now })), lastUpdateAt: now }) }],
    [cityApi, { getOverview: () => ({ city: { id: 'sample-city', name: profile.cityName }, buildingCount: 14, armySize: 2400 }) }],
    [buildingApi, { getOne: (id) => ({ building: { id, buildingCode: String(id).replace('sample-', ''), name: 'Công trình', level: 4, status: 'COMPLETED' }, upgradeInfo: { canUpgrade: true, queueBusy: false, nextLevel: 5, cost: { WOOD: 500, STONE: 300, FOOD: 200, GOLD: 100 }, duration: 120, prerequisites: { met: true, requirements: [] } } }), getConstructionQueue: () => ({ queue: null }) }],
  ];
  for (const [api, methods] of reads) for (const key of Object.keys(api)) {
    (api as Record<string, unknown>)[key] = async (...args: unknown[]) => {
      const read = methods[key];
      if (!read) throw new ApiRequestError('PREVIEW_ONLY', t('Bản xem trước không thay đổi dữ liệu game.'), 400);
      if (state === 'error') throw new ApiRequestError('REVIEW_ERROR', t('Không thể tải dữ liệu mẫu. Chọn trạng thái Sẵn sàng để thử lại.'), 503);
      return structuredClone(read(...args));
    };
  }
}
