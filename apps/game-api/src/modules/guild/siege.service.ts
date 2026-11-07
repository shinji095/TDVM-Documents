import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { MarchService } from '../army/march.service';
import { WarService } from '../army/war.service';
import { PrerequisiteNotMetException } from '../../common/exceptions/game.exceptions';
import { siegeCity, siegeGarrison, siegeHolder } from '../progression/progression.rules';
import { guildWarBlock } from './war-block';

const HOUR = 3600 * 1000;

/**
 * Sieges of the famous cities and capitals, after the wiki's Contested Zone battles over cities
 * like Alexandria and Milan: a guild declares, the nation rallies, and if the city falls the
 * guild's flag flies over it and its treasury draws the city's tribute.
 */
@Injectable()
export class SiegeService {
  constructor(
    private prisma: PrismaService,
    private marchService: MarchService,
    private warService: WarService,
  ) {}

  /** Every besiegeable city with who holds it, its defences, any siege of it, and whether this player may declare. */
  async list(playerId: string) {
    const { player, city } = await this.me(playerId);
    await this.marchService.settle(city.id);
    const config = await this.loadConfig();
    const civ = player.civilization?.code;
    const member = await this.prisma.guildMember.findUnique({ where: { playerId } });
    if (member) await this.collect(member.guildId, config);
    const state = await this.state(member);
    const tower = config.sieges.tower;
    const cities = config.sieges.cities.map(({ code }) => {
      const target = siegeCity(config, code);
      const held = state.held.find((row) => row.code === code);
      const war = state.wars.find((row) => row.zoneCode === code);
      const holder = siegeHolder(config, code, held);
      const side = !war ? null : civ === war.attackerCiv ? 'ATTACK' : holder === civ ? 'DEFEND' : null;
      return {
        code,
        name: target.name,
        x: target.x,
        y: target.y,
        size: target.size,
        label: target.label,
        civilization: target.civilization,
        holder: { civilization: holder, guildId: held?.guildId ?? null, guildName: held?.guild.name ?? null, since: held?.capturedAt ?? null },
        garrison: siegeGarrison(config, code, Boolean(held)),
        towers: { count: target.towers, hp: tower.hp, attack: tower.attack },
        centerHp: target.center_hp,
        treasuryPerHour: target.treasury_gold_per_hour,
        war: war ? {
          id: war.id, attackerGuild: war.guild.name, attackerCiv: war.attackerCiv, mySide: side,
          startsInSeconds: Math.max(0, Math.ceil((war.startsAt.getTime() - Date.now()) / 1000)),
        } : null,
        last: state.last.find((row) => row.zoneCode === code) ?? null,
        declareBlock: this.block(config, code, { ...state, member, civ, war }),
      };
    });
    return {
      cities,
      rules: { declareGold: config.sieges.declare_gold, prepSeconds: config.sieges.prep_seconds, winGlory: config.sieges.win_glory, capitalRequiresHeld: config.sieges.capital_requires_held },
    };
  }

  async declare(playerId: string, code: string) {
    const { player } = await this.me(playerId);
    await this.warService.resolveDue();
    const config = await this.loadConfig();
    const target = siegeCity(config, code);
    if (!target) throw new NotFoundException('City not found');
    const member = await this.prisma.guildMember.findUnique({ where: { playerId } });
    if (member) await this.collect(member.guildId, config);
    const civ = player.civilization?.code;
    const state = await this.state(member);
    const block = this.block(config, code, { ...state, member, civ, war: state.wars.find((row) => row.zoneCode === code) });
    if (block) throw new PrerequisiteNotMetException(block);
    const gold = config.sieges.declare_gold;
    const startsAt = new Date(Date.now() + config.sieges.prep_seconds * 1000);
    return this.prisma.$transaction(async (tx) => {
      const paid = await tx.guild.updateMany({ where: { id: state.guild.id, treasury: { gte: gold } }, data: { treasury: { decrement: gold } } });
      if (paid.count === 0) throw new PrerequisiteNotMetException('Ngân khố không đủ vàng');
      let war;
      try {
        war = await tx.zoneWar.create({
          data: { kind: 'SIEGE', zoneCode: code, attackerGuildId: state.guild.id, attackerCiv: state.guild.civilizationCode, activeKey: `SIEGE:${code}`, startsAt },
        });
      } catch {
        // The unique key settles two guilds declaring on one city at the same moment.
        throw new PrerequisiteNotMetException('Thành này vừa bị bang khác tuyên chiến');
      }
      await tx.guildEvent.create({ data: { guildId: state.guild.id, text: `${player.username} tuyên chiến công thành ${target.name}` } });
      return { id: war.id, startsAt };
    });
  }

