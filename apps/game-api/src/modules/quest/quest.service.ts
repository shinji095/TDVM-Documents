import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ResourceService } from '../resource/resource.service';
import {
  QuestNotCompletedException,
  QuestAlreadyClaimedException,
} from '../../common/exceptions/game.exceptions';
import { ClaimQuestRewardDto } from './dto/claim-quest-reward.dto';

@Injectable()
export class QuestService {
  constructor(
    private prisma: PrismaService,
    private resourceService: ResourceService,
  ) {}

  async getQuests(playerId: string) {
    const gameConfig = await this.loadGameConfig();

    // Auto-activate any quests whose prerequisites are met (including the
    // very first quest(s) that have no prerequisites at all).
    await this.checkAndActivateNextQuests(playerId, gameConfig, this.prisma);

    const player = await this.prisma.player.findUnique({
      where: { id: playerId },
      include: {
        quests: { orderBy: { createdAt: 'asc' } },
        city: {
          include: {
            buildings: true,
            armyUnits: true,
            resources: true,
          },
        },
      },
    });

    if (!player) {
      throw new NotFoundException('Player not found');
    }

    // Update progress for all active quests
    for (const quest of player.quests) {
      if (quest.status === 'ACTIVE') {
        await this.updateQuestProgress(player, quest, gameConfig);
      }
    }

    // Reload quests after update
    const updatedQuests = await this.prisma.playerQuest.findMany({
      where: { playerId },
      orderBy: { createdAt: 'asc' },
    });

    return {
      quests: updatedQuests.map(quest => {
        const questDef = this.getQuestDefinition(quest.questCode, gameConfig);
        return {
          questCode: quest.questCode,
          name: questDef?.name || quest.questCode,
          description: questDef?.description,
          type: questDef?.type,
          status: quest.status,
          progress: quest.progress,
          objectives: questDef?.objectives,
          rewards: questDef?.rewards,
          completedAt: quest.completedAt,
          claimedAt: quest.claimedAt,
        };
      }),
    };
  }

  async claimQuestReward(playerId: string, dto: ClaimQuestRewardDto) {
    const player = await this.prisma.player.findUnique({
      where: { id: playerId },
      include: {
        city: true,
      },
    });

    if (!player) {
      throw new NotFoundException('Player not found');
    }

    if (!player.city) {
      throw new NotFoundException('City not found');
    }

    const quest = await this.prisma.playerQuest.findUnique({
      where: {
        playerId_questCode: {
          playerId,
          questCode: dto.questCode,
        },
      },
    });

    if (!quest) {
      throw new NotFoundException('Quest not found');
    }

    if (quest.status !== 'COMPLETED') {
      throw new QuestNotCompletedException('Quest is not completed yet');
    }

    if (quest.claimedAt) {
      throw new QuestAlreadyClaimedException('Quest reward already claimed');
    }

    const gameConfig = await this.loadGameConfig();
    const questDef = this.getQuestDefinition(dto.questCode, gameConfig);

    if (!questDef) {
      throw new NotFoundException('Quest definition not found');
    }

    return await this.prisma.$transaction(async (tx) => {
      // 1. Update resource production
      await this.resourceService.updateProduction(player.city.id);

      // 2. Add resource rewards
      const rewards = questDef.rewards || {};
      const resourceRewards: Record<string, number> = {};

      for (const code of ['WOOD', 'STONE', 'FOOD', 'GOLD']) {
        if (rewards[code]) {
          resourceRewards[code] = rewards[code];
        }
      }

      if (Object.keys(resourceRewards).length > 0) {
        await this.resourceService.addResources(
          player.city.id,
          resourceRewards,
          'QUEST_REWARD',
          quest.id,
          tx,
        );
      }

      // 3. Add EXP
      if (rewards.EXP) {
        const newExp = Number(player.exp) + rewards.EXP;
        const levelUpResult = this.calculateLevelUp(newExp, player.level);

        await tx.player.update({
          where: { id: player.id },
          data: {
            exp: BigInt(levelUpResult.remainingExp),
            level: levelUpResult.level,
          },
        });
      }

      await tx.player.update({
        where: { id: player.id },
        data: { glory: { increment: gameConfig.progression.glory.quest_claim } },
      });

      // 4. Mark quest as claimed
      const now = new Date();
      await tx.playerQuest.update({
        where: { id: quest.id },
        data: {
          status: 'CLAIMED',
          claimedAt: now,
        },
      });

      // 5. Check and activate next quests
      await this.checkAndActivateNextQuests(playerId, gameConfig, tx);

      return {
        questCode: dto.questCode,
        rewards,
        claimedAt: now,
      };
    });
  }

