import { adjustLoyalty, population } from '../city/civic';
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ResourceService } from '../resource/resource.service';
import {
  QueueFullException,
  ArmySizeExceededException,
  PrerequisiteNotMetException,
} from '../../common/exceptions/game.exceptions';
import { TrainUnitsDto } from './dto/train-units.dto';
import { allMet, availableTo, trainingDuration, unitRequirements, unitStats, unmetLabels } from '../progression/progression.rules';

@Injectable()
export class ArmyService {
  constructor(
    private prisma: PrismaService,
    private resourceService: ResourceService,
  ) {}

  async getArmy(playerId: string) {
    const owned = await this.prisma.city.findUnique({ where: { playerId } });
    if (owned) await this.settleTraining(owned.id);

    const city = await this.prisma.city.findUnique({
      where: { playerId },
      include: {
        armyUnits: true,
        research: true,
        player: {
          include: {
            civilization: true,
          },
        },
      },
    });

    if (!city) {
      throw new NotFoundException('City not found');
    }

    const gameConfig = await this.loadGameConfig();
    const maxArmySize = gameConfig.army.max_army_size_per_city;

    const units = city.armyUnits.map(unit => {
      const unitDef = this.getUnitDefinition(unit.unitCode, gameConfig);
      const stats = unitDef ? unitStats(gameConfig, unitDef, city.research, city.player.civilization?.code) : null;

      return {
        unitCode: unit.unitCode,
        name: unitDef?.name || unit.unitCode,
        class: unitDef?.class,
        quantity: unit.quantity,
        stats,
        updatedAt: unit.updatedAt,
      };
    });

    const marching = await this.marchingSize(city.id);
    const totalSize = city.armyUnits.reduce((sum, unit) => sum + unit.quantity, 0) + marching + await this.stationedSize(city.id);

    return {
      units,
      totalSize,
      marching,
      maxSize: maxArmySize,
    };
  }

  async trainUnits(playerId: string, dto: TrainUnitsDto) {
    const city = await this.prisma.city.findUnique({
      where: { playerId },
      include: {
        armyUnits: true,
        buildings: true,
        research: true,
        player: { include: { civilization: true } },
      },
    });

    if (!city) {
      throw new NotFoundException('City not found');
    }

    const gameConfig = await this.loadGameConfig();

    // Auto-complete any finished training queue before checking capacity,
    // so the "1 queue per city" rule doesn't block new training just
    // because nobody polled GET /army/training-queue yet (lazy completion).
    await this.settleTraining(city.id);

    return await this.prisma.$transaction(async (tx) => {
      // 1. Check training queue
      const activeQueue = await tx.trainingQueue.findFirst({
        where: {
          cityId: city.id,
          status: 'IN_PROGRESS',
        },
      });

      if (activeQueue) {
        throw new QueueFullException('Đang có một đợt huấn luyện khác');
      }

      // 2. Validate unit definition
      const unitDef = availableTo<any>(gameConfig.army.units, city.player.civilization?.code)
        .find((unit) => unit.code === dto.unitCode);
      if (!unitDef) {
        throw new NotFoundException('Unit type not found');
      }

      // 3. Check training building exists and is active
      const state = { age: city.player.age, buildings: city.buildings, research: city.research, population: await population(tx, gameConfig, city.id, city.buildings) };
      const requirements = unitRequirements(gameConfig, unitDef, state);
      if (!allMet(requirements)) {
        throw new PrerequisiteNotMetException(`Chưa đủ điều kiện: ${unmetLabels(requirements)}`);
      }

      // 4. Check army size limit
      // Soldiers away on a march still count: they're coming back.
      const currentArmySize = city.armyUnits.reduce((sum, unit) => sum + unit.quantity, 0) + await this.marchingSize(city.id) + await this.stationedSize(city.id);
      const maxArmySize = gameConfig.army.max_army_size_per_city;

      // Check for training queue units
      const trainingQueues = await tx.trainingQueue.findMany({
        where: {
          cityId: city.id,
          status: 'IN_PROGRESS',
        },
      });
      const trainingSize = trainingQueues.reduce((sum, q) => sum + q.quantity, 0);

      if (currentArmySize + trainingSize + dto.quantity > maxArmySize) {
        throw new ArmySizeExceededException(`Army size would exceed ${maxArmySize} units`);
      }
      // Soldiers are people too, as on the wiki.
      const people = state.population;
      const afterTraining = people.used + dto.quantity * gameConfig.population.per_soldier * (unitDef.population ?? 1);
      if (afterTraining > people.cap) {
        throw new ArmySizeExceededException(`Không đủ dân số: ${people.used}/${people.cap}. Hãy xây hoặc nâng cấp Nhà Dân.`);
      }
      // Filling the city with soldiers costs loyalty, the wiki's over-recruitment.
      if (afterTraining > people.cap * gameConfig.loyalty.over_recruit_share) {
        await adjustLoyalty(tx, gameConfig, city.id, -gameConfig.loyalty.over_recruit_loss);
      }

      // 5. Calculate cost and duration
      const totalCost = {};
      for (const [resource, unitCost] of Object.entries(unitDef.training_cost)) {
        totalCost[resource] = (unitCost as number) * dto.quantity;
      }

      const totalDuration = trainingDuration(gameConfig, unitDef, dto.quantity, state);

      // 6. Deduct resources
      await this.resourceService.deductResources(city.id, totalCost, tx);

      // 7. Create training queue
      const now = new Date();
      const completesAt = new Date(now.getTime() + totalDuration * 1000);

      const queue = await tx.trainingQueue.create({
        data: {
          cityId: city.id,
          unitCode: dto.unitCode,
          quantity: dto.quantity,
          status: 'IN_PROGRESS',
          startedAt: now,
          completesAt,
        },
      });

      // 8. Get updated resources
      const resources = await tx.playerResource.findMany({
        where: { cityId: city.id },
      });

      const resourcesRemaining = {};
      resources.forEach(r => {
        resourcesRemaining[r.resourceCode] = Number(r.amount);
      });

      return {
        trainingQueue: {
          id: queue.id,
          unitCode: queue.unitCode,
          unitName: unitDef.name,
          quantity: queue.quantity,
          status: queue.status,
          startedAt: queue.startedAt,
          completesAt: queue.completesAt,
          remainingSeconds: totalDuration,
        },
        resourcesSpent: totalCost,
        resourcesRemaining,
      };
    });
  }

