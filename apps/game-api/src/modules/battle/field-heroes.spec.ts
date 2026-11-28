import { describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { ATTACKER, createBattle, step, effectiveStat, DEFAULT_RULES } from '@tdvm/battle-engine';
import { equipmentCombatBonus, heroBonus, heroMaxVitals, unitStats } from '../progression/progression.rules';
import { fieldSkills, heroHpAfter, heroSquad } from './field-heroes';

const config = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../../../docs/GAME_CONFIG.seed.json'), 'utf8'));
const hero = {
  id: 'h1', name: 'Lữ Bố', power: 20, command: 10, physique: 15, intelligence: 8, equipment: {},
  skills: [{ code: 'CHARGE', level: 2 }, { code: 'FIELD_MEDIC', level: 1 }, null, { code: 'SWORD_DANCE', level: 1 }],
};
const vitals = { hp: 400, mp: 90, maxHp: 800, maxMp: 160 };

describe('heroes on the field', () => {
  it('applies combat sets to their intended recipient and removes lost tiers', () => {
    const set = (code: string) => config.heroes.equipment_sets.find(s => s.code === code).pieces;
    // Leave the items equipped in the control: only their set effects differ.
    const control = { ...config, heroes: { ...config.heroes, equipment_sets: [] } };
    const officer = { ...hero, level: 60, equipment: { ...set('VANGUARD'), ...set('BASTION') } };
    const buffs = heroBonus(config, [officer]);
    expect(buffs.attack - heroBonus(control, [officer]).attack).toBeCloseTo(.14);
    expect(buffs.hp).toBeCloseTo(heroBonus(control, [officer]).hp + .1);
    expect(buffs.defense).toBeCloseTo(heroBonus(control, [officer]).defense + .08);
    const unit = { code: 'TEST', class: 'INFANTRY', troop_type: 'FOOT', attack: 1000, defense: 100, hp: 100 };
    expect(unitStats(config, unit, [], null, buffs).attack).toBeGreaterThan(unitStats(control, unit, [], null, heroBonus(control, [officer])).attack);
    expect(heroSquad(config, officer, vitals, 10)).toEqual(heroSquad(control, officer, vitals, 10));
    expect(heroBonus(config, [officer, officer]).attack - heroBonus(control, [officer, officer]).attack).toBeCloseTo(.14);
    const fighter = { ...hero, level: 60, equipment: { ...set('RAVAGER'), ...set('IRONHIDE') } };
    const baseline = heroSquad(control, fighter, vitals, 10);
    const equipped = heroSquad(config, fighter, vitals, 10);
    expect(equipped.attack).toBeGreaterThan(baseline.attack);
    expect(equipped.defense).toBeGreaterThan(baseline.defense);
    expect(heroMaxVitals(config, fighter).maxHp).toBe(Math.round(1.08 * heroMaxVitals(control, fighter).maxHp));
    expect(heroBonus(config, [fighter])).toEqual(heroBonus(control, [fighter]));
    const damage = (squad: typeof equipped) => {
      const state = createBattle({ seed: 'set-test', rules: DEFAULT_RULES, attacker: [{ ...squad, skills: [], x: 500, y: 500 }],
        defender: [{ code: 'TARGET', troopType: 'FOOT', hp: 10000, attack: 1, defense: 0, quantity: 1, x: 520, y: 500 }] });
      for (let tick = 0; tick < 30; tick++) step(state, [], [0, 1]);
      return 10000 - state.squads[1].hpPool;
    };
    expect(damage(equipped)).toBeGreaterThan(damage(baseline));
    delete fighter.equipment.EARRING;
    expect(equipmentCombatBonus(config, fighter).hero_attack).toBe(.08);
  });

  it('unlocks field triggers only with the complete set and resolves them in combat', () => {
    const wearer = (code: string) => {
      const { pieces } = config.heroes.equipment_sets.find(s => s.code === code);
      return heroSquad(config, { ...hero, equipment: pieces }, vitals, 10);
    };
    const target = { code: 'FOOT', troopType: 'FOOT', quantity: 1, hp: 10000, defense: 0, attack: 1, x: 510, y: 500 };
    const field = (squad, allies = [], attack = 1) => createBattle({ seed: 'gear', rules: DEFAULT_RULES,
      attacker: [{ ...squad, x: 500, y: 500 }, ...allies], defender: [{ ...target, attack }] });
    const partial = config.heroes.equipment_sets.find(s => s.code === 'WARDEN').pieces;
    expect(heroSquad(config, { ...hero, equipment: { ARMOR: partial.ARMOR, HELM: partial.HELM } }, vitals, 10).lastStandPermille).toBeUndefined();
    const medic = field(wearer('MEDIC'), [{ ...target, x: 550 }, { ...target, x: 560, owner: 'other' }]);
    medic.squads[1].hpPool = 2000;
    medic.squads[2].hpPool = 1000;
    step(medic, [{ side: ATTACKER, type: 'CAST', squadIds: [0], skill: 0, x: 500, y: 500 }]);
    expect(medic.squads[1].hpPool).toBe(3200);
    expect(medic.squads[2].hpPool).toBe(1000);
    const tank = field(wearer('WARDEN'), [], 100000);
    step(tank, [], [0, 1]);
    expect(tank.squads[0].hpPool).toBe(48);
    expect(tank.squads[0].lastStandPermille).toBe(0);
    for (let t = 0; t < 15; t++) step(tank, [], [0, 1]);
    expect(tank.squads[0].hpPool).toBe(0);
    const tempo = field({ ...wearer('TEMPO'), skills: [], mp: 0 });
    for (let t = 0; t < 21; t++) step(tempo, [], [0, 1]);
    expect(tempo.squads[0].mp).toBe(12);
  });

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

  it('applies a personal stance only to its caster even when aimed at another hero', () => {
    const fighter = heroSquad(config, { ...hero, skills: ['DUEL_STANCE'] }, vitals, 10);
    const state = createBattle({ seed: 'duel', rules: DEFAULT_RULES,
      attacker: [fighter, { ...fighter, heroId: 'h2' }], defender: [{ ...fighter, heroId: 'h3' }] });
    const [caster, ally] = state.squads;
    step(state, [{ side: ATTACKER, squadIds: [caster.id], type: 'CAST', skill: 0, x: ally.x, y: ally.y }]);
    expect(effectiveStat(caster, 'attack')).toBeGreaterThan(fighter.attack);
    expect(effectiveStat(ally, 'attack')).toBe(fighter.attack);
    expect(caster.mp).toBe(vitals.mp - 45);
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
