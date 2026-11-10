import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ResourceService } from '../resource/resource.service';
import { MarchService } from '../army/march.service';
import { PrerequisiteNotMetException } from '../../common/exceptions/game.exceptions';
import { agentOffers, nextOffersInSeconds } from '../hero/agent-offers';
import { namesInCity } from '../hero/character-names';
import { agentSlots, heroExpToNext, heroGainExp, merchantCapacity, merchantReach, nationBonus, tileDistance, tradeSale, tradeSeconds } from '../progression/progression.rules';

const HOME = 'HOME';

interface Cargo {
  good: string;
  quantity: number;
  /** Where it was bought: a sale is worth more the further it's carried. */
  x: number;
  y: number;
}

@Injectable()
export class TradeService {
  constructor(
    private prisma: PrismaService,
    private resourceService: ResourceService,
    private marchService: MarchService,
  ) {}

  /** Merchants arrive whenever someone next looks, like every other queue. */
  private async settle(cityId: string) {
    const due = await this.prisma.agent.findMany({ where: { cityId, kind: 'MERCHANT', toPlace: { not: null }, arrivesAt: { lte: new Date() } } });
    for (const merchant of due) {
      await this.prisma.agent.updateMany({
        where: { id: merchant.id, toPlace: merchant.toPlace },
        data: { location: merchant.toPlace === HOME ? null : merchant.toPlace, toPlace: null, departedAt: null, arrivesAt: null, fromX: null, fromY: null },
      });
    }
  }

  async overview(playerId: string) {
    const { city, player, config } = await this.context(playerId);
    await this.settle(city.id);
    const home = await this.marchService.ensureCoordinates(city.id);
    const level = this.postLevel(city);
    const merchants = await this.prisma.agent.findMany({ where: { cityId: city.id, kind: 'MERCHANT' }, orderBy: { createdAt: 'asc' } });
    const hired = new Set(merchants.map((merchant) => merchant.offerKey).filter(Boolean));
    return {
      level,
      slots: agentSlots(config, level),
      home,
      goods: config.trade.goods,
      places: config.trade.places,
      offers: level > 0 ? agentOffers(config, { ...city, player }, 'MERCHANT', level, hired, await namesInCity(this.prisma, city.id)) : [],
      nextOffersInSeconds: nextOffersInSeconds(),
      merchants: merchants.map((merchant) => this.describe(merchant, player, home, config)),
    };
  }

  private describe(merchant: any, player: any, home: { x: number; y: number }, config: any) {
    const here = this.point(merchant.location ?? HOME, home, config);
    const cargo = merchant.cargo as unknown as Cargo[];
    const place = config.trade.places.find((candidate) => candidate.code === merchant.location);
    const reach = merchantReach(config, merchant.level);
    return {
      id: merchant.id,
      name: merchant.name,
      gender: merchant.gender,
      rarity: merchant.rarity,
      rarityName: config.heroes.rarities[merchant.rarity].name,
      level: merchant.level,
      exp: merchant.exp,
      expToNext: heroExpToNext(merchant.level),
      gold: merchant.gold,
      capacity: this.capacity(merchant, player, config),
      load: this.weight(cargo, config),
      cargo: cargo.map((row) => {
        const good = config.trade.goods.find((candidate) => candidate.code === row.good);
        return {
          ...row,
          name: good?.name ?? row.good,
          // What it fetches here, for a merchant deciding whether to sell or carry on.
          saleEach: place?.kind === 'CITY' ? tradeSale(config, good.price, tileDistance(row.x, row.y, place.x, place.y)) : null,
          price: good?.price ?? 0,
        };
      }),
      location: merchant.location,
      locationName: merchant.toPlace ? null : place?.name ?? 'Thành của bạn',
      canSell: place?.kind === 'CITY',
      travelling: merchant.toPlace ? {
        to: merchant.toPlace,
        toName: merchant.toPlace === HOME ? 'Thành của bạn' : config.trade.places.find((candidate) => candidate.code === merchant.toPlace)?.name,
        remainingSeconds: Math.max(0, Math.ceil((merchant.arrivesAt.getTime() - Date.now()) / 1000)),
        from: { x: merchant.fromX, y: merchant.fromY },
        departedAt: merchant.departedAt,
        arrivesAt: merchant.arrivesAt,
      } : null,
      x: here.x,
      y: here.y,
      reach,
      destinations: merchant.toPlace ? [] : [
        ...(merchant.location ? [{ code: HOME, name: 'Về thành', distance: Math.round(tileDistance(here.x, here.y, home.x, home.y)), seconds: tradeSeconds(config, tileDistance(here.x, here.y, home.x, home.y)) }] : []),
        ...config.trade.places
          .filter((candidate) => candidate.code !== merchant.location && tileDistance(here.x, here.y, candidate.x, candidate.y) <= reach)
          .map((candidate) => {
            const distance = tileDistance(here.x, here.y, candidate.x, candidate.y);
            return { code: candidate.code, name: candidate.name, kind: candidate.kind, distance: Math.round(distance), seconds: tradeSeconds(config, distance) };
          })
          .sort((a, b) => a.distance - b.distance),
      ],
    };
  }