  /** Each held city pays its tribute by the hour, whenever someone next looks. */
  async collect(guildId: string, config: any) {
    const cities = await this.prisma.siegeCity.findMany({ where: { guildId } });
    for (const city of cities) {
      const hours = Math.floor((Date.now() - city.collectedAt.getTime()) / HOUR);
      const tribute = siegeCity(config, city.code)?.treasury_gold_per_hour ?? 0;
      if (hours < 1 || tribute <= 0) continue;
      const next = new Date(city.collectedAt.getTime() + hours * HOUR);
      await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.siegeCity.updateMany({ where: { code: city.code, collectedAt: city.collectedAt }, data: { collectedAt: next } });
        if (claimed.count > 0) await tx.guild.update({ where: { id: guildId }, data: { treasury: { increment: hours * tribute } } });
      });
    }
  }

  private block(config: any, code: string, state: any): string | null {
    const { civ, war, held, member } = state;
    const target = siegeCity(config, code);
    if (war) return 'Thành này đang bị vây';
    if (member && siegeHolder(config, code, held.find((row) => row.code === code)) === civ) return 'Nước của bạn đang giữ thành này';
    const block = guildWarBlock(config, state, config.sieges.declare_gold);
    if (block) return block;
    if (target.size === 'CAPITAL' && target.civilization !== civ) {
      // A capital is the last to fall: first take some of that nation's other cities. Its own nation may always take it back.
      const need = config.sieges.capital_requires_held;
      const taken = held.filter((row) => row.guildId === member.guildId && row.code !== code && siegeCity(config, row.code)?.civilization === target.civilization).length;
      if (taken < need) return `Bang cần chiếm trước ${need} thành khác của nước này`;
    }
    return null;
  }

  private async state(member: any) {
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    const [held, wars, last, guild, usedToday] = await Promise.all([
      this.prisma.siegeCity.findMany({ include: { guild: { select: { name: true } } } }),
      this.prisma.zoneWar.findMany({ where: { status: 'DECLARED' }, include: { guild: { select: { name: true } } } }),
      this.prisma.zoneWar.findMany({
        where: { kind: 'SIEGE', status: 'DONE', result: { not: 'NO_SHOW' } },
        orderBy: { startsAt: 'desc' },
        distinct: ['zoneCode'],
        select: { zoneCode: true, result: true, startsAt: true, siegeReport: true, attackerCiv: true, guild: { select: { name: true } } },
      }),
      member ? this.prisma.guild.findUnique({ where: { id: member.guildId }, include: { members: { include: { player: { select: { glory: true } } } } } }) : null,
      member ? this.prisma.zoneWar.count({ where: { attackerGuildId: member.guildId, createdAt: { gte: midnight } } }) : 0,
    ]);
    const openWar = member ? wars.find((war) => war.attackerGuildId === member.guildId) : null;
    return {
      held, wars, guild, usedToday, openWar,
      last: last.map((row) => ({ zoneCode: row.zoneCode, result: row.result, at: row.startsAt, attackerGuild: row.guild.name, attackerCiv: row.attackerCiv, siege: row.siegeReport })),
    };
  }

  private async me(playerId: string) {
    const player = await this.prisma.player.findUnique({ where: { id: playerId }, include: { civilization: true, city: true } });
    if (!player?.city) throw new NotFoundException('City not found');
    return { player, city: player.city };
  }

  private async loadConfig() {
    const version = await this.prisma.gameConfigVersion.findFirst({ where: { status: 'ACTIVE' }, orderBy: { version: 'desc' } });
    if (!version) throw new Error('No active game configuration found');
    return version.config as any;
  }
}
