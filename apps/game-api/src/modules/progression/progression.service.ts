import { adjustLoyalty, population } from '../city/civic';
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ResourceService } from '../resource/resource.service';
import { ArmyService } from '../army/army.service';
import { MarchService } from '../army/march.service';
import { BuildingService } from '../building/building.service';
import { PrerequisiteNotMetException, QueueFullException } from '../../common/exceptions/game.exceptions';
import {
  CityState, ageIndex, ages, allMet, availableTo, buildingRequirements, gloryForTech, nextAgeRequirements,
  techCost, techDefinition, techDuration, techLevel, techRequirements, trainingDuration, unitRequirements, unitStats, unmetLabels, nationBonus, buildingLimit, engineStats, techMaxLevel } from './progression.rules';

@Injectable()
export class ProgressionService {
  constructor(
    private prisma: PrismaService,
    private resourceService: ResourceService,
    private buildingService: BuildingService,
    private armyService: ArmyService,
    private marchService: MarchService,
  ) {}

  /** Everything the client needs to explain what is available, and if not, why. */
  async getState(playerId: string) {
    const { city, config, state } = await this.load(playerId);
    const index = ageIndex(config, state.age);
    const nextAge = ages(config)[index + 1] ?? null;
    // Drives the online diamond on the map; once every few minutes is plenty.
    await this.prisma.player.updateMany({
      where: { id: city.playerId, lastSeenAt: { lt: new Date(Date.now() - 5 * 60 * 1000) } },
      data: { lastSeenAt: new Date() },
    });
    const civilization = city.player.civilization?.code;
    const requirements = nextAgeRequirements(config, state, city.player);

    return {
      age: { code: state.age, name: ages(config)[index].name, index, total: ages(config).length, maxBuildingLevel: ages(config)[index].max_level },
      glory: city.player.glory,
      ages: ages(config).map((age) => ({ code: age.code, name: age.name, glory: age.glory, unlocks: age.unlocks })),
      nextAge: nextAge && { code: nextAge.code, name: nextAge.name, requirements, canAdvance: allMet(requirements), unlocks: nextAge.unlocks },
      buildings: config.buildings.definitions
        .filter((definition) => definition.buildable)
        .map((definition) => {
          const reqs = buildingRequirements(config, definition, 1, state);
          const count = city.buildings.filter((b) => b.buildingCode === definition.code).length;
          const limit = buildingLimit(config, definition, state);
          return {
            code: definition.code,
            footprint: config.buildings.footprints[definition.code],
            unlockAge: definition.unlock_age ?? 'SAVAGE',
            cost: this.buildingService.calculateCost(definition.code, 1, config),
            duration: this.buildingService.calculateDuration(definition.code, 1, city.player.civilization, config, state.research, nationBonus(config, city.player, 'ZHONGGUO')),
            requirements: reqs,
            count,
            limit,
            canBuild: allMet(reqs) && count < limit,
            instant: definition.instant ?? false,
            category: definition.category,
            area: definition.area ?? 'CITY',
          };
        }),
      units: availableTo<any>(config.army.units, civilization).map((unit) => {
        const reqs = unitRequirements(config, unit, state);
        return {
          code: unit.code,
          name: unit.name,
          line: unit.line,
          tier: unit.tier,
          art: unit.art,
          stats: unitStats(config, unit, state.research, civilization),
          cost: Object.fromEntries(Object.entries(unit.training_cost).filter(([, amount]) => amount)),
          durationPerUnit: trainingDuration(config, unit, 1, state),
          population: unit.population ?? 1,
          buildingDamage: unit.building_damage ? Math.round(engineStats(config, unit, state.research, civilization).damage) : null,
          requirements: reqs,
          canTrain: allMet(reqs),
        };
      }),
      queues: await this.queues(city.id, config),
    };
  }

  async advanceAge(playerId: string) {
    const { city, config, state } = await this.load(playerId);
    const next = ages(config)[ageIndex(config, state.age) + 1];
    if (!next) throw new PrerequisiteNotMetException('Đã ở thời kỳ cao nhất');
    const requirements = nextAgeRequirements(config, state, city.player);
    if (!allMet(requirements)) {
      throw new PrerequisiteNotMetException(`Chưa đủ điều kiện: ${unmetLabels(requirements)}`);
    }
    await this.prisma.player.update({ where: { id: city.playerId }, data: { age: next.code } });
    return { age: next.code, name: next.name, unlocks: next.unlocks };
  }

  async getResearch(playerId: string) {
    const { city, config, state } = await this.load(playerId);
    return {
      technologies: availableTo<any>(config.research.technologies, city.player.civilization?.code).map((tech) => {
        const level = techLevel(state, tech.code);
        const target = level + 1;
        const maxed = level >= techMaxLevel(config, tech);
        const reqs = maxed ? [] : techRequirements(config, tech, target, state);
        return {
          code: tech.code,
          name: tech.name,
          building: tech.building,
          description: tech.description,
          level,
          maxLevel: techMaxLevel(config, tech),
          bonusPerLevel: tech.effect?.per_level ?? 0,
          // A technology for one soldier shows that soldier.
          art: config.army.units.find((unit) => unit.code === tech.effect?.units?.[0])?.art ?? null,
          cost: maxed ? null : techCost(config, tech, target),
          duration: maxed ? null : techDuration(config, tech, target, state),
          requirements: reqs,
          canResearch: !maxed && allMet(reqs),
        };
      }),
      queue: (await this.queues(city.id, config)).research,
    };
  }

