import { activeGameConfig } from '../../database/active-config';
import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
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
    if (![x0,y0,x1,y1].every(Number.isFinite)) throw new BadRequestException('Invalid map bounds');
    const include = { player: { include: { civilization: true, guildMember: { select: { guild: { select: { name: true } } } } } } } as const;
    const [viewer, cities, config] = await Promise.all([
      this.prisma.city.findUnique({ where: { playerId }, include }),
      this.prisma.city.findMany({ where: { worldX: { gte: x0, lte: x1 }, worldY: { gte: y0, lte: y1 } }, take: 200, orderBy: { id: 'asc' }, include }),
      this.loadGameConfig(),
    ]);
    const recent = viewer && cities.length ? await this.prisma.march.findMany({ where: { cityId: viewer.id, targetCityId: { in: cities.map(c=>c.id) }, kind:'PLUNDER', status:{in:['RETURNING','DONE']}, arrivesAt:{gte:new Date(Date.now() - config.world.plunder.repeat_cooldown_seconds*1000)} }, orderBy:{arrivesAt:'desc'}, select:{targetCityId:true,arrivesAt:true,report:true} }) : [];
    const cooldowns = new Map<string,number>();
    for (const raid of recent) if(!cooldowns.has(raid.targetCityId)) cooldowns.set(raid.targetCityId,(raid.report as any)?.result==='VICTORY'?Math.max(0,Math.ceil(raid.arrivesAt.getTime()/1000+config.world.plunder.repeat_cooldown_seconds-Date.now()/1000)):0);
    const viewerSide = viewer && { civilization: viewer.player.civilization?.code ?? null, age: viewer.player.age };
    return {
      cities: await Promise.all(cities.map(async (city) => ({
        ...this.marchService.publicCity(city),
        guildName: city.player.guildMember?.guild.name ?? null,
        block: viewerSide ? plunderBlock(viewerSide, { civilization: city.player.civilization?.code ?? null, age: city.player.age }) : 'Chưa có thành',
        cooldownSeconds: viewer ? cooldowns.get(city.id) ?? 0 : 0,
      }))),
    };
  }

  async getNPCEnemies(playerId: string, minLevel?: number, maxLevel?: number, bounds?: {x0:number;y0:number;x1:number;y1:number}) {
    if (bounds && Object.values(bounds).some(n => !Number.isFinite(n))) throw new BadRequestException('Invalid map bounds');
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

    const gameConfig = await this.loadGameConfig();
    const city = await this.prisma.city.findUnique({ where: { playerId } });
    if(city && (city.worldX===null || city.worldY===null)){const point=await this.marchService.ensureCoordinates(city.id);city.worldX=point.x;city.worldY=point.y;}
    const allDefinitions = gameConfig.npc_enemies.definitions.filter(d => d.kind !== 'REGION');
    const matching = allDefinitions.filter(d => (!bounds || (d.x >= bounds.x0 && d.x <= bounds.x1 && d.y >= bounds.y0 && d.y <= bounds.y1)) && (minLevel === undefined || d.level >= minLevel) && (maxLevel === undefined || d.level <= maxLevel));
    const center = bounds ? {x:(bounds.x0+bounds.x1)/2,y:(bounds.y0+bounds.y1)/2} : {x:city?.worldX??0,y:city?.worldY??0};
    matching.sort((a,b)=>tileDistance(center.x,center.y,a.x,a.y)-tileDistance(center.x,center.y,b.x,b.y)||a.code.localeCompare(b.code));
    where.code = { in: matching.slice(0,300).map(d=>d.code) };
    const enemies = await this.prisma.nPCEnemy.findMany({ where, orderBy: [{ level: 'asc' }, { name: 'asc' }] });
    const definitions = new Map<string, any>(allDefinitions.map(d=>[d.code,d]));
    const cooldownSeconds = gameConfig.npc_enemies.victory_cooldown_seconds ?? 0;
    const wins = city
      ? await this.prisma.battle.groupBy({ by: ['npcEnemyId'], where: { cityId: city.id, result: 'VICTORY', npcEnemyId: { in: enemies.map(e=>e.id) }, completedAt: { gte: new Date(Date.now()-cooldownSeconds*1000) } }, _max: { completedAt: true } })
      : [];
    const lastWin = new Map(wins.map((win) => [win.npcEnemyId, win._max.completedAt]));
    const launchPoints = city ? await this.marchService.launchPoints(city.id) : null;
    const lair = city ? await this.battleService.lairStatus(city.id, gameConfig) : null;
    const itemNames = new Map<string, string>((gameConfig.items?.definitions ?? []).map((item) => [item.code, item.name]));

    return {
      total: allDefinitions.length, matched: matching.length, truncated: matching.length > 300,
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
          distance: launch ? tileDistance(launch.x, launch.y, definition.x, definition.y) : null,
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

    if (!gameConfig.npc_enemies.definitions.some(d => d.code === enemy.code && d.kind !== 'REGION')) throw new NotFoundException('NPC enemy not found');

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
    return activeGameConfig(this.prisma);
  }
}
