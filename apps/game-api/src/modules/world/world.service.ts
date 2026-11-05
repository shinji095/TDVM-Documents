import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { MarchService } from '../army/march.service';
import { BattleService } from '../battle/battle.service';
import { marchSeconds, nearestPoint, plunderBlock, tileDistance } from '../progression/progression.rules';

@Injectable()
export class WorldService {
  constructor(
    private prisma: PrismaService,
    private marchService: MarchService,
    private battleService: BattleService,
  ) {}

  /** Cities in a tile rectangle, for the part of the map on screen, each with the viewer's raid status. */
  async getCities(playerId: string, x0: number, y0: number, x1: number, y1: number) {
    const include = { player: { include: { civilization: true } } };
    const [viewer, cities, version] = await Promise.all([
      this.prisma.city.findUnique({ where: { playerId }, include }),
      this.prisma.city.findMany({ where: { worldX: { gte: x0, lte: x1 }, worldY: { gte: y0, lte: y1 } }, take: 400, include }),
      this.prisma.gameConfigVersion.findFirst({ where: { status: 'ACTIVE' }, orderBy: { version: 'desc' } }),
    ]);
    const viewerSide = viewer && { civilization: viewer.player.civilization?.code ?? null, age: viewer.player.age };
    return {
      cities: await Promise.all(cities.map(async (city) => ({
        ...this.marchService.publicCity(city),
        block: viewerSide ? plunderBlock(viewerSide, { civilization: city.player.civilization?.code ?? null, age: city.player.age }) : 'Chưa có thành',
        cooldownSeconds: viewer ? await this.marchService.plunderCooldown(viewer.id, city.id, version.config) : 0,
      }))),
    };
  }

  async getNPCEnemies(playerId: string, minLevel?: number, maxLevel?: number) {
    const where: any = { isActive: true };

    if (minLevel !== undefined || maxLevel !== undefined) {
      where.level = {};
      if (minLevel !== undefined) {
        where.level.gte = minLevel;
      }
      if (maxLevel !== undefined) {
        where.level.lte = maxLevel;
      }
    }

    const enemies = await this.prisma.nPCEnemy.findMany({
      where,
      orderBy: [{ level: 'asc' }, { name: 'asc' }],
    });

    const gameConfig = await this.loadGameConfig();
    const definitions = new Map<string, any>(gameConfig.npc_enemies.definitions.map((d) => [d.code, d]));
    const cooldownSeconds = gameConfig.npc_enemies.victory_cooldown_seconds ?? 0;
    const city = await this.prisma.city.findUnique({ where: { playerId } });
    const wins = city
      ? await this.prisma.battle.groupBy({ by: ['npcEnemyId'], where: { cityId: city.id, result: 'VICTORY' }, _max: { completedAt: true } })
      : [];
    const lastWin = new Map(wins.map((win) => [win.npcEnemyId, win._max.completedAt]));
    const launchPoints = city ? await this.marchService.launchPoints(city.id) : null;
    const lair = city ? await this.battleService.lairStatus(city.id, gameConfig) : null;
    const itemNames = new Map<string, string>((gameConfig.items?.definitions ?? []).map((item) => [item.code, item.name]));

    return {
      lairs: lair,
      enemies: enemies.map(enemy => {
        const definition = definitions.get(enemy.code);
        const won = lastWin.get(enemy.id);
        const launch = launchPoints && definition ? nearestPoint(launchPoints, definition.x, definition.y) : null;
        return {
          id: enemy.id,
          code: enemy.code,
          name: enemy.name,
          level: enemy.level,
          age: definition?.age ?? 'SAVAGE',
          kind: definition?.kind ?? 'CAMP',
          glory: definition?.glory ?? gameConfig.progression.glory.battle_victory_per_npc_level * enemy.level,
          drops: (definition?.drops ?? []).map((drop) => ({ name: itemNames.get(drop.item) ?? drop.item, chance: drop.chance })),
          region: definition?.region ?? null,
          x: definition?.x ?? null,
          y: definition?.y ?? null,
          distance: launch ? Math.round(tileDistance(launch.x, launch.y, definition.x, definition.y)) : null,
          secondsOneWay: launch ? marchSeconds(gameConfig, tileDistance(launch.x, launch.y, definition.x, definition.y)) : null,
          recommended: definition?.recommended ?? null,
          composition: enemy.composition,
          rewards: enemy.rewards,
          cooldownRemainingSeconds: definition?.kind === 'LAIR' ? 0 : won ? Math.max(0, Math.ceil(won.getTime() / 1000 + cooldownSeconds - Date.now() / 1000)) : 0,
          createdAt: enemy.createdAt,
        };
      }),
    };
  }

  async getNPCEnemyById(enemyId: string) {
    const enemy = await this.prisma.nPCEnemy.findUnique({
      where: { id: enemyId },
    });

    if (!enemy || !enemy.isActive) {
      throw new NotFoundException('NPC enemy not found or inactive');
    }

    const gameConfig = await this.loadGameConfig();

    // Enrich composition with unit details
    const composition = enemy.composition as any;
    const enrichedComposition = Object.entries(composition).map(([unitCode, quantity]) => {
      const unitDef = [...gameConfig.army.units, ...(gameConfig.army.monsters ?? [])].find(u => u.code === unitCode);
      return {
        unitCode,
        unitName: unitDef?.name || unitCode,
        quantity,
        stats: unitDef ? {
          hp: unitDef.hp,
          attack: unitDef.attack,
          defense: unitDef.defense,
          class: unitDef.class,
        } : null,
      };
    });

    // Calculate estimated power
    const totalPower = enrichedComposition.reduce((sum, unit) => {
      if (unit.stats) {
        return sum + (Number(unit.quantity) * (unit.stats.attack + unit.stats.defense));
      }
      return sum;
    }, 0);

    return {
      id: enemy.id,
      code: enemy.code,
      name: enemy.name,
      level: enemy.level,
      composition: enrichedComposition,
      rewards: enemy.rewards,
      estimatedPower: totalPower,
      createdAt: enemy.createdAt,
    };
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
