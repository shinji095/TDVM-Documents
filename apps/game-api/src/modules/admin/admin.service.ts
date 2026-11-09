import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ResourceService } from '../resource/resource.service';
import { SetResourcesDto } from './dto/set-resources.dto';
import { SetPlayerProgressDto } from './dto/set-player-progress.dto';
import { SetArmyUnitDto } from './dto/set-army.dto';
import { SetUserRoleDto } from './dto/set-user-role.dto';
import { ActivateConfigDto } from './dto/activate-config.dto';
import { UpdateGameConfigDto } from './dto/update-game-config.dto';

const { assertRegionConfigCompatible, RegionConfigConflictError } = require('../../../scripts/region-config-guard.cjs');

const RESOURCE_CODES = ['WOOD', 'STONE', 'FOOD', 'GOLD'] as const;

@Injectable()
export class AdminService {
  constructor(
    private prisma: PrismaService,
    private resourceService: ResourceService,
  ) {}

  // ============================================================
  // Player listing & detail
  // ============================================================

  async listPlayers(search?: string, page = 1, pageSize = 20) {
    const where = search
      ? {
          OR: [
            { username: { contains: search, mode: 'insensitive' as const } },
            { user: { email: { contains: search, mode: 'insensitive' as const } } },
          ],
        }
      : {};

    const [players, total] = await Promise.all([
      this.prisma.player.findMany({
        where,
        include: {
          user: { select: { id: true, email: true, status: true, role: true, createdAt: true } },
          civilization: { select: { code: true, name: true } },
          city: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.player.count({ where }),
    ]);

    return {
      players: players.map((p) => ({
        id: p.id,
        username: p.username,
        level: p.level,
        exp: p.exp.toString(),
        civilization: p.civilization,
        hasCity: Boolean(p.city),
        cityId: p.city?.id ?? null,
        user: { id: p.user.id, email: p.user.email, status: p.user.status, role: p.user.role },
        createdAt: p.createdAt,
      })),
      pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    };
  }

  async getPlayerDetail(playerId: string) {
    const player = await this.prisma.player.findUnique({
      where: { id: playerId },
      include: {
        user: { select: { id: true, email: true, status: true, role: true, createdAt: true } },
        civilization: true,
        quests: { orderBy: { createdAt: 'asc' } },
        city: {
          include: {
            resources: true,
            buildings: { orderBy: { createdAt: 'asc' } },
            armyUnits: true,
            constructionQueues: { where: { status: 'IN_PROGRESS' } },
            trainingQueues: { where: { status: 'IN_PROGRESS' } },
          },
        },
      },
    });

    if (!player) {
      throw new NotFoundException('Player not found');
    }

    if (player.city) {
      await this.resourceService.updateProduction(player.city.id).catch(() => undefined);
    }

    // Re-fetch resources after the production tick above.
    const resources = player.city
      ? await this.prisma.playerResource.findMany({ where: { cityId: player.city.id } })
      : [];

    return {
      id: player.id,
      username: player.username,
      level: player.level,
      exp: player.exp.toString(),
      user: player.user,
      civilization: player.civilization
        ? { id: player.civilization.id, code: player.civilization.code, name: player.civilization.name }
        : null,
      city: player.city
        ? {
            id: player.city.id,
            name: player.city.name,
            mapWidth: player.city.mapWidth,
            mapHeight: player.city.mapHeight,
            resources: resources.map((r) => ({ resourceCode: r.resourceCode, amount: r.amount.toString() })),
            buildings: player.city.buildings.map((b) => ({
              id: b.id,
              buildingCode: b.buildingCode,
              level: b.level,
              gridX: b.gridX,
              gridY: b.gridY,
            })),
            armyUnits: player.city.armyUnits.map((u) => ({ unitCode: u.unitCode, quantity: u.quantity })),
            activeConstructionQueue: player.city.constructionQueues[0]
              ? {
                  id: player.city.constructionQueues[0].id,
                  buildingCode: player.city.constructionQueues[0].buildingCode,
                  targetLevel: player.city.constructionQueues[0].targetLevel,
                  completesAt: player.city.constructionQueues[0].completesAt,
                }
              : null,
            activeTrainingQueue: player.city.trainingQueues[0]
              ? {
                  id: player.city.trainingQueues[0].id,
                  unitCode: player.city.trainingQueues[0].unitCode,
                  quantity: player.city.trainingQueues[0].quantity,
                  completesAt: player.city.trainingQueues[0].completesAt,
                }
              : null,
          }
        : null,
      quests: player.quests.map((q) => ({
        questCode: q.questCode,
        status: q.status,
        progress: q.progress,
        completedAt: q.completedAt,
        claimedAt: q.claimedAt,
      })),
      createdAt: player.createdAt,
    };
  }

  // ============================================================
  // Resource editing
  // ============================================================

  async setResources(playerId: string, dto: SetResourcesDto) {
    const city = await this.getCityOrThrow(playerId);

    await this.prisma.$transaction(async (tx) => {
      for (const code of RESOURCE_CODES) {
        const value = dto[code];
        if (value === undefined) continue;

        await tx.playerResource.upsert({
          where: { cityId_resourceCode: { cityId: city.id, resourceCode: code } },
          update: { amount: value, productionRemainder: 0 },
          create: { cityId: city.id, resourceCode: code, amount: value, productionRemainder: 0 },
        });

        await tx.resourceLedger.create({
          data: {
            cityId: city.id,
            resourceCode: code,
            amountDelta: value,
            balanceAfter: value,
            sourceType: 'ADMIN_SET',
            sourceId: null,
          },
        });
      }
    });

    return this.getPlayerDetail(playerId);
  }

  async addResources(playerId: string, dto: SetResourcesDto) {
    const city = await this.getCityOrThrow(playerId);
    const rewards: Record<string, number> = {};
    for (const code of RESOURCE_CODES) {
      if (dto[code]) rewards[code] = dto[code]!;
    }

    await this.resourceService.addResources(city.id, rewards, 'ADMIN_GRANT');
    return this.getPlayerDetail(playerId);
  }

  // ============================================================
  // Player level / exp
  // ============================================================

  async setPlayerProgress(playerId: string, dto: SetPlayerProgressDto) {
    const player = await this.prisma.player.findUnique({ where: { id: playerId } });
    if (!player) throw new NotFoundException('Player not found');

    await this.prisma.player.update({
      where: { id: playerId },
      data: {
        ...(dto.level !== undefined ? { level: dto.level } : {}),
        ...(dto.exp !== undefined ? { exp: dto.exp } : {}),
      },
    });

    return this.getPlayerDetail(playerId);
  }

  // ============================================================
  // Army editing
  // ============================================================

  async setArmyUnit(playerId: string, dto: SetArmyUnitDto) {
    const city = await this.getCityOrThrow(playerId);

    await this.prisma.armyUnit.upsert({
      where: { cityId_unitCode: { cityId: city.id, unitCode: dto.unitCode } },
      update: { quantity: dto.quantity },
      create: { cityId: city.id, unitCode: dto.unitCode, quantity: dto.quantity },
    });

    return this.getPlayerDetail(playerId);
  }

  // ============================================================
  // Queue management (force-complete so QA doesn't have to wait)
  // ============================================================

  async forceCompleteConstruction(playerId: string) {
    const city = await this.getCityOrThrow(playerId);
    const queue = await this.prisma.constructionQueue.findFirst({
      where: { cityId: city.id, status: 'IN_PROGRESS' },
    });
    if (!queue) {
      throw new BadRequestException('No active construction queue for this player');
    }

    await this.prisma.constructionQueue.update({
      where: { id: queue.id },
      data: { completesAt: new Date(Date.now() - 1000) },
    });

    if (queue.buildingId) {
      await this.prisma.building.update({ where: { id: queue.buildingId }, data: { level: queue.targetLevel } });
    }
    await this.prisma.constructionQueue.update({ where: { id: queue.id }, data: { status: 'COMPLETED' } });

    return this.getPlayerDetail(playerId);
  }

  async forceCompleteTraining(playerId: string) {
    const city = await this.getCityOrThrow(playerId);
    const queue = await this.prisma.trainingQueue.findFirst({
      where: { cityId: city.id, status: 'IN_PROGRESS' },
    });
    if (!queue) {
      throw new BadRequestException('No active training queue for this player');
    }

    await this.prisma.$transaction(async (tx) => {
      const existingUnit = await tx.armyUnit.findFirst({ where: { cityId: city.id, unitCode: queue.unitCode } });
      if (existingUnit) {
        await tx.armyUnit.update({ where: { id: existingUnit.id }, data: { quantity: existingUnit.quantity + queue.quantity } });
      } else {
        await tx.armyUnit.create({ data: { cityId: city.id, unitCode: queue.unitCode, quantity: queue.quantity } });
      }
      await tx.trainingQueue.update({ where: { id: queue.id }, data: { status: 'COMPLETED' } });
    });

    return this.getPlayerDetail(playerId);
  }

  // ============================================================
  // User management
  // ============================================================

  async setUserRole(userId: string, dto: SetUserRoleDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    await this.prisma.user.update({ where: { id: userId }, data: { role: dto.role } });
    return { id: userId, role: dto.role };
  }

  // ============================================================
  // Game config management
  // ============================================================

  async listConfigVersions() {
    const versions = await this.prisma.gameConfigVersion.findMany({
      orderBy: { version: 'desc' },
      select: { id: true, version: true, status: true, checksum: true, createdAt: true, activatedAt: true },
    });
    return { versions };
  }

  async getConfigVersion(version: number) {
    const config = await this.prisma.gameConfigVersion.findUnique({ where: { version } });
    if (!config) throw new NotFoundException('Config version not found');
    return config;
  }

  async activateConfigVersion(dto: ActivateConfigDto) {
    await this.prisma.$transaction(async (tx) => {
      // Serialize compatibility checks and activation with Region/world placement.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(73412089)`;
      const target = await tx.gameConfigVersion.findUnique({ where: { version: dto.version } });
      if (!target) throw new NotFoundException('Config version not found');
      try {
        await assertRegionConfigCompatible(tx, [target.config]);
      } catch (error) {
        if (error instanceof RegionConfigConflictError) throw new BadRequestException(error.message);
        throw error;
      }
      await tx.gameConfigVersion.updateMany({ data: { status: 'INACTIVE' } });
      await tx.gameConfigVersion.update({
        where: { version: dto.version },
        data: { status: 'ACTIVE', activatedAt: new Date() },
      });
    });

    return this.listConfigVersions();
  }

  async createConfigVersion(dto: UpdateGameConfigDto) {
    const latest = await this.prisma.gameConfigVersion.findFirst({ orderBy: { version: 'desc' } });
    const nextVersion = (latest?.version ?? 0) + 1;

    const created = await this.prisma.gameConfigVersion.create({
      data: {
        version: nextVersion,
        config: dto.config as any,
        checksum: `manual-v${nextVersion}`,
        status: 'DRAFT',
      },
    });

    return created;
  }

  // ============================================================
  // Dashboard summary
  // ============================================================

  async getSummary() {
    const [totalUsers, totalPlayers, totalCities, activeConfig, battleCount] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.player.count(),
      this.prisma.city.count(),
      this.prisma.gameConfigVersion.findFirst({ where: { status: 'ACTIVE' } }),
      this.prisma.battle.count(),
    ]);

    return {
      totalUsers,
      totalPlayers,
      totalCities,
      totalBattles: battleCount,
      activeConfigVersion: activeConfig?.version ?? null,
    };
  }

  // ============================================================
  // Helpers
  // ============================================================

  private async getCityOrThrow(playerId: string) {
    const city = await this.prisma.city.findUnique({ where: { playerId } });
    if (!city) {
      throw new BadRequestException('This player has not selected a civilization yet (no city)');
    }
    return city;
  }
}
