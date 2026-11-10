import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ResourceService } from '../resource/resource.service';
import { MarchService } from '../army/march.service';
import { isLand } from '../army/zones';
import { PrerequisiteNotMetException } from '../../common/exceptions/game.exceptions';
import { agentOffers, nextOffersInSeconds } from '../hero/agent-offers';
import { namesInCity } from '../hero/character-names';
import { agentSlots, heroExpToNext, heroGainExp, templeInfluence, templeLimit, templeRadius, territoryBonus, territoryMap, tileDistance } from '../progression/progression.rules';

const ATTRIBUTES = ['pray', 'missionize', 'defame', 'pious'] as const;

@Injectable()
export class ReligionService {
  constructor(
    private prisma: PrismaService,
    private resourceService: ResourceService,
    private marchService: MarchService,
  ) {}

  /** Worship adds spirit with time and defaming finishes, whenever anyone next looks. Land follows. */
  private async settle(config: any) {
    const rules = config.religion;
    const now = new Date();

    const worshipping = await this.prisma.temple.findMany({ where: { worshipUntil: { not: null } } });
    for (const temple of worshipping) {
      const end = temple.worshipUntil < now ? temple.worshipUntil : now;
      const hours = Math.max(0, (end.getTime() - temple.settledAt.getTime()) / 3600000) * rules.time_scale;
      const missionary = await this.prisma.agent.findFirst({ where: { templeId: temple.id, kind: 'MISSIONARY' } });
      const worship = rules.worship[temple.worshipType];
      const pray = (missionary?.attributes as any)?.pray ?? 0;
      const rate = worship.spirit_per_hour * (1 + (missionary ? rules.missionary_speed_bonus : 0) + pray * rules.pray_bonus);
      const finished = temple.worshipUntil <= now;
      // Against the time read, so concurrent readers can't both add the same hours.
      const claimed = await this.prisma.temple.updateMany({
        where: { id: temple.id, settledAt: temple.settledAt },
        data: {
          spirit: Math.min(rules.max_spirit, temple.spirit + rate * hours),
          settledAt: now,
          ...(finished ? { worshipUntil: null, worshipType: null } : {}),
        },
      });
      if (claimed.count > 0 && missionary) await this.giveExp(missionary, Math.floor(rules.exp_per_hour * hours), config);
    }

    const returning = await this.prisma.agent.findMany({ where: { kind: 'MISSIONARY', defameId: { not: null }, busyUntil: { lte: now } } });
    for (const missionary of returning) {
      const claimed = await this.prisma.agent.updateMany({ where: { id: missionary.id, defameId: missionary.defameId }, data: { defameId: null, busyUntil: null } });
      if (claimed.count === 0) continue;
      const target = await this.prisma.temple.findUnique({ where: { id: missionary.defameId } });
      if (!target) continue;
      const guard = await this.prisma.agent.findFirst({ where: { templeId: target.id, kind: 'MISSIONARY' } });
      const attacker = await this.prisma.city.findUnique({ where: { id: missionary.cityId }, include: { player: true } });
      const skill = (missionary.attributes as any).defame ?? 0;
      const piety = (guard?.attributes as any)?.pious ?? 0;
      const damage = rules.defame_base * (1 + skill * rules.defame_bonus) * Math.max(0.1, 1 - piety * rules.pious_defense);
      await this.prisma.temple.update({
        where: { id: target.id },
        data: { spirit: Math.max(0, target.spirit - damage), defamedBy: attacker.player.username, defamedAt: now },
      });
    }

    return this.recomputeTerritory(config);
  }

  private async giveExp(missionary: any, exp: number, config: any) {
    if (exp <= 0) return;
    const gained = heroGainExp({ heroes: { ...config.heroes, max_level: config.agents.max_level } }, missionary, exp);
    await this.prisma.agent.update({ where: { id: missionary.id }, data: { level: gained.level, exp: gained.exp, unspent: { increment: gained.points } } });
  }

