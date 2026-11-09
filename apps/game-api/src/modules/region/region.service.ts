import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { BuildingService } from '../building/building.service';
import { MarchService } from '../army/march.service';
import { BUILDING_NAMES, builtLevel, nextRegionMineLevel, regionDistance, regionMarchSeconds, regionMineLimit, regionTravelConfig } from '../progression/progression.rules';

/**
 * The Region: the land around a city, as on the wiki's Region view. Mines stand on its plots and
 * each city has its own mobs here, levels 1 to 30, to train its army on.
 */
@Injectable()
export class RegionService {
  constructor(
    private prisma: PrismaService,
    private buildingService: BuildingService,
    private marchService: MarchService,
  ) {}

  async overview(playerId: string) {
    const found = await this.prisma.city.findUnique({ where: { playerId }, select: { id: true } });
    if (!found) throw new NotFoundException('City not found');
    // Lazy queues: finished mines and marches land before the Region is drawn.
    await this.buildingService.settleConstruction(found.id);
    await this.marchService.settle(found.id);

    const city = await this.prisma.city.findUnique({
      where: { id: found.id },
      include: { buildings: true, constructionQueues: { where: { status: 'IN_PROGRESS' } }, player: true },
    });
    const config = await this.buildingService.loadGameConfig();
    const region = config.region;
    const townHall = builtLevel({ age: city.player.age, buildings: city.buildings, research: [] }, 'TOWN_HALL');

    // World coordinates identify the entrance only; spots are local to this city.
    const home = await this.marchService.ensureCoordinates(city.id);
    const tiles = await this.marchService.regionTiles(city.id, home, config);

    const mines = city.buildings.filter((building) => building.area === 'REGION');
    const deposits = region.deposits.map((deposit: any) => {
      const mine = mines.find((building) => building.gridX === deposit.x && building.gridY === deposit.y);
      const queue = mine && city.constructionQueues.find((q) => q.buildingId === mine.id);
      return {
        id: deposit.id,
        resource: deposit.resource,
        buildingCode: deposit.building,
        x: tiles.get(deposit.id)!.x,
        y: tiles.get(deposit.id)!.y,
        world: { x: tiles.get(deposit.id)!.x, y: tiles.get(deposit.id)!.y },
        worldSpotId: tiles.get(deposit.id)!.id,
        building: mine
          ? {
              id: mine.id,
              buildingCode: mine.buildingCode,
              level: mine.level,
              construction: queue ? { targetLevel: queue.targetLevel, startedAt: queue.startedAt, completesAt: queue.completesAt } : null,
            }
          : null,
      };
    });
    const counts = Object.fromEntries(
      [...new Set<string>(region.deposits.map((deposit: any) => deposit.building))].map((code) => [code, mines.filter((m) => m.buildingCode === code).length]),
    );

    const rows = await this.prisma.nPCEnemy.findMany({ where: { code: { in: region.mobs.map((mob: any) => mob.code) }, isActive: true } });
    const ids = rows.map((row) => row.id);
    const [wins, marching] = await Promise.all([
      this.prisma.battle.groupBy({ by: ['npcEnemyId'], where: { cityId: city.id, result: 'VICTORY', npcEnemyId: { in: ids } }, _max: { completedAt: true } }),
      this.prisma.march.findMany({ where: { cityId: city.id, status: 'MARCHING', npcEnemyId: { in: ids } }, select: { npcEnemyId: true, arrivesAt: true } }),
    ]);
    const lastWin = new Map(wins.map((win) => [win.npcEnemyId, win._max.completedAt]));
    const respawn = config.npc_enemies.victory_cooldown_seconds ?? 0;
    const itemNames = new Map<string, string>((config.items?.definitions ?? []).map((item: any) => [item.code, item.name]));

    const mobs = region.mobs.flatMap((mob: any) => {
      const row = rows.find((candidate) => candidate.code === mob.code);
      if (!row) return [];
      const won = lastWin.get(row.id);
      const spot = tiles.get(mob.code)!;
      const distance = regionDistance(config, spot.x, spot.y);
      const march = marching.find((m) => m.npcEnemyId === row.id);
      return [{
        id: row.id,
        code: row.code,
        name: row.name,
        level: row.level,
        age: mob.age,
        kind: 'REGION',
        glory: mob.glory,
        drops: (mob.drops ?? []).map((drop: any) => ({ name: itemNames.get(drop.item) ?? drop.item, chance: drop.chance })),
        region: null,
        x: spot.x,
        y: spot.y,
        world: { x: spot.x, y: spot.y },
        worldSpotId: spot.id,
        distance,
        secondsOneWay: regionMarchSeconds(config, distance),
        recommended: mob.recommended,
        composition: row.composition,
        rewards: row.rewards,
        cooldownRemainingSeconds: won ? Math.max(0, Math.ceil(won.getTime() / 1000 + respawn - Date.now() / 1000)) : 0,
        marchArrivesAt: march?.arrivesAt ?? null,
        createdAt: row.createdAt,
      }];
    });

    const next = nextRegionMineLevel(config, townHall);
    return {
      width: region.width,
      height: region.height,
      city: region.city,
      home,
      coordinateSpace: 'REGION',
      owner: { cityId: city.id, playerId },
      permissions: { visibility: 'PRIVATE', canView: true, canInteract: true },
      params: regionTravelConfig(config).world.march,
      heroRules: {
        march_speed_cap: config.heroes.passive_caps?.march_speed ?? 1,
        food_discount_per_intelligence: config.heroes.food_discount_per_intelligence,
        max_food_discount: config.heroes.max_food_discount,
        food_passive_cap: config.heroes.passive_caps?.food ?? 1,
        passive_caps: config.heroes.passive_caps,
      },
      mines: {
        townHallLevel: townHall,
        perType: regionMineLimit(config, townHall),
        max: Math.max(...region.mines_per_type.map(([, count]: [number, number]) => count)),
        nextAt: next,
        nextLabel: next ? `${BUILDING_NAMES.TOWN_HALL} cấp ${next}` : null,
        counts,
      },
      deposits,
      mobs,
    };
  }
}
