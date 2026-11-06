import { createHash } from 'crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ResourceService } from '../resource/resource.service';
import { BuildingService } from '../building/building.service';
import { PrerequisiteNotMetException } from '../../common/exceptions/game.exceptions';
import { heroAttributes, heroBonus, heroCapacity, heroExpToNext, heroFoodDiscount, heroGainExp, tavernSlots, withTerritory } from '../progression/progression.rules';

const ATTRIBUTES = ['power', 'command', 'physique', 'intelligence'] as const;
const HOUR = 60 * 60 * 1000;

/** A number in 0-1 fixed by the key: an hour's tavern list looks the same however often it's read. */
function roll(key: string): number {
  return createHash('sha256').update(key).digest().readUInt32BE(0) / 0xffffffff;
}

@Injectable()
export class HeroService {
  constructor(
    private prisma: PrismaService,
    private resourceService: ResourceService,
    private buildingService: BuildingService,
  ) {}

  /** Every city has one hero from the start, named after the player, as on the wiki. */
  async ensureMainHero(cityId: string) {
    const existing = await this.prisma.hero.findFirst({ where: { cityId, isMain: true } });
    if (existing) return existing;
    const config = await this.buildingService.loadGameConfig();
    const city = await this.prisma.city.findUnique({ where: { id: cityId }, include: { player: true } });
    const main = config.heroes.main;
    return this.prisma.hero.create({ data: { cityId, name: city.player.username, rarity: main.rarity, isMain: true, ...main.attributes } });
  }

  async overview(playerId: string) {
    const city = await this.city(playerId);
    await this.ensureMainHero(city.id);
    const config = await this.buildingService.loadGameConfig();
    const heroes = await this.prisma.hero.findMany({ where: { cityId: city.id }, orderBy: [{ isMain: 'desc' }, { level: 'desc' }, { createdAt: 'asc' }] });
    const tavern = this.tavernLevel(city);
    const items = await this.prisma.playerItem.findMany({ where: { cityId: city.id, quantity: { gt: 0 } } });
    const definitions = config.items.definitions.filter((item) => item.kind === 'EQUIPMENT');
    return {
      heroes: heroes.map((hero) => this.describe(hero, config)),
      tavern: { level: tavern, slots: tavernSlots(config, tavern) },
      offers: tavern > 0 ? await this.offers(city, tavern, config) : [],
      nextOffersInSeconds: Math.ceil((HOUR - (Date.now() % HOUR)) / 1000),
      equipment: items
        .map((row) => ({ row, item: definitions.find((definition) => definition.code === row.itemCode) }))
        .filter(({ item }) => item)
        .map(({ row, item }) => ({ code: item.code, name: item.name, slot: item.slot, level: item.level, rarity: item.rarity, description: item.description, bonus: item.bonus ?? {}, quantity: row.quantity })),
      slots: { WEAPON: 'Vũ khí', ARMOR: 'Giáp', HELM: 'Mũ', RING: 'Nhẫn' },
      // Everything about each piece of equipment, worn or not, so a slot can say what's in it.
      items: Object.fromEntries(definitions.map((item) => [item.code, { name: item.name, level: item.level, rarity: item.rarity, bonus: item.bonus ?? {} }])),
      rules: { pointsPerLevel: Object.fromEntries(Object.entries<any>(config.heroes.rarities).map(([code, rarity]) => [code, rarity.points_per_level])), capacityPerCommand: config.heroes.capacity_per_command, baseCapacity: config.heroes.base_capacity, maxPerMarch: config.heroes.max_per_march },
      itemNames: Object.fromEntries(definitions.map((item) => [item.code, item.name])),
    };
  }

  private describe(hero: any, config: any) {
    const now = new Date();
    const bonus = heroBonus(config, [hero]);
    return {
      id: hero.id,
      name: hero.name,
      rarity: hero.rarity,
      rarityName: config.heroes.rarities[hero.rarity].name,
      isMain: hero.isMain,
      level: hero.level,
      exp: hero.exp,
      expToNext: heroExpToNext(hero.level),
      base: { power: hero.power, command: hero.command, physique: hero.physique, intelligence: hero.intelligence },
      attributes: heroAttributes(config, hero),
      unspent: Math.floor(hero.unspent),
      equipment: hero.equipment,
      troops: hero.troops ?? {},
      capacity: heroCapacity(config, [hero]),
      bonus,
      foodDiscount: heroFoodDiscount(config, [hero]),
      busy: Boolean(hero.marchId),
      woundedSeconds: hero.woundedUntil && hero.woundedUntil > now ? Math.ceil((hero.woundedUntil.getTime() - now.getTime()) / 1000) : 0,
      lairRestSeconds: hero.lairReadyAt && hero.lairReadyAt > now ? Math.ceil((hero.lairReadyAt.getTime() - now.getTime()) / 1000) : 0,
    };
  }

  private tavernLevel(city: { buildings: { buildingCode: string; level: number }[] }) {
    return city.buildings.filter((building) => building.buildingCode === 'TAVERN').reduce((max, building) => Math.max(max, building.level), 0);
  }