  /** Every temple's reach, the land each player ends up with, and each player's stored count. */
  private async recomputeTerritory(config: any) {
    const temples = await this.prisma.temple.findMany({ include: { city: { include: { research: true } } } });
    const agents = await this.prisma.agent.findMany({ where: { kind: 'MISSIONARY', templeId: { not: null } } });
    const fields = temples.map((temple) => {
      const missionary = agents.find((agent) => agent.templeId === temple.id);
      const influence = templeInfluence(config, temple.city.research, (missionary?.attributes as any)?.missionize ?? 0);
      return { temple, influence, radius: templeRadius(config, temple.spirit, influence) };
    });
    const land = territoryMap(fields.map(({ temple, radius }) => ({ owner: temple.cityId, x: temple.x, y: temple.y, radius, spirit: temple.spirit })), isLand);
    const counts = new Map<string, number>();
    for (const owner of land.values()) counts.set(owner, (counts.get(owner) ?? 0) + 1);
    const cityIds = [...new Set(temples.map((temple) => temple.cityId))];
    const cities = await this.prisma.city.findMany({ where: { id: { in: cityIds } }, select: { id: true, playerId: true, player: { select: { territory: true } } } });
    for (const city of cities) {
      const count = counts.get(city.id) ?? 0;
      if (count !== city.player.territory) await this.prisma.player.update({ where: { id: city.playerId }, data: { territory: count } });
    }
    return { land, fields };
  }

  async overview(playerId: string) {
    const { player, city, config } = await this.context(playerId);
    await this.ensureHomeTemple(city);
    const { land, fields } = await this.settle(config);
    const fresh = await this.prisma.player.findUnique({ where: { id: playerId } });
    const level = this.holyLevel(city);
    const missionaries = await this.prisma.agent.findMany({ where: { cityId: city.id, kind: 'MISSIONARY' }, orderBy: { createdAt: 'asc' } });
    const hired = new Set(missionaries.map((row) => row.offerKey).filter(Boolean));
    const mineField = fields.filter(({ temple }) => temple.cityId === city.id);
    const civ = await this.civOf(fields.map(({ temple }) => temple.cityId));
    const others = await this.prisma.city.findMany({ where: { id: { not: city.id }, worldX: { not: null } }, include: { player: { include: { civilization: true } } } });
    const taxes = await this.prisma.taxRecord.findMany({ where: { cityId: city.id, collectedAt: { gte: new Date(Date.now() - config.religion.tax_cooldown_seconds * 1000) } } });
    const owned = await this.prisma.temple.count({ where: { cityId: city.id, isHome: false } });
    return {
      level,
      slots: agentSlots(config, level),
      territory: fresh.territory,
      bonus: territoryBonus(config, fresh.territory),
      nextTier: config.religion.territory_tiers.find(([from]) => from > fresh.territory) ?? null,
      templeLimit: templeLimit(config, player.glory),
      templeCount: owned,
      templeGold: config.religion.temple_gold,
      worshipSeconds: config.religion.worship_seconds,
      worship: config.religion.worship,
      nextOffersInSeconds: nextOffersInSeconds(),
      offers: level > 0 ? agentOffers(config, { ...city, player }, 'MISSIONARY', level, hired, await namesInCity(this.prisma, city.id), [...ATTRIBUTES]) : [],
      missionaries: missionaries.map((missionary) => ({
        id: missionary.id,
        name: missionary.name,
        gender: missionary.gender,
        rarity: missionary.rarity,
        rarityName: config.heroes.rarities[missionary.rarity].name,
        level: missionary.level,
        exp: missionary.exp,
        expToNext: heroExpToNext(missionary.level),
        unspent: Math.floor(missionary.unspent),
        attributes: missionary.attributes,
        templeId: missionary.templeId,
        busySeconds: missionary.busyUntil ? Math.max(0, Math.ceil((missionary.busyUntil.getTime() - Date.now()) / 1000)) : 0,
      })),
      temples: mineField.map(({ temple, influence, radius }) => ({
        id: temple.id,
        x: temple.x,
        y: temple.y,
        isHome: temple.isHome,
        spirit: Math.floor(temple.spirit),
        influence,
        radius,
        worshipType: temple.worshipType,
        worshipSeconds: temple.worshipUntil ? Math.max(0, Math.ceil((temple.worshipUntil.getTime() - Date.now()) / 1000)) : 0,
        defamedBy: temple.defamedBy,
        defamedAt: temple.defamedAt,
      })),
      /** Everyone's temples, for the map. */
      world: fields.map(({ temple, radius }) => {
        const mine = temple.cityId === city.id;
        const tile = land.get(`${temple.x}:${temple.y}`);
        return {
          id: temple.id,
          x: temple.x,
          y: temple.y,
          radius,
          mine,
          isHome: temple.isHome,
          owner: temple.city.name,
          civilization: civ.get(temple.cityId) ?? null,
          spirit: Math.floor(temple.spirit),
          defameBlock: mine ? 'Đền của bạn' : this.defameBlock(temple, civ.get(temple.cityId), player.civilization?.code, mineField, config),
          destroyBlock: mine ? (temple.isHome ? 'Không thể phá thánh đường trong thành' : null) : temple.isHome ? 'Không thể phá thánh đường trong thành' : temple.spirit > 0 ? 'Đền còn linh lực' : tile === city.id ? null : 'Đất của đền chưa thuộc về bạn',
        };
      }),
      /** Rival cities standing on this player's land, which the wiki lets them tax. */
      taxable: others
        .filter((other) => land.get(`${other.worldX}:${other.worldY}`) === city.id)
        .map((other) => ({ cityId: other.id, name: other.name, owner: other.player.username, x: other.worldX, y: other.worldY, ready: !taxes.some((row) => row.targetCityId === other.id) })),
      taxGold: config.religion.tax_gold,
    };
  }