  private capacity(merchant: any, player: any, config: any) {
    return merchantCapacity(config, merchant, nationBonus(config, player, 'PERSIA'));
  }

  private weight(cargo: Cargo[], config: any) {
    return cargo.reduce((sum, row) => sum + row.quantity * (config.trade.goods.find((good) => good.code === row.good)?.weight ?? 0), 0);
  }

  private point(code: string, home: { x: number; y: number }, config: any) {
    if (code === HOME) return home;
    const place = config.trade.places.find((candidate) => candidate.code === code);
    if (!place) throw new NotFoundException('Place not found');
    return place;
  }

  async hire(playerId: string, offerKey: string) {
    const { city, player, config } = await this.context(playerId);
    const level = this.postLevel(city);
    if (level <= 0) throw new PrerequisiteNotMetException('Cần xây Trạm Buôn');
    const merchants = await this.prisma.agent.findMany({ where: { cityId: city.id, kind: 'MERCHANT' }, select: { offerKey: true } });
    if (merchants.length >= agentSlots(config, level)) throw new PrerequisiteNotMetException('Trạm Buôn đã hết chỗ, hãy nâng cấp');
    const offer = agentOffers(config, { ...city, player }, 'MERCHANT', level, new Set(merchants.map((row) => row.offerKey)), await namesInCity(this.prisma, city.id)).find((candidate) => candidate.offerKey === offerKey);
    if (!offer) throw new NotFoundException('Thương nhân này không còn ở đây');
    await this.prisma.$transaction(async (tx) => {
      await this.resourceService.deductResources(city.id, { GOLD: offer.gold }, tx);
      await tx.agent.create({ data: { cityId: city.id, kind: 'MERCHANT', name: offer.name, gender: offer.gender, rarity: offer.rarity, offerKey } });
    });
    return { ok: true };
  }

  async load(playerId: string, id: string, gold: number) {
    const { city, merchant } = await this.merchantAt(playerId, id);
    this.mustBeHome(merchant);
    await this.prisma.$transaction(async (tx) => {
      await this.resourceService.deductResources(city.id, { GOLD: gold }, tx);
      await tx.agent.update({ where: { id }, data: { gold: { increment: gold } } });
    });
    return { ok: true };
  }

  async unload(playerId: string, id: string, gold: number) {
    const { city, merchant } = await this.merchantAt(playerId, id);
    this.mustBeHome(merchant);
    // Storage discards what doesn't fit, and this is the player's money: refuse rather than lose it.
    if (gold > await this.resourceService.freeSpace(city.id, 'GOLD')) throw new PrerequisiteNotMetException('Kho không đủ chỗ cho số vàng này');
    await this.prisma.$transaction(async (tx) => {
      const taken = await tx.agent.updateMany({ where: { id, gold: { gte: gold }, location: null, toPlace: null }, data: { gold: { decrement: gold } } });
      if (taken.count === 0) throw new PrerequisiteNotMetException('Thương nhân không có đủ vàng');
      await this.resourceService.addResources(city.id, { GOLD: gold }, 'TRADE', id, tx);
    });
    return { ok: true };
  }

  private mustBeHome(merchant: any) {
    if (merchant.location || merchant.toPlace) throw new PrerequisiteNotMetException('Thương nhân phải ở trong thành');
  }

  /** Buying happens wherever the merchant stands, from what that place sells, with the gold carried. */
  async buy(playerId: string, id: string, goodCode: string, quantity: number) {
    const { player, merchant, config } = await this.merchantAt(playerId, id);
    if (merchant.toPlace) throw new PrerequisiteNotMetException('Thương nhân đang trên đường');
    const place = config.trade.places.find((candidate) => candidate.code === merchant.location);
    if (!place) throw new PrerequisiteNotMetException('Hãy đến một làng hoặc thành để mua hàng');
    if (!place.goods.includes(goodCode)) throw new PrerequisiteNotMetException('Nơi này không bán mặt hàng đó');
    const good = config.trade.goods.find((candidate) => candidate.code === goodCode);
    const cost = good.price * quantity;
    if (cost > merchant.gold) throw new PrerequisiteNotMetException('Thương nhân không mang đủ vàng');
    const cargo = merchant.cargo as unknown as Cargo[];
    if (this.weight(cargo, config) + good.weight * quantity > this.capacity(merchant, player, config)) throw new PrerequisiteNotMetException('Quá sức chở của thương nhân');
    const existing = cargo.find((row) => row.good === goodCode && row.x === place.x && row.y === place.y);
    const next = existing
      ? cargo.map((row) => (row === existing ? { ...row, quantity: row.quantity + quantity } : row))
      : [...cargo, { good: goodCode, quantity, x: place.x, y: place.y }];
    // Against the state read, so two buys at once can't spend the same gold or overload the cart.
    const done = await this.prisma.agent.updateMany({ where: { id, gold: merchant.gold, cargo: { equals: merchant.cargo as any }, toPlace: null }, data: { gold: { decrement: cost }, cargo: next as any } });
    if (done.count === 0) throw new PrerequisiteNotMetException('Thương nhân vừa thay đổi, hãy thử lại');
    return { ok: true };
  }