  /** The tavern's guests change on the hour and when it's upgraded, as on the wiki. */
  private async offers(city: any, tavern: number, config: any) {
    const hour = Math.floor(Date.now() / HOUR);
    const count = tavernSlots(config, tavern);
    const hired = await this.prisma.hero.findMany({ where: { cityId: city.id, offerKey: { not: null } }, select: { offerKey: true } });
    const taken = new Set(hired.map((hero) => hero.offerKey));
    const list = [];
    for (let index = 0; index < count; index++) {
      const key = `${hour}:${tavern}:${index}`;
      if (!taken.has(key)) list.push(this.offerFor(city, key, tavern, config));
    }
    return list;
  }

  private offerFor(city: any, key: string, tavern: number, config: any) {
    const rules = config.heroes;
    const seed = `${city.id}:${key}`;
    // A better tavern shifts the odds; the wiki reports purple at about 1 in 100 at level 20.
    const weights = Object.entries<any>(rules.rarities).map(([code, rarity]) => [code, rarity.weight * (code === 'WHITE' ? 1 : 1 + tavern / 20)] as [string, number]);
    const total = weights.reduce((sum, [, weight]) => sum + weight, 0);
    let pick = roll(`${seed}:rarity`) * total;
    let rarity = weights[0][0];
    for (const [code, weight] of weights) {
      if (pick < weight) { rarity = code; break; }
      pick -= weight;
    }
    const definition = rules.rarities[rarity];
    const [low, high] = definition.attributes;
    const attributes = Object.fromEntries(ATTRIBUTES.map((name) => [name, low + Math.floor(roll(`${seed}:${name}`) * (high - low + 1))]));
    const names = rules.names[city.player.civilization?.code] ?? rules.names.ROME;
    return {
      offerKey: key,
      name: names[Math.floor(roll(`${seed}:name`) * names.length)],
      rarity,
      rarityName: definition.name,
      pointsPerLevel: definition.points_per_level,
      gold: definition.gold,
      attributes,
    };
  }

  async recruit(playerId: string, offerKey: string) {
    const city = await this.city(playerId);
    await this.ensureMainHero(city.id);
    const config = await this.buildingService.loadGameConfig();
    const tavern = this.tavernLevel(city);
    if (tavern <= 0) throw new PrerequisiteNotMetException('Cần xây Quán Rượu để chiêu mộ anh hùng');
    const count = await this.prisma.hero.count({ where: { cityId: city.id } });
    if (count >= tavernSlots(config, tavern)) throw new PrerequisiteNotMetException('Quán Rượu đã hết chỗ, hãy nâng cấp hoặc cho bớt anh hùng nghỉ');
    const offer = (await this.offers(city, tavern, config)).find((candidate) => candidate.offerKey === offerKey);
    if (!offer) throw new NotFoundException('Anh hùng này không còn ở quán');
    return this.prisma.$transaction(async (tx) => {
      await this.resourceService.deductResources(city.id, { GOLD: offer.gold }, tx);
      const hero = await tx.hero.create({ data: { cityId: city.id, name: offer.name, rarity: offer.rarity, offerKey, ...offer.attributes } });
      return this.describe(hero, config);
    });
  }

  async assign(playerId: string, heroId: string, points: Partial<Record<(typeof ATTRIBUTES)[number], number>>) {
    const { hero, config } = await this.hero(playerId, heroId);
    const spend = ATTRIBUTES.reduce((sum, name) => sum + (points[name] ?? 0), 0);
    if (spend <= 0) throw new BadRequestException('Chưa chọn điểm để cộng');
    // Conditional, so two clicks at once can't spend the same points twice.
    const claimed = await this.prisma.hero.updateMany({
      where: { id: hero.id, unspent: { gte: spend } },
      data: { unspent: { decrement: spend }, ...Object.fromEntries(ATTRIBUTES.map((name) => [name, { increment: points[name] ?? 0 }])) },
    });
    if (claimed.count === 0) throw new PrerequisiteNotMetException('Không đủ điểm');
    return this.describe(await this.prisma.hero.findUnique({ where: { id: hero.id } }), config);
  }

  /**
   * Sets the soldiers a hero leads by default, the wiki's troops assigned to a hero. Only a plan:
   * they stay in the city until the hero marches, and the march still checks what's at home.
   */
  async assignTroops(playerId: string, heroId: string, troops: Record<string, number>) {
    const { hero, config } = await this.hero(playerId, heroId);
    const rows = Object.entries(troops ?? {}).filter(([, quantity]) => quantity !== 0);
    for (const [code, quantity] of rows) {
      if (!config.army.units.some((unit) => unit.code === code)) throw new BadRequestException(`Unknown unit ${code}`);
      if (!Number.isInteger(quantity) || quantity < 0) throw new BadRequestException('Số lính không hợp lệ');
    }
    const total = rows.reduce((sum, [, quantity]) => sum + quantity, 0);
    const capacity = heroCapacity(config, [hero]);
    if (total > capacity) throw new PrerequisiteNotMetException(`${hero.name} chỉ dẫn được ${capacity} lính`);
    const updated = await this.prisma.hero.update({ where: { id: hero.id }, data: { troops: Object.fromEntries(rows) } });
    return this.describe(updated, config);
  }

