import { HeroBonus, HeroVitals, npcDefinition, unitStats } from '../progression/progression.rules';
import { heroSquad } from './field-heroes';
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ResourceService } from '../resource/resource.service';
import { randomBytes } from 'crypto';
import { rulesFromConfig, type BattleOutcome, type BattleSetup, type SquadSetup } from '@tdvm/battle-engine';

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
    const { city, npcEnemy, attackerArmy, defenderArmy } = await this.lineUp(cityId, npcEnemyId, units, gameConfig, heroes);
    const randomSeed = randomBytes(16).toString('hex');
    const battleResult = this.simulateBattle(attackerArmy, defenderArmy, randomSeed, gameConfig);
    return this.record(tx, city, npcEnemy, battleResult, randomSeed, gameConfig);
  }

  /** The same two armies `fight` would resolve, laid out for a battle the player commands. */
  async fieldSetup(
    cityId: string, npcEnemyId: string, units: Record<string, number>, gameConfig: any, heroes: HeroBonus,
    leaders: Array<{ hero: any; vitals: HeroVitals }> = [],
  ): Promise<BattleSetup> {
    const { attackerArmy, defenderArmy } = await this.lineUp(cityId, npcEnemyId, units, gameConfig, heroes);
    const squads = (army: { units: any[] }) => this.squads(army, gameConfig);
    const rules = rulesFromConfig(gameConfig);
    const heroSquads = leaders.map(({ hero, vitals }) => heroSquad(gameConfig, hero, vitals, rules.ticksPerSecond));
    return { seed: randomBytes(16).toString('hex'), attacker: [...squads(attackerArmy), ...heroSquads], defender: squads(defenderArmy), rules };
  }

  /** A battle between players on the field: both armies at their full stats, heroes in person on each side. */
  playerFieldSetup(
    attacker: BattleSide, defender: BattleSide, gameConfig: any,
    attackerLeaders: Array<{ hero: any; vitals: HeroVitals }> = [], defenderLeaders: Array<{ hero: any; vitals: HeroVitals }> = [],
  ): BattleSetup {
    const army = (side: BattleSide) => this.preparePlayerArmy(
      Object.entries(side.units ?? {}).filter(([, quantity]) => quantity > 0).map(([unitCode, quantity]) => ({ unitCode, quantity })),
      side.civilization, gameConfig, side.research, side.heroes,
    );
    const rules = rulesFromConfig(gameConfig);
    const heroes = (leaders: Array<{ hero: any; vitals: HeroVitals }>) => leaders.map(({ hero, vitals }) => heroSquad(gameConfig, hero, vitals, rules.ticksPerSecond));
    return {
      seed: randomBytes(16).toString('hex'),
      attacker: [...this.squads(army(attacker), gameConfig), ...heroes(attackerLeaders)],
      defender: [...this.squads(army(defender), gameConfig), ...heroes(defenderLeaders)],
      rules,
    };
  }

  private squads(army: { units: any[] }, gameConfig: any): SquadSetup[] {
    const names = new Map<string, string>([...gameConfig.army.units, ...(gameConfig.army.monsters ?? [])].map((unit) => [unit.code, unit.name]));
    return army.units.map((unit) => ({
      code: unit.code, troopType: unit.troopType, quantity: unit.quantity, hp: unit.hp, attack: unit.attack, defense: unit.defense, name: names.get(unit.code),
    }));
  }

  /** Books a battle the engine decided exactly as `fight` books its own: record, rewards, glory, drops. */
  async recordField(tx: any, cityId: string, npcEnemyId: string, outcome: BattleOutcome, seed: string, gameConfig: any) {
    const { city, npcEnemy } = await this.lineUp(cityId, npcEnemyId, {}, gameConfig);
    const units = (side: BattleOutcome['attacker']) => ({ units: side.units.map((unit) => ({ code: unit.code, initialQuantity: unit.initial, quantity: unit.left })) });
    const booked = await this.record(tx, city, npcEnemy, { result: outcome.result, rounds: [], attacker: units(outcome.attacker), defender: units(outcome.defender) }, seed, gameConfig);
    Object.assign(booked.summary, { mode: 'FIELD', seconds: Math.ceil(outcome.ticks / rulesFromConfig(gameConfig).ticksPerSecond) });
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
  fightPlayers(attacker: BattleSide, defender: BattleSide, gameConfig: any) {
    // A garrison with no player behind it fights at its plain stats.
    const prepare = (side: BattleSide) => side.npc ? this.prepareNPCArmy(side.units, gameConfig) : this.preparePlayerArmy(
      Object.entries(side.units).filter(([, quantity]) => quantity > 0).map(([unitCode, quantity]) => ({ unitCode, quantity })),
      side.civilization, gameConfig, side.research, side.heroes,
    );
    const attackerArmy = prepare(attacker);
    const defenderArmy = prepare(defender);
    const seed = randomBytes(16).toString('hex');
    const outcome = defenderArmy.units.length === 0
      ? { result: 'VICTORY', rounds: [], attacker: attackerArmy, defender: defenderArmy }
      : this.simulateBattle(attackerArmy, defenderArmy, seed, gameConfig);
    const lost = (units: any[]) => units.map((u) => ({ unitCode: u.code, lost: u.initialQuantity - u.quantity }));
    const left = (units: any[]) => Object.fromEntries(units.map((u) => [u.code, u.quantity]));
    return {
      result: outcome.result,
      totalRounds: outcome.rounds.length,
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

  private simulateBattle(attacker: any, defender: any, randomSeed: string, gameConfig: any) {
    const rounds = [];
    let roundNumber = 0;
    const maxRounds = 100; // Prevent infinite loops

    // Clone armies for simulation
    const attackerArmy = JSON.parse(JSON.stringify(attacker));
    const defenderArmy = JSON.parse(JSON.stringify(defender));

    while (roundNumber < maxRounds) {
      roundNumber++;

      // Check if either side is defeated
      const attackerAlive = attackerArmy.units.some(u => u.quantity > 0);
      const defenderAlive = defenderArmy.units.some(u => u.quantity > 0);

      if (!attackerAlive || !defenderAlive) {
        break;
      }

      // Simulate round
      const roundResult = this.simulateRound(attackerArmy, defenderArmy, roundNumber, randomSeed, gameConfig);
      rounds.push(roundResult);

      // Apply casualties
      this.applyCasualties(attackerArmy, roundResult.attackerCasualties);
      this.applyCasualties(defenderArmy, roundResult.defenderCasualties);
    }

    // Determine result
    const attackerAlive = attackerArmy.units.some(u => u.quantity > 0);
    const defenderAlive = defenderArmy.units.some(u => u.quantity > 0);

    let result: string;
    if (attackerAlive && !defenderAlive) {
      result = 'VICTORY';
    } else if (!attackerAlive && defenderAlive) {
      result = 'DEFEAT';
    } else {
      result = 'DRAW';
    }

    return {
      result,
      rounds,
      attacker: attackerArmy,
      defender: defenderArmy,
    };
  }

  private simulateRound(attacker: any, defender: any, roundNumber: number, seed: string, gameConfig: any) {
    // Calculate total power for each side
    const attackerPower = this.calculateTotalPower(attacker.units);
    const defenderPower = this.calculateTotalPower(defender.units);

    // Apply counter system and calculate damage
    const attackerDamage = this.calculateDamage(attacker.units, defender.units, gameConfig);
    const defenderDamage = this.calculateDamage(defender.units, attacker.units, gameConfig);

    // Random factor (±10%)
    const attackerRandomFactor = this.getRandomFactor(seed, roundNumber, 'attacker');
    const defenderRandomFactor = this.getRandomFactor(seed, roundNumber, 'defender');

    const finalAttackerDamage = Math.floor(attackerDamage * attackerRandomFactor);
    const finalDefenderDamage = Math.floor(defenderDamage * defenderRandomFactor);

    // Calculate casualties
    const attackerCasualties = this.calculateCasualties(attacker, finalDefenderDamage);
    const defenderCasualties = this.calculateCasualties(defender, finalAttackerDamage);

    return {
      roundNumber,
      attackerState: {
        totalUnits: attacker.units.reduce((sum, u) => sum + u.quantity, 0),
        totalPower: attackerPower,
        units: attacker.units.map(u => ({ code: u.code, quantity: u.quantity })),
      },
      defenderState: {
        totalUnits: defender.units.reduce((sum, u) => sum + u.quantity, 0),
        totalPower: defenderPower,
        units: defender.units.map(u => ({ code: u.code, quantity: u.quantity })),
      },
      damageDetails: {
        attackerDamage: finalAttackerDamage,
        defenderDamage: finalDefenderDamage,
        attackerCasualties,
        defenderCasualties,
      },
      attackerCasualties,
      defenderCasualties,
    };
  }

  private calculateTotalPower(units: any[]) {
    return units.reduce((sum, unit) => {
      return sum + (unit.quantity * (unit.attack + unit.defense));
    }, 0);
  }

  private calculateDamage(attackingUnits: any[], defendingUnits: any[], gameConfig: any) {
    let totalDamage = 0;

    for (const attacker of attackingUnits) {
      if (attacker.quantity === 0) continue;

      let damagePerUnit = attacker.attack;

      // Apply counter system
      const counterMultiplier = this.getCounterMultiplier(attacker.troopType, defendingUnits, gameConfig);
      damagePerUnit = Math.floor(damagePerUnit * counterMultiplier);

      // Calculate defense reduction
      const averageDefense = this.getAverageDefense(defendingUnits);
      const effectiveDamage = Math.max(1, damagePerUnit - averageDefense * 0.5);

      totalDamage += effectiveDamage * attacker.quantity;
    }

    return Math.floor(totalDamage);
  }

  /** Foot beat pike, pike beat cavalry, cavalry beat foot and archers. Weighted by enemy mix. */
  private getCounterMultiplier(attackerType: string, defenders: any[], gameConfig: any): number {
    const counters = gameConfig.combat.counter_multipliers[attackerType] ?? {};
    const total = defenders.reduce((sum, d) => sum + d.quantity, 0);
    if (total === 0) return 1;
    return defenders.reduce((sum, d) => sum + (counters[d.troopType] ?? 1) * (d.quantity / total), 0);
  }

  private getAverageDefense(units: any[]): number {
    const totalUnits = units.reduce((sum, u) => sum + u.quantity, 0);
    if (totalUnits === 0) return 0;

    const totalDefense = units.reduce((sum, u) => sum + (u.defense * u.quantity), 0);
    return totalDefense / totalUnits;
  }

  private getRandomFactor(seed: string, round: number, side: string): number {
    // Pseudo-random based on seed, round, and side
    const hash = this.hashString(`${seed}-${round}-${side}`);
    const randomValue = (hash % 21) - 10; // -10 to +10
    return 1 + (randomValue / 100); // 0.9 to 1.1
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

  /**
   * Kills the weakest units first. Damage short of a kill carries to the next round, otherwise
   * high-HP units facing small armies would never take a loss and the battle would stall.
   */
  private calculateCasualties(army: any, damage: number): any {
    const casualties = {};
    let remainingDamage = damage + (army.carriedDamage ?? 0);

    for (const unit of [...army.units].sort((a, b) => a.hp - b.hp)) {
      if (unit.quantity === 0 || remainingDamage <= 0) {
        casualties[unit.code] = 0;
        continue;
      }
      const killed = Math.min(Math.floor(remainingDamage / unit.hp), unit.quantity);
      casualties[unit.code] = killed;
      remainingDamage -= killed * unit.hp;
    }

    army.carriedDamage = remainingDamage;
    return casualties;
  }

  private applyCasualties(army: any, casualties: any) {
    for (const unit of army.units) {
      const killed = casualties[unit.code] || 0;
      unit.quantity = Math.max(0, unit.quantity - killed);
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
}