  private defameBlock(temple: any, theirCiv: string | undefined, myCiv: string | undefined, mine: { temple: any; radius: number }[], config: any): string | null {
    if (theirCiv === myCiv) return 'Không thể phỉ báng đền cùng nước';
    const near = mine.some(({ temple: own, radius }) => tileDistance(own.x, own.y, temple.x, temple.y) <= radius + config.religion.defame_reach);
    return near ? null : 'Đền này ngoài tầm ảnh hưởng của bạn';
  }

  private async civOf(cityIds: string[]) {
    const cities = await this.prisma.city.findMany({ where: { id: { in: cityIds } }, select: { id: true, player: { select: { civilization: { select: { code: true } } } } } });
    return new Map(cities.map((city) => [city.id, city.player.civilization?.code]));
  }

  /** The Holy Place in town is the first temple: where worship starts, and it can't be destroyed. */
  private async ensureHomeTemple(city: any) {
    if (this.holyLevel(city) <= 0) return;
    if (await this.prisma.temple.findFirst({ where: { cityId: city.id, isHome: true } })) return;
    const home = await this.marchService.ensureCoordinates(city.id);
    await this.prisma.temple.upsert({ where: { x_y: { x: home.x, y: home.y } }, update: {}, create: { cityId: city.id, x: home.x, y: home.y, isHome: true } });
  }

  async hire(playerId: string, offerKey: string) {
    const { player, city, config } = await this.context(playerId);
    const level = this.holyLevel(city);
    if (level <= 0) throw new PrerequisiteNotMetException('Cần xây Thánh Đường');
    const existing = await this.prisma.agent.findMany({ where: { cityId: city.id, kind: 'MISSIONARY' }, select: { offerKey: true } });
    if (existing.length >= agentSlots(config, level)) throw new PrerequisiteNotMetException('Thánh Đường đã hết chỗ, hãy nâng cấp');
    const offer = agentOffers(config, { ...city, player }, 'MISSIONARY', level, new Set(existing.map((row) => row.offerKey)), await namesInCity(this.prisma, city.id), [...ATTRIBUTES]).find((candidate) => candidate.offerKey === offerKey);
    if (!offer) throw new NotFoundException('Giáo sĩ này không còn ở đây');
    await this.prisma.$transaction(async (tx) => {
      await this.resourceService.deductResources(city.id, { GOLD: offer.gold }, tx);
      await tx.agent.create({ data: { cityId: city.id, kind: 'MISSIONARY', name: offer.name, gender: offer.gender, rarity: offer.rarity, offerKey, attributes: offer.attributes } });
    });
    return { ok: true };
  }

