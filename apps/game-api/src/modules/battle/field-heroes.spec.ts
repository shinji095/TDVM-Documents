import { describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { ATTACKER, createBattle, step, effectiveStat, DEFAULT_RULES } from '@tdvm/battle-engine';
import { fieldSkills, heroHpAfter, heroSquad } from './field-heroes';

const config = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../../../docs/GAME_CONFIG.seed.json'), 'utf8'));
const hero = {
  id: 'h1', name: 'Lữ Bố', power: 20, command: 10, physique: 15, intelligence: 8, equipment: {},
  skills: [{ code: 'CHARGE', level: 2 }, { code: 'FIELD_MEDIC', level: 1 }, null, { code: 'SWORD_DANCE', level: 1 }],
};
const vitals = { hp: 400, mp: 90, maxHp: 800, maxMp: 160 };

describe('heroes on the field', () => {
  it('turns active skills into field skills, scaled and timed', () => {
    const skills = fieldSkills(config, hero.skills, 10);
    expect(skills.map((skill) => skill.code)).toEqual(['CHARGE', 'FIELD_MEDIC', 'SWORD_DANCE']);
    const [charge, medic, sword] = skills;
    expect(charge).toMatchObject({ attackPermille: 180, defensePermille: 0, healPermille: 0, cooldownTicks: 300, durationTicks: 150, radius: 250 });
    expect(charge.mp).toBeGreaterThan(40);
    expect(medic.healPermille).toBe(150);
    expect(sword.troop).toBe('FOOT');
  });

  it('sends the hero out hurt as it is, with its mana, and brings the health back to scale', () => {
    const squad = heroSquad(config, hero, vitals, 10);
    expect(squad).toMatchObject({ troopType: 'HERO', quantity: 20, hp: 20, attack: 23, defense: 9, heroId: 'h1', mp: 90, maxMp: 160 });
    expect(heroHpAfter(config, 250)).toBe(250);
  });

  it('keeps even a skill raised high within bounds', () => {
    const [siege] = fieldSkills(config, [{ code: 'SIEGE_CRAFT', level: 5 }], 10);
    expect(siege.attackPermille).toBe(800);
  });

  it('casts in the engine as set up here', () => {
    const squad = heroSquad(config, hero, vitals, 10);
    const state = createBattle({ seed: 's', rules: DEFAULT_RULES, attacker: [squad, { code: 'INFANTRY', troopType: 'FOOT', quantity: 10, hp: 10, attack: 100, defense: 0 }], defender: [{ code: 'WOLF', troopType: 'MONSTER', quantity: 1, hp: 10, attack: 1, defense: 0 }] });
    const foot = state.squads[1];
    foot.x = state.squads[0].x; foot.y = state.squads[0].y;
    step(state, [{ side: ATTACKER, squadIds: [0], type: 'CAST', skill: 0, x: foot.x, y: foot.y }]);
    expect(effectiveStat(foot, 'attack')).toBe(118);
  });
});
