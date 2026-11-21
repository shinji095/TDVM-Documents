import { Injectable } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { CZ_HIGHLANDS_SIZE, createBattle, ownerOutcome, resumeBattle, rulesFromConfig, type BattleSetup, type BattleState, type SquadSetup } from '@tdvm/battle-engine';
import { liveSettings, siegeStructures } from './live-war';
import { PrismaService } from '../../database/prisma.service';
import { BattleService } from '../battle/battle.service';
import { HeroService } from '../hero/hero.service';
import { addCarnage, loseSoldiers, total } from '../city/civic';
import { killExp, outbound, siegeCity, siegeGarrison, SiegeOutcome, zoneGarrison } from '../progression/progression.rules';

/**
 * Zone wars and city sieges. Fought live (see LiveBattleService) when `combat.live` is on; otherwise
 * settled lazily like every other queue, whoever looks first after the start time, by running the
 * same battle with the computer commanding everyone.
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
    const config = await this.config();
    // Fought live, a war is opened by the battle loop instead, never settled at a glance.
    if (liveSettings(config).enabled) return;
    for (const war of due) await this.resolve(war, config);
  }

  async config() {
    const version = await this.prisma.gameConfigVersion.findFirst({ where: { status: 'ACTIVE' }, orderBy: { version: 'desc' } });
    return version.config as any;
  }

  /** What the place itself puts on the field: its garrison, and for a city its towers and centre. */
  private async place(war: any, config: any) {
    const siege = war.kind === 'SIEGE';
    const held = siege
      ? await this.prisma.siegeCity.findUnique({ where: { code: war.zoneCode }, include: { guild: true } })
      : await this.prisma.zone.findUnique({ where: { code: war.zoneCode }, include: { guild: true } });
    const garrison = siege ? siegeGarrison(config, war.zoneCode, Boolean(held)) : zoneGarrison(config, war.zoneCode, Boolean(held));
    const name = siege ? siegeCity(config, war.zoneCode).name : config.world.zones.definitions.find((definition) => definition.code === war.zoneCode).name;
    return { siege, held, garrison, name };
  }

  /** One army that rallied, as squads its player can command. Its heroes drink before the fight, as at a camp. */
  async liveArmy(march: any, config: any, siege: boolean): Promise<SquadSetup[]> {
    const { leaders, bonus } = await this.heroService.fieldLeaders((march.heroIds ?? []) as string[], config, march.cityId, true);
    return this.battleService.warSquads(
      { units: march.units as Record<string, number>, civilization: march.city.player.civilization, research: march.city.research, heroes: bonus },
      config, march.id, leaders, siege,
    );
  }

  /**
   * The field at the moment a war starts: every army already there, by side, then the place's own
   * garrison behind the defenders and, for a city, its towers and centre.
   */
  async liveSetup(war: any, config: any, now = new Date()): Promise<{ setup: BattleSetup; owners: string[] }> {
    const { siege, garrison } = await this.place(war, config);
    const marches = await this.prisma.march.findMany({
      where: { zoneWarId: war.id, kind: 'WAR', status: { in: ['MARCHING', 'RALLIED'] }, arrivesAt: { lte: now } },
      orderBy: { departedAt: 'asc' },
      include: { city: { include: { research: true, player: { include: { civilization: true } } } } },
    });
    const live = liveSettings(config);
    const rules = rulesFromConfig(config);
    rules.maxTicks = Math.round(live.max_seconds * rules.ticksPerSecond);
    if (siege) Object.assign(rules, CZ_HIGHLANDS_SIZE, { terrain: 'cz-highlands', siegeFootprints: true });
    const attacker: SquadSetup[] = [];
    const defender: SquadSetup[] = [];
    for (const march of marches) (march.warSide === 'ATTACK' ? attacker : defender).push(...await this.liveArmy(march, config, siege));
    defender.push(...this.battleService.warSquads({ units: garrison, npc: true }, config, null));
    if (siege) defender.push(...siegeStructures(config, war.zoneCode, rules));
    return { setup: { seed: randomBytes(16).toString('hex'), attacker, defender, rules }, owners: marches.map((march) => march.id) };
  }

  /**
   * Books a war fought live: each army from its own part of the battle, then the place changes
   * hands or not, as when it is settled at a glance. Armies still on the road when it ended turn back.
   */
  async bookLive(war: any, state: BattleState, config: any, endedAt = new Date(), mode: 'LIVE' | 'AUTO' = 'LIVE') {
    const { siege, held, name: placeName } = await this.place(war, config);
    const marches = await this.prisma.march.findMany({
      where: { zoneWarId: war.id, kind: 'WAR', status: { in: ['MARCHING', 'RALLIED'] } },
      include: { city: { include: { research: true, player: { include: { civilization: true } } } } },
    });
    const fought = new Set(state.squads.map((squad) => squad.owner).filter(Boolean));
    const rules = config.guilds;
    const glory = siege ? config.sieges.win_glory : rules.win_glory;
    const attackerWon = state.result === 'VICTORY';
    const noShow = !state.squads.some((squad) => squad.side === 0);
    const structures = state.squads.filter((squad) => squad.structure);
    const centre = structures.find((squad) => squad.structure === 'CENTER');
    const towers = structures.filter((squad) => squad.structure === 'TOWER');
    const stretches = structures.filter((squad) => squad.structure === 'WALL' || squad.structure === 'GATE');
    const gate = stretches.find((squad) => squad.structure === 'GATE');
    const walls: SiegeOutcome | null = siege ? {
      won: attackerWon,
      cause: !attackerWon ? null : centre && centre.hpPool <= 0 ? 'CENTER' : 'DEFENDERS',
      towers: towers.length,
      towersLeft: towers.filter((tower) => tower.hpPool > 0).length,
      centerHp: centre ? centre.initialQuantity * centre.unitHp : 0,
      centerLeft: centre?.hpPool ?? 0,
      damage: structures.reduce((sum, squad) => sum + squad.initialQuantity * squad.unitHp - squad.hpPool, 0),
      walls: stretches.length,
      breaches: stretches.filter((squad) => squad.hpPool <= 0).length,
      gateDown: gate ? gate.hpPool <= 0 : false,
    } : null;

    await this.prisma.$transaction(async (tx) => {
      // Fought live it was claimed when it opened; settled at a glance, it is claimed here.
      const claimed = await tx.zoneWar.updateMany({ where: { id: war.id, status: mode === 'LIVE' ? 'LIVE' : 'DECLARED' }, data: { status: 'DONE', activeKey: null } });
      if (claimed.count === 0) return;
      for (const march of marches) {
        const oneWay = outbound(march);
        if (!fought.has(march.id)) {
          await tx.march.update({
            where: { id: march.id },
            data: {
              status: 'RETURNING', survivors: march.units as any, returnsAt: new Date(Math.max(endedAt.getTime(), march.arrivesAt.getTime()) + oneWay * 1000),
              report: { kind: siege ? 'SIEGE' : 'ZONE_WAR', title: `${placeName}: đến khi trận đã tàn`, result: 'DRAW', totalRounds: 0, npcEnemy: { name: placeName, level: 0 }, casualties: { attacker: [], defender: [] }, reward: null } as any,
            },
          });
          continue;
        }
        const part = ownerOutcome(state, march.id);
        const survivors = Object.fromEntries(part.units.map((unit) => [unit.code, unit.left]));
        const lost = Object.fromEntries(part.units.filter((unit) => unit.lost > 0).map((unit) => [unit.code, unit.lost]));
        const alive = part.units.reduce((sum, unit) => sum + unit.left, 0);
        const heroIds = (march.heroIds ?? []) as string[];
        const won = march.warSide === 'ATTACK' ? attackerWon : !attackerWon;
        const heroes = await this.heroService.reward(tx, heroIds, killExp(config, part.killed), config, false);
        await this.heroService.afterField(tx, part.heroes, config);
        if (alive === 0) await this.heroService.wound(tx, heroIds, config);
        await addCarnage(tx, config, march.city.playerId, part.killed, false);
        await loseSoldiers(tx, config, march.cityId, total(lost));
        const list = (units: Record<string, number>) => Object.entries(units).map(([unitCode, count]) => ({ unitCode, lost: count }));
        await tx.march.update({
          where: { id: march.id },
          data: {
            status: alive > 0 ? 'RETURNING' : 'DONE',
            survivors,
            returnsAt: new Date(endedAt.getTime() + oneWay * 1000),
            report: {
              kind: siege ? 'SIEGE' : 'ZONE_WAR', mode,
              title: siege ? `Công thành ${placeName}` : `Chiến sự tại ${placeName}`,
              result: won ? 'VICTORY' : 'DEFEAT',
              totalRounds: 0,
              seconds: Math.ceil(state.tick / state.rules.ticksPerSecond),
              npcEnemy: { name: placeName, level: 0 },
              siege: walls,
              casualties: { attacker: list(lost), defender: list(part.killed) },
              reward: null,
              glory: attackerWon && march.warSide === 'ATTACK' ? glory : 0,
              heroes,
            } as any,
          },
        });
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

  /**
   * A war while live battles are off: the same battle on the same field, walls and all, fought out
   * by the computer at the hour it was set for, and booked as a live one is.
   */
  private async resolve(war: any, config: any) {
    const { setup } = await this.liveSetup(war, config, war.startsAt);
    const state = resumeBattle(createBattle(setup), [], { auto: [0, 1] });
    const endedAt = new Date(war.startsAt.getTime() + Math.ceil(state.tick / setup.rules.ticksPerSecond) * 1000);
    await this.bookLive(war, state, config, endedAt, 'AUTO');
  }
}