  async spendPoints(playerId: string, id: string, points: Partial<Record<(typeof ATTRIBUTES)[number], number>>) {
    const { city } = await this.context(playerId);
    const missionary = await this.prisma.agent.findFirst({ where: { id, cityId: city.id, kind: 'MISSIONARY' } });
    if (!missionary) throw new NotFoundException('Missionary not found');
    const spend = ATTRIBUTES.reduce((sum, name) => sum + (points[name] ?? 0), 0);
    if (spend <= 0) throw new BadRequestException('Chưa chọn điểm để cộng');
    const attributes = { ...(missionary.attributes as any) };
    for (const name of ATTRIBUTES) attributes[name] = (attributes[name] ?? 0) + (points[name] ?? 0);
    const done = await this.prisma.agent.updateMany({ where: { id, unspent: { gte: spend }, attributes: { equals: missionary.attributes as any } }, data: { unspent: { decrement: spend }, attributes } });
    if (done.count === 0) throw new PrerequisiteNotMetException('Không đủ điểm');
    return { attributes };
  }

  /** Temples go up on land already held, each needing a free missionary, as on the wiki. */
  async build(playerId: string, x: number, y: number, missionaryId: string) {
    const { player, city, config } = await this.context(playerId);
    const { land } = await this.settle(config);
    if (!isLand(x, y)) throw new PrerequisiteNotMetException('Chỉ xây được trên đất liền');
    if (land.get(`${x}:${y}`) !== city.id) throw new PrerequisiteNotMetException('Ô này chưa thuộc lãnh thổ của bạn');
    const count = await this.prisma.temple.count({ where: { cityId: city.id, isHome: false } });
    if (count >= templeLimit(config, player.glory)) throw new PrerequisiteNotMetException('Cần thêm vinh quang để xây thêm đền');
    const missionary = await this.freeMissionary(city.id, missionaryId);
    const occupied = await Promise.all([
      this.prisma.temple.count({ where: { x, y } }),
      this.prisma.city.count({ where: { worldX: x, worldY: y } }),
      this.prisma.outpost.count({ where: { x, y } }),
    ]);
    if (occupied.some(Boolean) || config.npc_enemies.definitions.some((camp) => camp.x === x && camp.y === y)) throw new PrerequisiteNotMetException('Ô này đã có công trình');
    return this.prisma.$transaction(async (tx) => {
      await this.resourceService.deductResources(city.id, { GOLD: config.religion.temple_gold }, tx);
      const temple = await tx.temple.create({ data: { cityId: city.id, x, y } });
      await tx.agent.update({ where: { id: missionary.id }, data: { templeId: temple.id } });
      return { id: temple.id };
    });
  }

  private async freeMissionary(cityId: string, id: string) {
    const missionary = await this.prisma.agent.findFirst({ where: { id, cityId, kind: 'MISSIONARY' } });
    if (!missionary) throw new NotFoundException('Missionary not found');
    if (missionary.templeId) throw new PrerequisiteNotMetException('Giáo sĩ đang phục vụ ở một đền');
    if (missionary.defameId) throw new PrerequisiteNotMetException('Giáo sĩ đang đi xa');
    return missionary;
  }

  async assign(playerId: string, templeId: string, missionaryId: string | null) {
    const { city, config } = await this.context(playerId);
    const temple = await this.ownTemple(city.id, templeId);
    await this.settle(config);
    await this.prisma.$transaction(async (tx) => {
      await tx.agent.updateMany({ where: { cityId: city.id, templeId: temple.id }, data: { templeId: null } });
      if (missionaryId) {
        await this.freeMissionary(city.id, missionaryId);
        const taken = await tx.agent.updateMany({ where: { id: missionaryId, templeId: null, defameId: null }, data: { templeId: temple.id } });
        if (taken.count === 0) throw new PrerequisiteNotMetException('Giáo sĩ vừa được giao việc khác');
      }
    });
    return { ok: true };
  }

  async worship(playerId: string, templeId: string, type: string) {
    const { city, config } = await this.context(playerId);
    const rule = config.religion.worship[type];
    if (!rule) throw new BadRequestException('Unknown worship');
    await this.settle(config);
    const temple = await this.ownTemple(city.id, templeId);
    if (temple.worshipUntil) throw new PrerequisiteNotMetException('Đền đang làm lễ');
    await this.prisma.$transaction(async (tx) => {
      const started = await tx.temple.updateMany({
        where: { id: temple.id, worshipUntil: null },
        data: { worshipType: type, worshipUntil: new Date(Date.now() + config.religion.worship_seconds * 1000), settledAt: new Date() },
      });
      if (started.count === 0) throw new PrerequisiteNotMetException('Đền đang làm lễ');
      await this.resourceService.deductResources(city.id, { GOLD: rule.gold }, tx);
    });
    return { ok: true };
  }

