import { activeGameConfig } from '../../database/active-config';
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ResourceService } from '../resource/resource.service';
import {
  QueueFullException,
  PrerequisiteNotMetException,
  InvalidPositionException,
  BuildingOverlapException,
  BuildingLimitReachedException,
  BuildingMaxLevelException,
} from '../../common/exceptions/game.exceptions';
import { adjustLoyalty, population } from '../city/civic';
import { CreateBuildingDto } from './dto/create-building.dto';
import { CityState, allMet, buildingRequirements, gloryForBuilding, speedUp, techBonus, unmetLabels, nationBonus, BUILDING_NAMES, buildingLimit, inDefenseArea } from '../progression/progression.rules';

@Injectable()
export class BuildingService {
  constructor(
    private prisma: PrismaService,
    private resourceService: ResourceService,
  ) {}

  async move(playerId: string, buildingId: string, gridX: number, gridY: number) {
    const city = await this.prisma.city.findUnique({ where: { playerId } });
    if (!city) throw new NotFoundException('City not found');
    await this.settleConstruction(city.id);
    const config = await this.loadGameConfig();
    return this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${city.id}))`;
      const buildings = await tx.building.findMany({ where: { cityId: city.id } });
      const building = buildings.find(b => b.id === buildingId);
      if (!building) throw new NotFoundException('Building not found');
      if (building.area === 'REGION') throw new PrerequisiteNotMetException('Mỏ tài nguyên phải ở đúng vị trí trong ngoại thành');
      const queue = await tx.constructionQueue.findFirst({ where: { buildingId, status: 'IN_PROGRESS' } });
      if (queue || building.level < 1) throw new PrerequisiteNotMetException('Chờ công trình xây hoặc nâng cấp xong trước khi di chuyển');
      const footprint = config.buildings.footprints[building.buildingCode];
      const others = buildings.filter(b => b.id !== buildingId && b.area !== 'REGION');
      if (['WALL','WATCH_TOWER','GATE'].includes(building.buildingCode)) {
        if (!inDefenseArea(config, gridX, gridY)) throw new InvalidPositionException('Phòng thủ phải nằm trong khu vực thành');
        if (others.some(b => this.checkOverlap(gridX,gridY,footprint.width,footprint.height,b.gridX,b.gridY,config.buildings.footprints[b.buildingCode].width,config.buildings.footprints[b.buildingCode].height))) throw new BuildingOverlapException();
      } else this.validatePlacement(gridX, gridY, footprint, others, config);
      const moved = await tx.building.update({ where: { id: building.id }, data: { gridX, gridY } });
      return { building: { id: moved.id, buildingCode: moved.buildingCode, gridX: moved.gridX, gridY: moved.gridY, level: moved.level, area: moved.area } };
    });
  }

  async findAll(playerId: string) {
    const city = await this.prisma.city.findUnique({
      where: { playerId },
      include: {
        buildings: true,
        constructionQueues: { where: { status: 'IN_PROGRESS' } },
      },
    });

    if (!city) {
      throw new NotFoundException('City not found');
    }

    const gameConfig = await this.loadGameConfig();
    const queue = city.constructionQueues[0];

    return {
      buildings: city.buildings.map(building => {
        const buildingDef = this.getBuildingDefinition(building.buildingCode, gameConfig);
        return {
          id: building.id,
          buildingCode: building.buildingCode,
          name: buildingDef?.name || building.buildingCode,
          level: building.level,
          gridX: building.gridX,
          gridY: building.gridY,
          area: building.area,
          footprint: gameConfig.buildings.footprints[building.buildingCode],
          status: this.statusOf(building, queue),
          productionResource: buildingDef?.production_resource || null,
          productionPerHour: this.calculateBuildingProduction(building, gameConfig),
          createdAt: building.createdAt,
          updatedAt: building.updatedAt,
        };
      }),
    };
  }

  async findOne(buildingId: string, playerId: string) {
    const city = await this.prisma.city.findUnique({
      where: { playerId },
    });

    if (!city) {
      throw new NotFoundException('City not found');
    }

    const building = await this.prisma.building.findFirst({
      where: {
        id: buildingId,
        cityId: city.id,
      },
    });

    if (!building) {
      throw new NotFoundException('Building not found');
    }

    const gameConfig = await this.loadGameConfig();
    await this.settleConstruction(city.id);
    const { state, civilization } = await this.loadCityState(playerId);
    const current = await this.prisma.building.findUnique({ where: { id: building.id } });
    const queue = await this.prisma.constructionQueue.findFirst({ where: { cityId: city.id, status: 'IN_PROGRESS' } });
    const buildingDef = this.getBuildingDefinition(building.buildingCode, gameConfig);
    const status = this.statusOf(current, queue);

    const canUpgrade = status === 'ACTIVE' && current.level < (buildingDef?.max_level || gameConfig.buildings.max_level);
    const nextLevel = current.level + 1;
    const requirements = canUpgrade ? buildingRequirements(gameConfig, buildingDef, nextLevel, state) : [];

    return {
      building: {
        id: current.id,
        buildingCode: current.buildingCode,
        name: buildingDef?.name || current.buildingCode,
        level: current.level,
        gridX: current.gridX,
        gridY: current.gridY,
        footprint: gameConfig.buildings.footprints[current.buildingCode],
        status,
        productionResource: buildingDef?.production_resource || null,
        productionPerHour: this.calculateBuildingProduction(current, gameConfig),
        createdAt: current.createdAt,
        updatedAt: current.updatedAt,
      },
      upgradeInfo: canUpgrade ? {
        canUpgrade: allMet(requirements) && !queue,
        queueBusy: Boolean(queue),
        nextLevel,
        cost: this.calculateCost(current.buildingCode, nextLevel, gameConfig),
        duration: this.calculateDuration(current.buildingCode, nextLevel, civilization, gameConfig, state.research),
        prerequisites: { met: allMet(requirements), requirements },
      } : null,
    };
  }

  /** Resolve a private world deposit to canonical legacy storage coordinates. */
  private async resolveBuildPlacement(tx: any, cityId: string, dto: CreateBuildingDto, config: any) {
    if (!dto.regionSpotId) return { gridX: dto.gridX, gridY: dto.gridY };
    const spot = await tx.regionSpot.findFirst({ where: { id: dto.regionSpotId, cityId } });
    const deposit = spot && config.region?.deposits.find((p: any) => p.id === spot.key);
    const definition = this.getBuildingDefinition(dto.buildingCode, config);
    if (!spot || !deposit || deposit.building !== dto.buildingCode || definition?.area !== 'REGION' || dto.gridX !== spot.x || dto.gridY !== spot.y) {
      throw new NotFoundException('Region deposit not found or mismatched');
    }
    return { gridX: deposit.x, gridY: deposit.y };
  }

  async create(playerId: string, dto: CreateBuildingDto) {
    const city = await this.prisma.city.findUnique({
      where: { playerId },
      include: {
        buildings: true,
        player: {
          include: {
            civilization: true,
          },
        },
      },
    });

    if (!city) {
      throw new NotFoundException('City not found');
    }

    const gameConfig = await this.loadGameConfig();

    // Auto-complete any finished construction queue before checking capacity,
    // so the "1 queue per city" rule doesn't block new actions just because
    // nobody polled GET /buildings/construction-queue yet (lazy completion).
    await this.settleConstruction(city.id);
    const { state } = await this.loadCityState(playerId);

    return await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${city.id}))`;
      city.buildings = await tx.building.findMany({ where: { cityId: city.id } });
      const placement = await this.resolveBuildPlacement(tx, city.id, dto, gameConfig);
      // 1. Check construction queue
      const activeQueue = await tx.constructionQueue.findFirst({
        where: {
          cityId: city.id,
          status: 'IN_PROGRESS',
        },
      });

      if (activeQueue) {
        throw new QueueFullException('Đang có một công trình khác đang thi công');
      }

      // 2. Validate building definition
      const buildingDef = this.getBuildingDefinition(dto.buildingCode, gameConfig);
      if (!buildingDef) {
        throw new NotFoundException('Building type not found');
      }

      if (!buildingDef.buildable) {
        throw new PrerequisiteNotMetException('This building cannot be built');
      }

      // 3. Check prerequisites
      const requirements = buildingRequirements(gameConfig, buildingDef, 1, state);
      if (!allMet(requirements)) {
        throw new PrerequisiteNotMetException(`Chưa đủ điều kiện: ${unmetLabels(requirements)}`);
      }

      // 4. Validate placement: mines on a free plot of their kind in the Region, the rest on the city's ground.
      const area = buildingDef.area === 'REGION' ? 'REGION' : 'CITY';
      const footprint = gameConfig.buildings.footprints[dto.buildingCode];
      if (area === 'REGION') {
        this.validateRegionPlot(placement.gridX, placement.gridY, dto.buildingCode, city.buildings, gameConfig);
      } else {
        this.validatePlacement(placement.gridX, placement.gridY, footprint, city.buildings.filter((b) => b.area !== 'REGION'), gameConfig);
      }

      // 5. Check building limit
      const sameTypeCount = city.buildings.filter(b => b.buildingCode === dto.buildingCode).length;
      const maxSameType = buildingLimit(gameConfig, buildingDef, state);
      if (sameTypeCount >= maxSameType) {
        if (area === 'REGION' && maxSameType < buildingLimit(gameConfig, buildingDef)) {
          const next = gameConfig.region.mines_per_type.find(([, count]: [number, number]) => count > maxSameType);
          throw new BuildingLimitReachedException(`Cần ${BUILDING_NAMES.TOWN_HALL} cấp ${next[0]} để xây thêm ${BUILDING_NAMES[dto.buildingCode] ?? dto.buildingCode}`);
        }
        throw new BuildingLimitReachedException(`Chỉ được có ${maxSameType} ${BUILDING_NAMES[dto.buildingCode] ?? dto.buildingCode}`);
      }
      // Defences go up piece by piece at once, through their own route.
      if (buildingDef.instant) throw new PrerequisiteNotMetException('Công trình này được xây trực tiếp');

      // 6. Calculate cost and duration
      const cost = this.calculateCost(dto.buildingCode, 1, gameConfig);
      const duration = this.calculateDuration(dto.buildingCode, 1, city.player.civilization, gameConfig, state.research, nationBonus(gameConfig, city.player, 'ZHONGGUO'));

      // 7. Deduct resources
      await this.resourceService.deductResources(city.id, cost, tx);

      // 8. Create building record. Level 0 until finished, so a site that is
      // still rising doesn't produce, store or train anything.
      const building = await tx.building.create({
        data: {
          cityId: city.id,
          buildingCode: dto.buildingCode,
          level: 0,
          gridX: placement.gridX,
          gridY: placement.gridY,
          area,
        },
      });

      // 9. Create construction queue
      const now = new Date();
      const completesAt = new Date(now.getTime() + duration * 1000);

      const queue = await tx.constructionQueue.create({
        data: {
          cityId: city.id,
          buildingId: building.id,
          buildingCode: dto.buildingCode,
          targetLevel: 1,
          gridX: placement.gridX,
          gridY: placement.gridY,
          status: 'IN_PROGRESS',
          startedAt: now,
          completesAt,
        },
      });

      // 10. Get updated resources
      const resources = await tx.playerResource.findMany({
        where: { cityId: city.id },
      });

      const resourcesRemaining = {};
      resources.forEach(r => {
        resourcesRemaining[r.resourceCode] = Number(r.amount);
      });

      return {
        building: {
          id: building.id,
          buildingCode: building.buildingCode,
          name: buildingDef.name,
          level: 0,
          gridX: building.gridX,
          gridY: building.gridY,
          area,
          status: 'UNDER_CONSTRUCTION',
          createdAt: building.createdAt,
        },
        constructionQueue: {
          id: queue.id,
          buildingId: building.id,
          buildingCode: queue.buildingCode,
          targetLevel: queue.targetLevel,
          status: queue.status,
          startedAt: queue.startedAt,
          completesAt: queue.completesAt,
          remainingSeconds: duration,
        },
        resourcesSpent: cost,
        resourcesRemaining,
      };
    });
  }

  async upgrade(buildingId: string, playerId: string) {
    const city = await this.prisma.city.findUnique({
      where: { playerId },
      include: {
        buildings: true,
        player: {
          include: {
            civilization: true,
          },
        },
      },
    });

    if (!city) {
      throw new NotFoundException('City not found');
    }

    const building = city.buildings.find(b => b.id === buildingId);
    if (!building) {
      throw new NotFoundException('Building not found');
    }

    const gameConfig = await this.loadGameConfig();

    // Auto-complete any finished construction queue before checking capacity.
    await this.settleConstruction(city.id);
    const { state } = await this.loadCityState(playerId);
    const settled = state.buildings.find(b => (b as any).id === buildingId) ?? building;

    return await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${city.id}))`;
      // 1. Check construction queue
      const activeQueue = await tx.constructionQueue.findFirst({
        where: {
          cityId: city.id,
          status: 'IN_PROGRESS',
        },
      });

      if (activeQueue) {
        throw new QueueFullException('Đang có một công trình khác đang thi công');
      }

      // 2. Check max level
      const buildingDef = this.getBuildingDefinition(building.buildingCode, gameConfig);
      const maxLevel = buildingDef?.max_level || gameConfig.buildings.max_level;
      
      if (settled.level >= maxLevel) {
        throw new BuildingMaxLevelException();
      }

      const targetLevel = settled.level + 1;

      // 3. Check prerequisites
      const requirements = buildingRequirements(gameConfig, buildingDef, targetLevel, state);
      if (!allMet(requirements)) {
        throw new PrerequisiteNotMetException(`Chưa đủ điều kiện: ${unmetLabels(requirements)}`);
      }

      // 4. Calculate cost and duration
      const cost = this.calculateCost(building.buildingCode, targetLevel, gameConfig);
      const duration = this.calculateDuration(building.buildingCode, targetLevel, city.player.civilization, gameConfig, state.research, nationBonus(gameConfig, city.player, 'ZHONGGUO'));

      // 5. Deduct resources
      await this.resourceService.deductResources(city.id, cost, tx);

      // 6. Create construction queue
      const now = new Date();
      const completesAt = new Date(now.getTime() + duration * 1000);

      const queue = await tx.constructionQueue.create({
        data: {
          cityId: city.id,
          buildingId: building.id,
          buildingCode: building.buildingCode,
          targetLevel,
          gridX: building.gridX,
          gridY: building.gridY,
          status: 'IN_PROGRESS',
          startedAt: now,
          completesAt,
        },
      });

      // 7. Get updated resources
      const resources = await tx.playerResource.findMany({
        where: { cityId: city.id },
      });

      const resourcesRemaining = {};
      resources.forEach(r => {
        resourcesRemaining[r.resourceCode] = Number(r.amount);
      });

      return {
        building: {
          id: building.id,
          buildingCode: building.buildingCode,
          level: settled.level,
          status: 'UPGRADING',
        },
        constructionQueue: {
          id: queue.id,
          buildingId: building.id,
          buildingCode: queue.buildingCode,
          targetLevel: queue.targetLevel,
          status: queue.status,
          startedAt: queue.startedAt,
          completesAt: queue.completesAt,
          remainingSeconds: duration,
        },
        resourcesSpent: cost,
        resourcesRemaining,
      };
    });
  }

  async getConstructionQueue(playerId: string) {
    const city = await this.prisma.city.findUnique({
      where: { playerId },
    });

    if (!city) {
      throw new NotFoundException('City not found');
    }

    const queue = await this.prisma.constructionQueue.findFirst({
      where: {
        cityId: city.id,
        status: 'IN_PROGRESS',
      },
      include: {
        building: true,
      },
    });

    if (!queue) {
      return { queue: null };
    }

    const now = new Date();
    const remainingSeconds = Math.max(0, Math.floor((queue.completesAt.getTime() - now.getTime()) / 1000));

    // Check if completed
    if (remainingSeconds === 0) {
      await this.completeConstruction(queue.id);
      return { queue: null };
    }

    const gameConfig = await this.loadGameConfig();
    const buildingDef = this.getBuildingDefinition(queue.buildingCode, gameConfig);

    return {
      queue: {
        id: queue.id,
        buildingId: queue.buildingId,
        buildingCode: queue.buildingCode,
        buildingName: buildingDef?.name || queue.buildingCode,
        currentLevel: queue.building?.level || 0,
        targetLevel: queue.targetLevel,
        gridX: queue.gridX,
        gridY: queue.gridY,
        status: queue.status,
        startedAt: queue.startedAt,
        completesAt: queue.completesAt,
        remainingSeconds,
      },
    };
  }

  /**
   * Checks whether the city's active construction queue (if any) has already
   * reached `completesAt` and, if so, finalizes it immediately. This mirrors
   * the lazy-completion check in getConstructionQueue(), but is invoked
   * proactively from create()/upgrade() so starting a new queue right after
   * a previous one finished doesn't incorrectly throw QUEUE_FULL.
   */
  async settleConstruction(cityId: string) {
    const activeQueue = await this.prisma.constructionQueue.findFirst({
      where: { cityId, status: 'IN_PROGRESS' },
    });

    if (activeQueue && activeQueue.completesAt <= new Date()) {
      await this.completeConstruction(activeQueue.id);
    }
  }

  async completeConstruction(queueId: string) {
    return await this.prisma.$transaction(async (tx) => {
      const queue = await tx.constructionQueue.findUnique({
        where: { id: queueId },
        include: { building: true },
      });

      if (!queue) {
        throw new NotFoundException('Construction queue not found');
      }

      // Already finalized by a concurrent request (e.g. frontend polling
      // GET /buildings/construction-queue at the same moment create()/
      // upgrade() calls autoCompleteFinishedQueue()). Treat as a no-op
      // instead of erroring, since the building was already updated by
      // that other call.
      if (queue.status !== 'IN_PROGRESS') {
        return { success: true, alreadyCompleted: true };
      }

      // Check if actually completed
      const now = new Date();
      if (queue.completesAt > now) {
        throw new Error('Construction not yet completed');
      }

      // Update building level, for new sites and upgrades alike
      if (queue.buildingId) {
        await tx.building.update({
          where: { id: queue.buildingId },
          data: { level: queue.targetLevel },
        });
      }

      const config = await this.loadGameConfig();
      const city = await tx.city.findUnique({ where: { id: queue.cityId } });
      // The wiki: new buildings please the people.
      await adjustLoyalty(tx, config, city.id, config.loyalty.building_gain);
      await tx.player.update({
        where: { id: city.playerId },
        data: { glory: { increment: gloryForBuilding(config, queue.buildingCode, queue.targetLevel) } },
      });

      // Update queue status
      await tx.constructionQueue.update({
        where: { id: queueId },
        data: { status: 'COMPLETED' },
      });

      return { success: true };
    });
  }

  /** A piece of wall, tower or gate: paid for and standing at once, with no queue, for laying out a whole line. */
  async buildDefense(playerId: string, buildingCode: string, gridX: number, gridY: number) {
    const city = await this.prisma.city.findUnique({ where: { playerId }, include: { buildings: true, research: true, player: { include: { civilization: true } } } });
    if (!city) throw new NotFoundException('City not found');
    const gameConfig = await this.loadGameConfig();
    const definition = this.getBuildingDefinition(buildingCode, gameConfig);
    if (!definition?.instant) throw new NotFoundException('Building type not found');
    const state: CityState = { age: city.player.age, buildings: city.buildings, research: city.research };
    const requirements = buildingRequirements(gameConfig, definition, 1, state);
    if (!allMet(requirements)) throw new PrerequisiteNotMetException(`Chưa đủ điều kiện: ${unmetLabels(requirements)}`);
    if (!inDefenseArea(gameConfig, gridX, gridY)) throw new InvalidPositionException('Ngoài khu vực xây tường');
    const footprints = gameConfig.buildings.footprints;
    const taken = city.buildings.some((b) => {
      if (b.area === 'REGION') return false;
      const footprint = footprints[b.buildingCode];
      return gridX >= b.gridX && gridX < b.gridX + footprint.width && gridY >= b.gridY && gridY < b.gridY + footprint.height;
    });
    if (taken) throw new InvalidPositionException('Ô này đã có công trình');
    const count = city.buildings.filter((b) => b.buildingCode === buildingCode).length;
    const limit = buildingLimit(gameConfig, definition);
    if (count >= limit) throw new BuildingLimitReachedException(`Chỉ được có ${limit} ${BUILDING_NAMES[buildingCode] ?? buildingCode}`);
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${city.id}))`;
      const fresh = await tx.building.findMany({where:{cityId:city.id}});
      if(fresh.some(b=>b.area!=='REGION' && this.checkOverlap(gridX,gridY,1,1,b.gridX,b.gridY,footprints[b.buildingCode].width,footprints[b.buildingCode].height)))throw new BuildingOverlapException();
      if(fresh.filter(b=>b.buildingCode===buildingCode).length>=limit)throw new BuildingLimitReachedException('Đã đủ số công trình loại này');
      await this.resourceService.deductResources(city.id, this.calculateCost(buildingCode, 1, gameConfig), tx);
      const building = await tx.building.create({ data: { cityId: city.id, buildingCode, level: 1, gridX, gridY } });
      return { building: { id: building.id, buildingCode, level: 1, gridX, gridY, footprint: footprints[buildingCode], construction: null } };
    }).catch((error) => {
      // The unique index on the tile settles two clicks at the same moment.
      if (error?.code === 'P2002') throw new InvalidPositionException('Ô này đã có công trình');
      throw error;
    });
  }

  /** Pulls a piece of defences down, for a part of what it cost, so a layout can be changed. */
  async demolish(playerId: string, buildingId: string) {
    const city = await this.prisma.city.findUnique({ where: { playerId } });
    if (!city) throw new NotFoundException('City not found');
    const building = await this.prisma.building.findFirst({ where: { id: buildingId, cityId: city.id } });
    if (!building) throw new NotFoundException('Building not found');
    const gameConfig = await this.loadGameConfig();
    if (!this.getBuildingDefinition(building.buildingCode, gameConfig)?.instant) throw new PrerequisiteNotMetException('Chỉ phá được tường, tháp và cổng');
    const share = gameConfig.buildings.defense.refund_share;
    const refund = Object.fromEntries(Object.entries<number>(this.calculateCost(building.buildingCode, 1, gameConfig)).map(([code, amount]) => [code, Math.floor(amount * share)]));
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${city.id}))`;
      // deleteMany, so a second click finds nothing and refunds nothing.
      const removed = await tx.building.deleteMany({ where: { id: building.id } });
      if (removed.count === 0) throw new NotFoundException('Building not found');
      await this.resourceService.addResources(city.id, refund, 'DEMOLISH', building.id, tx);
      return { refund, gridX: building.gridX, gridY: building.gridY };
    });
  }

  private validatePlacement(
    gridX: number,
    gridY: number,
    footprint: { width: number; height: number },
    existingBuildings: any[],
    gameConfig: any,
  ) {
    const mapWidth = gameConfig.city.map.width;
    const mapHeight = gameConfig.city.map.height;

    // Check bounds
    if (gridX < 0 || gridY < 0 || gridX + footprint.width > mapWidth || gridY + footprint.height > mapHeight) {
      throw new InvalidPositionException('Building is outside map bounds');
    }

    // Check overlap with existing buildings
    for (const existing of existingBuildings) {
      const existingFootprint = gameConfig.buildings.footprints[existing.buildingCode];
      
      if (this.checkOverlap(
        gridX, gridY, footprint.width, footprint.height,
        existing.gridX, existing.gridY, existingFootprint.width, existingFootprint.height
      )) {
        throw new BuildingOverlapException();
      }
    }
  }

  /** A mine goes on a Region plot of its own kind that nothing stands on yet. */
  private validateRegionPlot(gridX: number, gridY: number, buildingCode: string, existingBuildings: any[], gameConfig: any) {
    const plot = gameConfig.region.deposits.find((deposit: any) => deposit.x === gridX && deposit.y === gridY);
    if (!plot) throw new InvalidPositionException('Chỉ xây mỏ trên ô mỏ của Vùng');
    if (plot.building !== buildingCode) throw new InvalidPositionException(`Ô này dành cho ${BUILDING_NAMES[plot.building] ?? plot.building}`);
    if (existingBuildings.some((b) => b.area === 'REGION' && b.gridX === gridX && b.gridY === gridY)) {
      throw new BuildingOverlapException();
    }
  }

  private checkOverlap(
    x1: number, y1: number, w1: number, h1: number,
    x2: number, y2: number, w2: number, h2: number,
  ): boolean {
    return !(x1 + w1 <= x2 || x2 + w2 <= x1 || y1 + h1 <= y2 || y2 + h2 <= y1);
  }

  private statusOf(building: any, queue: any): string {
    if (building.level === 0) return 'UNDER_CONSTRUCTION';
    if (queue && queue.buildingId === building.id) return 'UPGRADING';
    return 'ACTIVE';
  }

  private async loadCityState(playerId: string) {
    const city = await this.prisma.city.findUnique({
      where: { playerId },
      include: { buildings: true, research: true, player: { include: { civilization: true } } },
    });
    const config = await this.loadGameConfig();
    const state: CityState = { age: city.player.age, buildings: city.buildings, research: city.research, population: await population(this.prisma, config, city.id, city.buildings) };
    return { state, civilization: city.player.civilization };
  }

  calculateCost(buildingCode: string, targetLevel: number, gameConfig: any): Record<string, number> {
    const buildingDef = this.getBuildingDefinition(buildingCode, gameConfig);
    
    // Use base cost and formula
    const baseCost = buildingDef?.base_cost || {};
    const formula = gameConfig.buildings.generic_cost_formula;
    const multiplier = Math.pow(formula.base_multiplier, targetLevel - 1);

    const cost = {};
    for (const [resource, baseAmount] of Object.entries(baseCost)) {
      if (baseAmount === 0) continue;
      const calculated = (baseAmount as number) * multiplier;
      cost[resource] = Math.ceil(calculated / 10) * 10; // Round to nearest 10
    }

    return cost;
  }

  calculateDuration(buildingCode: string, targetLevel: number, civilization: any, gameConfig: any, research: CityState['research'] = [], nationSpeed = 0): number {
    const buildingDef = this.getBuildingDefinition(buildingCode, gameConfig);
    const baseDuration = buildingDef?.base_duration_seconds || 60;
    const formula = gameConfig.buildings.generic_duration_formula;
    let duration = Math.ceil(baseDuration * Math.pow(formula.base_multiplier, targetLevel - 1));

    if (civilization) {
      const civConfig = gameConfig.civilizations.find(c => c.code === civilization.code);
      duration = Math.ceil(duration * (civConfig?.bonuses?.construction_time_multiplier || 1));
    }

    return speedUp(duration, techBonus(gameConfig, research, 'construction_speed') + nationSpeed);
  }

  private calculateBuildingProduction(building: any, gameConfig: any): number | null {
    const buildingDef = this.getBuildingDefinition(building.buildingCode, gameConfig);
    const resourceCode = buildingDef?.production_resource;
    
    if (!resourceCode || building.level < 1) return null;

    const baseProduction = gameConfig.resources.production.base_per_hour[building.buildingCode]?.[resourceCode];
    if (!baseProduction) return null;

    const levelMultiplier = Math.pow(gameConfig.resources.production.level_multiplier, building.level - 1);
    return baseProduction * levelMultiplier;
  }

  private getBuildingDefinition(buildingCode: string, gameConfig: any) {
    return gameConfig.buildings.definitions.find(b => b.code === buildingCode);
  }

  async loadGameConfig() {
    return activeGameConfig(this.prisma);
  }
}
