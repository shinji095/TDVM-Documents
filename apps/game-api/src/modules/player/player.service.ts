import { activeGameConfig } from '../../database/active-config';
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CivilizationAlreadySelectedException, PrerequisiteNotMetException } from '../../common/exceptions/game.exceptions';
import { ResourceService } from '../resource/resource.service';
import { adjustLoyalty } from '../city/civic';
import { carnageRank, loyaltyNow, loyaltyProduction, populationCap, populationUsed } from '../progression/progression.rules';
import type { Gender } from '../hero/character-names';

@Injectable()
export class PlayerService {
  constructor(
    private prisma: PrismaService,
    private resourceService: ResourceService,
  ) {}

  /**
   * Everything about a lord at a glance, for the avatar's profile: standing, realm, forces and
   * record. Ministry of War shows much the same on its personal information screen.
   */
  async getOverview(playerId: string) {
    const player = await this.prisma.player.findUnique({
      where: { id: playerId },
      include: {
        civilization: true,
        guildMember: { include: { guild: { select: { name: true } } } },
        city: { include: { buildings: true, armyUnits: true, heroes: { select: { level: true, marchId: true, isMain: true, gender: true } }, outposts: { select: { garrison: true } }, temples: { select: { id: true } } } },
      },
    });
    if (!player?.city) throw new NotFoundException('Player not found');
    const city = player.city;
    const version = await this.prisma.gameConfigVersion.findFirst({ where: { status: 'ACTIVE' }, orderBy: { version: 'desc' } });
    const config = version?.config as any;
    const count = (units: Record<string, number>) => Object.values(units ?? {}).reduce((sum, quantity) => sum + (quantity || 0), 0);

    const [above, players, marches, battles, raids, defenses, items] = await Promise.all([
      this.prisma.player.count({ where: { glory: { gt: player.glory } } }),
      this.prisma.player.count(),
      this.prisma.march.findMany({ where: { cityId: city.id, status: { in: ['MARCHING', 'ENGAGED', 'FIGHTING', 'RALLIED', 'RETURNING'] } }, select: { status: true, units: true, survivors: true } }),
      this.prisma.battle.groupBy({ by: ['result'], where: { cityId: city.id }, _count: true }),
      this.prisma.$queryRaw<{ result: string; n: number }[]>`select report->>'result' as result, count(*)::int as n from marches where city_id = ${city.id} and kind = 'PLUNDER' and report is not null group by 1`,
      this.prisma.$queryRaw<{ result: string; n: number }[]>`select defender_report->>'result' as result, count(*)::int as n from marches where target_city_id = ${city.id} and defender_report is not null group by 1`,
      this.prisma.playerItem.aggregate({ where: { cityId: city.id }, _sum: { quantity: true } }),
    ]);
    const tally = (rows: { result: string; n?: number; _count?: number }[]) => ({
      won: rows.filter((row) => row.result === 'VICTORY').reduce((sum, row) => sum + Number(row.n ?? row._count ?? 0), 0),
      lost: rows.filter((row) => row.result === 'DEFEAT').reduce((sum, row) => sum + Number(row.n ?? row._count ?? 0), 0),
    });
    const ageIndex = config?.progression.ages.findIndex((age) => age.code === player.age) ?? -1;
    const home = city.armyUnits.reduce((sum, unit) => sum + unit.quantity, 0);
    const away = marches.reduce((sum, march) => sum + count((march.status === 'RETURNING' ? march.survivors : march.units) as any), 0);
    const stationed = city.outposts.reduce((sum, outpost) => sum + count(outpost.garrison as any), 0);
    return {
      name: player.username,
      mainHeroGender: city.heroes.find((hero) => hero.isMain)?.gender ?? 'FEMALE',
      cityName: city.name,
      civilization: player.civilization ? { code: player.civilization.code, name: player.civilization.name } : null,
      level: player.level,
      exp: Number(player.exp),
      expRequired: this.calculateRequiredExp(player.level),
      glory: player.glory,
      age: { code: player.age, name: config?.progression.ages[ageIndex]?.name ?? player.age, index: ageIndex + 1, of: config?.progression.ages.length ?? 0 },
      rank: { position: above + 1, of: players },
      guild: player.guildMember ? { name: player.guildMember.guild.name, role: player.guildMember.role } : null,
      coordinates: city.worldX !== null ? { x: city.worldX, y: city.worldY } : null,
      territory: player.territory,
      joinedAt: player.createdAt,
      population: {
        used: populationUsed(config, city.buildings, home + away + stationed),
        cap: populationCap(config, city.buildings),
        houses: city.buildings.filter((building) => building.buildingCode === 'CIVILIAN_HOUSE').length,
        maxHouses: config.buildings.definitions.find((definition) => definition.code === 'CIVILIAN_HOUSE')?.max_count ?? 0,
      },
      loyalty: (() => {
        const value = loyaltyNow(config, city.loyalty, city.loyaltyAt);
        const wait = city.loyaltyDonatedAt ? city.loyaltyDonatedAt.getTime() / 1000 + config.loyalty.donate_cooldown_seconds - Date.now() / 1000 : 0;
        return {
          value: Math.round(value * 10) / 10,
          production: loyaltyProduction(config, value),
          fullAt: config.loyalty.production_full_at,
          zeroAt: config.loyalty.production_zero_at,
          decayPerDay: config.loyalty.decay_per_day,
          donate: { gold: config.loyalty.donate_gold, points: config.loyalty.donate_points, waitSeconds: Math.max(0, Math.ceil(wait)) },
        };
      })(),
      title: { ...carnageRank(config, player.carnage), carnage: Math.floor(player.carnage) },
      realm: {
        buildings: city.buildings.filter((building) => !['WALL', 'WATCH_TOWER', 'GATE'].includes(building.buildingCode)).length,
        buildingLevels: city.buildings.reduce((sum, building) => sum + building.level, 0),
        defenses: city.buildings.filter((building) => ['WALL', 'WATCH_TOWER', 'GATE'].includes(building.buildingCode)).length,
        outposts: city.outposts.length,
        temples: city.temples.length,
        items: items._sum.quantity ?? 0,
      },
      forces: {
        home,
        away,
        stationed,
        total: home + away + stationed,
        cap: config?.game_limits?.max_army_size_per_city ?? null,
        heroes: city.heroes.length,
        heroesOut: city.heroes.filter((hero) => hero.marchId).length,
        topHeroLevel: city.heroes.reduce((top, hero) => Math.max(top, hero.level), 0),
      },
      record: {
        camps: tally(battles.map((row) => ({ result: row.result, _count: row._count as number }))),
        raids: tally(raids),
        defenses: tally(defenses),
      },
    };
  }