  async getTrainingQueue(playerId: string) {
    const city = await this.prisma.city.findUnique({
      where: { playerId },
    });

    if (!city) {
      throw new NotFoundException('City not found');
    }

    const queue = await this.prisma.trainingQueue.findFirst({
      where: {
        cityId: city.id,
        status: 'IN_PROGRESS',
      },
    });

    if (!queue) {
      return { queue: null };
    }

    const now = new Date();
    const remainingSeconds = Math.max(0, Math.floor((queue.completesAt.getTime() - now.getTime()) / 1000));

    // Check if completed
    if (remainingSeconds === 0) {
      await this.completeTraining(queue.id);
      return { queue: null };
    }

    const gameConfig = await this.loadGameConfig();
    const unitDef = this.getUnitDefinition(queue.unitCode, gameConfig);

    return {
      queue: {
        id: queue.id,
        unitCode: queue.unitCode,
        unitName: unitDef?.name || queue.unitCode,
        quantity: queue.quantity,
        status: queue.status,
        startedAt: queue.startedAt,
        completesAt: queue.completesAt,
        remainingSeconds,
      },
    };
  }

  /**
   * Checks whether the city's active training queue (if any) has already
   * reached `completesAt` and, if so, finalizes it immediately. Mirrors the
   * lazy-completion check in getTrainingQueue(), invoked proactively from
   * everything that reads or spends the army, so finished troops are there
   * without anyone having polled GET /army/training-queue first.
   */
  async settleTraining(cityId: string) {
    const activeQueue = await this.prisma.trainingQueue.findFirst({
      where: { cityId, status: 'IN_PROGRESS' },
    });

    if (activeQueue && activeQueue.completesAt <= new Date()) {
      await this.completeTraining(activeQueue.id);
    }
  }

  async completeTraining(queueId: string) {
    return await this.prisma.$transaction(async (tx) => {
      const queue = await tx.trainingQueue.findUnique({
        where: { id: queueId },
      });

      if (!queue) {
        throw new NotFoundException('Training queue not found');
      }

      // Already finalized by a concurrent request (e.g. frontend polling
      // GET /army/training-queue at the same moment trainUnits() calls
      // autoCompleteFinishedQueue()). Treat as a no-op instead of erroring,
      // since the units were already credited by that other call.
      if (queue.status !== 'IN_PROGRESS') {
        return { success: true, alreadyCompleted: true };
      }

      // Check if actually completed
      const now = new Date();
      if (queue.completesAt > now) {
        throw new Error('Training not yet completed');
      }

      // Add units to army
      const existingUnit = await tx.armyUnit.findFirst({
        where: {
          cityId: queue.cityId,
          unitCode: queue.unitCode,
        },
      });

      if (existingUnit) {
        await tx.armyUnit.update({
          where: { id: existingUnit.id },
          data: {
            quantity: existingUnit.quantity + queue.quantity,
          },
        });
      } else {
        await tx.armyUnit.create({
          data: {
            cityId: queue.cityId,
            unitCode: queue.unitCode,
            quantity: queue.quantity,
          },
        });
      }

      // Update queue status
      await tx.trainingQueue.update({
        where: { id: queueId },
        data: { status: 'COMPLETED' },
      });

      return { success: true };
    });
  }

  /** Soldiers in outposts still count toward the army cap, or outposts would be a way around it. */
  private async stationedSize(cityId: string): Promise<number> {
    const outposts = await this.prisma.outpost.findMany({ where: { cityId }, select: { garrison: true } });
    return outposts.reduce((sum, outpost) => sum + Object.values(outpost.garrison as Record<string, number>).reduce((total, quantity) => total + quantity, 0), 0);
  }

  private async marchingSize(cityId: string): Promise<number> {
    const marches = await this.prisma.march.findMany({ where: { cityId, status: { in: ['MARCHING', 'FIGHTING', 'RALLIED', 'RETURNING'] } } });
    return marches.reduce((sum, march) => {
      const party = (march.status === 'RETURNING' ? march.survivors : march.units) as Record<string, number>;
      return sum + Object.values(party ?? {}).reduce((total, quantity) => total + quantity, 0);
    }, 0);
  }

  private getUnitDefinition(unitCode: string, gameConfig: any) {
    return gameConfig.army.units.find(u => u.code === unitCode);
  }

  private async loadGameConfig() {
    const configVersion = await this.prisma.gameConfigVersion.findFirst({
      where: { status: 'ACTIVE' },
      orderBy: { version: 'desc' },
    });

    if (!configVersion) {
      throw new Error('No active game configuration found');
    }

    return configVersion.config as any;
  }
}