  async equip(playerId: string, heroId: string, itemCode: string) {
    const { hero, config } = await this.hero(playerId, heroId);
    const item = config.items.definitions.find((definition) => definition.code === itemCode && definition.kind === 'EQUIPMENT');
    if (!item) throw new NotFoundException('Item not found');
    if (hero.level < item.level) throw new PrerequisiteNotMetException(`Cần anh hùng cấp ${item.level}`);
    if (hero.marchId) throw new PrerequisiteNotMetException('Anh hùng đang đi đánh trận');
    return this.prisma.$transaction(async (tx) => {
      const spent = await tx.playerItem.updateMany({ where: { cityId: hero.cityId, itemCode, quantity: { gt: 0 } }, data: { quantity: { decrement: 1 } } });
      if (spent.count === 0) throw new PrerequisiteNotMetException('Không còn trang bị này');
      const equipment = (hero.equipment ?? {}) as Record<string, string>;
      if (equipment[item.slot]) await this.giveBack(tx, hero.cityId, equipment[item.slot]);
      const updated = await tx.hero.update({ where: { id: hero.id }, data: { equipment: { ...equipment, [item.slot]: itemCode } } });
      return this.describe(updated, config);
    });
  }

  async unequip(playerId: string, heroId: string, slot: string) {
    const { hero, config } = await this.hero(playerId, heroId);
    if (hero.marchId) throw new PrerequisiteNotMetException('Anh hùng đang đi đánh trận');
    const equipment = { ...((hero.equipment ?? {}) as Record<string, string>) };
    const code = equipment[slot];
    if (!code) throw new BadRequestException('Không có trang bị ở vị trí này');
    delete equipment[slot];
    return this.prisma.$transaction(async (tx) => {
      await this.giveBack(tx, hero.cityId, code);
      return this.describe(await tx.hero.update({ where: { id: hero.id }, data: { equipment } }), config);
    });
  }

  async dismiss(playerId: string, heroId: string) {
    const { hero } = await this.hero(playerId, heroId);
    if (hero.isMain) throw new PrerequisiteNotMetException('Không thể cho anh hùng chính nghỉ');
    if (hero.marchId) throw new PrerequisiteNotMetException('Anh hùng đang đi đánh trận');
    return this.prisma.$transaction(async (tx) => {
      for (const code of Object.values<string>((hero.equipment ?? {}) as any)) await this.giveBack(tx, hero.cityId, code);
      await tx.hero.delete({ where: { id: hero.id } });
      return { ok: true };
    });
  }

  /** Experience for heroes who fought, and the wiki's lair cooldown if it was a lair. */
  async reward(tx: any, heroIds: string[], exp: number, config: any, lairRest: boolean) {
    const heroes = await tx.hero.findMany({ where: { id: { in: heroIds } } });
    const results = [];
    for (const hero of heroes) {
      const gained = heroGainExp(config, hero, exp);
      await tx.hero.update({
        where: { id: hero.id },
        data: {
          level: gained.level, exp: gained.exp, unspent: { increment: gained.points },
          ...(lairRest ? { lairReadyAt: new Date(Date.now() + config.npc_enemies.lair_cooldown_seconds * 1000) } : {}),
        },
      });
      results.push({ id: hero.id, name: hero.name, exp, level: gained.level, leveledUp: gained.level > hero.level });
    }
    return results;
  }

  /** An army wiped out sends its heroes home at once, hurt. */
  async wound(tx: any, heroIds: string[], config: any) {
    await tx.hero.updateMany({ where: { id: { in: heroIds } }, data: { marchId: null, woundedUntil: new Date(Date.now() + config.heroes.wound_seconds * 1000) } });
  }

  /** What an army gets from its heroes and its owner's land. */
  async bonus(heroIds: string[], config: any, cityId: string, war = false) {
    const heroes = await this.prisma.hero.findMany({ where: { id: { in: heroIds } } });
    const city = await this.prisma.city.findUnique({ where: { id: cityId }, include: { player: { include: { civilization: true } } } });
    return withTerritory(config, heroBonus(config, heroes), city.player, war);
  }

  private giveBack(tx: any, cityId: string, itemCode: string) {
    return tx.playerItem.upsert({
      where: { cityId_itemCode: { cityId, itemCode } },
      update: { quantity: { increment: 1 } },
      create: { cityId, itemCode, quantity: 1 },
    });
  }

  private async hero(playerId: string, heroId: string) {
    const city = await this.city(playerId);
    const hero = await this.prisma.hero.findFirst({ where: { id: heroId, cityId: city.id } });
    if (!hero) throw new NotFoundException('Hero not found');
    return { hero, config: await this.buildingService.loadGameConfig() };
  }

  private async city(playerId: string) {
    const city = await this.prisma.city.findUnique({ where: { playerId }, include: { buildings: true, player: { include: { civilization: true } } } });
    if (!city) throw new NotFoundException('City not found');
    return city;
  }
}