  /** The wiki's donation at the Town Center: gold for a point of loyalty, once a day. */
  async donateLoyalty(playerId: string) {
    const player = await this.prisma.player.findUnique({ where: { id: playerId }, include: { city: true } });
    if (!player?.city) throw new NotFoundException('Player not found');
    const config = (await this.prisma.gameConfigVersion.findFirst({ where: { status: 'ACTIVE' }, orderBy: { version: 'desc' } })).config as any;
    const rules = config.loyalty;
    const city = player.city;
    if (loyaltyNow(config, city.loyalty, city.loyaltyAt) >= rules.max) throw new PrerequisiteNotMetException('Dân chúng đã hoàn toàn trung thành');
    const since = new Date(Date.now() - rules.donate_cooldown_seconds * 1000);
    return this.prisma.$transaction(async (tx) => {
      // Conditional on the last donation, so two clicks can't both go through.
      const claimed = await tx.city.updateMany({
        where: { id: city.id, OR: [{ loyaltyDonatedAt: null }, { loyaltyDonatedAt: { lt: since } }] },
        data: { loyaltyDonatedAt: new Date() },
      });
      if (claimed.count === 0) throw new PrerequisiteNotMetException('Hôm nay đã quyên góp rồi');
      await this.resourceService.deductResources(city.id, { GOLD: rules.donate_gold }, tx);
      await adjustLoyalty(tx, config, city.id, rules.donate_points);
      return { ok: true };
    });
  }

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

  async selectCivilization(playerId: string, civilizationId: string, gender: Gender = 'FEMALE') {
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

        // Starter mines, on their plots in the Region.
        for (const building of gameConfig.city.starter_state.region_buildings ?? []) {
          const plot = gameConfig.region.deposits.find((deposit) => deposit.id === building.deposit);
          await tx.building.create({
            data: {
              cityId: city.id,
              buildingCode: building.code,
              level: building.level,
              gridX: plot.x,
              gridY: plot.y,
              area: 'REGION',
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

      const main = gameConfig.heroes.main;
      if (!(await tx.hero.findFirst({ where: { cityId: city.id, isMain: true } }))) {
        await tx.hero.create({ data: { cityId: city.id, name: player.username, gender, rarity: main.rarity, isMain: true, ...main.attributes } });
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
    return activeGameConfig(this.prisma);
  }
}
