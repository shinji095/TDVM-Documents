import type { SkillSetup, SquadSetup } from '@tdvm/battle-engine';
import { heroAttributes, heroSkill, heroSkillList, skillEffect, skillMp, type HeroVitals } from '../progression/progression.rules';

/** How heroes and their skills are put on the field. Every number can be overridden under combat.field. */
export function fieldHeroRules(config: any) {
  const field = config?.combat?.field ?? {};
  return {
    hero: { guard: 20, hp_scale: 1, attack_base: 15, attack_per_power: 0.4, defense_base: 5, defense_per_physique: 0.25, ...(field.hero ?? {}) },
    skills: { scale: 3, max_permille: 800, duration_seconds: 15, cooldown_seconds: 30, radius: 250, ...(field.skills ?? {}) },
  };
}

/**
 * A hero's active skills as the engine casts them. On the field a skill reaches only the squads in
 * its circle and lasts a while, so its effect is several times what it adds to a whole army when
 * the battle is fought out of sight. A skill's health effect becomes a heal.
 */
export function fieldSkills(config: any, stored: unknown, ticksPerSecond: number): SkillSetup[] {
  const { skills: rules } = fieldHeroRules(config);
  const permille = (value: number | undefined) => Math.max(-rules.max_permille, Math.min(rules.max_permille, Math.round((value ?? 0) * rules.scale * 1000)));
  const out: SkillSetup[] = [];
  for (const slot of heroSkillList(stored)) {
    const skill = slot ? heroSkill(config, slot.code) : null;
    if (!skill || skill.passive) continue;
    const effect = skillEffect(skill, slot.level);
    out.push({
      code: skill.code,
      name: skill.name,
      mp: skillMp(config, skill, slot.level),
      cooldownTicks: Math.round(rules.cooldown_seconds * ticksPerSecond),
      durationTicks: Math.round(rules.duration_seconds * ticksPerSecond),
      radius: rules.radius,
      attackPermille: permille(effect.attack),
      defensePermille: permille(effect.defense),
      healPermille: Math.max(0, permille(effect.hp)),
      ...(skill.troop ? { troop: skill.troop } : {}),
    });
  }
  return out;
}

/**
 * A hero and the bodyguard riding with it, as one squad: health from where the hero stands now,
 * spread over the guard, blows from power and guard from physique, on the same scale as soldiers.
 * Fewer guards stand as the hero is hurt, and the hero falls with the last of them.
 */
export function heroSquad(config: any, hero: any, vitals: HeroVitals, ticksPerSecond: number): SquadSetup {
  const { hero: rules } = fieldHeroRules(config);
  const attributes = heroAttributes(config, hero);
  return {
    code: 'HERO',
    troopType: 'HERO',
    quantity: rules.guard,
    // The engine knows no wounds from before: a hurt hero takes the field with what is left as full.
    hp: Math.max(1, Math.round((vitals.hp * rules.hp_scale) / rules.guard)),
    attack: Math.max(1, Math.round(rules.attack_base + attributes.power * rules.attack_per_power)),
    defense: Math.max(0, Math.round(rules.defense_base + attributes.physique * rules.defense_per_physique)),
    heroId: hero.id,
    name: hero.name,
    mp: Math.floor(vitals.mp),
    maxMp: Math.floor(vitals.maxMp),
    skills: fieldSkills(config, hero.skills, ticksPerSecond),
  };
}

/** Back from the field's scale to the hero's own health. */
export function heroHpAfter(config: any, battleHp: number): number {
  return Math.max(0, battleHp / fieldHeroRules(config).hero.hp_scale);
}