  async startResearch(playerId: string, techCode: string) {
    const { city, config, state } = await this.load(playerId);
    const tech = availableTo<any>(config.research.technologies, city.player.civilization?.code).find((t) => t.code === techCode);
    if (!tech) throw new NotFoundException('Technology not found');
    const target = techLevel(state, techCode) + 1;
    if (target > techMaxLevel(config, tech)) throw new PrerequisiteNotMetException('Công nghệ đã đạt cấp tối đa');
    const requirements = techRequirements(config, tech, target, state);
    if (!allMet(requirements)) {
      throw new PrerequisiteNotMetException(`Chưa đủ điều kiện: ${unmetLabels(requirements)}`);
    }
    const cost = techCost(config, tech, target);
    const duration = techDuration(config, tech, target, state);

    return this.prisma.$transaction(async (tx) => {
      const active = await tx.researchQueue.findFirst({ where: { cityId: city.id, status: 'IN_PROGRESS' } });
      if (active) throw new QueueFullException('Đang có một nghiên cứu khác');
      await this.resourceService.deductResources(city.id, cost, tx);
      const now = new Date();
      const queue = await tx.researchQueue.create({
        data: {
          cityId: city.id,
          techCode,
          targetLevel: target,
          status: 'IN_PROGRESS',
          startedAt: now,
          completesAt: new Date(now.getTime() + duration * 1000),
        },
      });
      return { queue: { id: queue.id, techCode, name: tech.name, targetLevel: target, startedAt: queue.startedAt, completesAt: queue.completesAt, remainingSeconds: duration }, resourcesSpent: cost };
    });
  }

  /** Lazy completion, same pattern as construction: finished work lands when next observed. */
  async settleResearch(cityId: string, config: any) {
    const queue = await this.prisma.researchQueue.findFirst({ where: { cityId, status: 'IN_PROGRESS' } });
    if (!queue || queue.completesAt > new Date()) return;
    await this.prisma.$transaction(async (tx) => {
      // Claim the row first so concurrent polls can't both award the level.
      const claimed = await tx.researchQueue.updateMany({ where: { id: queue.id, status: 'IN_PROGRESS' }, data: { status: 'COMPLETED' } });
      if (claimed.count === 0) return;
      await tx.playerResearch.upsert({
        where: { cityId_techCode: { cityId, techCode: queue.techCode } },
        update: { level: queue.targetLevel },
        create: { cityId, techCode: queue.techCode, level: queue.targetLevel },
      });
      const city = await tx.city.findUnique({ where: { id: cityId } });
      await tx.player.update({ where: { id: city.playerId }, data: { glory: { increment: gloryForTech(config, queue.targetLevel) } } });
      // The wiki: research pleases the people, except the Military Center's, which they dislike.
      const military = techDefinition(config, queue.techCode)?.building === 'MILITARY_CENTER';
      await adjustLoyalty(tx, config, cityId, military ? -config.loyalty.military_research_loss : config.loyalty.research_gain);
    });
  }

  private async queues(cityId: string, config: any) {
    const describe = (queue: any, name: string, extra: object = {}) => ({
      ...extra,
      id: queue.id,
      name,
      startedAt: queue.startedAt,
      completesAt: queue.completesAt,
      remainingSeconds: Math.max(0, Math.ceil((queue.completesAt.getTime() - Date.now()) / 1000)),
    });
    const [marches, construction, research, training] = await Promise.all([
      this.marchService.activeQueue(cityId),
      this.prisma.constructionQueue.findFirst({ where: { cityId, status: 'IN_PROGRESS' } }),
      this.prisma.researchQueue.findFirst({ where: { cityId, status: 'IN_PROGRESS' } }),
      this.prisma.trainingQueue.findFirst({ where: { cityId, status: 'IN_PROGRESS' } }),
    ]);
    return {
      marches,
      construction: construction && describe(construction, construction.buildingCode, { buildingId: construction.buildingId, buildingCode: construction.buildingCode, targetLevel: construction.targetLevel }),
      research: research && describe(research, techDefinition(config, research.techCode)?.name ?? research.techCode, { techCode: research.techCode, targetLevel: research.targetLevel }),
      training: training && describe(training, config.army.units.find((unit) => unit.code === training.unitCode)?.name ?? training.unitCode, { unitCode: training.unitCode, quantity: training.quantity }),
    };
  }

  private async load(playerId: string) {
    const config = await this.buildingService.loadGameConfig();
    const first = await this.prisma.city.findUnique({ where: { playerId } });
    if (!first) throw new NotFoundException('City not found');
    await this.buildingService.settleConstruction(first.id);
    await this.settleResearch(first.id, config);
    await this.armyService.settleTraining(first.id);
    await this.marchService.settle(first.id);
    const city = await this.prisma.city.findUnique({
      where: { playerId },
      include: { buildings: true, research: true, player: { include: { civilization: true } } },
    });
    const stateConfig = await this.buildingService.loadGameConfig();
    const state: CityState = { age: city.player.age, buildings: city.buildings, research: city.research, researchSpeed: nationBonus(stateConfig, city.player, 'EGYPT'), population: await population(this.prisma, stateConfig, city.id, city.buildings) };
    return { city, config, state };
  }
}

