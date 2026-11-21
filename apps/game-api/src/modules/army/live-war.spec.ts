import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { CZ_HIGHLANDS_SIZE, autoBattle, createBattle, rulesFromConfig } from '@tdvm/battle-engine';
import { cityDefenseSettings, cityDefenses, siegeStructures, wallSettings } from './live-war';
import { BattleService } from '../battle/battle.service';
import { siegeCity, siegeGarrison } from '../progression/progression.rules';

const config = JSON.parse(readFileSync(join(__dirname, '../../../../../docs/GAME_CONFIG.seed.json'), 'utf8'));
const rules = rulesFromConfig(config);

describe('a besieged city on the field', () => {
  const structures = siegeStructures(config, 'C_LUTETIA', rules);
  const stretches = structures.filter((squad) => squad.structure === 'WALL' || squad.structure === 'GATE');
  const city = siegeCity(config, 'C_LUTETIA');

  it('deploys the highlands keep and four towers with every stairway open', () => {
    const highlands = siegeStructures(config, 'C_LUTETIA', { ...rules, ...CZ_HIGHLANDS_SIZE, terrain: 'cz-highlands' });
    expect(highlands.map(squad => squad.structure)).toEqual(['TOWER', 'TOWER', 'TOWER', 'TOWER', 'CENTER']);
  });

  it('closes the whole width with a wall, the gate in the middle', () => {
    const { segments, x_percent } = wallSettings(config);
    expect(stretches).toHaveLength(segments);
    expect(stretches.filter((squad) => squad.structure === 'GATE')).toHaveLength(1);
    expect(stretches[Math.floor(segments / 2)].structure).toBe('GATE');
    // Back to back from the top of the field to the bottom, all on one line.
    for (const squad of stretches) expect(squad.x).toBe(Math.floor((rules.width * x_percent) / 100));
    expect(stretches[0].y - stretches[0].span).toBe(0);
    for (let i = 1; i < stretches.length; i++) expect(stretches[i].y - stretches[i].span).toBe(stretches[i - 1].y + stretches[i - 1].span);
    expect(stretches.at(-1).y + stretches.at(-1).span).toBeGreaterThanOrEqual(rules.height - segments);
    expect(stretches.find((squad) => squad.structure === 'GATE').hp).toBe(city.gate_hp);
    expect(stretches.find((squad) => squad.structure === 'WALL').hp).toBe(city.wall_hp);
  });

  it('keeps the towers, the centre and the garrison behind the wall', () => {
    const line = stretches[0].x;
    for (const squad of structures.filter((s) => s.structure === 'TOWER' || s.structure === 'CENTER')) expect(squad.x).toBeGreaterThan(line + rules.wallThickness);
    const service = new BattleService(null, null);
    const garrison = service.warSquads({ units: siegeGarrison(config, 'C_LUTETIA', false), npc: true }, config, null);
    const state = createBattle({ seed: 'x', attacker: [{ code: 'X', troopType: 'FOOT', quantity: 1, hp: 1, attack: 1, defense: 0 }], defender: [...garrison, ...structures], rules });
    for (const squad of state.squads.filter((s) => s.side === 1 && !s.structure)) expect(squad.x).toBeGreaterThan(line + rules.wallThickness);
  });

  it('needs siege engines: soldiers alone bleed at the wall', () => {
    const service = new BattleService(null, null);
    const army = (units: Record<string, number>) => service.warSquads({ units, civilization: { code: 'PERSIA' }, research: [] }, config, 'a', [], true);
    const garrison = service.warSquads({ units: siegeGarrison(config, 'C_LUTETIA', false), npc: true }, config, null);
    const siege = { ...rules, maxTicks: 6000 };
    const plain = autoBattle({ seed: 'w', attacker: army({ INFANTRY_IMPERIAL: 2000, ARCHER_IMPERIAL: 2000 }), defender: [...garrison, ...structures], rules: siege });
    expect(plain.result).toBe('DEFEAT');
  });
});

describe('a player city under a raid', () => {
  const pieces = (code: string, count: number) => Array.from({ length: count }, () => ({ buildingCode: code }));
  const field = cityDefenseSettings(config);
  const service = new BattleService(null, null);
  const side = (units: Record<string, number>) => ({ units, civilization: { code: 'PERSIA' }, research: [] });

  it('builds its wall from the Wall pieces, the gate from the Gates and the towers from the Watch Towers', () => {
    const defences = cityDefenses(config, [...pieces('WALL', 50), ...pieces('GATE', 2), ...pieces('WATCH_TOWER', 3), ...pieces('FARM', 4)], rules);
    const stretches = defences.filter((squad) => squad.structure === 'WALL');
    const gate = defences.filter((squad) => squad.structure === 'GATE');
    expect(stretches).toHaveLength(field.segments - 1);
    expect(stretches[0].hp).toBe(Math.round((50 * field.wall_hp_per_piece) / field.segments));
    expect(gate).toHaveLength(1);
    expect(gate[0].hp).toBe(2 * field.gate_hp_per_gate);
    expect(defences.filter((squad) => squad.structure === 'TOWER')).toHaveLength(3);
    expect(defences.some((squad) => squad.structure === 'CENTER')).toBe(false);
  });

  it('has no wall without a Wall piece, no gate without a Gate, and caps the towers', () => {
    expect(cityDefenses(config, [], rules)).toEqual([]);
    expect(cityDefenses(config, pieces('GATE', 4), rules)).toEqual([]);
    const noGate = cityDefenses(config, pieces('WALL', 10), rules);
    expect(noGate.every((squad) => squad.structure === 'WALL')).toBe(true);
    expect(noGate).toHaveLength(field.segments);
    const towers = cityDefenses(config, pieces('WATCH_TOWER', 30), rules);
    expect(towers).toHaveLength(field.max_towers);
    // Thirty towers' worth of strength, shared out over the ones on the field.
    const strength = towers.reduce((sum, squad) => sum + squad.hp * squad.quantity, 0);
    expect(strength).toBeGreaterThan(29 * field.tower_hp);
  });

  it('still falls at once with nobody home, walls or not', () => {
    const fight = service.fightPlayers(side({ INFANTRY: 10 }), side({}), config, cityDefenses(config, [...pieces('WALL', 200), ...pieces('GATE', 4)], rules));
    expect(fight.result).toBe('VICTORY');
    expect(fight.seconds).toBe(0);
  });

  it('holds better behind its walls than in the open', () => {
    const raiders = side({ INFANTRY: 400, ARCHER: 200 });
    const home = side({ INFANTRY: 250, ARCHER: 150 });
    const open = service.fightPlayers(raiders, home, config);
    const walled = service.fightPlayers(raiders, home, config, cityDefenses(config, [...pieces('WALL', 200), ...pieces('GATE', 4), ...pieces('WATCH_TOWER', 30)], rules));
    const lost = (units: Array<{ lost: number }>) => units.reduce((sum, unit) => sum + unit.lost, 0);
    expect(lost(walled.attackerLost)).toBeGreaterThan(lost(open.attackerLost));
    expect(lost(walled.defenderLost)).toBeLessThan(lost(open.defenderLost));
  });
});
