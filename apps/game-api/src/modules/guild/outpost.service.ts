import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ResourceService } from '../resource/resource.service';
import { MarchService } from '../army/march.service';
import { PLOTS } from '../army/zones';
import { PrerequisiteNotMetException } from '../../common/exceptions/game.exceptions';
import { outpostLimit, tileDistance } from '../progression/progression.rules';

/**
 * The wiki's outposts are small second cities with their own buildings. Here they're a place on the
 * map instead: a shorter road for armies, a trickle of resources, and a garrison to fight over.
 */
@Injectable()
export class OutpostService {
  constructor(
    private prisma: PrismaService,
    private resourceService: ResourceService,
    private marchService: MarchService,
  ) {}

  buildBlock(_config: any, zone: any, member: any): string | null {
    if (!member) return 'Cần ở trong một bang hội';
    if (!zone || zone.guildId !== member.guildId) return 'Bang của bạn phải giữ vùng này';
    return null;
  }

  /** Every outpost on the map. Only the owner sees the garrison and what's waiting to collect. */
  async describeAll(city: any, player: any, config: any) {
    const rows = await this.prisma.outpost.findMany({ include: { city: { include: { player: { include: { civilization: true } } } } } });
    const civ = player.civilization?.code;
    return Promise.all(rows.map(async (outpost) => {
      const mine = outpost.cityId === city.id;
      return {
        id: outpost.id,
        name: outpost.name,
        x: outpost.x,
        y: outpost.y,
        zoneCode: outpost.zoneCode,
        loyalty: outpost.loyalty,
        owner: outpost.city.player.username,
        civilization: outpost.city.player.civilization?.code ?? null,
        mine,
        garrison: mine ? outpost.garrison : null,
        stored: mine ? this.stored(outpost, config) : null,
        reinforceGoldPerPoint: config.outposts.reinforce_gold_per_point,
        attackBlock: mine ? 'Tiền đồn của bạn' : await this.marchService.outpostBlock(outpost, civ, config),
      };
    }));
  }

  private stored(outpost: { collectedAt: Date }, config: any): Record<string, number> {
    const rules = config.outposts;
    const hours = Math.min(rules.max_stored_hours, (Date.now() - outpost.collectedAt.getTime()) / (3600 * 1000));
    return Object.fromEntries(Object.entries<number>(rules.production_per_hour).map(([code, rate]) => [code, Math.floor(rate * hours)]));
  }

  async build(playerId: string, zoneCode: string) {
    const { player, city } = await this.me(playerId);
    const config = await this.loadConfig();
    if (!config.world.zones.definitions.some((definition) => definition.code === zoneCode)) throw new NotFoundException('Zone not found');
    const member = await this.prisma.guildMember.findUnique({ where: { playerId } });
    const zone = await this.prisma.zone.findUnique({ where: { code: zoneCode } });
    const block = this.buildBlock(config, zone, member);
    if (block) throw new PrerequisiteNotMetException(block);

    const owned = await this.prisma.outpost.count({ where: { cityId: city.id } });
    if (owned >= outpostLimit(config, player.glory)) {
      const next = config.outposts.glory_required[owned];
      throw new PrerequisiteNotMetException(next === undefined ? 'Đã đủ số tiền đồn tối đa' : `Cần ${next} vinh quang để có tiền đồn thứ ${owned + 1}`);
    }
    const home = await this.marchService.ensureCoordinates(city.id);
    const [cities, outposts] = await Promise.all([
      this.prisma.city.findMany({ where: { worldX: { not: null } }, select: { worldX: true, worldY: true } }),
      this.prisma.outpost.findMany({ select: { x: true, y: true } }),
    ]);
    const taken = new Set([
      ...cities.map((row) => `${row.worldX}:${row.worldY}`),
      ...outposts.map((row) => `${row.x}:${row.y}`),
      ...config.npc_enemies.definitions.map((camp) => `${camp.x}:${camp.y}`),
    ]);
    const free = PLOTS.provinces[zoneCode].plots.filter(([x, y]) => !taken.has(`${x}:${y}`));
    if (free.length === 0) throw new PrerequisiteNotMetException('Vùng này đã hết chỗ trống');
    const [x, y] = free.reduce((best, plot) => (tileDistance(home.x, home.y, plot[0], plot[1]) < tileDistance(home.x, home.y, best[0], best[1]) ? plot : best));
    const name = config.world.zones.definitions.find((definition) => definition.code === zoneCode).name;
    return this.prisma.$transaction(async (tx) => {
      await this.resourceService.deductResources(city.id, { GOLD: config.outposts.cost_gold }, tx);
      const outpost = await tx.outpost.create({ data: { cityId: city.id, name: `${name} (${player.username})`, x, y, zoneCode } });
      await tx.guildEvent.create({ data: { guildId: member.guildId, text: `${player.username} dựng tiền đồn ở ${name}` } });
      return { id: outpost.id, x, y };
    });
  }

