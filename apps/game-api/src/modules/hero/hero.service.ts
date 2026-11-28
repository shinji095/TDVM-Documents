import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ResourceService } from '../resource/resource.service';
import { BuildingService } from '../building/building.service';
import { PrerequisiteNotMetException } from '../../common/exceptions/game.exceptions';
import {
  equipmentSets, heroAttributes, heroAutoDrink, heroBonus, heroCapacity, heroCastSkills, heroExpToNext, heroFoodDiscount, heroGainExp, heroSkill, heroSkillList, heroSkillSlots, heroStrength, heroPassives, skillLevelNeed,
  heroVitals, drinkPotion, sixSlots, sumBonus, tavernSlots, withTerritory, type BeltSlot,
} from '../progression/progression.rules';
import { heroHpAfter } from '../battle/field-heroes';
import { Gender, namesInCity, pickIdentity, roll } from './character-names';

const ATTRIBUTES = ['power', 'command', 'physique', 'intelligence'] as const;
const HOUR = 60 * 60 * 1000;

/** A number in 0-1 fixed by the key: an hour's tavern list looks the same however often it's read. */
/** A hero leads soldiers in six slots; each slot holds one kind of soldier, up to 999 of them. */
export const HERO_TROOP_SLOTS = 6;
export const HERO_TROOP_SLOT_MAX = 999;

/** Stored as a list of slots; older heroes hold a plain {unit: count} map. */
function heroTroopSlots(raw: unknown): { code: string; quantity: number }[] {
  if (Array.isArray(raw)) return raw.filter((slot) => slot && typeof slot.code === 'string' && slot.quantity > 0).slice(0, HERO_TROOP_SLOTS);
  return Object.entries((raw ?? {}) as Record<string, number>).filter(([, quantity]) => quantity > 0).slice(0, HERO_TROOP_SLOTS).map(([code, quantity]) => ({ code, quantity }));
}

