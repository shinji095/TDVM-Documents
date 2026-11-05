import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ResourceService } from '../resource/resource.service';
import { MarchService } from '../army/march.service';
import { WarService } from '../army/war.service';
import { PLOTS, provincesTouching, zoneCenter } from '../army/zones';
import { PrerequisiteNotMetException } from '../../common/exceptions/game.exceptions';
import { guildCapacity, guildUpgradeCost, zoneGarrison } from '../progression/progression.rules';
import { OutpostService } from './outpost.service';

const HOUR = 3600 * 1000;

@Injectable()
export class GuildService {
  constructor(
    private prisma: PrismaService,
    private resourceService: ResourceService,
    private marchService: MarchService,
    private warService: WarService,
    private outposts: OutpostService,
  ) {}

  /** The player's guild if any; otherwise the guilds of their civilization they could join. */
  async overview(playerId: string) {
    await this.warService.resolveDue();
    const { player } = await this.me(playerId);
    const config = await this.loadConfig();
    const civ = player.civilization?.code;
    const member = await this.prisma.guildMember.findUnique({ where: { playerId } });
    const rules = { createGold: config.guilds.create_gold, minMembers: config.guilds.min_members, minGlory: config.guilds.min_glory, declareGold: config.guilds.declare_gold };
    if (!member) {
      const guilds = await this.prisma.guild.findMany({ where: { civilizationCode: civ }, include: { _count: { select: { members: true } } }, orderBy: { createdAt: 'asc' }, take: 50 });
      return {
        guild: null,
        rules,
        guilds: guilds.map((guild) => ({ id: guild.id, name: guild.name, level: guild.level, members: guild._count.members, capacity: guildCapacity(config, guild.level) })),
      };
    }
    await this.collectTreasury(member.guildId, config);
    const guild = await this.prisma.guild.findUnique({
      where: { id: member.guildId },
      include: {
        members: { include: { player: { select: { id: true, username: true, glory: true, level: true } } } },
        events: { orderBy: { createdAt: 'desc' }, take: 15 },
        zones: true,
        wars: { where: { status: 'DECLARED' } },
      },
    });
    const zoneName = (code: string) => config.world.zones.definitions.find((definition) => definition.code === code)?.name ?? code;
    return {
      rules,
      guilds: [],
      guild: {
        id: guild.id,
        name: guild.name,
        level: guild.level,
        maxLevel: config.guilds.max_level,
        treasury: guild.treasury,
        capacity: guildCapacity(config, guild.level),
        upgradeCost: guildUpgradeCost(config, guild.level),
        glory: guild.members.reduce((sum, row) => sum + row.player.glory, 0),
        myRole: member.role,
        members: guild.members
          .map((row) => ({ playerId: row.player.id, username: row.player.username, level: row.player.level, glory: row.player.glory, role: row.role, contribution: row.contribution }))
          .sort((a, b) => b.contribution - a.contribution),
        zones: guild.zones.map((zone) => ({ code: zone.code, name: zoneName(zone.code) })),
        wars: guild.wars.map((war) => ({ id: war.id, zoneCode: war.zoneCode, name: zoneName(war.zoneCode), startsInSeconds: Math.max(0, Math.ceil((war.startsAt.getTime() - Date.now()) / 1000)) })),
        events: guild.events.map((event) => ({ id: event.id, text: event.text, createdAt: event.createdAt })),
      },
    };
  }

  async create(playerId: string, name: string) {
    const { player, city } = await this.me(playerId);
    const config = await this.loadConfig();
    if (!player.civilization) throw new PrerequisiteNotMetException('Hãy chọn nền văn minh trước');
    if (await this.prisma.guildMember.findUnique({ where: { playerId } })) throw new PrerequisiteNotMetException('Bạn đã ở trong một bang hội');
    const trimmed = name.trim();
    if (await this.prisma.guild.findUnique({ where: { name: trimmed } })) throw new PrerequisiteNotMetException('Tên bang hội đã có người dùng');
    return this.prisma.$transaction(async (tx) => {
      await this.resourceService.deductResources(city.id, { GOLD: config.guilds.create_gold }, tx);
      const guild = await tx.guild.create({ data: { name: trimmed, civilizationCode: player.civilization.code } });
      await tx.guildMember.create({ data: { guildId: guild.id, playerId, role: 'LEADER' } });
      await tx.guildEvent.create({ data: { guildId: guild.id, text: `${player.username} lập bang hội` } });
      return { id: guild.id };
    });
  }

