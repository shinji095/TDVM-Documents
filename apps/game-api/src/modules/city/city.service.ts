import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { BuildingService } from '../building/building.service';

@Injectable()
export class CityService {
  constructor(
    private prisma: PrismaService,
    private buildingService: BuildingService,
  ) {}

  async getOverview(playerId: string) {
    const city = await this.prisma.city.findUnique({
      where: { playerId },
      include: {
        buildings: true,
        armyUnits: true,
      },
    });

    if (!city) {
      throw new NotFoundException('City not found');
    }

    const totalArmySize = city.armyUnits.reduce((sum, unit) => sum + unit.quantity, 0);

    return {
      city: {
        id: city.id,
        playerId: city.playerId,
        name: city.name,
        mapWidth: city.mapWidth,
        mapHeight: city.mapHeight,
        lastResourceUpdateAt: city.lastResourceUpdateAt,
        createdAt: city.createdAt,
        updatedAt: city.updatedAt,
      },
      buildingCount: city.buildings.length,
      armySize: totalArmySize,
    };
  }

  async getMap(playerId: string) {
    const owned = await this.prisma.city.findUnique({ where: { playerId } });
    if (!owned) {
      throw new NotFoundException('City not found');
    }
    // Finish anything that is due first, so the map never shows a stale site.
    await this.buildingService.settleConstruction(owned.id);

    const city = await this.prisma.city.findUnique({
      where: { playerId },
      include: {
        buildings: true,
        player: true,
        constructionQueues: { where: { status: 'IN_PROGRESS' } },
      },
    });

    // Load game config for footprints
    const gameConfig = await this.loadGameConfig();
    const footprints = gameConfig.buildings.footprints;

    // Create tile map
    const tiles = [];
    const ring = gameConfig.city.outer_ring;
    for (let y = -ring; y < city.mapHeight + ring; y++) {
      for (let x = -ring; x < city.mapWidth + ring; x++) {
        // Check if this tile has a building
        const building = city.buildings.find(b => {
          const footprint = footprints[b.buildingCode];
          return (
            x >= b.gridX &&
            x < b.gridX + footprint.width &&
            y >= b.gridY &&
            y < b.gridY + footprint.height
          );
        });

        // Only include the building on its top-left tile
        const buildingData = building && building.gridX === x && building.gridY === y
          ? {
              id: building.id,
              buildingCode: building.buildingCode,
              level: building.level,
              footprint: footprints[building.buildingCode],
              construction: this.constructionOf(building.id, city.constructionQueues),
            }
          : null;

        tiles.push({
          gridX: x,
          gridY: y,
          terrainType: 'NORMAL',
          isBuildable: !building, // Can't build if there's already a building
          // Outside the city's own ground: room for walls, not for buildings.
          outer: x < 0 || y < 0 || x >= city.mapWidth || y >= city.mapHeight,
          building: buildingData,
        });
      }
    }

    return {
      map: {
        width: city.mapWidth,
        height: city.mapHeight,
        age: city.player.age,
        tiles,
      },
    };
  }

  private constructionOf(buildingId: string, queues: any[]) {
    const queue = queues.find((q) => q.buildingId === buildingId);
    return queue
      ? { targetLevel: queue.targetLevel, startedAt: queue.startedAt, completesAt: queue.completesAt }
      : null;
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
