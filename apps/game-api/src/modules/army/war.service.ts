import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { BattleService, BattleSide } from '../battle/battle.service';
import { HeroService } from '../hero/hero.service';
import { killExp, marchSeconds, resolveWaves, tileDistance, warWave, WarWave, zoneGarrison } from '../progression/progression.rules';

type Wave = WarWave & { side: BattleSide; march?: any };

/**
 * Zone wars resolve lazily like every other queue, whoever looks first after the start time. The
 * wiki's 20 minute live battle isn't simulated: the armies that rallied meet in turn.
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
    const zone = await this.prisma.zone.findUnique({ where: { code: war.zoneCode }, include: { guild: true } });
    const wave = async (march: any): Promise<Wave> => ({
      ...warWave(march.units as Record<string, number>),
      march,
      side: {
        units: {}, civilization: march.city.player.civilization, research: march.city.research,
        heroes: await this.heroService.bonus((march.heroIds ?? []) as string[], config, march.cityId, true),
      },
    });
    const attackers = await Promise.all(marches.filter((march) => march.warSide === 'ATTACK').map(wave));
    const defenders: Wave[] = await Promise.all(marches.filter((march) => march.warSide === 'DEFEND').map(wave));
    // The players who came fight first; the garrison holds the last line.
    defenders.push({ ...warWave(zoneGarrison(config, war.zoneCode, Boolean(zone))), side: { units: {}, npc: true } });

    const zoneName = config.world.zones.definitions.find((definition) => definition.code === war.zoneCode).name;
    const rules = config.guilds;

    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.zoneWar.updateMany({ where: { id: war.id, status: 'DECLARED' }, data: { status: 'DONE', activeKey: null } });
      if (claimed.count === 0) return;

      const attackerWon = resolveWaves(attackers, defenders, (a, d) => {
        const { attackerLeft, defenderLeft } = this.battleService.fightPlayers(
          { ...(a as Wave).side, units: a.units },
          { ...(d as Wave).side, units: d.units },
          config,
        );
        return { attackerLeft, defenderLeft };
      });
      const noShow = attackers.length === 0;

      for (const [waves, won] of [[attackers, attackerWon], [defenders, !attackerWon]] as [Wave[], boolean][]) {
        for (const item of waves) {
          if (!item.march) continue;
          const heroIds = (item.march.heroIds ?? []) as string[];
          const alive = Object.values(item.units).reduce((sum, quantity) => sum + quantity, 0);
          const heroes = await this.heroService.reward(tx, heroIds, killExp(config, item.killed), config, false);
          if (alive === 0) await this.heroService.wound(tx, heroIds, config);
          const list = (units: Record<string, number>) => Object.entries(units).map(([unitCode, lost]) => ({ unitCode, lost }));
          const oneWay = marchSeconds(config, tileDistance(item.march.fromX, item.march.fromY, item.march.toX, item.march.toY));
          await tx.march.update({
            where: { id: item.march.id },
            data: {
              status: alive > 0 ? 'RETURNING' : 'DONE',
              survivors: item.units,
              returnsAt: new Date(war.startsAt.getTime() + oneWay * 1000),
              report: {
                kind: 'ZONE_WAR',
                title: `Chiến sự tại ${zoneName}`,
                result: won ? 'VICTORY' : 'DEFEAT',
                totalRounds: 0,
                npcEnemy: { name: zoneName, level: 0 },
                casualties: { attacker: list(item.lost), defender: list(item.killed) },
                reward: null,
                glory: attackerWon && item.march.warSide === 'ATTACK' ? rules.win_glory : 0,
                heroes,
              } as any,
            },
          });
        }
      }

      if (attackerWon) {
        await tx.zone.upsert({
          where: { code: war.zoneCode },
          update: { guildId: war.attackerGuildId, civilizationCode: war.attackerCiv, capturedAt: new Date(), collectedAt: new Date() },
          create: { code: war.zoneCode, guildId: war.attackerGuildId, civilizationCode: war.attackerCiv },
        });
        await tx.player.updateMany({ where: { guildMember: { guildId: war.attackerGuildId } }, data: { glory: { increment: rules.win_glory } } });
      }
      await tx.zoneWar.update({ where: { id: war.id }, data: { result: noShow ? 'NO_SHOW' : attackerWon ? 'WON' : 'LOST' } });
      const text = noShow ? `Không có quân đến ${zoneName}, chiến sự bị huỷ` : attackerWon ? `Đã chiếm ${zoneName}` : `Thất bại khi đánh ${zoneName}`;
      await tx.guildEvent.create({ data: { guildId: war.attackerGuildId, text } });
      if (zone && zone.guildId !== war.attackerGuildId && !noShow) {
        await tx.guildEvent.create({ data: { guildId: zone.guildId, text: attackerWon ? `Đã mất ${zoneName}` : `Đã giữ được ${zoneName}` } });
      }
    }, { timeout: 60000 });
  }
}