/** What the slots add up to per kind of soldier, for marches. */
function heroTroopTotals(raw: unknown): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const slot of heroTroopSlots(raw)) totals[slot.code] = (totals[slot.code] ?? 0) + slot.quantity;
  return totals;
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
    return this.prisma.hero.create({ data: { cityId, name: city.player.username, gender: 'FEMALE', rarity: main.rarity, isMain: true, ...main.attributes } });
  }

  async overview(playerId: string) {
    const city = await this.city(playerId);
    await this.ensureMainHero(city.id);
    const config = await this.buildingService.loadGameConfig();
    const heroes = await this.prisma.hero.findMany({ where: { cityId: city.id }, orderBy: [{ isMain: 'desc' }, { level: 'desc' }, { createdAt: 'asc' }] });
    const tavern = this.tavernLevel(city);
    const items = await this.prisma.playerItem.findMany({ where: { cityId: city.id, quantity: { gt: 0 } } });
    const definitions = config.items.definitions.filter((item) => item.kind === 'EQUIPMENT');
    const kit = config.items.definitions.filter((item) => ['EQUIPMENT', 'POTION', 'SKILL'].includes(item.kind));
    return {
      heroes: heroes.map((hero) => this.describe(hero, config)),
      tavern: { level: tavern, slots: tavernSlots(config, tavern) },
      offers: tavern > 0 ? await this.offers(city, tavern, config) : [],
      nextOffersInSeconds: Math.ceil((HOUR - (Date.now() % HOUR)) / 1000),
      equipment: items
        .map((row) => ({ row, item: definitions.find((definition) => definition.code === row.itemCode) }))
        .filter(({ item }) => item)
        .map(({ row, item }) => ({ code: item.code, name: item.name, specialty: item.specialty, slot: item.slot, level: item.level, rarity: item.rarity, description: item.description, bonus: item.bonus ?? {}, quantity: row.quantity })),
      // Everything a hero can use from the city's store: equipment, potions and skill books.
      inventory: items
        .map((row) => ({ row, item: kit.find((definition) => definition.code === row.itemCode) }))
        .filter(({ item }) => item)
        .map(({ row, item }) => ({
          code: item.code, name: item.name, kind: item.kind, specialty: item.specialty, slot: item.slot ?? null, level: item.level ?? null, rarity: item.rarity ?? null,
          skill: item.skill ?? null, restore: item.restore ?? null, description: item.description, bonus: item.bonus ?? {}, quantity: row.quantity,
        })),
      slots: config.heroes.slots,
      skills: Object.fromEntries(config.heroes.skills.map((skill) => [skill.code, skill])),
      skillSlots: config.heroes.skill_slots,
      skillGroups: config.heroes.skill_groups,
      skillRules: { maxLevel: config.heroes.skill_max_level, levelStep: config.heroes.skill_level_step, mpPerLevel: config.heroes.skill_mp_per_level },
      beltSize: config.heroes.belt.slots,
      beltStack: config.heroes.belt.stack,
      potions: Object.fromEntries(config.items.definitions.filter((item) => item.kind === 'POTION').map((item) => [item.code, { name: item.name, restore: item.restore }])),
      // Everything about each piece of equipment, worn or not, so a slot can say what's in it.
      items: Object.fromEntries(definitions.map((item) => [item.code, { name: item.name, specialty: item.specialty, level: item.level, rarity: item.rarity, bonus: item.bonus ?? {} }])),
      rules: { pointsPerLevel: Object.fromEntries(Object.entries<any>(config.heroes.rarities).map(([code, rarity]) => [code, rarity.points_per_level])), capacityPerCommand: config.heroes.capacity_per_command, baseCapacity: config.heroes.base_capacity, maxPerMarch: config.heroes.max_per_march, troopSlots: HERO_TROOP_SLOTS, troopSlotMax: HERO_TROOP_SLOT_MAX },
      itemNames: Object.fromEntries(definitions.map((item) => [item.code, item.name])),
    };
  }

  private describe(hero: any, config: any) {
    const now = new Date();
    const bonus = heroBonus(config, [hero]);
    return {
      id: hero.id,
      name: hero.name,
      gender: hero.gender,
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
      equipmentSets: equipmentSets(config, hero.equipment),
      troops: heroTroopTotals(hero.troops),
      troopSlots: heroTroopSlots(hero.troops),
      capacity: heroCapacity(config, [hero]),
      bonus,
      foodDiscount: heroFoodDiscount(config, [hero]),
      busy: Boolean(hero.marchId),
      woundedSeconds: hero.woundedUntil && hero.woundedUntil > now ? Math.ceil((hero.woundedUntil.getTime() - now.getTime()) / 1000) : 0,
      vitals: (({ hp, mp, maxHp, maxMp }) => ({ hp: Math.floor(hp), mp: Math.floor(mp), maxHp, maxMp }))(heroVitals(config, hero, now)),
      regenPerHour: config.heroes.vitals.regen_per_hour,
      skills: heroSkillList(hero.skills),
      passives: heroPassives(config, [hero]),
      skillSlotsOpen: heroSkillSlots(config, hero.level),
      belt: sixSlots<BeltSlot>(hero.belt, config.heroes.belt.slots),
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
    const used = await namesInCity(this.prisma, city.id);
    const list = [];
    for (let index = 0; index < count; index++) {
      const key = `${hour}:${tavern}:${index}`;
      if (!taken.has(key)) list.push(this.offerFor(city, key, tavern, config, used));
    }
    return list;
  }

  private offerFor(city: any, key: string, tavern: number, config: any, used: Set<string>) {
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
    return {
      offerKey: key,
      ...pickIdentity(config, city.player.civilization?.code, 'HERO', seed, used),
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
      const hero = await tx.hero.create({ data: { cityId: city.id, name: offer.name, gender: offer.gender, rarity: offer.rarity, offerKey, ...offer.attributes } });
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
  async assignTroops(playerId: string, heroId: string, slots: { code: string; quantity: number }[]) {
    const { hero, config } = await this.hero(playerId, heroId);
    const rows = (Array.isArray(slots) ? slots : []).filter((slot) => slot?.quantity !== 0);
    if (rows.length > HERO_TROOP_SLOTS) throw new BadRequestException(`Một anh hùng chỉ có ${HERO_TROOP_SLOTS} ô binh lính`);
    for (const slot of rows) {
      if (!config.army.units.some((unit) => unit.code === slot.code)) throw new BadRequestException(`Unknown unit ${slot.code}`);
      if (!Number.isInteger(slot.quantity) || slot.quantity < 0) throw new BadRequestException('Số lính không hợp lệ');
      if (slot.quantity > HERO_TROOP_SLOT_MAX) throw new BadRequestException(`Mỗi ô binh lính tối đa ${HERO_TROOP_SLOT_MAX} lính`);
    }
    const total = rows.reduce((sum, slot) => sum + slot.quantity, 0);
    const capacity = heroCapacity(config, [hero]);
    if (total > capacity) throw new PrerequisiteNotMetException(`${hero.name} chỉ dẫn được ${capacity} lính`);
    const updated = await this.prisma.hero.update({ where: { id: hero.id }, data: { troops: rows.map(({ code, quantity }) => ({ code, quantity })) } });
    return this.describe(updated, config);
  }

  async equip(playerId: string, heroId: string, itemCode: string) {
    const { hero, config } = await this.hero(playerId, heroId);
    const item = config.items.definitions.find((definition) => definition.code === itemCode && definition.kind === 'EQUIPMENT');
    if (!item) throw new NotFoundException('Item not found');
    if (hero.level < item.level) throw new PrerequisiteNotMetException(`Cần anh hùng cấp ${item.level}`);
    if (hero.marchId) throw new PrerequisiteNotMetException('Anh hùng đang đi đánh trận');
    return this.changeEquipment(hero, config, item.slot, itemCode);
  }

  async unequip(playerId: string, heroId: string, slot: string) {
    const { hero, config } = await this.hero(playerId, heroId);
    if (hero.marchId) throw new PrerequisiteNotMetException('Anh hùng đang đi đánh trận');
    if (!Object.prototype.hasOwnProperty.call(hero.equipment ?? {}, slot)) throw new BadRequestException('Không có trang bị ở vị trí này');
    return this.changeEquipment(hero, config, slot, null);
  }

  private changeEquipment(hero, config, slot: string, itemCode: string | null) {
    const before = hero.equipment as Record<string, string>;
    const equipment = { ...before };
    if (itemCode) equipment[slot] = itemCode;
    else delete equipment[slot];
    return this.prisma.$transaction(async tx => {
      // Reserve this loadout before moving items so two simultaneous changes cannot duplicate a piece.
      const changed = await tx.hero.updateMany({
        where: { id: hero.id, marchId: null, equipment: { equals: before } },
        data: { equipment },
      });
      if (!changed.count) throw new PrerequisiteNotMetException('Trang bị hoặc trạng thái tướng đã thay đổi. Hãy mở lại bảng tướng.');
      if (itemCode) {
        const spent = await tx.playerItem.updateMany({ where: { cityId: hero.cityId, itemCode, quantity: { gt: 0 } }, data: { quantity: { decrement: 1 } } });
        if (!spent.count) throw new PrerequisiteNotMetException('Không còn trang bị này');
      }
      if (before[slot]) await this.giveBack(tx, hero.cityId, before[slot]);
      return this.describe(await tx.hero.findUniqueOrThrow({ where: { id: hero.id } }), config);
    });
  }

  async rename(playerId: string, heroId: string, name: string) {
    const { hero, config } = await this.hero(playerId, heroId);
    const clean = (name ?? '').trim().replace(/\s+/g, ' ');
    if (clean.length < 2 || clean.length > 20) throw new BadRequestException('Tên dài 2 đến 20 ký tự');
    if (hero.isMain) throw new PrerequisiteNotMetException('Anh hùng chính mang tên của lãnh chúa');
    const taken = await namesInCity(this.prisma, hero.cityId);
    taken.delete(hero.name);
    if ([...taken].some((other) => other.toLowerCase() === clean.toLowerCase())) throw new PrerequisiteNotMetException('Trong thành đã có người mang tên này');
    return this.describe(await this.prisma.hero.update({ where: { id: hero.id }, data: { name: clean } }), config);
  }

  /** The main hero stands for the player, who can pick how they look. Hired heroes keep theirs. */
  async setMainGender(playerId: string, heroId: string, gender: Gender) {
    const { hero, config } = await this.hero(playerId, heroId);
    if (!hero.isMain) throw new PrerequisiteNotMetException('Chỉ anh hùng chính mới đổi được giới tính');
    return this.describe(await this.prisma.hero.update({ where: { id: hero.id }, data: { gender } }), config);
  }

  /**
   * Reads a skill book. A skill the hero doesn't know goes into the given open slot; one they know
   * goes up a level where it is, if the hero is high enough. The book is used up either way.
   */
  async learn(playerId: string, heroId: string, itemCode: string, slot?: number) {
    const { hero, config } = await this.hero(playerId, heroId);
    const book = config.items.definitions.find((item) => item.code === itemCode && item.kind === 'SKILL');
    if (!book) throw new NotFoundException('Không có sách kỹ năng này');
    const skill = heroSkill(config, book.skill);
    if (!skill) throw new NotFoundException('Kỹ năng không tồn tại');
    if (hero.marchId) throw new PrerequisiteNotMetException('Anh hùng đang đi đánh trận');
    const skills = heroSkillList(hero.skills);
    const known = skills.findIndex((entry) => entry?.code === skill.code);
    if (known >= 0) {
      const next = skills[known].level + 1;
      if (next > config.heroes.skill_max_level) throw new PrerequisiteNotMetException(`${skill.name} đã đạt cấp tối đa`);
      const need = skillLevelNeed(config, skill, next);
      if (hero.level < need) throw new PrerequisiteNotMetException(`Lên ${skill.name} cấp ${next} cần anh hùng cấp ${need}`);
      skills[known] = { code: skill.code, level: next };
    } else {
      if (hero.level < skill.level) throw new PrerequisiteNotMetException(`Cần anh hùng cấp ${skill.level}`);
      if (!Number.isInteger(slot) || slot < 0 || slot >= heroSkillSlots(config, hero.level)) throw new PrerequisiteNotMetException('Ô kỹ năng này chưa mở');
      if (skills[slot]) throw new PrerequisiteNotMetException('Ô này đã có kỹ năng, hãy quên kỹ năng cũ trước');
      skills[slot] = { code: skill.code, level: 1 };
    }
    return this.prisma.$transaction(async (tx) => {
      const spent = await tx.playerItem.updateMany({ where: { cityId: hero.cityId, itemCode, quantity: { gt: 0 } }, data: { quantity: { decrement: 1 } } });
      if (spent.count === 0) throw new PrerequisiteNotMetException('Không còn sách này');
      return this.describe(await tx.hero.update({ where: { id: hero.id }, data: { skills: skills as any } }), config);
    });
  }

  async forget(playerId: string, heroId: string, slot: number) {
    const { hero, config } = await this.hero(playerId, heroId);
    if (hero.marchId) throw new PrerequisiteNotMetException('Anh hùng đang đi đánh trận');
    const skills = heroSkillList(hero.skills);
    if (!skills[slot]) throw new BadRequestException('Ô này chưa có kỹ năng');
    skills[slot] = null;
    return this.describe(await this.prisma.hero.update({ where: { id: hero.id }, data: { skills: skills as any } }), config);
  }

  /** Moves potions from the store into a belt slot, onto a stack of the same kind or an empty slot. */
  async loadBelt(playerId: string, heroId: string, itemCode: string, slot: number, quantity: number) {
    const { hero, config } = await this.hero(playerId, heroId);
    const potion = config.items.definitions.find((item) => item.code === itemCode && item.kind === 'POTION');
    if (!potion) throw new NotFoundException('Không có bình thuốc này');
    if (hero.marchId) throw new PrerequisiteNotMetException('Anh hùng đang đi đánh trận');
    const belt = sixSlots<BeltSlot>(hero.belt, config.heroes.belt.slots);
    if (!Number.isInteger(slot) || slot < 0 || slot >= belt.length) throw new BadRequestException('Ô không hợp lệ');
    const current = belt[slot];
    if (current && current.code !== itemCode) throw new PrerequisiteNotMetException('Ô này đang chứa bình khác');
    const room = config.heroes.belt.stack - (current?.quantity ?? 0);
    const amount = Math.min(Math.floor(quantity), room);
    if (amount <= 0) throw new PrerequisiteNotMetException(`Mỗi ô chứa tối đa ${config.heroes.belt.stack} bình`);
    return this.prisma.$transaction(async (tx) => {
      const spent = await tx.playerItem.updateMany({ where: { cityId: hero.cityId, itemCode, quantity: { gte: amount } }, data: { quantity: { decrement: amount } } });
      if (spent.count === 0) throw new PrerequisiteNotMetException('Không đủ bình trong kho');
      belt[slot] = { code: itemCode, quantity: (current?.quantity ?? 0) + amount };
      return this.describe(await tx.hero.update({ where: { id: hero.id }, data: { belt: belt as any } }), config);
    });
  }

  async unloadBelt(playerId: string, heroId: string, slot: number) {
    const { hero, config } = await this.hero(playerId, heroId);
    if (hero.marchId) throw new PrerequisiteNotMetException('Anh hùng đang đi đánh trận');
    const belt = sixSlots<BeltSlot>(hero.belt, config.heroes.belt.slots);
    const current = belt[slot];
    if (!current) throw new BadRequestException('Ô này trống');
    belt[slot] = null;
    return this.prisma.$transaction(async (tx) => {
      await tx.playerItem.upsert({
        where: { cityId_itemCode: { cityId: hero.cityId, itemCode: current.code } },
        update: { quantity: { increment: current.quantity } },
        create: { cityId: hero.cityId, itemCode: current.code, quantity: current.quantity },
      });
      return this.describe(await tx.hero.update({ where: { id: hero.id }, data: { belt: belt as any } }), config);
    });
  }

  /** Drinks one potion now, from a belt slot or straight from the store. */
  async drink(playerId: string, heroId: string, source: { slot?: number; itemCode?: string }) {
    const { hero, config } = await this.hero(playerId, heroId);
    const now = new Date();
    const vitals = heroVitals(config, hero, now);
    const belt = sixSlots<BeltSlot>(hero.belt, config.heroes.belt.slots);
    const code = source.slot != null ? belt[source.slot]?.code : source.itemCode;
    if (!code) throw new BadRequestException('Chọn bình thuốc để uống');
    const after = drinkPotion(config, vitals, code);
    if (after.hp === vitals.hp && after.mp === vitals.mp) throw new PrerequisiteNotMetException('Anh hùng đang đầy, chưa cần uống');
    return this.prisma.$transaction(async (tx) => {
      if (source.slot != null) {
        const slot = belt[source.slot];
        belt[source.slot] = slot.quantity > 1 ? { ...slot, quantity: slot.quantity - 1 } : null;
      } else {
        const spent = await tx.playerItem.updateMany({ where: { cityId: hero.cityId, itemCode: code, quantity: { gt: 0 } }, data: { quantity: { decrement: 1 } } });
        if (spent.count === 0) throw new PrerequisiteNotMetException('Không còn bình này');
      }
      const updated = await tx.hero.update({ where: { id: hero.id }, data: { hp: after.hp, mp: after.mp, vitalsAt: now, belt: belt as any } });
      return this.describe(updated, config);
    });
  }

  async dismiss(playerId: string, heroId: string) {
    const { hero } = await this.hero(playerId, heroId);
    if (hero.isMain) throw new PrerequisiteNotMetException('Không thể cho anh hùng chính nghỉ');
    if (hero.marchId) throw new PrerequisiteNotMetException('Anh hùng đang đi đánh trận');
    return this.prisma.$transaction(async (tx) => {
      for (const code of Object.values<string>((hero.equipment ?? {}) as any)) await this.giveBack(tx, hero.cityId, code);
      for (const slot of sixSlots<BeltSlot>(hero.belt).filter(Boolean)) {
        await tx.playerItem.upsert({
          where: { cityId_itemCode: { cityId: hero.cityId, itemCode: slot.code } },
          update: { quantity: { increment: slot.quantity } },
          create: { cityId: hero.cityId, itemCode: slot.code, quantity: slot.quantity },
        });
      }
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
          ...this.worn(hero, config, config.heroes.vitals.battle_hp_cost),
          ...(lairRest ? { lairReadyAt: new Date(Date.now() + config.npc_enemies.lair_cooldown_seconds * 1000) } : {}),
        },
      });
      results.push({ id: hero.id, name: hero.name, exp, level: gained.level, leveledUp: gained.level > hero.level });
    }
    return results;
  }

  /** An army wiped out sends its heroes home at once, hurt. */
  async wound(tx: any, heroIds: string[], config: any) {
    const now = new Date();
    for (const hero of await tx.hero.findMany({ where: { id: { in: heroIds } } })) {
      const vitals = heroVitals(config, hero, now);
      await tx.hero.update({
        where: { id: hero.id },
        data: { marchId: null, woundedUntil: new Date(now.getTime() + config.heroes.wound_seconds * 1000), hp: 0, mp: vitals.mp, vitalsAt: now },
      });
    }
  }

  /** Health after a battle's wear, settled to now. */
  private worn(hero: any, config: any, share: number) {
    const now = new Date();
    const vitals = heroVitals(config, hero, now);
    return { hp: Math.max(0, vitals.hp - vitals.maxHp * share), mp: vitals.mp, vitalsAt: now };
  }

  /** What an army gets from its heroes and its owner's land. */
  /**
   * What an army gets from its heroes and its owner's land. At the start of the battle each hero
   * drinks from the belt if hurt or short of mana, then casts skills while the mana lasts. A hurt
   * hero's attributes count for less.
   */
  async bonus(heroIds: string[], config: any, cityId: string, war = false) {
    const heroes = await this.prisma.hero.findMany({ where: { id: { in: heroIds } } });
    const city = await this.prisma.city.findUnique({ where: { id: cityId }, include: { player: { include: { civilization: true } } } });
    const now = new Date();
    let skills = { attack: 0, hp: 0, defense: 0 };
    const fighting = [];
    for (const hero of heroes) {
      // Abstract battles have no personal hero squad to receive self-casts.
      const learned = heroSkillList(hero.skills).filter(slot => !slot || !heroSkill(config, slot.code)?.selfOnly);
      const drink = heroAutoDrink(config, heroVitals(config, hero, now), sixSlots<BeltSlot>(hero.belt, config.heroes.belt.slots), learned);
      const cast = heroCastSkills(config, drink.vitals.mp, learned);
      skills = sumBonus(skills, cast.bonus);
      fighting.push({ ...hero, strength: heroStrength(config, drink.vitals) });
      await this.prisma.hero.update({ where: { id: hero.id }, data: { hp: drink.vitals.hp, mp: cast.mp, vitalsAt: now, belt: drink.belt as any } });
    }
    return withTerritory(config, sumBonus(heroBonus(config, fighting), skills), city.player, war);
  }

  /**
   * Heroes going onto the field in person. They drink from the belt as before, but cast nothing
   * yet: their skills are the player's to use in the battle. Their attributes still lead the army.
   */
  async fieldLeaders(heroIds: string[], config: any, cityId: string, war = false) {
    const heroes = await this.prisma.hero.findMany({ where: { id: { in: heroIds } } });
    const city = await this.prisma.city.findUnique({ where: { id: cityId }, include: { player: { include: { civilization: true } } } });
    const now = new Date();
    const leaders: Array<{ hero: any; vitals: ReturnType<typeof heroVitals> }> = [];
    for (const hero of heroes) {
      const drink = heroAutoDrink(config, heroVitals(config, hero, now), sixSlots<BeltSlot>(hero.belt, config.heroes.belt.slots), heroSkillList(hero.skills));
      leaders.push({ hero: { ...hero, strength: heroStrength(config, drink.vitals) }, vitals: drink.vitals });
      await this.prisma.hero.update({ where: { id: hero.id }, data: { hp: drink.vitals.hp, mp: drink.vitals.mp, vitalsAt: now, belt: drink.belt as any } });
    }
    return { leaders, bonus: withTerritory(config, heroBonus(config, leaders.map((leader) => leader.hero)), city.player, war) };
  }

  /**
   * After a battle on the field: each hero keeps the health and mana it ended with. One who fell
   * goes home at once, wounded, as when a whole army is lost.
   */
  async afterField(tx: any, heroes: Array<{ heroId: string; hp: number; mp: number; down: boolean }>, config: any) {
    const now = new Date();
    for (const result of heroes) {
      await tx.hero.updateMany({
        where: { id: result.heroId },
        data: {
          hp: heroHpAfter(config, result.hp), mp: Math.max(0, result.mp), vitalsAt: now,
          ...(result.down ? { marchId: null, woundedUntil: new Date(now.getTime() + config.heroes.wound_seconds * 1000) } : {}),
        },
      });
    }
  }

  /** Too hurt to lead an army out. */
  tooWeak(hero: any, config: any) {
    const vitals = heroVitals(config, hero);
    return vitals.hp < vitals.maxHp * config.heroes.vitals.min_hp_to_march;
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