  async collect(playerId: string, id: string) {
    const { city, outpost, config } = await this.owned(playerId, id);
    const amounts = this.stored(outpost, config);
    if (Object.values(amounts).every((amount) => amount <= 0)) throw new PrerequisiteNotMetException('Chưa có gì để thu');
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.outpost.updateMany({ where: { id, collectedAt: outpost.collectedAt }, data: { collectedAt: new Date() } });
      if (claimed.count === 0) throw new PrerequisiteNotMetException('Vừa thu rồi');
      await this.resourceService.addResources(city.id, amounts, 'OUTPOST', id, tx);
    });
    return { granted: amounts };
  }

  /** The wiki's donating to raise loyalty, which is how an owner holds on between attacks. */
  async reinforce(playerId: string, id: string, points: number) {
    const { city, outpost, config } = await this.owned(playerId, id);
    const add = Math.min(points, 100 - outpost.loyalty);
    if (add <= 0) throw new PrerequisiteNotMetException('Lòng trung thành đã đầy');
    await this.prisma.$transaction(async (tx) => {
      await this.resourceService.deductResources(city.id, { GOLD: add * config.outposts.reinforce_gold_per_point }, tx);
      await tx.outpost.update({ where: { id }, data: { loyalty: { increment: add } } });
    });
    return { loyalty: outpost.loyalty + add };
  }

  /** Moving troops is instant, so it isn't allowed with an attack on the way: that would dodge it. */
  private async checkNoAttackComing(cityId: string) {
    const coming = await this.prisma.march.count({ where: { targetCityId: cityId, status: 'MARCHING' } });
    if (coming > 0) throw new PrerequisiteNotMetException('Đang có quân địch kéo đến, không thể chuyển quân');
  }

  private checkUnits(units: Record<string, number>) {
    const rows = Object.entries(units ?? {}).filter(([, quantity]) => quantity !== 0);
    if (rows.length === 0 || rows.some(([, quantity]) => !Number.isInteger(quantity) || quantity < 0)) throw new BadRequestException('Số lính không hợp lệ');
    return rows;
  }

  async station(playerId: string, id: string, units: Record<string, number>) {
    const { city, outpost, config } = await this.owned(playerId, id);
    const rows = this.checkUnits(units);
    await this.checkNoAttackComing(city.id);
    const garrison = { ...(outpost.garrison as Record<string, number>) };
    const total = Object.values(garrison).reduce((sum, quantity) => sum + quantity, 0) + rows.reduce((sum, [, quantity]) => sum + quantity, 0);
    if (total > config.outposts.max_garrison) throw new PrerequisiteNotMetException(`Tiền đồn chứa tối đa ${config.outposts.max_garrison} lính`);
    await this.prisma.$transaction(async (tx) => {
      for (const [unitCode, quantity] of rows) {
        const taken = await tx.armyUnit.updateMany({ where: { cityId: city.id, unitCode, quantity: { gte: quantity } }, data: { quantity: { decrement: quantity } } });
        if (taken.count === 0) throw new PrerequisiteNotMetException('Trong thành không đủ lính');
        garrison[unitCode] = (garrison[unitCode] ?? 0) + quantity;
      }
      // Against the garrison as read, so a battle or another order at the same moment isn't overwritten.
      const claimed = await tx.outpost.updateMany({ where: { id, cityId: city.id, garrison: { equals: outpost.garrison as any } }, data: { garrison } });
      if (claimed.count === 0) throw new PrerequisiteNotMetException('Tiền đồn vừa thay đổi, hãy thử lại');
    });
    return { garrison };
  }

  async recall(playerId: string, id: string, units: Record<string, number>) {
    const { city, outpost } = await this.owned(playerId, id);
    const rows = this.checkUnits(units);
    await this.checkNoAttackComing(city.id);
    const garrison = { ...(outpost.garrison as Record<string, number>) };
    for (const [unitCode, quantity] of rows) {
      if ((garrison[unitCode] ?? 0) < quantity) throw new PrerequisiteNotMetException('Tiền đồn không đủ lính');
      garrison[unitCode] -= quantity;
    }
    await this.prisma.$transaction(async (tx) => {
      // The garrison as read is the condition, so two recalls can't both take the same soldiers.
      const claimed = await tx.outpost.updateMany({ where: { id, cityId: city.id, garrison: { equals: outpost.garrison as any } }, data: { garrison } });
      if (claimed.count === 0) throw new PrerequisiteNotMetException('Tiền đồn vừa thay đổi, hãy thử lại');
      for (const [unitCode, quantity] of rows) {
        await tx.armyUnit.upsert({
          where: { cityId_unitCode: { cityId: city.id, unitCode } },
          update: { quantity: { increment: quantity } },
          create: { cityId: city.id, unitCode, quantity },
        });
      }
    });
    return { garrison };
  }

  private async owned(playerId: string, id: string) {
    const { city } = await this.me(playerId);
    const outpost = await this.prisma.outpost.findFirst({ where: { id, cityId: city.id } });
    if (!outpost) throw new NotFoundException('Outpost not found');
    return { city, outpost, config: await this.loadConfig() };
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
