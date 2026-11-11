import { describe, it, expect, vi } from 'vitest';
import { MarchService } from '../army/march.service';
import { MarchController } from '../army/march.controller';
import { WorldService } from '../world/world.service';
import { isLand, PLOTS } from '../army/zones';
import { marchFood, marchSeconds, tileDistance, regionLaunchPoint, regionTravelConfig } from '../progression/progression.rules';

const homeTile = Object.values(PLOTS.provinces).flatMap(p => p.plots).find(([x,y]) => isLand(x,y))!;
const home = { x: homeTile[0], y: homeTile[1] };
const config = {
  region: { march: { seconds_per_tile: 3, min_seconds: 15 }, city: { x: 10, y: 10, width: 1, height: 1 }, deposits: [{ id: 'wood', x: 12, y: 12 }], mobs: [{ code: 'mob', kind: 'REGION', x: 14, y: 13 }] },
  npc_enemies: { definitions: [] }, trade: { places: [] },
  world: { march: { min_seconds: 2, seconds_per_tile: 10, food_per_unit_tile: 0.1, max_food: 9999 } },
  heroes: { food_discount_per_intelligence: 0, max_food_discount: 0, passive_caps: {} },
};
function fixture() {
  const rows: any[] = [];
  const cities = [{ worldX: home.x, worldY: home.y }];
  const tx: any = {
    $executeRaw: vi.fn(),
    regionSpot: { findMany: vi.fn(async (arg) => arg?.where ? rows.filter(r => r.cityId === arg.where.cityId) : [...rows]), create: vi.fn(async ({ data }) => { const row = { id: `spot-${rows.length}`, ...data }; rows.push(row); return row; }) },
    city: { findMany: vi.fn(async () => cities) }, temple: { findMany: vi.fn(async () => []) }, outpost: { findMany: vi.fn(async () => []) },
  };
  const db: any = { regionSpot: { findMany: vi.fn(async ({ where }) => rows.filter(r => r.cityId === where.cityId)) }, $transaction: vi.fn(async (fn) => fn(tx)) };
  const service = new MarchService(db, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any);
  return { service, db, tx, rows, cities };
}
describe('persistent private Region positions', () => {
  it('reads assigned World coordinates without serializing all viewers on an allocation lock', async () => {
    const db:any={city:{findUnique:vi.fn(async()=>({worldX:1600,worldY:700}))},$transaction:vi.fn()};
    const service=new MarchService(db,{} as any,{} as any,{} as any,{} as any,{} as any,{} as any);
    expect(await service.ensureCoordinates('owner')).toEqual({x:1600,y:700});
    expect(db.$transaction).not.toHaveBeenCalled();
  });
  it('keeps IDs and owner-local coordinates after configuration changes', async () => {
    const { service, rows, cities, tx } = fixture();
    const first = await service.regionTiles('owner', home, config);
    expect(rows).toHaveLength(2);
    expect(first.get('wood')).toMatchObject({ x: 12, y: 12 });
    expect(first.get('mob')).toMatchObject({ x: 14, y: 13 });
    cities.push({ worldX: home.x+1, worldY: home.y+1 });
    const second = await service.regionTiles('owner', home, { ...config, region: { ...config.region, world_scale: 20 } });
    expect([...second]).toEqual([...first]);
    expect(tx.regionSpot.create).toHaveBeenCalledTimes(2);
  });
  it('isolates owners while allowing identical local tiles in different cities', async () => {
    const { service } = fixture();
    const a = await service.regionTiles('a', home, config);
    const b = await service.regionTiles('b', home, config);
    expect(a.get('wood')).toMatchObject({ cityId: 'a', x: 12, y: 12 });
    expect(b.get('wood')).toMatchObject({ cityId: 'b', x: 12, y: 12 });
    expect(a.get('wood')!.id).not.toBe(b.get('wood')!.id);
  });
  it('reads initialized Regions without transactions, locks, global scans or foreign spots', async () => {
    const { service, db, tx } = fixture();
    const first = await service.regionTiles('owner', home, config);
    await service.regionTiles('other', home, config);
    vi.clearAllMocks();
    expect([...(await service.regionTiles('owner', home, config))]).toEqual([...first]);
    expect(db.regionSpot.findMany).toHaveBeenCalledExactlyOnceWith({ where: { cityId: 'owner' } });
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(tx.$executeRaw).not.toHaveBeenCalled();
    expect(tx.regionSpot.findMany).not.toHaveBeenCalled();
    expect(tx.city.findMany).not.toHaveBeenCalled();
    expect(tx.temple.findMany).not.toHaveBeenCalled();
    expect(tx.outpost.findMany).not.toHaveBeenCalled();
  });
  it('allocates newly configured keys despite equal stored row count, preserving old reservations', async () => {
    const { service, db, tx } = fixture();
    const first = await service.regionTiles('owner', home, config);
    const changed = { ...config, region: { ...config.region, deposits: [{ id: 'new-wood', x: 13, y: 12 }] } };
    vi.clearAllMocks();
    const next = await service.regionTiles('owner', home, changed);
    expect(db.$transaction).toHaveBeenCalledOnce();
    expect(tx.$executeRaw).toHaveBeenCalledOnce();
    expect(tx.regionSpot.create).toHaveBeenCalledOnce();
    expect(next.get('mob')).toEqual(first.get('mob'));
    expect(next.get('wood')).toEqual(first.get('wood'));
    expect(next.get('new-wood')?.cityId).toBe('owner');
  });
  it('rechecks completeness after acquiring the lock before scanning the world', async () => {
    const { service, db, tx } = fixture();
    const first = await service.regionTiles('owner', home, config);
    vi.clearAllMocks();
    // Simulate a read before another request commits, then a complete locked reread.
    db.regionSpot.findMany.mockResolvedValueOnce([]);
    expect([...(await service.regionTiles('owner', home, config))]).toEqual([...first]);
    expect(tx.$executeRaw).toHaveBeenCalledOnce();
    expect(tx.regionSpot.findMany).toHaveBeenCalledExactlyOnceWith({ where: { cityId: 'owner' } });
    expect(tx.city.findMany).not.toHaveBeenCalled();
    expect(tx.regionSpot.create).not.toHaveBeenCalled();
  });
  it('does not consult shared land or occupied World points for local allocation', async () => {
    const { service, tx } = fixture();
    const spots = await service.regionTiles('owner', { x: 0, y: 0 }, config);
    expect(spots.get('wood')).toMatchObject({ x: 12, y: 12 });
    expect(tx.city.findMany).not.toHaveBeenCalled();
    expect(tx.temple.findMany).not.toHaveBeenCalled();
    expect(tx.outpost.findMany).not.toHaveBeenCalled();
  });
  it('rejects another owner spot or wrong mob key and launches from the local city gate', async () => {
    const { service, db } = fixture();
    const own = (await service.regionTiles('owner', home, config)).get('mob')!;
    Object.assign(db, { city: { findUnique: async () => ({ id: 'owner', player: {} }) }, nPCEnemy: { findUnique: async () => ({ id: 'template', code: 'mob', name: 'Mob', isActive: true }) }, march: { findMany: async () => [] } });
    Object.assign(service as any, { armyService: { settleTraining: vi.fn() }, battleService: { cooldownRemaining: async () => 0 } });
    vi.spyOn(service, 'settle').mockResolvedValue(undefined);
    vi.spyOn(service as any, 'loadConfig').mockResolvedValue(config);
    vi.spyOn(service as any, 'checkHeroes').mockResolvedValue([]);
    vi.spyOn(service, 'ensureCoordinates').mockResolvedValue(home);
    const depart = vi.spyOn(service as any, 'depart').mockResolvedValue({});
    await expect(service.send('player', 'template', { UNIT: 10 }, [], 'foreign-spot')).rejects.toThrow('Region spot not found');
    const deposit = (await service.regionTiles('owner', home, config)).get('wood')!;
    await expect(service.send('player', 'template', { UNIT: 10 }, [], deposit.id)).rejects.toThrow('Region spot not found');
    expect(depart).not.toHaveBeenCalled();
    await service.send('player', 'template', { UNIT: 10 }, [], own.id);
    expect(depart.mock.calls[0].slice(0,3)).toEqual(['owner', regionLaunchPoint(config, own.x, own.y), own]);
    await service.send('player', 'template', { UNIT: 10 }, []);
    expect(depart.mock.calls[0][5]).toMatchObject({ coordinateSpace: 'REGION' });
    expect(depart.mock.calls[0][8]).toBe(true);
    expect(depart.mock.calls[1].slice(0,3)).toEqual(['owner', regionLaunchPoint(config, own.x, own.y), own]);
  });
  it('rejects mixed targets before dispatch', async () => {
    const controller = new MarchController({} as any);
    await expect(controller.send({ user: { playerId: 'me' } }, { npcEnemyId: 'template', targetCityId: 'other', units: {}, heroIds: [] })).rejects.toThrow('Select exactly one target');
  });
  it('hides Region templates from generic NPC detail', async () => {
    const world = new WorldService({ nPCEnemy: { findUnique: async () => ({ code: 'mob', isActive: true }) }, gameConfigVersion: { findFirst: async () => ({ config }) } } as any, {} as any, {} as any);
    await expect(world.getNPCEnemyById('template')).rejects.toThrow('NPC enemy not found');
  });
  it('keeps World travel unchanged and uses separate Region timing with identical food/capacity rules', async () => {
    const { service, db, tx } = fixture();
    const to = { x: home.x+2, y: home.y+1 };
    const distance = tileDistance(home.x,home.y,to.x,to.y);
    const resources = { deductResources: vi.fn() };
    Object.assign(service as any, { resourceService: resources });
    tx.armyUnit = { updateMany: async () => ({ count: 1 }) };
    tx.hero = { updateMany: async () => ({ count: 1 }) };
    tx.march = { create: vi.fn(async ({ data }) => ({ id: 'march', ...data })) };
    const hero = { id: 'hero', intelligence: 4, skills: [] };
    const travelConfig = { ...config, heroes: { ...config.heroes, food_discount_per_intelligence: 0.01, max_food_discount: 0.5 } };
    const result = await (service as any).depart('owner',home,to,[['UNIT',10]],[hero],{ kind: 'NPC', npcEnemyId: 'template' },'Mob',travelConfig);
    expect(resources.deductResources).toHaveBeenCalledWith('owner', { FOOD: marchFood(travelConfig,10,distance,0.04) }, tx);
    expect(result.foodSpent).toBe(marchFood(travelConfig,10,distance,0.04));
    expect(result.distance).toBe(distance);
    expect(result.secondsOneWay).toBe(marchSeconds(config,distance));
    const localConfig = regionTravelConfig(travelConfig);
    const local = await (service as any).depart('owner',home,to,[['UNIT',10]],[hero],{ kind: 'NPC', coordinateSpace: 'REGION', npcEnemyId: 'template' },'Mob',travelConfig,true);
    expect(local.coordinateSpace).toBe('REGION');
    expect(local.secondsOneWay).toBe(marchSeconds(localConfig,distance));
    expect(local.foodSpent).toBe(marchFood(localConfig,10,distance,0.04));
    expect(marchFood(config,10,distance)).toBe(Math.ceil(10 * Math.sqrt(5) * 2 * 0.1));
  });
});