  private async updateQuestProgress(player: any, quest: any, gameConfig: any) {
    const questDef = this.getQuestDefinition(quest.questCode, gameConfig);
    if (!questDef) return;

    const objectives = questDef.objectives || [];
    const progress: any[] = [];
    let isCompleted = true;

    for (const objective of objectives) {
      const { current, target } = await this.getObjectiveProgress(player, objective);
      const completed = current >= target;
      if (!completed) isCompleted = false;

      progress.push({
        type: objective.type,
        current,
        target,
        completed,
      });
    }

    const shouldBeCompleted = isCompleted && quest.status === 'ACTIVE';

    await this.prisma.playerQuest.update({
      where: { id: quest.id },
      data: {
        progress,
        status: shouldBeCompleted ? 'COMPLETED' : quest.status,
        completedAt: shouldBeCompleted ? new Date() : quest.completedAt,
      },
    });
  }

  private async getObjectiveProgress(player: any, objective: any): Promise<{ current: number; target: number }> {
    const city = player.city;

    switch (objective.type) {
      case 'SELECT_CIVILIZATION': {
        const current = player.civilizationId ? 1 : 0;
        return { current, target: objective.target || 1 };
      }

      case 'REACH_PLAYER_LEVEL': {
        return { current: player.level, target: objective.targetLevel };
      }

      case 'BUILD': {
        const buildings = city?.buildings || [];
        const count = buildings.filter((b: any) => b.buildingCode === objective.buildingCode && b.level >= 1).length;
        return { current: count, target: objective.quantity || 1 };
      }

      case 'UPGRADE': {
        const buildings = city?.buildings || [];
        const building = buildings.find((b: any) => b.buildingCode === objective.buildingCode);
        return { current: building?.level || 0, target: objective.targetLevel };
      }

      case 'TRAIN': {
        // Use lifetime completed-training count as the progress measure,
        // so losing units in battle doesn't undo quest progress.
        if (!city) return { current: 0, target: objective.quantity };

        const completedQueues = await this.prisma.trainingQueue.findMany({
          where: {
            cityId: city.id,
            unitCode: objective.unitCode,
            status: 'COMPLETED',
          },
        });
        const totalTrained = completedQueues.reduce((sum, q) => sum + q.quantity, 0);
        return { current: totalTrained, target: objective.quantity };
      }

      case 'DEFEAT_NPC': {
        if (!city) return { current: 0, target: objective.quantity || 1 };

        const victories = await this.prisma.battle.count({
          where: {
            cityId: city.id,
            result: 'VICTORY',
            npcEnemy: { code: objective.npcCode },
          },
        });
        return { current: victories, target: objective.quantity || 1 };
      }

      case 'COLLECT': {
        if (!city) return { current: 0, target: objective.quantity };

        if (objective.collectType === 'TOTAL_ARMY_SIZE') {
          const armyUnits = city.armyUnits || [];
          const total = armyUnits.reduce((sum: number, u: any) => sum + u.quantity, 0);
          return { current: total, target: objective.quantity };
        }

        const resources = city.resources || [];
        const resource = resources.find((r: any) => r.resourceCode === objective.resourceCode);
        return { current: resource ? Number(resource.amount) : 0, target: objective.quantity };
      }

      default:
        return { current: 0, target: 1 };
    }
  }

  private async checkAndActivateNextQuests(playerId: string, gameConfig: any, tx: any) {
    const player = await tx.player.findUnique({
      where: { id: playerId },
      include: {
        quests: true,
      },
    });

    if (!player) return;

    const existingQuestCodes = player.quests.map((q: any) => q.questCode);
    const claimedOrCompletedCodes = player.quests
      .filter((q: any) => q.status === 'COMPLETED' || q.status === 'CLAIMED')
      .map((q: any) => q.questCode);

    const questDefinitions = gameConfig.quests?.definitions || [];

    for (const questDef of questDefinitions) {
      // Skip if already created for this player
      if (existingQuestCodes.includes(questDef.code)) {
        continue;
      }

      const prerequisites: string[] = questDef.prerequisites || [];
      const prerequisitesMet = prerequisites.every((code) => claimedOrCompletedCodes.includes(code));

      if (prerequisitesMet && questDef.auto_activate !== false) {
        await tx.playerQuest.create({
          data: {
            playerId,
            questCode: questDef.code,
            status: 'ACTIVE',
            progress: [],
          },
        });
      }
    }
  }

  private calculateLevelUp(totalExp: number, currentLevel: number) {
    let level = currentLevel;
    let remainingExp = totalExp;

    while (true) {
      const requiredExp = Math.ceil(100 * Math.pow(level, 1.5));
      if (remainingExp < requiredExp) {
        break;
      }
      remainingExp -= requiredExp;
      level++;
    }

    return { level, remainingExp };
  }

  private getQuestDefinition(questCode: string, gameConfig: any) {
    const quests = gameConfig.quests?.definitions || [];
    return quests.find((q: any) => q.code === questCode);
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
