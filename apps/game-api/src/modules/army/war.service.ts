import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { BattleService, BattleSide } from '../battle/battle.service';
import { HeroService } from '../hero/hero.service';
import { addCarnage, loseSoldiers, total } from '../city/civic';
import {
  engineStats, killExp, outbound, resolveSiege, resolveWaves, siegeCity, siegeGarrison, SiegeOutcome, SiegeWave, warWave, WarWave, zoneGarrison,
} from '../progression/progression.rules';

type Wave = SiegeWave & { side: BattleSide; march?: any };

/**
 * Zone wars and city sieges resolve lazily like every other queue, whoever looks first after the
 * start time. The wiki's 20 minute live battle isn't simulated: the armies that rallied meet in turn.
 */
@Injectable()
export class WarService {
  constructor(
    private prisma: PrismaService,
    private battleService: BattleService,
    private heroService: HeroService,
  ) {}

  async resolveDue() {
    const due = await this.prisma.zoneWar.findMany({ where: { status: 'DECLARED', startsAt: { lte: new Date() } }, orderBy: { startsAt: 'asc' } });
    if (due.length === 0) return;
    const version = await this.prisma.gameConfigVersion.findFirst({ where: { status: 'ACTIVE' }, orderBy: { version: 'desc' } });
    const config = version.config as any;
    for (const war of due) await this.resolve(war, config);
  }

  private async resolve(war: any, config: any) {
    const marches = await this.prisma.march.findMany({
      where: { zoneWarId: war.id, kind: 'WAR', status: { in: ['MARCHING', 'RALLIED'] } },
      orderBy: { departedAt: 'asc' },
      include: { city: { include: { research: true, player: { include: { civilization: true } } } } },
    });
    const siege = war.kind === 'SIEGE';
    // The place fought over: a zone, or a city with its towers and centre.
    const held = siege
      ? await this.prisma.siegeCity.findUnique({ where: { code: war.zoneCode }, include: { guild: true } })
      : await this.prisma.zone.findUnique({ where: { code: war.zoneCode }, include: { guild: true } });
    const wave = async (march: any): Promise<Wave> => {
      const civ = march.city.player.civilization;
      const engines = Object.fromEntries(Object.keys(march.units as object).flatMap((code) => {
        const unit = config.army.units.find((candidate) => candidate.code === code);
        return siege && unit?.building_damage ? [[code, engineStats(config, unit, march.city.research, civ?.code)]] : [];
      }));
      return {
        ...warWave(march.units as Record<string, number>),
        engines,
        march,
        side: {
          units: {}, civilization: civ, research: march.city.research,
          heroes: await this.heroService.bonus((march.heroIds ?? []) as string[], config, march.cityId, true),
        },
      };
    };
    const attackers = await Promise.all(marches.filter((march) => march.warSide === 'ATTACK').map(wave));
    const defenders: Wave[] = await Promise.all(marches.filter((march) => march.warSide === 'DEFEND').map(wave));
    // The players who came fight first; the garrison holds the last line.
    const garrison = siege ? siegeGarrison(config, war.zoneCode, Boolean(held)) : zoneGarrison(config, war.zoneCode, Boolean(held));
    defenders.push({ ...warWave(garrison), engines: {}, side: { units: {}, npc: true } });

    const placeName = siege ? siegeCity(config, war.zoneCode).name : config.world.zones.definitions.find((definition) => definition.code === war.zoneCode).name;
    const rules = config.guilds;
    const glory = siege ? config.sieges.win_glory : rules.win_glory;

    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.zoneWar.updateMany({ where: { id: war.id, status: 'DECLARED' }, data: { status: 'DONE', activeKey: null } });
      if (claimed.count === 0) return;

      const duel = (a: WarWave, d: WarWave) => {
        const { attackerLeft, defenderLeft } = this.battleService.fightPlayers(
          { ...(a as Wave).side, units: a.units },
          { ...(d as Wave).side, units: d.units },
          config,
        );
        return { attackerLeft, defenderLeft };
      };
      let walls: SiegeOutcome | null = null;
      if (siege) walls = resolveSiege(config, war.zoneCode, attackers, defenders, duel);
      const attackerWon = siege ? walls.won : resolveWaves(attackers, defenders, duel);
      const noShow = attackers.length === 0;

      for (const [waves, won] of [[attackers, attackerWon], [defenders, !attackerWon]] as [Wave[], boolean][]) {
        for (const item of waves) {
          if (!item.march) continue;
          const heroIds = (item.march.heroIds ?? []) as string[];
          const alive = Object.values(item.units).reduce((sum, quantity) => sum + quantity, 0);
          const heroes = await this.heroService.reward(tx, heroIds, killExp(config, item.killed), config, false);
          if (alive === 0) await this.heroService.wound(tx, heroIds, config);
          // Kills in a Contested Zone count toward Carnage on the wiki, garrison included.
          await addCarnage(tx, config, item.march.city.playerId, item.killed, false);
          await loseSoldiers(tx, config, item.march.cityId, total(item.lost));
          const list = (units: Record<string, number>) => Object.entries(units).map(([unitCode, lost]) => ({ unitCode, lost }));
          const oneWay = outbound(item.march);
          await tx.march.update({
            where: { id: item.march.id },
            data: {
              status: alive > 0 ? 'RETURNING' : 'DONE',
              survivors: item.units,
              returnsAt: new Date(war.startsAt.getTime() + oneWay * 1000),
              report: {
                kind: siege ? 'SIEGE' : 'ZONE_WAR',
                title: siege ? `Công thành ${placeName}` : `Chiến sự tại ${placeName}`,
                result: won ? 'VICTORY' : 'DEFEAT',
                totalRounds: 0,
                npcEnemy: { name: placeName, level: 0 },
                siege: walls,
                casualties: { attacker: list(item.lost), defender: list(item.killed) },
                reward: null,
                glory: attackerWon && item.march.warSide === 'ATTACK' ? glory : 0,
                heroes,
              } as any,
            },
          });
        }
      }

      if (attackerWon) {
        const owner = { guildId: war.attackerGuildId, civilizationCode: war.attackerCiv, capturedAt: new Date(), collectedAt: new Date() };
        const where = { code: war.zoneCode };
        if (siege) await tx.siegeCity.upsert({ where, update: owner, create: { ...where, ...owner } });
        else await tx.zone.upsert({ where, update: owner, create: { ...where, ...owner } });
        await tx.player.updateMany({ where: { guildMember: { guildId: war.attackerGuildId } }, data: { glory: { increment: glory } } });
      }
      await tx.zoneWar.update({ where: { id: war.id }, data: { result: noShow ? 'NO_SHOW' : attackerWon ? 'WON' : 'LOST', siegeReport: (walls ?? undefined) as any } });
      const text = noShow ? `Không có quân đến ${placeName}, chiến sự bị huỷ` : attackerWon ? `Đã chiếm ${placeName}` : `Thất bại khi đánh ${placeName}`;
      await tx.guildEvent.create({ data: { guildId: war.attackerGuildId, text } });
      if (held && held.guildId !== war.attackerGuildId && !noShow) {
        await tx.guildEvent.create({ data: { guildId: held.guildId, text: attackerWon ? `Đã mất ${placeName}` : `Đã giữ được ${placeName}` } });
      }
    }, { timeout: 60000 });
  }
}
