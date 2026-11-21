import { HeroBonus, HeroVitals, engineStats, npcDefinition, unitStats } from '../progression/progression.rules';
import { heroSquad } from './field-heroes';
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ResourceService } from '../resource/resource.service';
import { randomBytes } from 'crypto';
import { autoBattle, rulesFromConfig, type BattleOutcome, type BattleSetup, type SquadSetup } from '@tdvm/battle-engine';

export interface BattleSide {
  units: Record<string, number>;
  civilization?: any;
  research?: any[];
  heroes?: HeroBonus;
  npc?: boolean;
}

@Injectable()
export class BattleService {
  constructor(
    private prisma: PrismaService,
    private resourceService: ResourceService,
  ) {}

  async getBattleHistory(playerId: string, limit = 10) {
    const city = await this.prisma.city.findUnique({
      where: { playerId },
    });

    if (!city) {
      throw new NotFoundException('City not found');
    }

    const battles = await this.prisma.battle.findMany({
      where: { cityId: city.id },
      include: {
        npcEnemy: true,
        armies: true,
        reward: true,
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    return {
      battles: battles.map(battle => ({
        id: battle.id,
        npcEnemy: {
          id: battle.npcEnemy.id,
          code: battle.npcEnemy.code,
          name: battle.npcEnemy.name,
          level: battle.npcEnemy.level,
        },
        result: battle.result,
        totalRounds: battle.totalRounds,
        startedAt: battle.startedAt,
        completedAt: battle.completedAt,
        armies: battle.armies.map(army => ({
          side: army.side,
          unitCode: army.unitCode,
          initialQuantity: army.initialQuantity,
          casualties: army.casualties,
          remainingQuantity: army.remainingQuantity,
        })),
        reward: battle.reward ? {
          wood: battle.reward.wood.toString(),
          stone: battle.reward.stone.toString(),
          food: battle.reward.food.toString(),
          gold: battle.reward.gold.toString(),
          exp: battle.reward.exp.toString(),
          claimedAt: battle.reward.claimedAt,
        } : null,
      })),
    };
  }

  async getBattleDetails(playerId: string, battleId: string) {
    const city = await this.prisma.city.findUnique({
      where: { playerId },
    });

    if (!city) {
      throw new NotFoundException('City not found');
    }

    const battle = await this.prisma.battle.findFirst({
      where: {
        id: battleId,
        cityId: city.id,
      },
      include: {
        npcEnemy: true,
        armies: true,
        rounds: {
          orderBy: { roundNumber: 'asc' },
        },
        reward: true,
      },
    });

    if (!battle) {
      throw new NotFoundException('Battle not found');
    }

    return {
      id: battle.id,
      npcEnemy: {
        id: battle.npcEnemy.id,
        code: battle.npcEnemy.code,
        name: battle.npcEnemy.name,
        level: battle.npcEnemy.level,
        composition: battle.npcEnemy.composition,
      },
      status: battle.status,
      result: battle.result,
      totalRounds: battle.totalRounds,
      startedAt: battle.startedAt,
      completedAt: battle.completedAt,
      armies: battle.armies.map(army => ({
        side: army.side,
        unitCode: army.unitCode,
        initialQuantity: army.initialQuantity,
        casualties: army.casualties,
        remainingQuantity: army.remainingQuantity,
      })),
      rounds: battle.rounds.map(round => ({
        roundNumber: round.roundNumber,
        attackerState: round.attackerState,
        defenderState: round.defenderState,
        damageDetails: round.damageDetails,
      })),
      reward: battle.reward ? {
        wood: battle.reward.wood.toString(),
        stone: battle.reward.stone.toString(),
        food: battle.reward.food.toString(),
        gold: battle.reward.gold.toString(),
        exp: battle.reward.exp.toString(),
        claimedAt: battle.reward.claimedAt,
      } : null,
    };
  }

  /**
   * Lairs are instanced, so a lair is never used up: what limits them is the fighter. The 15 minute
   * cooldown hangs on each hero, as on the wiki; this is the wiki's 10 tries a day, per city.
   */
  async lairStatus(cityId: string, gameConfig: any) {
    const codes = gameConfig.npc_enemies.definitions.filter((d) => d.kind === 'LAIR').map((d) => d.code);
    const midnight = new Date();
    midnight.setUTCHours(0, 0, 0, 0);
    const usedToday = await this.prisma.battle.count({ where: { cityId, npcEnemy: { code: { in: codes } }, completedAt: { gte: midnight } } });
    return { usedToday, dailyLimit: gameConfig.npc_enemies.lair_daily_limit };
  }

  /** Seconds until this city may march on a camp it beat. A defeat leaves no cooldown. */
  async cooldownRemaining(cityId: string, npcEnemyId: string, gameConfig: any): Promise<number> {
    const lastWin = await this.prisma.battle.findFirst({
      where: { cityId, npcEnemyId, result: 'VICTORY' },
      orderBy: { completedAt: 'desc' },
    });
    if (!lastWin) return 0;
    return Math.ceil(lastWin.completedAt.getTime() / 1000 + (gameConfig.npc_enemies.victory_cooldown_seconds ?? 0) - Date.now() / 1000);
  }

  /**
   * Fights the units a march brought. They left the city's army on departure, so nothing is taken
   * from it here: losses are simply soldiers who aren't in `survivors` when the march goes home.
   */
  async fight(tx: any, cityId: string, npcEnemyId: string, units: Record<string, number>, gameConfig: any, heroes: HeroBonus = { attack: 0, hp: 0, defense: 0 }) {
    // The same field a commanded battle uses, with the computer leading both sides.
    const setup = await this.fieldSetup(cityId, npcEnemyId, units, gameConfig, heroes);
    return this.recordField(tx, cityId, npcEnemyId, autoBattle(setup), setup.seed, gameConfig, 'AUTO');
  }

  /** The same two armies `fight` would resolve, laid out for a battle the player commands. */
  async fieldSetup(
    cityId: string, npcEnemyId: string, units: Record<string, number>, gameConfig: any, heroes: HeroBonus,
    leaders: Array<{ hero: any; vitals: HeroVitals }> = [],
  ): Promise<BattleSetup> {
    const { city, npcEnemy, attackerArmy, defenderArmy } = await this.lineUp(cityId, npcEnemyId, units, gameConfig, heroes);
    const squads = (army: { units: any[] }) => this.squads(army, gameConfig);
    const rules = rulesFromConfig(gameConfig);
    const definition = npcDefinition(gameConfig, npcEnemy.code);
    rules.terrain = definition?.kind === 'LAIR' ? 'boss-river' : definition?.kind === 'REGION' ? 'hunt' : 'camp';
    const heroSquads = leaders.map(({ hero, vitals }) => heroSquad(gameConfig, hero, vitals, rules.ticksPerSecond));
    const civilizationCode = city.player.civilization?.code;
    const attacker = [...squads(attackerArmy), ...heroSquads].map(squad => ({ ...squad, civilizationCode }));
    return { seed: randomBytes(16).toString('hex'), attacker, defender: squads(defenderArmy), rules };
  }

  /**
   * A battle between players on the field: both armies at their full stats, heroes in person on each
   * side, and behind the defenders whatever walls and towers their city has built.
   */
  playerFieldSetup(
    attacker: BattleSide, defender: BattleSide, gameConfig: any,
    attackerLeaders: Array<{ hero: any; vitals: HeroVitals }> = [], defenderLeaders: Array<{ hero: any; vitals: HeroVitals }> = [],
    defenderStructures: SquadSetup[] = [],
  ): BattleSetup {
    const army = (side: BattleSide) => this.preparePlayerArmy(
      Object.entries(side.units ?? {}).filter(([, quantity]) => quantity > 0).map(([unitCode, quantity]) => ({ unitCode, quantity })),
      side.civilization, gameConfig, side.research, side.heroes,
    );
    const rules = rulesFromConfig(gameConfig);
    const heroes = (leaders: Array<{ hero: any; vitals: HeroVitals }>) => leaders.map(({ hero, vitals }) => heroSquad(gameConfig, hero, vitals, rules.ticksPerSecond));
    return {
      seed: randomBytes(16).toString('hex'),
      // Against walls the attacker's siege engines carry their building damage.
      attacker: this.warSquads(attacker, gameConfig, null, attackerLeaders, defenderStructures.length > 0),
      defender: [...[...this.squads(army(defender), gameConfig), ...heroes(defenderLeaders)]
        .map(squad => ({ ...squad, civilizationCode: defender.civilization?.code })), ...defenderStructures],
      rules,
    };
  }

  /**
   * One army's squads for a battle several players share, each marked with its owner (the march).
   * In a siege the units that batter walls carry their building damage, as the instant siege counts it.
   */
  warSquads(side: BattleSide, gameConfig: any, owner: string | null, leaders: Array<{ hero: any; vitals: HeroVitals }> = [], siege = false): SquadSetup[] {
    const army = side.npc ? this.prepareNPCArmy(side.units, gameConfig) : this.preparePlayerArmy(
      Object.entries(side.units ?? {}).filter(([, quantity]) => quantity > 0).map(([unitCode, quantity]) => ({ unitCode, quantity })),
      side.civilization, gameConfig, side.research, side.heroes,
    );
    const rules = rulesFromConfig(gameConfig);
    const squads = this.squads(army, gameConfig).map((squad) => {
      const unit = gameConfig.army.units.find((candidate) => candidate.code === squad.code);
      const battering = siege && unit?.building_damage ? Math.round(engineStats(gameConfig, unit, side.research ?? [], side.civilization?.code).damage) : 0;
      return { ...squad, ...(owner ? { owner } : {}), ...(battering ? { buildingDamage: battering } : {}) };
    });
    const heroes = leaders.map(({ hero, vitals }) => ({ ...heroSquad(gameConfig, hero, vitals, rules.ticksPerSecond), ...(owner ? { owner } : {}) }));
    return [...squads, ...heroes].map(squad => ({ ...squad, civilizationCode: side.civilization?.code }));
  }

  private squads(army: { units: any[] }, gameConfig: any): SquadSetup[] {
    const names = new Map<string, string>([...gameConfig.army.units, ...(gameConfig.army.monsters ?? [])].map((unit) => [unit.code, unit.name]));
    return army.units.map((unit) => ({
      code: unit.code, troopType: unit.troopType, quantity: unit.quantity, hp: unit.hp, attack: unit.attack, defense: unit.defense, name: names.get(unit.code),
    }));
  }

  /** Books a battle the engine decided exactly as `fight` books its own: record, rewards, glory, drops. */
  async recordField(tx: any, cityId: string, npcEnemyId: string, outcome: BattleOutcome, seed: string, gameConfig: any, mode: 'FIELD' | 'AUTO' = 'FIELD') {
    const { city, npcEnemy } = await this.lineUp(cityId, npcEnemyId, {}, gameConfig);
    const units = (side: BattleOutcome['attacker']) => ({ units: side.units.map((unit) => ({ code: unit.code, initialQuantity: unit.initial, quantity: unit.left })) });
    const booked = await this.record(tx, city, npcEnemy, { result: outcome.result, rounds: [], attacker: units(outcome.attacker), defender: units(outcome.defender) }, seed, gameConfig);
    Object.assign(booked.summary, { mode, seconds: Math.ceil(outcome.ticks / rulesFromConfig(gameConfig).ticksPerSecond) });
    return booked;
  }

  private async lineUp(cityId: string, npcEnemyId: string, units: Record<string, number>, gameConfig: any, heroes?: HeroBonus) {
    const city = await this.prisma.city.findUnique({
      where: { id: cityId },
      include: { research: true, player: { include: { civilization: true } } },
    });
    const npcEnemy = await this.prisma.nPCEnemy.findUnique({ where: { id: npcEnemyId } });
    await this.resourceService.updateProduction(city.id);
    const armyUnits = Object.entries(units).map(([unitCode, quantity]) => ({ unitCode, quantity }));
    return {
      city,
      npcEnemy,
      attackerArmy: this.preparePlayerArmy(armyUnits, city.player.civilization, gameConfig, city.research, heroes),
      defenderArmy: this.prepareNPCArmy(npcEnemy.composition as any, gameConfig),
    };
  }

  private async record(tx: any, city: any, npcEnemy: any, battleResult: any, randomSeed: string, gameConfig: any) {
    const definition = npcDefinition(gameConfig, npcEnemy.code);
    const drops: Array<{ code: string; name: string; quantity: number }> = [];
    {
      // 5. Create battle record
      const now = new Date();
      const battle = await tx.battle.create({
        data: {
          cityId: city.id,
          npcEnemyId: npcEnemy.id,
          status: 'COMPLETED',
          result: battleResult.result,
          randomSeed,
          combatConfigVersion: gameConfig.version || 1,
          totalRounds: battleResult.rounds.length,
          startedAt: now,
          completedAt: now,
        },
      });

      // 6. Save battle armies
      for (const unit of battleResult.attacker.units) {
        await tx.battleArmy.create({
          data: {
            battleId: battle.id,
            side: 'ATTACKER',
            unitCode: unit.code,
            initialQuantity: unit.initialQuantity,
            remainingQuantity: unit.quantity,
            casualties: unit.initialQuantity - unit.quantity,
          },
        });
      }

      for (const unit of battleResult.defender.units) {
        await tx.battleArmy.create({
          data: {
            battleId: battle.id,
            side: 'DEFENDER',
            unitCode: unit.code,
            initialQuantity: unit.initialQuantity,
            remainingQuantity: unit.quantity,
            casualties: unit.initialQuantity - unit.quantity,
          },
        });
      }

      // 7. Save battle rounds
      for (const round of battleResult.rounds) {
        await tx.battleRound.create({
          data: {
            battleId: battle.id,
            roundNumber: round.roundNumber,
            attackerState: round.attackerState,
            defenderState: round.defenderState,
            damageDetails: round.damageDetails,
          },
        });
      }

      // 9. Calculate and create rewards (if victory)
      let reward = null;
      if (battleResult.result === 'VICTORY') {
        const npcRewards = npcEnemy.rewards as any;
        const rewardData = {
          battleId: battle.id,
          wood: BigInt(npcRewards.WOOD || 0),
          stone: BigInt(npcRewards.STONE || 0),
          food: BigInt(npcRewards.FOOD || 0),
          gold: BigInt(npcRewards.GOLD || 0),
          exp: BigInt(npcRewards.EXP || 0),
          claimedAt: now,
        };

        reward = await tx.battleReward.create({
          data: rewardData,
        });

        // 10. Add resources to player
        if (rewardData.wood > 0n) {
          await this.resourceService.addResources(city.id, { WOOD: Number(rewardData.wood) }, 'BATTLE_REWARD', battle.id, tx);
        }
        if (rewardData.stone > 0n) {
          await this.resourceService.addResources(city.id, { STONE: Number(rewardData.stone) }, 'BATTLE_REWARD', battle.id, tx);
        }
        if (rewardData.food > 0n) {
          await this.resourceService.addResources(city.id, { FOOD: Number(rewardData.food) }, 'BATTLE_REWARD', battle.id, tx);
        }
        if (rewardData.gold > 0n) {
          await this.resourceService.addResources(city.id, { GOLD: Number(rewardData.gold) }, 'BATTLE_REWARD', battle.id, tx);
        }

        // Victories earn glory toward the next Age, scaled by how hard the enemy was.
        await tx.player.update({
          where: { id: city.playerId },
          data: { glory: { increment: definition?.glory ?? gameConfig.progression.glory.battle_victory_per_npc_level * npcEnemy.level } },
        });

        // Each table entry rolls on its own, from the battle's seed so a report can be reproduced.
        for (const entry of definition?.drops ?? []) {
          const roll = this.hashString(`${randomSeed}-drop-${entry.item}`) % 10000;
          if (roll >= entry.chance * 10000) continue;
          const item = gameConfig.items.definitions.find((candidate) => candidate.code === entry.item);
          await tx.playerItem.upsert({
            where: { cityId_itemCode: { cityId: city.id, itemCode: entry.item } },
            update: { quantity: { increment: 1 } },
            create: { cityId: city.id, itemCode: entry.item, quantity: 1 },
          });
          drops.push({ code: entry.item, name: item?.name ?? entry.item, quantity: 1 });
        }

        // 11. Add EXP to player
        if (rewardData.exp > 0n) {
          const player = await tx.player.findUnique({
            where: { id: city.playerId },
          });

          if (player) {
            const newExp = player.exp + rewardData.exp;
            const levelUpResult = this.calculateLevelUp(Number(newExp), player.level);

            await tx.player.update({
              where: { id: player.id },
              data: {
                exp: levelUpResult.remainingExp,
                level: levelUpResult.level,
              },
            });
          }
        }
      }

      const survivors = Object.fromEntries(battleResult.attacker.units.map((u) => [u.code, u.quantity]));
      const summary = {
        drops,
        battleId: battle.id,
        result: battleResult.result,
        totalRounds: battleResult.rounds.length,
        npcEnemy: {
          name: npcEnemy.name,
          level: npcEnemy.level,
          kind: npcDefinition(gameConfig, npcEnemy.code)?.kind ?? 'CAMP',
        },
        casualties: {
          attacker: battleResult.attacker.units.map(u => ({
            unitCode: u.code,
            lost: u.initialQuantity - u.quantity,
          })),
          defender: battleResult.defender.units.map(u => ({
            unitCode: u.code,
            lost: u.initialQuantity - u.quantity,
          })),
        },
        reward: reward ? {
          wood: reward.wood.toString(),
          stone: reward.stone.toString(),
          food: reward.food.toString(),
          gold: reward.gold.toString(),
          exp: reward.exp.toString(),
        } : null,
      };
      return { summary, survivors };
    }
  }

  /**
   * One player's army against another's. No Battle row: those belong to NPC fights, and the march
   * keeps both sides' reports. A city with nobody home simply falls.
   */
  fightPlayers(attacker: BattleSide, defender: BattleSide, gameConfig: any, defenderStructures: SquadSetup[] = []) {
    // Both armies on the engine's field with the computer in command; a garrison with no player
    // behind it fights at its plain stats.
    const setup: BattleSetup = {
      seed: randomBytes(16).toString('hex'),
      attacker: this.warSquads(attacker, gameConfig, null, [], defenderStructures.length > 0),
      defender: [...this.warSquads(defender, gameConfig, null), ...defenderStructures],
      rules: rulesFromConfig(gameConfig),
    };
    const untouched = (squads: SquadSetup[]) => squads.map((squad) => ({ code: squad.code, initial: squad.quantity, left: squad.quantity, lost: 0 }));
    // Nobody home: walls alone hold nothing, the city simply falls.
    const outcome = !setup.defender.some((squad) => !squad.structure)
      ? { result: 'VICTORY' as const, ticks: 0, attacker: { units: untouched(setup.attacker) }, defender: { units: [] } }
      : autoBattle(setup);
    const lost = (units: Array<{ code: string; lost: number }>) => units.map((u) => ({ unitCode: u.code, lost: u.lost }));
    const left = (units: Array<{ code: string; left: number }>) => Object.fromEntries(units.map((u) => [u.code, u.left]));
    return {
      result: outcome.result,
      totalRounds: 0,
      mode: 'AUTO' as 'FIELD' | 'AUTO' | 'LIVE',
      seconds: Math.ceil(outcome.ticks / setup.rules.ticksPerSecond),
      attackerLost: lost(outcome.attacker.units),
      defenderLost: lost(outcome.defender.units),
      attackerLeft: left(outcome.attacker.units),
      defenderLeft: left(outcome.defender.units),
    };
  }

  private preparePlayerArmy(armyUnits: any[], civilization: any, gameConfig: any, research: any[] = [], heroes?: HeroBonus) {
    const units = armyUnits
      .filter(u => u.quantity > 0)
      .map(u => {
        const unitDef = gameConfig.army.units.find(unit => unit.code === u.unitCode);
        if (!unitDef) return null;

        return {
          code: u.unitCode,
          troopType: unitDef.troop_type,
          quantity: u.quantity,
          initialQuantity: u.quantity,
          ...unitStats(gameConfig, unitDef, research, civilization?.code, heroes),
        };
      })
      .filter(Boolean);

    return { units };
  }

  private prepareNPCArmy(composition: any, gameConfig: any) {
    const units = Object.entries(composition)
      .map(([unitCode, quantity]) => {
        const unitDef = [...gameConfig.army.units, ...(gameConfig.army.monsters ?? [])].find(u => u.code === unitCode);
        if (!unitDef || !quantity) return null;

        return {
          code: unitCode,
          troopType: unitDef.troop_type,
          quantity: quantity as number,
          initialQuantity: quantity as number,
          hp: unitDef.hp,
          attack: unitDef.attack,
          defense: unitDef.defense,
        };
      })
      .filter(Boolean);

    return { units };
  }

  private hashString(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return Math.abs(hash);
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
}