  async defame(playerId: string, templeId: string, missionaryId: string) {
    const { player, city, config } = await this.context(playerId);
    const { fields } = await this.settle(config);
    const target = await this.prisma.temple.findUnique({ where: { id: templeId } });
    if (!target) throw new NotFoundException('Temple not found');
    if (target.cityId === city.id) throw new PrerequisiteNotMetException('Đền của bạn');
    const civ = await this.civOf([target.cityId]);
    const block = this.defameBlock(target, civ.get(target.cityId), player.civilization?.code, fields.filter(({ temple }) => temple.cityId === city.id), config);
    if (block) throw new PrerequisiteNotMetException(block);
    await this.freeMissionary(city.id, missionaryId);
    const sent = await this.prisma.agent.updateMany({
      where: { id: missionaryId, templeId: null, defameId: null },
      data: { defameId: templeId, busyUntil: new Date(Date.now() + config.religion.defame_seconds * 1000) },
    });
    if (sent.count === 0) throw new PrerequisiteNotMetException('Giáo sĩ vừa được giao việc khác');
    return { ok: true };
  }

  async destroy(playerId: string, templeId: string) {
    const { city, config } = await this.context(playerId);
    const { land } = await this.settle(config);
    const temple = await this.prisma.temple.findUnique({ where: { id: templeId } });
    if (!temple) throw new NotFoundException('Temple not found');
    if (temple.isHome) throw new PrerequisiteNotMetException('Không thể phá thánh đường trong thành');
    if (temple.cityId !== city.id) {
      if (temple.spirit > 0) throw new PrerequisiteNotMetException('Đền còn linh lực, hãy phỉ báng trước');
      if (land.get(`${temple.x}:${temple.y}`) !== city.id) throw new PrerequisiteNotMetException('Đất của đền chưa thuộc về bạn');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.agent.updateMany({ where: { templeId: temple.id }, data: { templeId: null } });
      await tx.agent.updateMany({ where: { defameId: temple.id }, data: { defameId: null, busyUntil: null } });
      await tx.temple.delete({ where: { id: temple.id } });
    });
    await this.recomputeTerritory(config);
    return { ok: true };
  }

  /** Taxing a rival city on your land, once a day. The gold is the land's yield, not taken from them. */
  async tax(playerId: string, targetCityId: string) {
    const { city, config } = await this.context(playerId);
    const { land } = await this.settle(config);
    const target = await this.prisma.city.findUnique({ where: { id: targetCityId } });
    if (!target || target.id === city.id) throw new NotFoundException('City not found');
    if (land.get(`${target.worldX}:${target.worldY}`) !== city.id) throw new PrerequisiteNotMetException('Thành này không nằm trên đất của bạn');
    const since = new Date(Date.now() - config.religion.tax_cooldown_seconds * 1000);
    if (await this.prisma.taxRecord.count({ where: { cityId: city.id, targetCityId, collectedAt: { gte: since } } })) throw new PrerequisiteNotMetException('Hôm nay đã thu thuế thành này');
    await this.prisma.$transaction(async (tx) => {
      await tx.taxRecord.create({ data: { cityId: city.id, targetCityId } });
      await this.resourceService.addResources(city.id, { GOLD: config.religion.tax_gold }, 'TAX', targetCityId, tx);
    });
    return { gold: config.religion.tax_gold };
  }

  private async ownTemple(cityId: string, id: string) {
    const temple = await this.prisma.temple.findFirst({ where: { id, cityId } });
    if (!temple) throw new NotFoundException('Temple not found');
    return temple;
  }

  private holyLevel(city: { buildings: { buildingCode: string; level: number }[] }) {
    return city.buildings.filter((building) => building.buildingCode === 'HOLY_PLACE').reduce((max, building) => Math.max(max, building.level), 0);
  }

  private async context(playerId: string) {
    const player = await this.prisma.player.findUnique({ where: { id: playerId }, include: { civilization: true, city: { include: { buildings: true, research: true } } } });
    if (!player?.city) throw new NotFoundException('City not found');
    const version = await this.prisma.gameConfigVersion.findFirst({ where: { status: 'ACTIVE' }, orderBy: { version: 'desc' } });
    return { player, city: player.city, config: version.config as any };
  }
}