  async join(playerId: string, guildId: string) {
    const { player } = await this.me(playerId);
    const config = await this.loadConfig();
    if (await this.prisma.guildMember.findUnique({ where: { playerId } })) throw new PrerequisiteNotMetException('Bạn đã ở trong một bang hội');
    const guild = await this.prisma.guild.findUnique({ where: { id: guildId }, include: { _count: { select: { members: true } } } });
    if (!guild) throw new NotFoundException('Guild not found');
    if (guild.civilizationCode !== player.civilization?.code) throw new PrerequisiteNotMetException('Chỉ người cùng nước mới được vào bang');
    if (guild._count.members >= guildCapacity(config, guild.level)) throw new PrerequisiteNotMetException('Bang hội đã đủ người');
    await this.prisma.$transaction(async (tx) => {
      await tx.guildMember.create({ data: { guildId, playerId } });
      await tx.guildEvent.create({ data: { guildId, text: `${player.username} gia nhập bang` } });
    });
    return { ok: true };
  }

  /** A leader who leaves hands over to whoever gave most. The last one out closes the guild. */
  async leave(playerId: string) {
    const { player } = await this.me(playerId);
    const member = await this.membership(playerId);
    const others = await this.prisma.guildMember.findMany({ where: { guildId: member.guildId, playerId: { not: playerId } }, orderBy: { contribution: 'desc' } });
    if (others.length === 0) {
      await this.checkNoOpenWars(member.guildId);
      await this.prisma.guild.delete({ where: { id: member.guildId } });
      return { ok: true, closed: true };
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.guildMember.delete({ where: { playerId } });
      if (member.role === 'LEADER') await tx.guildMember.update({ where: { id: others[0].id }, data: { role: 'LEADER' } });
      await tx.guildEvent.create({ data: { guildId: member.guildId, text: `${player.username} rời bang` } });
    });
    return { ok: true, closed: false };
  }

  /** A closing guild's zones go neutral, which would pull the ground from under a war over them. */
  private async checkNoOpenWars(guildId: string) {
    const held = await this.prisma.zone.findMany({ where: { guildId }, select: { code: true } });
    const open = await this.prisma.zoneWar.count({ where: { status: 'DECLARED', OR: [{ attackerGuildId: guildId }, { zoneCode: { in: held.map((zone) => zone.code) } }] } });
    if (open > 0) throw new PrerequisiteNotMetException('Không thể giải tán bang khi đang có chiến sự');
  }

  async kick(playerId: string, targetId: string) {
    const member = await this.leader(playerId);
    if (targetId === playerId) throw new PrerequisiteNotMetException('Hãy dùng rời bang');
    const target = await this.prisma.guildMember.findUnique({ where: { playerId: targetId }, include: { player: true } });
    if (!target || target.guildId !== member.guildId) throw new NotFoundException('Member not found');
    await this.prisma.$transaction(async (tx) => {
      await tx.guildMember.delete({ where: { playerId: targetId } });
      await tx.guildEvent.create({ data: { guildId: member.guildId, text: `${target.player.username} bị mời khỏi bang` } });
    });
    return { ok: true };
  }

  async donate(playerId: string, gold: number) {
    const { player, city } = await this.me(playerId);
    const member = await this.membership(playerId);
    await this.prisma.$transaction(async (tx) => {
      await this.resourceService.deductResources(city.id, { GOLD: gold }, tx);
      await tx.guild.update({ where: { id: member.guildId }, data: { treasury: { increment: gold } } });
      await tx.guildMember.update({ where: { playerId }, data: { contribution: { increment: gold } } });
      await tx.guildEvent.create({ data: { guildId: member.guildId, text: `${player.username} góp ${gold} vàng` } });
    });
    return { ok: true };
  }

  async upgrade(playerId: string) {
    const member = await this.leader(playerId);
    const config = await this.loadConfig();
    const guild = await this.prisma.guild.findUnique({ where: { id: member.guildId } });
    if (guild.level >= config.guilds.max_level) throw new PrerequisiteNotMetException('Bang hội đã đạt cấp tối đa');
    const cost = guildUpgradeCost(config, guild.level);
    // Conditional, so two clicks can't spend the treasury twice or raise two levels for one payment.
    const paid = await this.prisma.guild.updateMany({ where: { id: guild.id, level: guild.level, treasury: { gte: cost } }, data: { level: { increment: 1 }, treasury: { decrement: cost } } });
    if (paid.count === 0) throw new PrerequisiteNotMetException('Ngân khố không đủ vàng');
    await this.prisma.guildEvent.create({ data: { guildId: guild.id, text: `Bang hội lên cấp ${guild.level + 1}` } });
    return { ok: true };
  }

  /** Every contested zone with who holds it, any war over it, and what this player can do about it. */
  async zones(playerId: string) {
    const { player, city } = await this.me(playerId);
    await this.marchService.settle(city.id);
    const config = await this.loadConfig();
    const civ = player.civilization?.code;
    const member = await this.prisma.guildMember.findUnique({ where: { playerId } });
    if (member) await this.collectTreasury(member.guildId, config);
    const [zones, wars] = await Promise.all([
      this.prisma.zone.findMany({ include: { guild: { select: { name: true } } } }),
      this.prisma.zoneWar.findMany({ where: { status: 'DECLARED' }, include: { guild: { select: { name: true } } } }),
    ]);
    const guild = member ? await this.prisma.guild.findUnique({ where: { id: member.guildId }, include: { members: { include: { player: { select: { glory: true } } } } } }) : null;
    const usedToday = member ? await this.declaredToday(member.guildId) : 0;
    const openWar = member ? wars.find((war) => war.attackerGuildId === member.guildId) : null;
    const definitions = config.world.zones.definitions.map((definition) => {
      const zone = zones.find((row) => row.code === definition.code);
      const war = wars.find((row) => row.zoneCode === definition.code);
      const side = !war ? null : civ === war.attackerCiv ? 'ATTACK' : zone?.civilizationCode === civ ? 'DEFEND' : null;
      const center = zoneCenter(definition.code);
      return {
        code: definition.code,
        name: definition.name,
        difficulty: definition.difficulty,
        x: center.x,
        y: center.y,
        garrison: zoneGarrison(config, definition.code, Boolean(zone)),
        owner: zone ? { civilization: zone.civilizationCode, guildId: zone.guildId, guildName: zone.guild.name } : null,
        war: war ? { id: war.id, attackerGuild: war.guild.name, attackerCiv: war.attackerCiv, startsInSeconds: Math.max(0, Math.ceil((war.startsAt.getTime() - Date.now()) / 1000)), mySide: side } : null,
        declareBlock: this.declareBlock(config, definition.code, { member, guild, civ, zones, war, usedToday, openWar }),
        outpostBlock: this.outposts.buildBlock(config, zone, member),
      };
    });
    return {
      zones: definitions,
      outposts: await this.outposts.describeAll(city, player, config),
      outpostCost: config.outposts.cost_gold,
      declareGold: config.guilds.declare_gold,
    };
  }

  private declareBlock(config: any, code: string, state: any): string | null {
    const { member, guild, civ, zones, war, usedToday, openWar } = state;
    const rules = config.guilds;
    if (!member) return 'Cần ở trong một bang hội';
    if (member.role !== 'LEADER') return 'Chỉ bang chủ mới được tuyên chiến';
    if (war) return 'Vùng này đang có chiến sự';
    if (zones.find((zone) => zone.code === code)?.civilizationCode === civ) return 'Nước của bạn đã giữ vùng này';
    if (openWar) return 'Bang đang có một chiến sự khác';
    if (usedToday >= rules.declarations_per_day) return 'Hôm nay bang đã tuyên chiến rồi';
    if (guild.members.length < rules.min_members) return `Bang cần ít nhất ${rules.min_members} thành viên`;
    const glory = guild.members.reduce((sum, row) => sum + row.player.glory, 0);
    if (glory < rules.min_glory) return `Bang cần ${rules.min_glory} vinh quang`;
    if (guild.treasury < rules.declare_gold) return `Ngân khố cần ${rules.declare_gold} vàng`;
    const touching = provincesTouching(code, config.world.zones.touch_tiles);
    const ours = touching.some((other) => PLOTS.provinces[other].owner === civ || zones.find((zone) => zone.code === other)?.civilizationCode === civ);
    if (!ours) return 'Vùng này phải giáp đất của nước bạn';
    return null;
  }

  async declare(playerId: string, code: string) {
    const { player } = await this.me(playerId);
    await this.warService.resolveDue();
    const member = await this.leader(playerId);
    const config = await this.loadConfig();
    const definition = config.world.zones.definitions.find((candidate) => candidate.code === code);
    if (!definition) throw new NotFoundException('Zone not found');
    await this.collectTreasury(member.guildId, config);
    const [guild, zones, wars, usedToday] = await Promise.all([
      this.prisma.guild.findUnique({ where: { id: member.guildId }, include: { members: { include: { player: { select: { glory: true } } } } } }),
      this.prisma.zone.findMany(),
      this.prisma.zoneWar.findMany({ where: { status: 'DECLARED' } }),
      this.declaredToday(member.guildId),
    ]);
    const block = this.declareBlock(config, code, {
      member, guild, civ: player.civilization?.code, zones, usedToday,
      war: wars.find((row) => row.zoneCode === code),
      openWar: wars.find((row) => row.attackerGuildId === guild.id),
    });
    if (block) throw new PrerequisiteNotMetException(block);
    const startsAt = new Date(Date.now() + config.guilds.prep_seconds * 1000);
    return this.prisma.$transaction(async (tx) => {
      const paid = await tx.guild.updateMany({ where: { id: guild.id, treasury: { gte: config.guilds.declare_gold } }, data: { treasury: { decrement: config.guilds.declare_gold } } });
      if (paid.count === 0) throw new PrerequisiteNotMetException('Ngân khố không đủ vàng');
      let war;
      try {
        war = await tx.zoneWar.create({ data: { zoneCode: code, attackerGuildId: guild.id, attackerCiv: guild.civilizationCode, activeKey: code, startsAt } });
      } catch {
        // The unique key settles two guilds declaring on one zone at the same moment.
        throw new PrerequisiteNotMetException('Vùng này vừa bị bang khác tuyên chiến');
      }
      await tx.guildEvent.create({ data: { guildId: guild.id, text: `${player.username} tuyên chiến với ${definition.name}` } });
      return { id: war.id, startsAt };
    });
  }

  private declaredToday(guildId: string) {
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    return this.prisma.zoneWar.count({ where: { attackerGuildId: guildId, createdAt: { gte: midnight } } });
  }

  /** Each held zone pays the treasury by the hour, whenever someone next looks. */
  private async collectTreasury(guildId: string, config: any) {
    const zones = await this.prisma.zone.findMany({ where: { guildId } });
    for (const zone of zones) {
      const hours = Math.floor((Date.now() - zone.collectedAt.getTime()) / HOUR);
      if (hours < 1) continue;
      const next = new Date(zone.collectedAt.getTime() + hours * HOUR);
      await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.zone.updateMany({ where: { code: zone.code, collectedAt: zone.collectedAt }, data: { collectedAt: next } });
        if (claimed.count > 0) await tx.guild.update({ where: { id: guildId }, data: { treasury: { increment: hours * config.guilds.treasury_gold_per_zone_hour } } });
      });
    }
  }

  private async membership(playerId: string) {
    const member = await this.prisma.guildMember.findUnique({ where: { playerId } });
    if (!member) throw new PrerequisiteNotMetException('Bạn chưa ở trong bang hội nào');
    return member;
  }

  private async leader(playerId: string) {
    const member = await this.membership(playerId);
    if (member.role !== 'LEADER') throw new PrerequisiteNotMetException('Chỉ bang chủ mới làm được việc này');
    return member;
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
