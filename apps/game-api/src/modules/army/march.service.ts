import { activeGameConfig } from '../../database/active-config';
import { ConflictException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ResourceService } from '../resource/resource.service';
import { BattleService } from '../battle/battle.service';
import { ArmyService } from './army.service';
import { HeroService } from '../hero/hero.service';
import { WarService } from './war.service';
import { FieldBattleService, choiceUntil, fieldSettings } from './field-battle.service';
import { addCarnage, asCounts, loseSoldiers, total } from '../city/civic';
import { PLOTS, isLand, zoneCenter } from './zones';
import { PrerequisiteNotMetException, InsufficientArmyException } from '../../common/exceptions/game.exceptions';
import { outcomeOf, resumeBattle, rulesFromConfig, type BattleOutcome, type BattleSetup, type BattleState } from '@tdvm/battle-engine';
import { LiveBattleService, type Running } from './live-battle.service';
import { cityDefenses } from './live-war';
import { ageIndex, heroStrength, heroVitals, heroBonus, heroCapacity, heroFoodDiscount, heroPassives, outbound, killExp, marchFood, nearestPoint, outpostLimit, withTerritory, marchSeconds, plunderBlock, plunderLoot, siegeCity, siegeHolder, tileDistance, npcDefinition, regionLaunchPoint, regionTravelConfig } from '../progression/progression.rules';

/** A battle the engine decided, in the shape the instant fight between players gives. */
/** A battle the engine has already decided: commanded by hand, or fought live by both players. */
interface Decided { battleId: string | null; seed: string; outcome: BattleOutcome; state: any; live?: boolean }

function fieldFight(outcome: BattleOutcome, ticksPerSecond: number, live = false) {
  const lost = (side: BattleOutcome['attacker']) => side.units.map((unit) => ({ unitCode: unit.code, lost: unit.lost }));
  const left = (side: BattleOutcome['attacker']) => Object.fromEntries(side.units.map((unit) => [unit.code, unit.left]));
  return {
    result: outcome.result, totalRounds: 0, mode: (live ? 'LIVE' : 'FIELD') as 'FIELD' | 'AUTO' | 'LIVE', seconds: Math.ceil(outcome.ticks / ticksPerSecond),
    attackerLost: lost(outcome.attacker), defenderLost: lost(outcome.defender),
    attackerLeft: left(outcome.attacker), defenderLeft: left(outcome.defender),
  };
}

@Injectable()
export class MarchService {
  constructor(
    private prisma: PrismaService,
    private resourceService: ResourceService,
    private battleService: BattleService,
    private armyService: ArmyService,
    private heroService: HeroService,
    private warService: WarService,
    private fieldBattles: FieldBattleService,
    @Optional() private liveBattles?: LiveBattleService,
  ) {
    // A raid fought live is booked here, like one commanded alone, when the battle loop ends it.
    this.liveBattles?.onRaidEnd((marchId, state, endedAt) => this.finishLiveRaid(marchId, state, endedAt));
  }

  /** Where armies can set out from: home and every outpost. The wiki's saving of time and food. */
  async launchPoints(cityId: string) {
    const home = await this.ensureCoordinates(cityId);
    const outposts = await this.prisma.outpost.findMany({ where: { cityId }, select: { x: true, y: true, name: true } });
    return [{ ...home, name: 'Thành chính' }, ...outposts];
  }

  private async launchFrom(cityId: string, to: { x: number; y: number }) {
    const { x, y } = nearestPoint(await this.launchPoints(cityId), to.x, to.y);
    return { x, y };
  }

