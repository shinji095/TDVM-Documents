import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CivilizationAlreadySelectedException } from '../../common/exceptions/game.exceptions';

@Injectable()
export class PlayerService {
  constructor(private prisma: PrismaService) {}

  async getProfile(playerId: string) {
    const player = await this.prisma.player.findUnique({
      where: { id: playerId },
      include: {
        civilization: true,
        city: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    if (!player) {
      throw new NotFoundException('Player not found');
    }

    const expRequired = this.calculateRequiredExp(player.level);

    return {
      id: player.id,
      userId: player.userId,
      username: player.username,
      level: player.level,
      age: player.age,
      glory: player.glory,
      exp: player.exp.toString(),
      expRequired,
      civilization: player.civilization ? {
        id: player.civilization.id,
        code: player.civilization.code,
        name: player.civilization.name,
      } : null,
      city: player.city ? {
        id: player.city.id,
        name: player.city.name,
      } : null,
      createdAt: player.createdAt,
      updatedAt: player.updatedAt,
    };
  }

  async selectCivilization(playerId: string, civilizationId: string) {
    // Check if player already has civilization
    const player = await this.prisma.player.findUnique({
      where: { id: playerId },
      include: { city: true },
    });

    if (!player) {
      throw new NotFoundException('Player not found');
    }

    if (player.civilizationId) {
      throw new CivilizationAlreadySelectedException();
    }

    // Check if civilization exists and is active
    const civilization = await this.prisma.civilization.findUnique({
      where: { id: civilizationId },
    });

    if (!civilization) {
      throw new NotFoundException('Civilization not found');
    }

    if (!civilization.isActive) {
      throw new CivilizationAlreadySelectedException('Civilization is not available');
    }

    // Load game config for starter city
    const gameConfig = await this.loadGameConfig();

    // Update player and create starter city in transaction
    const result = await this.prisma.$transaction(async (tx) => {
      // Update player civilization
      const updatedPlayer = await tx.player.update({
        where: { id: playerId },
        data: { civilizationId },
        include: { civilization: true },
      });

      // Create city if not exists
      let city = player.city;
      if (!city) {
        city = await tx.city.create({
          data: {
            playerId,
            name: `${updatedPlayer.username}'s City`,
            mapWidth: gameConfig.city.map.width,
            mapHeight: gameConfig.city.map.height,
          },
        });

        // Create initial resources
        const resourceTypes = ['WOOD', 'STONE', 'FOOD', 'GOLD'];
        for (const resourceCode of resourceTypes) {
          await tx.playerResource.create({
            data: {
              cityId: city.id,
              resourceCode,
              amount: gameConfig.city.starter_state.initial_resources[resourceCode],
              productionRemainder: 0,
            },
          });
        }

        // Create starter buildings
        for (const building of gameConfig.city.starter_state.buildings) {
          await tx.building.create({
            data: {
              cityId: city.id,
              buildingCode: building.code,
              level: building.level,
              gridX: building.grid_x,
              gridY: building.grid_y,
            },
          });
        }

        // Create initial army units
        for (const [unitCode, quantity] of Object.entries(gameConfig.city.starter_state.army)) {
          await tx.armyUnit.create({
            data: {
              cityId: city.id,
              unitCode,
              quantity: quantity as number,
            },
          });
        }
      }

      return { player: updatedPlayer, city };
    });

    return {
      player: {
        id: result.player.id,
        civilizationId: result.player.civilizationId,
        civilization: {
          id: result.player.civilization.id,
          code: result.player.civilization.code,
          name: result.player.civilization.name,
        },
      },
      city: {
        id: result.city.id,
        name: result.city.name,
        resources: {
          WOOD: 1000,
          STONE: 1000,
          FOOD: 1000,
          GOLD: 1000,
        },
      },
    };
  }

  async addExperience(playerId: string, expAmount: number) {
    const player = await this.prisma.player.findUnique({
      where: { id: playerId },
    });

    if (!player) {
      throw new NotFoundException('Player not found');
    }

    let newExp = Number(player.exp) + expAmount;
    let newLevel = player.level;

    // Check for level ups
    while (true) {
      const requiredExp = this.calculateRequiredExp(newLevel);
      if (newExp >= requiredExp) {
        newExp -= requiredExp;
        newLevel++;
      } else {
        break;
      }
    }

    // Update player
    const updatedPlayer = await this.prisma.player.update({
      where: { id: playerId },
      data: {
        level: newLevel,
        exp: newExp,
      },
    });

    return {
      level: updatedPlayer.level,
      exp: updatedPlayer.exp.toString(),
      expGained: expAmount,
      leveledUp: newLevel > player.level,
    };
  }

  private calculateRequiredExp(level: number): number {
    // Formula: ceil(100 * level^1.5)
    return Math.ceil(100 * Math.pow(level, 1.5));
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
