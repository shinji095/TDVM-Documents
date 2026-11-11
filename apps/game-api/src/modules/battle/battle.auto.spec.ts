import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { BattleService } from './battle.service';

const config = JSON.parse(readFileSync(join(__dirname, '../../../../../docs/GAME_CONFIG.seed.json'), 'utf8'));
const service = new BattleService(null, null);

describe('battles nobody commands', () => {
  it('are fought on the engine and report how long they took', () => {
    const fight = service.fightPlayers({ units: { INFANTRY_GUARD: 400, ARCHER_GUARD: 200 } }, { units: { PIKE: 150 }, npc: true }, config);
    expect(fight.mode).toBe('AUTO');
    expect(fight.totalRounds).toBe(0);
    expect(fight.result).toBe('VICTORY');
    expect(fight.seconds).toBeGreaterThan(0);
    expect(fight.defenderLeft).toEqual({ PIKE: 0 });
    // Every soldier is either still standing or counted as lost.
    for (const { unitCode, lost } of fight.attackerLost) {
      expect(fight.attackerLeft[unitCode] + lost).toBe(unitCode === 'INFANTRY_GUARD' ? 400 : 200);
    }
  });

  it('let the stronger army win either way round', () => {
    const big = { units: { CAVALRY_IMPERIAL: 500 } };
    const small = { units: { INFANTRY: 60 } };
    expect(service.fightPlayers(big, small, config).result).toBe('VICTORY');
    expect(service.fightPlayers(small, big, config).result).toBe('DEFEAT');
  });

  it('hand an empty post to the attacker untouched', () => {
    const fight = service.fightPlayers({ units: { INFANTRY: 50, PIKE: 0 } }, { units: {}, npc: true }, config);
    expect(fight.result).toBe('VICTORY');
    expect(fight.seconds).toBe(0);
    expect(fight.attackerLeft).toEqual({ INFANTRY: 50 });
    expect(fight.defenderLost).toEqual([]);
  });

  it('give a hero bonus its due', () => {
    let plain = 0;
    let led = 0;
    // A few fresh seeds each: the bonus side must come out ahead on survivors overall.
    for (let i = 0; i < 6; i++) {
      plain += service.fightPlayers({ units: { INFANTRY_ELITE: 300 } }, { units: { INFANTRY_ELITE: 300 } }, config).attackerLeft.INFANTRY_ELITE;
      led += service.fightPlayers({ units: { INFANTRY_ELITE: 300 }, heroes: { attack: 0.3, defense: 0.3, hp: 0.3 } }, { units: { INFANTRY_ELITE: 300 } }, config).attackerLeft.INFANTRY_ELITE;
    }
    expect(led).toBeGreaterThan(plain);
  });
});