  /** Persistent owner-local positions. Other cities may use the same Region coordinates. */
  async regionTiles(cityId: string, _home: { x: number; y: number }, config: any) {
    const definitions = [...config.region.deposits.map(p => ({ key: p.id, x: p.x, y: p.y })), ...config.region.mobs.map(p => ({ key: p.code, x: p.x, y: p.y }))];
    const stored = await this.prisma.regionSpot.findMany({ where: { cityId } });
    const persisted = new Map(stored.map(p => [p.key, p]));
    if (definitions.every(p => persisted.has(p.key))) return persisted;
    return this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${cityId}))`;
      const known = new Map((await tx.regionSpot.findMany({ where: { cityId } })).map(p => [p.key, p]));
      for (const p of definitions) if (!known.has(p.key)) {
        const spot = await tx.regionSpot.create({ data: { cityId, ...p } });
        known.set(p.key, spot);
      }
      return known;
    });
  }

  /** Cities get a place on the map the first time it matters, in their own civilization's land. */
  async ensureCoordinates(cityId: string): Promise<{ x: number; y: number }> {
    const assigned = await this.prisma.city.findUnique({where:{id:cityId},select:{worldX:true,worldY:true}});
    if(!assigned)throw new NotFoundException('City not found');
    if(typeof assigned.worldX==='number'&&typeof assigned.worldY==='number')return{x:assigned.worldX,y:assigned.worldY};
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(73412089)`;
      const city = await tx.city.findUnique({ where: { id: cityId }, include: { player: { include: { civilization: true } } } });
      if (!city) throw new NotFoundException('City not found');
      if (city.worldX !== null && city.worldY !== null) return { x: city.worldX, y: city.worldY };

      const code = city.player.civilization?.code;
      const plots = Object.values(PLOTS.provinces).filter((province) => province.owner === code).flatMap((province) => province.plots);
      if (plots.length === 0) throw new PrerequisiteNotMetException('Hãy chọn nền văn minh trước');
      const config = await this.loadConfig();
      const camps = new Set(config.npc_enemies.definitions.map((camp) => `${camp.x}:${camp.y}`));
      const taken = await tx.city.findMany({ where: { worldX: { not: null } }, select: { worldX: true, worldY: true } });
      const occupied = new Set(taken.map((row) => `${row.worldX}:${row.worldY}`));
      const publicTiles = [...await tx.temple.findMany({ select: { x: true, y: true } }), ...await tx.outpost.findMany({ select: { x: true, y: true } }), ...(config.trade?.places ?? [])];
      for (const tile of publicTiles) occupied.add(`${tile.x}:${tile.y}`);
      const spacing = config.world.population?.min_city_spacing ?? 1;
      const start = Math.floor(Math.random() * plots.length);
      let found: [number, number] | null = null;
      for (let i = 0; i < plots.length; i++) {
        const point = plots[(start+i)%plots.length];
        if (!occupied.has(`${point[0]}:${point[1]}`) && !camps.has(`${point[0]}:${point[1]}`) && taken.every(c => Math.hypot(point[0]-c.worldX,point[1]-c.worldY)>=spacing)) { found = point; break; }
      }
      if (!found) throw new PrerequisiteNotMetException('Khu vực đã đủ thành. Hãy chọn khu vực hoặc máy chủ khác.');
      const [x,y] = found;
      await tx.city.update({ where: { id: cityId }, data: { worldX: x, worldY: y } });
      return { x, y };
    });
  }

  /**
   * Armies need heroes to lead them, as on the wiki. Checks they're this city's, free and fit, and
   * that together they can lead this many soldiers. Lairs also need each hero rested.
   */
  private async checkHeroes(cityId: string, heroIds: string[], units: [string, number][], config: any, forLair: boolean) {
    const rules = config.heroes;
    if (!heroIds?.length) throw new PrerequisiteNotMetException('Cần có anh hùng dẫn quân');
    if (heroIds.length > rules.max_per_march) throw new PrerequisiteNotMetException(`Mỗi đạo quân có tối đa ${rules.max_per_march} anh hùng`);
    await this.heroService.ensureMainHero(cityId);
    const heroes = await this.prisma.hero.findMany({ where: { cityId, id: { in: heroIds } } });
    if (heroes.length !== new Set(heroIds).size) throw new NotFoundException('Hero not found');
    const now = new Date();
    for (const hero of heroes) {
      if (hero.marchId) throw new PrerequisiteNotMetException(`${hero.name} đang đi đánh trận`);
      if (hero.woundedUntil && hero.woundedUntil > now) throw new PrerequisiteNotMetException(`${hero.name} đang bị thương`);
      if (this.heroService.tooWeak(hero, config)) throw new PrerequisiteNotMetException(`${hero.name} còn quá ít máu, hãy cho uống thuốc hoặc nghỉ hồi sức`);
      if (forLair && hero.lairReadyAt && hero.lairReadyAt > now) throw new PrerequisiteNotMetException(`${hero.name} cần nghỉ trước khi đánh hang tiếp`);
    }
    const heads = units.reduce((sum, [, quantity]) => sum + quantity, 0);
    const capacity = heroCapacity(config, heroes);
    if (heads > capacity) throw new PrerequisiteNotMetException(`Các anh hùng này chỉ dẫn được ${capacity} lính`);
    return heroes;
  }

  async send(playerId: string, npcEnemyId: string, requested: Record<string, number>, heroIds: string[], regionSpotId?: string) {
    const city = await this.prisma.city.findUnique({ where: { playerId }, include: { player: true } });
    if (!city) throw new NotFoundException('City not found');
    await this.armyService.settleTraining(city.id);
    await this.settle(city.id);

    const config = await this.loadConfig();
    this.checkParty(requested);
    const npc = await this.prisma.nPCEnemy.findUnique({ where: { id: npcEnemyId } });
    const camp = npc ? npcDefinition(config, npc.code) : null;
    if (!npc || !npc.isActive || !camp) throw new NotFoundException('NPC enemy not found or inactive');

    const units = Object.entries(requested).filter(([, quantity]) => quantity > 0);

    const active = await this.prisma.march.findMany({ where: { cityId: city.id, status: { in: ['MARCHING', 'ENGAGED', 'RETURNING'] } } });
    const underway = (march: any) => march.status === 'MARCHING' || march.status === 'ENGAGED';
    if (active.some((march) => underway(march) && march.npcEnemyId === npc.id)) {
      throw new PrerequisiteNotMetException('Đã có đạo quân đang tiến về đó');
    }
    if (camp.kind === 'LAIR') {
      const lair = await this.battleService.lairStatus(city.id, config);
      // Lairs already marched on count toward the day, or several heroes could overrun the limit at once.
      const lairCodes = config.npc_enemies.definitions.filter((d) => d.kind === 'LAIR').map((d) => d.code);
      const marching = active.filter((m) => underway(m) && m.npcEnemyId).map((m) => m.npcEnemyId);
      const inFlight = await this.prisma.nPCEnemy.count({ where: { id: { in: marching }, code: { in: lairCodes } } });
      if (lair.usedToday + inFlight >= lair.dailyLimit) throw new PrerequisiteNotMetException(`Hôm nay đã đánh đủ ${lair.dailyLimit} hang`);
    } else {
      const cooldown = await this.battleService.cooldownRemaining(city.id, npc.id, config);
      if (cooldown > 0) throw new PrerequisiteNotMetException(`${npc.name} đang tập hợp lại, còn ${Math.ceil(cooldown / 60)} phút`);
    }

    const heroes = await this.checkHeroes(city.id, heroIds, units, config, camp.kind === 'LAIR');
    if (camp.kind === 'REGION') {
      const home = await this.ensureCoordinates(city.id);
      const spot = (await this.regionTiles(city.id, home, config)).get(camp.code);
      if (!spot || (regionSpotId && regionSpotId !== spot.id)) throw new NotFoundException('Region spot not found');
      const from = regionLaunchPoint(config, spot.x, spot.y);
      return this.depart(city.id, from, spot, units, heroes, { kind: 'NPC', npcEnemyId: npc.id, coordinateSpace: 'REGION' }, npc.name, config, true);
    }
    if (regionSpotId) throw new NotFoundException('Region spot does not match target');
    const from = await this.launchFrom(city.id, { x: camp.x, y: camp.y });
    return this.depart(city.id, from, { x: camp.x, y: camp.y }, units, heroes, { kind: 'NPC', npcEnemyId: npc.id }, npc.name, config);
  }

  /** Marches on another player's city. Everything but the target is the same as marching on a camp. */
  async sendPlunder(playerId: string, targetCityId: string, requested: Record<string, number>, heroIds: string[]) {
    const city = await this.prisma.city.findUnique({ where: { playerId }, include: { player: { include: { civilization: true } } } });
    if (!city) throw new NotFoundException('City not found');
    await this.armyService.settleTraining(city.id);
    await this.settle(city.id);
    const config = await this.loadConfig();
    this.checkParty(requested);
    if (targetCityId === city.id) throw new PrerequisiteNotMetException('Không thể cướp thành của chính mình');

    const target = await this.prisma.city.findUnique({ where: { id: targetCityId }, include: { player: { include: { civilization: true } } } });
    if (!target) throw new NotFoundException('City not found');
    const block = plunderBlock(this.side(city), this.side(target));
    if (block) throw new PrerequisiteNotMetException(block);

    const active = await this.prisma.march.findMany({ where: { cityId: city.id, status: { in: ['MARCHING', 'ENGAGED', 'RETURNING'] } } });
    if (active.some((march) => ['MARCHING', 'ENGAGED'].includes(march.status) && march.targetCityId === targetCityId)) {
      throw new PrerequisiteNotMetException('Đã có đạo quân đang tiến về thành này');
    }
    const cooldown = await this.plunderCooldown(city.id, targetCityId, config);
    if (cooldown > 0) throw new PrerequisiteNotMetException(`Vừa cướp thành này, còn ${Math.ceil(cooldown / 60)} phút mới được cướp lại`);

    const to = await this.ensureCoordinates(target.id);
    const from = await this.launchFrom(city.id, to);
    const units = Object.entries(requested).filter(([, quantity]) => quantity > 0);
    const heroes = await this.checkHeroes(city.id, heroIds, units, config, false);
    return this.depart(city.id, from, to, units, heroes, { kind: 'PLUNDER', targetCityId, targetName: target.name }, target.name, config);
  }

  /** Joins a declared war, on whichever side this player's civilization is. Has to arrive before it starts. */
  async sendToWar(playerId: string, warId: string, requested: Record<string, number>, heroIds: string[]) {
    const city = await this.prisma.city.findUnique({ where: { playerId }, include: { player: { include: { civilization: true } } } });
    if (!city) throw new NotFoundException('City not found');
    await this.armyService.settleTraining(city.id);
    await this.settle(city.id);
    const config = await this.loadConfig();
    this.checkParty(requested);
    const war = await this.prisma.zoneWar.findUnique({ where: { id: warId } });
    if (!war || !['DECLARED', 'LIVE'].includes(war.status)) throw new NotFoundException('Chiến sự không còn nữa');
    // A battle being fought live takes armies until it ends; they join on arrival.
    const live = war.status === 'LIVE' ? await this.prisma.liveBattle.findUnique({ where: { warId: war.id } }) : null;
    if (war.status === 'LIVE' && live?.status !== 'OPEN') throw new NotFoundException('Chiến sự không còn nữa');
    const civ = city.player.civilization?.code;
    const siege = war.kind === 'SIEGE';
    // A city with no guild in it is held by its own nation, whose players may come to its defence.
    const holder = siege
      ? siegeHolder(config, war.zoneCode, await this.prisma.siegeCity.findUnique({ where: { code: war.zoneCode } }))
      : (await this.prisma.zone.findUnique({ where: { code: war.zoneCode } }))?.civilizationCode;
    const side = civ === war.attackerCiv ? 'ATTACK' : holder === civ ? 'DEFEND' : null;
    if (!side) throw new PrerequisiteNotMetException('Nước của bạn không tham gia trận này');

    const units = Object.entries(requested).filter(([, quantity]) => quantity > 0);
    const heroes = await this.checkHeroes(city.id, heroIds, units, config, false);
    const target = siege ? siegeCity(config, war.zoneCode) : null;
    const to = target ? { x: target.x, y: target.y } : zoneCenter(war.zoneCode);
    const from = await this.launchFrom(city.id, to);
    const seconds = marchSeconds(config, tileDistance(from.x, from.y, to.x, to.y), heroPassives(config, heroes).march_speed);
    if (live) {
      if (Date.now() + seconds * 1000 > live.endsAt.getTime()) throw new PrerequisiteNotMetException('Quân không kịp đến trước khi trận đánh kết thúc');
    } else if (Date.now() + seconds * 1000 > war.startsAt.getTime()) {
      throw new PrerequisiteNotMetException('Quân không kịp đến trước khi chiến sự bắt đầu');
    }
    const name = target?.name ?? config.world.zones.definitions.find((definition) => definition.code === war.zoneCode).name;
    return this.depart(city.id, from, to, units, heroes, { kind: 'WAR', zoneWarId: war.id, warSide: side, targetName: name }, name, config);
  }

  /** Sends an army to a tile of the world map, where it camps until recalled. Nothing is fought. */
  async sendEncamp(playerId: string, x: number, y: number, requested: Record<string, number>, heroIds: string[]) {
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x > 100000 || y > 100000) throw new PrerequisiteNotMetException('Tọa độ không hợp lệ');
    const city = await this.prisma.city.findUnique({ where: { playerId } });
    if (!city) throw new NotFoundException('City not found');
    await this.armyService.settleTraining(city.id);
    await this.settle(city.id);
    const config = await this.loadConfig();
    this.checkParty(requested);
    const units = Object.entries(requested).filter(([, quantity]) => quantity > 0);
    const heroes = await this.checkHeroes(city.id, heroIds, units, config, false);
    const to = { x, y };
    const from = await this.launchFrom(city.id, to);
    const name = `Đóng quân ${x}:${y}`;
    return this.depart(city.id, from, to, units, heroes, { kind: 'ENCAMP', targetName: name }, name, config);
  }

  /** Calls a camped army home; the way back takes as long as the way out. */
  async recall(playerId: string, marchId: string) {
    const city = await this.prisma.city.findUnique({ where: { playerId } });
    if (!city) throw new NotFoundException('City not found');
    await this.settle(city.id);
    const march = await this.prisma.march.findFirst({ where: { id: marchId, cityId: city.id, kind: 'ENCAMP', status: 'RALLIED' } });
    if (!march) throw new NotFoundException('Không có đạo quân đang đóng ở đó');
    const returnsAt = new Date(Date.now() + outbound(march) * 1000);
    const claimed = await this.prisma.march.updateMany({ where: { id: march.id, status: 'RALLIED' }, data: { status: 'RETURNING', survivors: march.units as any, returnsAt } });
    if (claimed.count === 0) throw new NotFoundException('Không có đạo quân đang đóng ở đó');
    return this.describe({ ...march, status: 'RETURNING', survivors: march.units, returnsAt }, march.targetName ?? '');
  }

  /** Attacks an outpost in a zone this player's civilization holds, as on the wiki. */
  async sendToOutpost(playerId: string, outpostId: string, requested: Record<string, number>, heroIds: string[]) {
    const city = await this.prisma.city.findUnique({ where: { playerId }, include: { player: { include: { civilization: true } } } });
    if (!city) throw new NotFoundException('City not found');
    await this.armyService.settleTraining(city.id);
    await this.settle(city.id);
    const config = await this.loadConfig();
    this.checkParty(requested);
    const outpost = await this.prisma.outpost.findUnique({ where: { id: outpostId }, include: { city: { include: { player: { include: { civilization: true } } } } } });
    if (!outpost) throw new NotFoundException('Outpost not found');
    const block = await this.outpostBlock(outpost, city.player.civilization?.code, config);
    if (block) throw new PrerequisiteNotMetException(block);
    const units = Object.entries(requested).filter(([, quantity]) => quantity > 0);
    const heroes = await this.checkHeroes(city.id, heroIds, units, config, false);
    const to = { x: outpost.x, y: outpost.y };
    const from = await this.launchFrom(city.id, to);
    const name = `Tiền đồn ${outpost.name}`;
    return this.depart(city.id, from, to, units, heroes, { kind: 'OUTPOST', outpostId: outpost.id, targetCityId: outpost.cityId, targetName: name }, name, config);
  }

  /** Why this civilization can't attack this outpost now, if it can't. */
  async outpostBlock(outpost: any, civ: string | undefined, config: any): Promise<string | null> {
    if (outpost.city.player.civilization?.code === civ) return 'Không thể đánh tiền đồn cùng nước';
    const zone = await this.prisma.zone.findUnique({ where: { code: outpost.zoneCode } });
    if (zone?.civilizationCode !== civ) return 'Nước của bạn phải giữ vùng này mới đánh được tiền đồn';
    if (outpost.lastAttackedAt) {
      const wait = outpost.lastAttackedAt.getTime() / 1000 + config.outposts.attack_cooldown_seconds - Date.now() / 1000;
      if (wait > 0) return `Tiền đồn vừa bị đánh, còn ${Math.ceil(wait / 60)} phút`;
    }
    return null;
  }

  private checkParty(requested: Record<string, number>) {
    const units = Object.entries(requested ?? {}).filter(([, quantity]) => quantity > 0);
    if (units.length === 0 || Object.values(requested).some((quantity) => !Number.isInteger(quantity) || quantity < 0)) {
      throw new InsufficientArmyException('Chưa chọn lính để gửi đi');
    }
  }

  private side(city: any) {
    return { civilization: city.player.civilization?.code ?? null, age: city.player.age };
  }

  /** Seconds until this city may raid that one again, so one army can't strip a player in a loop. */
  async plunderCooldown(cityId: string, targetCityId: string, config: any): Promise<number> {
    const last = await this.prisma.march.findFirst({
      where: { cityId, targetCityId, kind: 'PLUNDER', status: { in: ['RETURNING', 'DONE'] } },
      orderBy: { arrivesAt: 'desc' },
    });
    // Only a success starts the clock: a failed raid already cost its army.
    if (!last || (last.report as any)?.result !== 'VICTORY') return 0;
    return Math.max(0, Math.ceil(last.arrivesAt.getTime() / 1000 + config.world.plunder.repeat_cooldown_seconds - Date.now() / 1000));
  }

  /** Cities the War Room offers, nearest first, each with whether it can be raided and why not. */
  async targets(playerId: string, limit = 30) {
    const city = await this.prisma.city.findUnique({ where: { playerId }, include: { player: { include: { civilization: true } } } });
    if (!city) throw new NotFoundException('City not found');
    const config = await this.loadConfig();
    const points = await this.launchPoints(city.id);
    const others = await this.prisma.city.findMany({
      where: { id: { not: city.id }, worldX: { not: null } },
      include: { player: { include: { civilization: true } } },
    });
    const annotated = await Promise.all(others
      .map((other) => {
        const from = nearestPoint(points, other.worldX, other.worldY);
        return { other, distance: tileDistance(from.x, from.y, other.worldX, other.worldY) };
      })
      .sort((a, b) => a.distance - b.distance)
      .slice(0, limit)
      .map(async ({ other, distance }) => ({
        ...this.publicCity(other),
        distance,
        secondsOneWay: marchSeconds(config, distance),
        block: plunderBlock(this.side(city), this.side(other)),
        cooldownSeconds: await this.plunderCooldown(city.id, other.id, config),
      })));
    return { targets: annotated };
  }

  publicCity(city: any) {
    const DAY = 24 * 60 * 60 * 1000;
    const idle = Date.now() - city.player.lastSeenAt.getTime();
    return {
      id: city.id,
      name: city.name,
      x: city.worldX,
      y: city.worldY,
      username: city.player.username,
      level: city.player.level,
      age: city.player.age,
      civilization: city.player.civilization?.code ?? null,
      // The wiki's diamonds: seen within 2 days, within 6, or gone a week and more.
      activity: idle <= 2 * DAY ? 'ACTIVE' : idle <= 6 * DAY ? 'AWAY' : 'INACTIVE',
    };
  }

  /** All marches use their actual world endpoints for time and round-trip food. */
  private async depart(cityId: string, from: { x: number; y: number }, to: { x: number; y: number }, units: [string, number][], heroes: any[], target: object, targetName: string, config: any, inRegion = false) {
    const travelConfig = inRegion ? regionTravelConfig(config) : config;
    const distance = tileDistance(from.x, from.y, to.x, to.y);
    const headcount = units.reduce((sum, [, quantity]) => sum + quantity, 0);
    const food = marchFood(travelConfig, headcount, distance, heroFoodDiscount(config, heroes));
    const maxFood = travelConfig.world.march.max_food * heroes.length;
    if (food > maxFood) {
      throw new PrerequisiteNotMetException(`Cần ${food} lương thực, các anh hùng này mang được ${maxFood}. Hãy gửi ít lính hơn.`);
    }
    const seconds = marchSeconds(travelConfig, distance, heroPassives(config, heroes).march_speed);

    return this.prisma.$transaction(async (tx) => {
      for (const [unitCode, quantity] of units) {
        // Conditional decrement: two orders at once can't both spend the same soldiers.
        const taken = await tx.armyUnit.updateMany({ where: { cityId, unitCode, quantity: { gte: quantity } }, data: { quantity: { decrement: quantity } } });
        if (taken.count === 0) throw new InsufficientArmyException('Không đủ lính để gửi đi');
      }
      if (food > 0) await this.resourceService.deductResources(cityId, { FOOD: food }, tx);
      const now = new Date();
      const march = await tx.march.create({
        data: {
          cityId,
          ...target,
          heroIds: heroes.map((hero) => hero.id),
          units: Object.fromEntries(units),
          foodSpent: food,
          fromX: from.x,
          fromY: from.y,
          toX: to.x,
          toY: to.y,
          departedAt: now,
          arrivesAt: new Date(now.getTime() + seconds * 1000),
        },
      });
      // Conditional: a hero can't be sent out twice by two orders at once.
      const claimed = await tx.hero.updateMany({ where: { id: { in: heroes.map((hero) => hero.id) }, marchId: null }, data: { marchId: march.id } });
      if (claimed.count !== heroes.length) throw new PrerequisiteNotMetException('Anh hùng vừa được giao việc khác');
      return this.describe(march, targetName);
    });
  }

  /**
   * Lazy, like every queue here: finished legs land when next observed. Claiming the row first
   * keeps concurrent polls from fighting a battle twice. Arrival and return may both be overdue
   * after a long absence, so a march can move through both in one call.
   */
  async settle(cityId: string) {
    const now = new Date();
    // A raid must resolve whichever side looks first, or a defender couldn't learn they'd been hit.
    const due = await this.prisma.march.findMany({ where: { status: 'MARCHING', arrivesAt: { lte: now }, OR: [{ cityId }, { targetCityId: cityId }] }, orderBy: { arrivesAt: 'asc' } });
    if (due.length) {
      const config = await this.loadConfig();
      for (const march of due) {
        if (march.kind === 'WAR' || march.kind === 'ENCAMP') await this.prisma.march.updateMany({ where: { id: march.id, status: 'MARCHING' }, data: { status: 'RALLIED' } });
        // An army that has only just arrived waits a moment for its player to take command. A raid
        // waits for the city it hit too, when it can be fought live: its player may command the
        // defence. Otherwise a defender looking first gets the fight at once.
        else if (fieldSettings(config).enabled && now < choiceUntil(march, config) && (march.cityId === cityId || this.defensible(march))) {
          await this.prisma.march.updateMany({ where: { id: march.id, status: 'MARCHING' }, data: { status: 'ENGAGED' } });
        } else await this.resolveInstantly(march, config);
      }
    }
    await this.settleEngaged(cityId, now);
    await this.warService.resolveDue();
    const home = await this.prisma.march.findMany({ where: { cityId, status: 'RETURNING', returnsAt: { lte: now } } });
    for (const march of home) await this.comeHome(march);
  }

  /** Marches waiting on their player: nobody took command in time, or the one who did went quiet. */
  private async settleEngaged(cityId: string, now: Date) {
    // The battle table is only read for marches that are waiting, so nothing else depends on it.
    // A raid waiting on its raider is settled by the city it hit looking too.
    const engaged = await this.prisma.march.findMany({ where: { status: 'ENGAGED', OR: [{ cityId }, { targetCityId: cityId }] } });
    if (engaged.length === 0) return;
    const config = await this.loadConfig();
    for (const march of engaged) {
      const live = await this.liveRaid(march);
      if (live) {
        // The battle loop ends it. Only one nobody is running any more, long overdue, is settled here.
        if (live.status === 'OPEN' && !this.liveBattles.running(live.id) && now.getTime() >= live.endsAt.getTime() + fieldSettings(config).grace_seconds * 1000) {
          await this.concludeLiveRaid(live, march);
        }
        continue;
      }
      const battle = await this.fieldBattles.find(march.id);
      if (battle) {
        if (now >= battle.deadlineAt) await this.finishField(march, battle, config, battle.deadlineAt);
      } else if (now >= choiceUntil(march, config)) {
        await this.resolveInstantly(march, config, choiceUntil(march, config));
      }
    }
  }

  /** Whether a raid can be fought live, the city it hit commanding its own defence. */
  private defensible(march: { kind: string }) {
    return march.kind === 'PLUNDER' && Boolean(this.liveBattles?.available);
  }

  /** The live battle a raid is being fought in, if either player took command. */
  private liveRaid(march: { id: string; kind: string }) {
    if (march.kind !== 'PLUNDER' || !this.liveBattles) return null;
    return this.prisma.liveBattle.findUnique({ where: { marchId: march.id } });
  }

  /** What the game needs to put a player onto a raid fought live, in the shape of a live war. */
  private liveInfo(battle: Running | { id: string; endsAt: Date; state: any }, march: any, side: 'ATTACK' | 'DEFEND', placeName: string) {
    return {
      battleId: battle.id, warId: null, marchId: march.id, kind: 'RAID', placeName, side, watchSide: side,
      endsAt: battle.endsAt, tick: battle.state?.tick ?? 0, maxTicks: battle.state?.rules?.maxTicks ?? 0,
    };
  }

  /**
   * Opens the raid as a live battle, whichever of the two players takes command first; the other
   * may join it any time it runs. The raider's heroes drink once, when it opens.
   */
  private async openLiveRaid(march: any, config: any, side: 'ATTACK' | 'DEFEND') {
    const placeName = side === 'ATTACK'
      ? march.targetName ?? 'Thành địch'
      : `${(await this.prisma.city.findUnique({ where: { id: march.cityId }, select: { name: true } }))?.name ?? ''}`;
    const existing = await this.prisma.liveBattle.findUnique({ where: { marchId: march.id } });
    if (existing) {
      if (existing.status !== 'OPEN') throw new ConflictException('Trận cướp này đã kết thúc');
      return this.liveInfo(existing, march, side, placeName);
    }
    const { leaders, bonus } = await this.heroService.fieldLeaders((march.heroIds ?? []) as string[], config, march.cityId);
    const setup = await this.plunderSetup(march, config, bonus, leaders);
    return this.liveInfo(await this.liveBattles.openRaid(march, setup), march, side, placeName);
  }

  /**
   * The city raided takes command of its own defence. Only while the raid waits at the gates and
   * the raider hasn't already started a battle of their own; a raid already fought live is joined.
   */
  async defend(playerId: string, marchId: string) {
    const city = await this.prisma.city.findUnique({ where: { playerId } });
    if (!city) throw new NotFoundException('City not found');
    await this.settle(city.id);
    const march = await this.prisma.march.findFirst({ where: { id: marchId, targetCityId: city.id, kind: 'PLUNDER' } });
    if (!march) throw new NotFoundException('March not found');
    const config = await this.loadConfig();
    const live = await this.liveRaid(march);
    if (live?.status === 'OPEN') return this.openLiveRaid(march, config, 'DEFEND');
    if (!this.defensible(march)) throw new ConflictException('Chưa thể tự chỉ huy phòng thủ');
    if (march.status !== 'ENGAGED') throw new ConflictException('Trận cướp này đã kết thúc');
    if (await this.fieldBattles.find(march.id)) throw new ConflictException('Kẻ địch đã vào trận; máy sẽ phòng thủ thay bạn');
    if (new Date() >= choiceUntil(march, config)) throw new ConflictException('Đã quá thời gian chọn');
    return this.openLiveRaid(march, config, 'DEFEND');
  }

  /** A raid fought live is over: booked as any other raid, from the battle both sides fought. */
  async finishLiveRaid(marchId: string, state: BattleState, endedAt: Date) {
    const march = await this.prisma.march.findUnique({ where: { id: marchId } });
    if (!march) return;
    await this.raidOnArrival(march, await this.loadConfig(), endedAt, { battleId: null, seed: '', outcome: outcomeOf(state), state, live: true });
  }

  /** A raid left open by a battle loop that stopped: the computer fights the rest, then it is booked. */
  private async concludeLiveRaid(live: any, march: any) {
    const state = resumeBattle(JSON.parse(JSON.stringify(live.state)) as BattleState, [], { auto: [0, 1] });
    const claimed = await this.prisma.liveBattle.updateMany({ where: { id: live.id, status: 'OPEN' }, data: { status: 'DONE', state: state as any, tick: state.tick, outcome: outcomeOf(state) as any, completedAt: live.endsAt } });
    if (claimed.count === 0) return;
    await this.finishLiveRaid(march.id, state, live.endsAt);
  }

  /** The player's march, waiting at its target for them to take command or wave it on. */
  private async engaged(playerId: string, marchId: string) {
    const city = await this.prisma.city.findUnique({ where: { playerId } });
    if (!city) throw new NotFoundException('City not found');
    await this.settle(city.id);
    const found = await this.prisma.march.findFirst({ where: { id: marchId, cityId: city.id } });
    if (!found) throw new NotFoundException('March not found');
    return { march: { ...found, fieldBattle: await this.fieldBattles.find(found.id) }, config: await this.loadConfig() };
  }

  /** Where a march's battle stands: still to be chosen, being fought, or over. */
  async battle(playerId: string, marchId: string) {
    const { march, config } = await this.engaged(playerId, marchId);
    const live = await this.liveRaid(march);
    return {
      marchStatus: march.status,
      choiceUntil: march.status === 'ENGAGED' && !march.fieldBattle && !live ? choiceUntil(march, config) : null,
      battle: march.fieldBattle ? this.fieldBattles.describe(march.fieldBattle) : null,
      // A raid fought live goes over the socket: the game joins it there.
      live: live?.status === 'OPEN' ? this.liveInfo(live, march, 'ATTACK', march.targetName ?? 'Thành địch') : null,
    };
  }

  /** Takes command: lines both armies up and starts the clock. Heroes drink and cast here, once. */
  async openBattle(playerId: string, marchId: string) {
    const { march, config } = await this.engaged(playerId, marchId);
    if (march.fieldBattle) return this.fieldBattles.describe(march.fieldBattle);
    if (march.status !== 'ENGAGED') throw new ConflictException('Đạo quân này không chờ lệnh giao chiến');
    // A raid has a player on the other side too: it is fought live, so they can command it as well.
    if (this.defensible(march)) return { live: await this.openLiveRaid(march, config, 'ATTACK') };
    const { leaders, bonus } = await this.heroService.fieldLeaders((march.heroIds ?? []) as string[], config, march.cityId);
    let setup: BattleSetup;
    if (march.kind === 'PLUNDER') setup = await this.plunderSetup(march, config, bonus, leaders);
    else if (march.kind === 'OUTPOST') {
      const found = await this.outpostSetup(march, config, bonus, leaders);
      if (!found) {
        // Changed hands on the way, to the attacker's own side: nothing to fight, and the march turns back.
        await this.outpostOnArrival(march, config, new Date());
        throw new ConflictException('Tiền đồn không còn là mục tiêu');
      }
      setup = found;
    } else setup = await this.battleService.fieldSetup(march.cityId, march.npcEnemyId, march.units as Record<string, number>, config, bonus, leaders);
    return this.fieldBattles.describe(await this.fieldBattles.open(march, setup, config));
  }

  /** A checkpoint: the commands given since the last one. Ends the march's battle if they decide it. */
  async battleCommands(playerId: string, marchId: string, commands: unknown, uptoTick: number, handOver = false) {
    const { march, config } = await this.engaged(playerId, marchId);
    const battle = march.fieldBattle;
    if (!battle) throw new ConflictException('Chưa vào trận');
    if (battle.status !== 'OPEN') return { ...this.fieldBattles.describe(battle), report: march.report };
    const checkpoint = await this.fieldBattles.advance(battle, commands, uptoTick);
    if (!checkpoint.result && !handOver) return checkpoint;
    // Over, or the player has handed the rest to the computer.
    await this.finishField(march, { ...battle, state: checkpoint.state, tick: checkpoint.tick }, config, new Date());
    const done = await this.prisma.march.findUnique({ where: { id: march.id } });
    return { ...this.fieldBattles.describe(await this.fieldBattles.find(march.id)), report: done.report };
  }

  /** Waves the army on without commanding it. Before the battle opens this is the old instant fight. */
  async autoBattle(playerId: string, marchId: string) {
    const { march, config } = await this.engaged(playerId, marchId);
    if (march.status !== 'ENGAGED') throw new ConflictException('Đạo quân này không chờ lệnh giao chiến');
    if (await this.liveRaid(march)) throw new ConflictException('Trận đang diễn ra trực tiếp; rời chiến trường để máy đánh thay');
    if (march.fieldBattle) await this.finishField(march, march.fieldBattle, config, new Date());
    else await this.resolveInstantly(march, config, new Date());
    const done = await this.prisma.march.findUnique({ where: { id: march.id } });
    return { marchStatus: done.status, report: done.report };
  }

  private finishField(march: any, battle: any, config: any, endedAt: Date) {
    const { outcome, state } = this.fieldBattles.conclude(battle);
    const field = { battleId: battle.id, seed: battle.setup.seed, outcome, state };
    if (march.kind === 'PLUNDER') return this.raidOnArrival(march, config, endedAt, field);
    if (march.kind === 'OUTPOST') return this.outpostOnArrival(march, config, endedAt, field);
    return this.fightOnArrival(march, config, endedAt, field);
  }

  /** The fight as it always was, decided on the spot, for an army nobody is commanding. */
  private resolveInstantly(march: any, config: any, foughtAt: Date = march.arrivesAt) {
    if (march.kind === 'PLUNDER') return this.raidOnArrival(march, config, foughtAt);
    if (march.kind === 'OUTPOST') return this.outpostOnArrival(march, config, foughtAt);
    return this.fightOnArrival(march, config, foughtAt);
  }

  /**
   * An attack on an outpost on the field: the march's army and heroes against the troops stationed
   * there, at their owner's research. Null when it is no longer an enemy's to attack.
   */
  private async outpostSetup(march: any, config: any, bonus: any, leaders: Array<{ hero: any; vitals: any }>): Promise<BattleSetup | null> {
    const load = (id: string) => this.prisma.city.findUnique({ where: { id }, include: { research: true, player: { include: { civilization: true } } } });
    const outpost = await this.prisma.outpost.findUnique({ where: { id: march.outpostId } });
    if (!outpost) return null;
    const [attacker, defender] = await Promise.all([load(march.cityId), load(outpost.cityId)]);
    if (defender.player.civilization?.code === attacker.player.civilization?.code) return null;
    return this.battleService.playerFieldSetup(
      { units: march.units, civilization: attacker.player.civilization, research: attacker.research, heroes: bonus },
      { units: outpost.garrison as Record<string, number>, civilization: defender.player.civilization, research: defender.research },
      config, leaders,
    );
  }

  /**
   * A raid on the field: the raider's army against everything at home in the target city, its best
   * heroes leading it in person with the computer in command, behind the walls, gate and watch
   * towers the city has built.
   */
  private async plunderSetup(march: any, config: any, bonus: any, leaders: Array<{ hero: any; vitals: any }>) {
    await this.resourceService.updateProduction(march.targetCityId);
    await this.armyService.settleTraining(march.targetCityId);
    const load = (id: string) => this.prisma.city.findUnique({
      where: { id },
      include: { armyUnits: true, research: true, buildings: true, player: { include: { civilization: true } } },
    });
    const [attacker, defender] = await Promise.all([load(march.cityId), load(march.targetCityId)]);
    const now = new Date();
    const guards = (await this.guards(defender.id, config)).map((hero) => ({ hero, vitals: heroVitals(config, hero, now) }))
      .filter(({ hero, vitals }) => vitals.hp > 0 && !(hero.woundedUntil && hero.woundedUntil > now))
      .map(({ hero, vitals }) => ({ hero: { ...hero, strength: heroStrength(config, vitals) }, vitals }));
    const home = Object.fromEntries(defender.armyUnits.map((unit) => [unit.unitCode, unit.quantity]));
    return this.battleService.playerFieldSetup(
      { units: march.units, civilization: attacker.player.civilization, research: attacker.research, heroes: bonus },
      {
        units: home, civilization: defender.player.civilization, research: defender.research,
        heroes: withTerritory(config, heroBonus(config, guards.map((guard) => guard.hero)), defender.player),
      },
      config, leaders, guards, cityDefenses(config, defender.buildings, rulesFromConfig(config)),
    );
  }

  /** Heroes at home lead a city's defence, the best few of them. */
  private guards(cityId: string, config: any) {
    return this.prisma.hero.findMany({ where: { cityId, marchId: null }, orderBy: { level: 'desc' }, take: config.heroes.max_per_march });
  }

  /**
   * Settles a march's fight with a camp. `foughtAt` is when the fight ended, which the way home is
   * counted from. With `field` the engine has already decided it; otherwise it is resolved here.
   */
  private async fightOnArrival(march: any, config: any, foughtAt: Date = march.arrivesAt, field?: { battleId: string; seed: string; outcome: any; state: any }) {
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.march.updateMany({ where: { id: march.id, status: { in: ['MARCHING', 'ENGAGED'] } }, data: { status: 'FIGHTING' } });
      if (claimed.count === 0) return;
      const heroIds = (march.heroIds ?? []) as string[];
      if (field) {
        await tx.fieldBattle.update({
          where: { id: field.battleId },
          data: { status: 'DONE', state: field.state, tick: field.outcome.ticks, outcome: field.outcome, completedAt: foughtAt },
        });
      }
      const { summary, survivors } = field
        ? await this.battleService.recordField(tx, march.cityId, march.npcEnemyId, field.outcome, field.seed, config)
        : await this.battleService.fight(tx, march.cityId, march.npcEnemyId, march.units, config, await this.heroService.bonus(heroIds, config, march.cityId));
      const alive = Object.values(survivors).reduce((sum: number, quantity: number) => sum + quantity, 0);
      const camp = [...config.npc_enemies.definitions, ...(config.region?.mobs ?? [])].find((d) => d.name === (summary as any).npcEnemy.name && d.level === (summary as any).npcEnemy.level);
      const won = (summary as any).result === 'VICTORY';
      (summary as any).heroes = await this.heroService.reward(tx, heroIds, won ? camp?.rewards?.EXP ?? 0 : 0, config, camp?.kind === 'LAIR');
      // On the field each hero ends with what it fought to; otherwise the usual wear applies.
      if (field) await this.heroService.afterField(tx, field.outcome.attacker.heroes ?? [], config);
      if (alive === 0) await this.heroService.wound(tx, heroIds, config);
      await loseSoldiers(tx, config, march.cityId, total(asCounts((summary as any).casualties?.attacker)));
      const seconds = outbound(march);
      await tx.march.update({
        where: { id: march.id },
        data: {
          status: alive > 0 ? 'RETURNING' : 'DONE',
          survivors,
          report: summary as any,
          // Counted from when the fight was over, not from when someone looked.
          returnsAt: new Date(foughtAt.getTime() + seconds * 1000),
        },
      });
    }, { timeout: 30000 });
  }

  private async raidOnArrival(march: any, config: any, foughtAt: Date = march.arrivesAt, field?: Decided) {
    const load = (id: string) => this.prisma.city.findUnique({
      where: { id },
      include: { armyUnits: true, research: true, buildings: true, player: { include: { civilization: true } } },
    });
    await this.resourceService.updateProduction(march.targetCityId);
    await this.armyService.settleTraining(march.targetCityId);
    const [attacker, defender] = await Promise.all([load(march.cityId), load(march.targetCityId)]);
    const heroIds = (march.heroIds ?? []) as string[];
    // On the field the heroes already drank and the guards already stood: the battle has them.
    const [attackerBonus, guards] = field
      ? [null, field.outcome.defender.heroes.map((hero) => ({ id: hero.heroId }))]
      : await Promise.all([this.heroService.bonus(heroIds, config, march.cityId), this.guards(defender.id, config)]);
    const oneWay = outbound(march);
    const returnsAt = new Date(foughtAt.getTime() + oneWay * 1000);

    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.march.updateMany({ where: { id: march.id, status: { in: ['MARCHING', 'ENGAGED'] } }, data: { status: 'FIGHTING' } });
      if (claimed.count === 0) return;
      let fight: ReturnType<BattleService['fightPlayers']>;
      if (field) {
        // A live battle keeps its own row; the battle loop closes it.
        if (field.battleId) {
          await tx.fieldBattle.update({
            where: { id: field.battleId },
            data: { status: 'DONE', state: field.state, tick: field.outcome.ticks, outcome: field.outcome as any, completedAt: foughtAt },
          });
        }
        fight = fieldFight(field.outcome, field.state.rules?.ticksPerSecond ?? 10, field.live);
        // Soldiers trained or lost at home while the battle went on are not the battle's: take only its dead.
        for (const { unitCode, lost } of fight.defenderLost) {
          if (lost <= 0) continue;
          const row = await tx.armyUnit.findFirst({ where: { cityId: defender.id, unitCode } });
          if (row) await tx.armyUnit.update({ where: { id: row.id }, data: { quantity: Math.max(0, row.quantity - lost) } });
        }
      } else {
        const home = Object.fromEntries(defender.armyUnits.map((unit) => [unit.unitCode, unit.quantity]));
        fight = this.battleService.fightPlayers(
          { units: march.units, civilization: attacker.player.civilization, research: attacker.research, heroes: attackerBonus },
          { units: home, civilization: defender.player.civilization, research: defender.research, heroes: withTerritory(config, heroBonus(config, guards), defender.player) },
          config, cityDefenses(config, defender.buildings, rulesFromConfig(config)),
        );
        for (const [unitCode, quantity] of Object.entries<number>(fight.defenderLeft)) {
          await tx.armyUnit.updateMany({ where: { cityId: defender.id, unitCode }, data: { quantity } });
        }
      }

      // Only a win takes anything. Loot leaves the target now and reaches the raider when they get home.
      const won = fight.result === 'VICTORY';
      const carriers = Object.values<number>(fight.attackerLeft).reduce((sum, quantity) => sum + quantity, 0);
      let loot: Record<string, number> = {};
      if (won) {
        const stock = await tx.playerResource.findMany({ where: { cityId: defender.id } });
        loot = plunderLoot(config, Object.fromEntries(stock.map((row) => [row.resourceCode, Number(row.amount)])), carriers * (1 + heroPassives(config, await tx.hero.findMany({ where: { id: { in: heroIds } } })).loot));
        for (const row of stock) {
          const taken = loot[row.resourceCode] ?? 0;
          if (taken > 0) await tx.playerResource.update({ where: { id: row.id }, data: { amount: { decrement: taken } } });
        }
      }
      const glory = config.world.plunder.glory_per_target_age * (ageIndex(config, defender.player.age) + 1);
      const killScore = (losses: { unitCode: string; lost: number }[]) => killExp(config, Object.fromEntries(losses.map((loss) => [loss.unitCode, loss.lost])));
      const raidHeroes = await this.heroService.reward(tx, heroIds, killScore(fight.defenderLost), config, false);
      const guardHeroes = await this.heroService.reward(tx, guards.map((hero) => hero.id), killScore(fight.attackerLost), config, false);
      if (field) await this.heroService.afterField(tx, [...field.outcome.attacker.heroes, ...field.outcome.defender.heroes], config);
      if (carriers === 0) await this.heroService.wound(tx, heroIds, config);
      const sameCivilization = attacker.player.civilization?.code === defender.player.civilization?.code;
      await addCarnage(tx, config, attacker.playerId, asCounts(fight.defenderLost), sameCivilization);
      await addCarnage(tx, config, defender.playerId, asCounts(fight.attackerLost), sameCivilization);
      await loseSoldiers(tx, config, attacker.id, total(asCounts(fight.attackerLost)));
      await loseSoldiers(tx, config, defender.id, total(asCounts(fight.defenderLost)));
      await tx.player.update({ where: { id: won ? attacker.playerId : defender.playerId }, data: { glory: { increment: fight.result === 'DRAW' ? 0 : glory } } });

      const lowered = Object.fromEntries(Object.entries(loot).map(([code, amount]) => [code.toLowerCase(), String(amount)]));
      await tx.march.update({
        where: { id: march.id },
        data: {
          status: carriers > 0 ? 'RETURNING' : 'DONE',
          survivors: fight.attackerLeft,
          loot,
          returnsAt,
          report: {
            kind: 'PLUNDER', result: fight.result, totalRounds: fight.totalRounds,
            mode: fight.mode, seconds: fight.seconds,
            npcEnemy: { name: `Thành ${defender.name}`, level: defender.player.level },
            casualties: { attacker: fight.attackerLost, defender: fight.defenderLost },
            reward: won ? lowered : null, glory: won ? glory : 0, heroes: raidHeroes,
          } as any,
          defenderReport: {
            kind: 'DEFENSE',
            result: won ? 'DEFEAT' : fight.result === 'DRAW' ? 'DRAW' : 'VICTORY',
            totalRounds: fight.totalRounds, mode: fight.mode, seconds: fight.seconds,
            npcEnemy: { name: `${attacker.player.username} (thành ${attacker.name})`, level: attacker.player.level },
            casualties: { attacker: fight.defenderLost, defender: fight.attackerLost },
            reward: null, stolen: won ? lowered : null, glory: fight.result === 'DEFEAT' ? glory : 0, heroes: guardHeroes,
          } as any,
        },
      });
    }, { timeout: 30000 });
  }

  /**
   * Settles an attack on an outpost. With `field` the engine has already decided it on the field;
   * otherwise the computer fights it here. `foughtAt` is when it ended, which the way home counts from.
   */
  private async outpostOnArrival(march: any, config: any, foughtAt: Date = march.arrivesAt, field?: { battleId: string; seed: string; outcome: BattleOutcome; state: any }) {
    const load = (id: string) => this.prisma.city.findUnique({ where: { id }, include: { research: true, player: { include: { civilization: true } } } });
    const attacker = await load(march.cityId);
    const outpost = await this.prisma.outpost.findUnique({ where: { id: march.outpostId } });
    const defender = outpost ? await load(outpost.cityId) : null;
    const oneWay = outbound(march);
    const returnsAt = new Date(foughtAt.getTime() + oneWay * 1000);
    const heroIds = (march.heroIds ?? []) as string[];
    // On the field the heroes already drank before the battle.
    const bonus = field ? null : await this.heroService.bonus(heroIds, config, march.cityId);
    const ownedByAttacker = await this.prisma.outpost.count({ where: { cityId: march.cityId } });

    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.march.updateMany({ where: { id: march.id, status: { in: ['MARCHING', 'ENGAGED'] } }, data: { status: 'FIGHTING' } });
      if (claimed.count === 0) return;
      if (field) {
        await tx.fieldBattle.update({
          where: { id: field.battleId },
          data: { status: 'DONE', state: field.state, tick: field.outcome.ticks, outcome: field.outcome as any, completedAt: foughtAt },
        });
      }
      // It may have changed hands on the way, to the attacker's own side: then there's nothing to fight.
      if (!outpost || defender.player.civilization?.code === attacker.player.civilization?.code) {
        await tx.march.update({
          where: { id: march.id },
          data: {
            status: 'RETURNING', survivors: march.units, returnsAt,
            report: { kind: 'OUTPOST', title: `${march.targetName}: không còn là mục tiêu`, result: 'DRAW', totalRounds: 0, npcEnemy: { name: march.targetName, level: 0 }, casualties: { attacker: [], defender: [] }, reward: null } as any,
          },
        });
        return;
      }
      const garrison = outpost.garrison as Record<string, number>;
      const fight = field
        ? fieldFight(field.outcome, field.state.rules?.ticksPerSecond ?? 10)
        : this.battleService.fightPlayers(
          { units: march.units, civilization: attacker.player.civilization, research: attacker.research, heroes: bonus },
          { units: garrison, civilization: defender.player.civilization, research: defender.research },
          config,
        );
      const won = fight.result === 'VICTORY';
      const rules = config.outposts;
      let note = 'Tiền đồn giữ vững.';
      // Only the battle's dead leave the garrison: troops stationed there while it went on stay.
      const current = ((await tx.outpost.findUnique({ where: { id: outpost.id } }))?.garrison ?? {}) as Record<string, number>;
      const left = { ...current };
      for (const { unitCode, lost } of fight.defenderLost) left[unitCode] = Math.max(0, (left[unitCode] ?? 0) - lost);
      const data: any = { garrison: left, lastAttackedAt: foughtAt };
      if (won && outpost.loyalty > 0) {
        data.loyalty = Math.max(0, outpost.loyalty - rules.loyalty_loss);
        note = `Lòng trung thành còn ${data.loyalty}.`;
      } else if (won && ownedByAttacker < outpostLimit(config, attacker.player.glory)) {
        // The wiki: enemy troops inside are destroyed, the buildings stay.
        const zoneName = config.world.zones.definitions.find((definition) => definition.code === outpost.zoneCode)?.name ?? outpost.zoneCode;
        Object.assign(data, { cityId: attacker.id, name: `${zoneName} (${attacker.player.username})`, garrison: {}, loyalty: rules.loyalty_after_capture, collectedAt: new Date() });
        note = `${attacker.player.username} đã chiếm tiền đồn.`;
      } else if (won) {
        note = 'Đã hết trung thành, nhưng chưa đủ vinh quang để giữ thêm tiền đồn.';
      }
      await tx.outpost.update({ where: { id: outpost.id }, data });
      const alive = Object.values<number>(fight.attackerLeft).reduce((sum, quantity) => sum + quantity, 0);
      const asRecord = (losses: { unitCode: string; lost: number }[]) => Object.fromEntries(losses.map((loss) => [loss.unitCode, loss.lost]));
      const heroes = await this.heroService.reward(tx, heroIds, killExp(config, asRecord(fight.defenderLost)), config, false);
      if (field) await this.heroService.afterField(tx, field.outcome.attacker.heroes, config);
      if (alive === 0) await this.heroService.wound(tx, heroIds, config);
      await addCarnage(tx, config, attacker.playerId, asCounts(fight.defenderLost), false);
      await addCarnage(tx, config, defender.playerId, asCounts(fight.attackerLost), false);
      await loseSoldiers(tx, config, attacker.id, total(asCounts(fight.attackerLost)));
      await loseSoldiers(tx, config, defender.id, total(asCounts(fight.defenderLost)));
      await tx.march.update({
        where: { id: march.id },
        data: {
          status: alive > 0 ? 'RETURNING' : 'DONE',
          survivors: fight.attackerLeft,
          returnsAt,
          report: {
            kind: 'OUTPOST', title: `Tấn công ${march.targetName}. ${note}`, result: fight.result, totalRounds: fight.totalRounds, mode: fight.mode, seconds: fight.seconds,
            npcEnemy: { name: march.targetName, level: 0 }, casualties: { attacker: fight.attackerLost, defender: fight.defenderLost }, reward: null, heroes,
          } as any,
          defenderReport: {
            kind: 'DEFENSE', title: `${march.targetName} bị ${attacker.player.username} tấn công. ${note}`,
            result: won ? 'DEFEAT' : fight.result === 'DRAW' ? 'DRAW' : 'VICTORY', totalRounds: fight.totalRounds,
            npcEnemy: { name: attacker.player.username, level: attacker.player.level }, casualties: { attacker: fight.defenderLost, defender: fight.attackerLost }, reward: null,
          } as any,
        },
      });
    }, { timeout: 30000 });
  }

  private async comeHome(march: any) {
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.march.updateMany({ where: { id: march.id, status: 'RETURNING' }, data: { status: 'DONE' } });
      if (claimed.count === 0) return;
      await tx.hero.updateMany({ where: { marchId: march.id }, data: { marchId: null } });
      for (const [unitCode, quantity] of Object.entries<number>((march.survivors ?? {}) as any)) {
        if (quantity <= 0) continue;
        await tx.armyUnit.upsert({
          where: { cityId_unitCode: { cityId: march.cityId, unitCode } },
          update: { quantity: { increment: quantity } },
          create: { cityId: march.cityId, unitCode, quantity },
        });
      }
      const loot = (march.loot ?? {}) as Record<string, number>;
      if (Object.values(loot).some((amount) => amount > 0)) {
        await this.resourceService.addResources(march.cityId, loot, 'PLUNDER', march.id, tx);
      }
    });
  }

  async settleForPlayer(playerId: string) {
    const city = await this.prisma.city.findUnique({ where: { playerId } });
    if (city) await this.settle(city.id);
  }

  async list(playerId: string) {
    const city = await this.prisma.city.findUnique({ where: { playerId } });
    if (!city) throw new NotFoundException('City not found');
    await this.settle(city.id);
    const config = await this.loadConfig();
    const me = await this.ensureCoordinates(city.id);
    const marches = await this.prisma.march.findMany({
      where: { cityId: city.id, OR: [{ status: { in: ['MARCHING', 'ENGAGED', 'RALLIED', 'RETURNING'] } }, { reportSeen: false, status: 'DONE' }] },
      orderBy: { departedAt: 'asc' },
    });
    const names = await this.campNames(marches.map((march) => march.npcEnemyId));
    const defenses = await this.prisma.march.findMany({ where: { targetCityId: city.id, defenderSeen: false, status: { in: ['RETURNING', 'DONE'] } }, orderBy: { arrivesAt: 'asc' } });
    const incoming = await this.prisma.march.findMany({ where: { targetCityId: city.id, status: { in: ['MARCHING', 'ENGAGED'] } }, include: { city: { select: { name: true } } } });
    const lives = new Map<string, any>();
    for (const march of incoming) if (march.status === 'ENGAGED') lives.set(march.id, await this.liveRaid(march));
    const now = Date.now();
    return {
      me,
      launchPoints: await this.launchPoints(city.id),
      params: { ...config.world.march },
      plunder: { ...config.world.plunder },
      heroRules: { base_capacity: config.heroes.base_capacity, capacity_per_command: config.heroes.capacity_per_command, max_per_march: config.heroes.max_per_march, food_discount_per_intelligence: config.heroes.food_discount_per_intelligence, max_food_discount: config.heroes.max_food_discount, march_speed_cap: config.heroes.passive_caps?.march_speed ?? 1, food_passive_cap: config.heroes.passive_caps?.food ?? 1 },
      marches: marches.map((march) => ({
        ...this.describe(march, march.targetName ?? names.get(march.npcEnemyId)),
        // While this runs the player may still take command; after it the army fights on its own.
        choiceUntil: march.status === 'ENGAGED' ? choiceUntil(march, config) : null,
      })),
      defenses: defenses.map((march) => ({ id: march.id, report: march.defenderReport })),
      incoming: await Promise.all(incoming.map(async (march) => {
        const live = lives.get(march.id);
        const open = live?.status === 'OPEN';
        // The defence can be taken while the raid waits at the gates, or joined while it is fought live.
        const waiting = march.status === 'ENGAGED' && !live && this.defensible(march) && now < choiceUntil(march, config).getTime() && !(await this.fieldBattles.find(march.id));
        return {
          id: march.id, kind: march.kind, status: march.status, attackerCity: march.city?.name ?? null,
          from: { x: march.fromX, y: march.fromY }, to: { x: march.toX, y: march.toY }, departedAt: march.departedAt, arrivesAt: march.arrivesAt,
          choiceUntil: waiting ? choiceUntil(march, config) : null,
          liveBattleId: open ? live.id : null,
          canDefend: waiting || open,
        };
      })),
    };
  }

  async markSeen(playerId: string, marchId: string) {
    const city = await this.prisma.city.findUnique({ where: { playerId } });
    if (!city) throw new NotFoundException('City not found');
    await this.prisma.march.updateMany({ where: { id: marchId, cityId: city.id }, data: { reportSeen: true } });
    await this.prisma.march.updateMany({ where: { id: marchId, targetCityId: city.id }, data: { defenderSeen: true } });
    return { ok: true };
  }

  /** Marches in motion, in the shape the progress tracker shows every other queue. */
  async activeQueue(cityId: string) {
    const marches = await this.prisma.march.findMany({ where: { cityId, status: { in: ['MARCHING', 'ENGAGED', 'RALLIED', 'RETURNING'] } }, orderBy: { departedAt: 'asc' } });
    const waiting = marches.filter((march) => march.status === 'ENGAGED');
    const config = waiting.length ? await this.loadConfig() : null;
    const deadlines = new Map<string, Date>();
    for (const march of waiting) {
      const live = await this.liveRaid(march);
      deadlines.set(march.id, live?.endsAt ?? (await this.fieldBattles.find(march.id))?.deadlineAt ?? choiceUntil(march, config));
    }
    const names = await this.campNames(marches.map((march) => march.npcEnemyId));
    const wars = await this.prisma.zoneWar.findMany({ where: { id: { in: marches.map((march) => march.zoneWarId).filter(Boolean) } } });
    const warStart = new Map(wars.map((war) => [war.id, war.startsAt]));
    const own = marches.map((march) => {
      const outbound = march.status === 'MARCHING';
      const completesAt = outbound ? march.arrivesAt
        : march.status === 'ENGAGED' ? deadlines.get(march.id)
        : march.status === 'RALLIED' ? warStart.get(march.zoneWarId) ?? march.arrivesAt : march.returnsAt;
      return {
        id: `${march.id}:${march.status}`,
        name: march.targetName ?? names.get(march.npcEnemyId) ?? '',
        phase: march.status,
        startedAt: outbound ? march.departedAt : march.arrivesAt,
        completesAt,
        remainingSeconds: Math.max(0, Math.ceil((completesAt.getTime() - Date.now()) / 1000)),
      };
    });
    // A warning belongs in the same list: a defender deserves the time to react.
    const incoming = await this.prisma.march.findMany({ where: { targetCityId: cityId, status: { in: ['MARCHING', 'ENGAGED'] } }, include: { city: { select: { name: true } } } });
    return [...own, ...incoming.map((march) => ({
      id: `${march.id}:INCOMING`,
      name: march.city.name,
      phase: 'INCOMING',
      startedAt: march.departedAt,
      completesAt: march.arrivesAt,
      remainingSeconds: Math.max(0, Math.ceil((march.arrivesAt.getTime() - Date.now()) / 1000)),
    }))];
  }

  private async campNames(ids: (string | null)[]) {
    const camps = await this.prisma.nPCEnemy.findMany({ where: { id: { in: ids.filter(Boolean) } }, select: { id: true, name: true } });
    return new Map(camps.map((camp) => [camp.id, camp.name]));
  }

  private describe(march: any, campName: string) {
    const seenReport = march.report ?? null;
    return {
      id: march.id,
      campName,
      kind: march.kind,
      zoneWarId: march.zoneWarId ?? null,
      coordinateSpace: march.coordinateSpace ?? 'WORLD',
      npcEnemyId: march.npcEnemyId,
      targetCityId: march.targetCityId,
      loot: march.loot ?? null,
      heroIds: march.heroIds ?? [],
      status: march.status,
      units: march.units,
      survivors: march.survivors ?? null,
      foodSpent: march.foodSpent,
      from: { x: march.fromX, y: march.fromY },
      to: { x: march.toX, y: march.toY },
      departedAt: march.departedAt,
      arrivesAt: march.arrivesAt,
      returnsAt: march.returnsAt,
      report: march.reportSeen ? null : seenReport,
      distance: tileDistance(march.fromX, march.fromY, march.toX, march.toY),
      secondsOneWay: outbound(march),
    };
  }

  private async loadConfig() {
    return activeGameConfig(this.prisma);
  }
}
