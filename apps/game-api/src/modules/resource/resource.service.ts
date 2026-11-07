import { loyaltyNow, loyaltyProduction } from '../progression/progression.rules';
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { InsufficientResourcesException } from '../../common/exceptions/game.exceptions';
import { Decimal } from '@prisma/client/runtime/library';
import { CityState, techBonus } from '../progression/progression.rules';

@Injectable()
export class ResourceService {
  constructor(private prisma: PrismaService) {}

  async getResources(playerId: string) {
    const city = await this.prisma.city.findUnique({
      where: { playerId },
      include: {
        resources: true,
        buildings: true,
        research: true,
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

    // Update production before returning
    await this.updateProduction(city.id);

    // Reload resources after update
    const updatedResources = await this.prisma.playerResource.findMany({
      where: { cityId: city.id },
    });

    // Load game config
    const gameConfig = await this.loadGameConfig();

    // Calculate production rates and storage capacity
    const resourcesWithDetails = updatedResources.map(resource => {
      // Shown as it's actually earned: low loyalty cuts production.
      const productionPerHour = this.calculateProductionRate(
        city.buildings,
        resource.resourceCode,
        city.player.civilization,
        gameConfig,
        city.research,
      ) * loyaltyProduction(gameConfig, loyaltyNow(gameConfig, city.loyalty, city.loyaltyAt));
      const storageCapacity = this.calculateStorageCapacity(city.buildings, gameConfig);

      return {
        resourceCode: resource.resourceCode,
        amount: resource.amount.toString(),
        productionPerHour,
        storageCapacity,
        productionRemainder: Number(resource.productionRemainder),
        updatedAt: resource.updatedAt,
      };
    });

    return {
      resources: resourcesWithDetails,
      lastUpdateAt: city.lastResourceUpdateAt,
    };
  }

  async updateProduction(cityId: string) {
    const city = await this.prisma.city.findUnique({
      where: { id: cityId },
      include: {
        resources: true,
        buildings: true,
        research: true,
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
    const now = new Date();
    const elapsedSeconds = (now.getTime() - city.lastResourceUpdateAt.getTime()) / 1000;

    // Cap offline production to 24 hours
    const maxOfflineSeconds = gameConfig.resources.production.offline_production_max_hours * 3600;
    const effectiveElapsedSeconds = Math.min(elapsedSeconds, maxOfflineSeconds);

    // Update each resource
    await this.prisma.$transaction(async (tx) => {
      for (const resource of city.resources) {
        const productionPerHour = this.calculateProductionRate(
          city.buildings,
          resource.resourceCode,
          city.player.civilization,
          gameConfig,
          city.research,
        ) * loyaltyProduction(gameConfig, loyaltyNow(gameConfig, city.loyalty, city.loyaltyAt));

        const productionPerSecond = productionPerHour / 3600;
        const rawProduction = productionPerSecond * effectiveElapsedSeconds + Number(resource.productionRemainder);

        const producedAmount = Math.floor(rawProduction);
        const newRemainder = rawProduction - producedAmount;

        const storageCapacity = this.calculateStorageCapacity(city.buildings, gameConfig);
        const newAmount = Math.min(Number(resource.amount) + producedAmount, storageCapacity);

        await tx.playerResource.update({
          where: { id: resource.id },
          data: {
            amount: newAmount,
            productionRemainder: new Decimal(newRemainder),
            updatedAt: now,
          },
        });
      }

      // Update city's last resource update time
      await tx.city.update({
        where: { id: cityId },
        data: {
          lastResourceUpdateAt: now,
        },
      });
    });
  }

  async deductResources(
    cityId: string,
    costs: Record<string, number>,
    tx?: any,
  ) {
    const prisma = tx || this.prisma;

    // First, update production
    await this.updateProduction(cityId);

    // Get current resources
    const resources = await prisma.playerResource.findMany({
      where: { cityId },
    });

    // Check if we have enough resources
    for (const [resourceCode, cost] of Object.entries(costs)) {
      if (cost <= 0) continue;

      const resource = resources.find(r => r.resourceCode === resourceCode);
      if (!resource || Number(resource.amount) < cost) {
        throw new InsufficientResourcesException(`Not enough ${resourceCode}`);
      }
    }

    // Deduct resources
    for (const [resourceCode, cost] of Object.entries(costs)) {
      if (cost <= 0) continue;

      const resource = resources.find(r => r.resourceCode === resourceCode);
      const newAmount = Number(resource.amount) - cost;

      await prisma.playerResource.update({
        where: { id: resource.id },
        data: {
          amount: newAmount,
        },
      });

      // Log to resource ledger
      await prisma.resourceLedger.create({
        data: {
          cityId,
          resourceCode,
          amountDelta: -cost,
          balanceAfter: newAmount,
          sourceType: 'DEDUCT',
          sourceId: null,
        },
      });
    }
  }

  /** How much more of a resource the city's storage can hold. */
  async freeSpace(cityId: string, resourceCode: string) {
    await this.updateProduction(cityId);
    const city = await this.prisma.city.findUnique({ where: { id: cityId }, include: { buildings: true } });
    const resource = await this.prisma.playerResource.findFirst({ where: { cityId, resourceCode } });
    return Math.max(0, this.calculateStorageCapacity(city.buildings, await this.loadGameConfig()) - Number(resource?.amount ?? 0));
  }

  async addResources(
    cityId: string,
    rewards: Record<string, number>,
    sourceType: string,
    sourceId?: string,
    tx?: any,
  ) {
    const prisma = tx || this.prisma;

    const city = await prisma.city.findUnique({
      where: { id: cityId },
      include: { buildings: true },
    });

    const gameConfig = await this.loadGameConfig();
    const storageCapacity = this.calculateStorageCapacity(city.buildings, gameConfig);

    for (const [resourceCode, amount] of Object.entries(rewards)) {
      if (amount <= 0) continue;

      const resource = await prisma.playerResource.findFirst({
        where: { cityId, resourceCode },
      });

      if (!resource) continue;

      const newAmount = Math.min(Number(resource.amount) + amount, storageCapacity);
      const actualAdded = newAmount - Number(resource.amount);

      await prisma.playerResource.update({
        where: { id: resource.id },
        data: {
          amount: newAmount,
        },
      });

      // Log to resource ledger
      await prisma.resourceLedger.create({
        data: {
          cityId,
          resourceCode,
          amountDelta: actualAdded,
          balanceAfter: newAmount,
          sourceType,
          sourceId,
        },
      });
    }
  }

  private calculateProductionRate(
    buildings: any[],
    resourceCode: string,
    civilization: any,
    gameConfig: any,
    research: CityState['research'] = [],
  ): number {
    const productionBuildings = {
      WOOD: 'SAWMILL',
      STONE: 'QUARRY',
      FOOD: 'FARM',
      GOLD: 'GOLD_MINE',
    };

    const buildingCode = productionBuildings[resourceCode];
    if (!buildingCode) return 0;

    const baseProductionPerHour = gameConfig.resources.production.base_per_hour[buildingCode]?.[resourceCode] || 0;
    const levelMultiplier = gameConfig.resources.production.level_multiplier;

    let totalProduction = 0;

    // Level 0 is a site still under construction and produces nothing.
    const relevantBuildings = buildings.filter(b => b.buildingCode === buildingCode && b.level >= 1);
    for (const building of relevantBuildings) {
      const buildingLevelMultiplier = Math.pow(levelMultiplier, building.level - 1);
      totalProduction += baseProductionPerHour * buildingLevelMultiplier;
    }

    // Apply civilization bonus
    if (civilization) {
      const civConfig = gameConfig.civilizations.find(c => c.code === civilization.code);
      const productionMultiplier = civConfig?.bonuses?.production_multipliers?.[resourceCode] || 1;
      totalProduction *= productionMultiplier;
    }

    return totalProduction * (1 + techBonus(gameConfig, research, 'production', resourceCode));
  }

  private calculateStorageCapacity(buildings: any[], gameConfig: any): number {
    const baseCapacity = gameConfig.resources.storage.base_capacity_per_resource;
    const warehouseCapacityPerLevel = gameConfig.resources.storage.warehouse_capacity_per_level;

    let totalWarehouseCapacity = 0;
    const warehouses = buildings.filter(b => b.buildingCode === 'WAREHOUSE');
    
    for (const warehouse of warehouses) {
      totalWarehouseCapacity += warehouse.level * warehouseCapacityPerLevel;
    }

    return baseCapacity + totalWarehouseCapacity;
  }

  private async loadGameConfig() {
    const configVersion = await this.prisma.gameConfigVersion.findFirst({
      where: { status: 'ACTIVE' },
      orderBy: { version: 'desc' },
    });

    if (!configVersion) {
      throw new Error('No active game configuration found');
    }

    return configVersion.config as any;
  }
}