  /** Goods sell only in famous cities, as on the wiki. Selling is all at once and earns experience for profit. */
  async sell(playerId: string, id: string) {
    const { merchant, config } = await this.merchantAt(playerId, id);
    if (merchant.toPlace) throw new PrerequisiteNotMetException('Thương nhân đang trên đường');
    const place = config.trade.places.find((candidate) => candidate.code === merchant.location);
    if (place?.kind !== 'CITY') throw new PrerequisiteNotMetException('Chỉ bán được hàng ở thành nổi tiếng');
    const cargo = merchant.cargo as unknown as Cargo[];
    if (cargo.length === 0) throw new PrerequisiteNotMetException('Không có hàng để bán');
    let revenue = 0;
    let cost = 0;
    for (const row of cargo) {
      const good = config.trade.goods.find((candidate) => candidate.code === row.good);
      revenue += tradeSale(config, good.price, tileDistance(row.x, row.y, place.x, place.y)) * row.quantity;
      cost += good.price * row.quantity;
    }
    const profit = revenue - cost;
    const gained = heroGainExp({ heroes: { ...config.heroes, max_level: config.agents.max_level } }, merchant, Math.floor(profit * config.trade.exp_per_gold_profit));
    const done = await this.prisma.agent.updateMany({
      where: { id, cargo: { equals: merchant.cargo as any }, toPlace: null },
      data: { cargo: [] as any, gold: { increment: revenue }, level: gained.level, exp: gained.exp },
    });
    if (done.count === 0) throw new PrerequisiteNotMetException('Thương nhân vừa thay đổi, hãy thử lại');
    return { revenue, profit, level: gained.level };
  }

  async travel(playerId: string, id: string, placeCode: string) {
    const { city, merchant, config } = await this.merchantAt(playerId, id);
    if (merchant.toPlace) throw new PrerequisiteNotMetException('Thương nhân đang trên đường');
    if (placeCode === (merchant.location ?? HOME)) throw new PrerequisiteNotMetException('Thương nhân đang ở đó');
    const home = await this.marchService.ensureCoordinates(city.id);
    const here = this.point(merchant.location ?? HOME, home, config);
    const there = this.point(placeCode, home, config);
    const distance = tileDistance(here.x, here.y, there.x, there.y);
    // The way home is always open, or a merchant could be stranded out of reach.
    if (placeCode !== HOME && distance > merchantReach(config, merchant.level)) throw new PrerequisiteNotMetException('Quá xa, hãy đi qua một nơi trên đường');
    const now = new Date();
    const done = await this.prisma.agent.updateMany({
      where: { id, toPlace: null },
      data: { toPlace: placeCode, fromX: here.x, fromY: here.y, departedAt: now, arrivesAt: new Date(now.getTime() + tradeSeconds(config, distance) * 1000) },
    });
    if (done.count === 0) throw new PrerequisiteNotMetException('Thương nhân đang trên đường');
    return { ok: true };
  }

  private postLevel(city: { buildings: { buildingCode: string; level: number }[] }) {
    return city.buildings.filter((building) => building.buildingCode === 'TRADE_POST').reduce((max, building) => Math.max(max, building.level), 0);
  }

  private async merchantAt(playerId: string, id: string) {
    const context = await this.context(playerId);
    await this.settle(context.city.id);
    const merchant = await this.prisma.agent.findFirst({ where: { id, cityId: context.city.id, kind: 'MERCHANT' } });
    if (!merchant) throw new NotFoundException('Merchant not found');
    return { ...context, merchant };
  }

  private async context(playerId: string) {
    const player = await this.prisma.player.findUnique({ where: { id: playerId }, include: { civilization: true, city: { include: { buildings: true } } } });
    if (!player?.city) throw new NotFoundException('City not found');
    const version = await this.prisma.gameConfigVersion.findFirst({ where: { status: 'ACTIVE' }, orderBy: { version: 'desc' } });
    return { player, city: player.city, config: version.config as any };
  }
}
