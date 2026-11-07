import type { HeroOverview, HeroSkill } from '../services/api/hero-api';

/** Words for skill effects and troop types, and the numbers a skill has at each level. */
const EFFECTS: Record<string, string> = {
  attack: 'công',
  defense: 'thủ',
  hp: 'máu',
  march_speed: 'tốc độ hành quân',
  food: 'giảm lương thực hành quân',
  loot: 'sức chở chiến lợi phẩm',
  capacity: 'số lính dẫn được',
};
export const TROOPS: Record<string, string> = { FOOT: 'Bộ binh', PIKE: 'Giáo binh', ARCHER: 'Cung thủ', CAVALRY: 'Kỵ binh', SIEGE: 'Công thành' };

const pct = (value: number) => `${Math.round(value * 1000) / 10}%`;

export function skillEffectText(skill: HeroSkill, level: number): string {
  const who = skill.troop ? `${TROOPS[skill.troop] ?? skill.troop}: ` : skill.passive ? '' : 'Cả đạo quân: ';
  const parts = Object.entries(skill.effect).map(([key, value]) => {
    const amount = value * level;
    return `${amount < 0 ? '−' : '+'}${pct(Math.abs(amount))} ${EFFECTS[key] ?? key}`;
  });
  return who + parts.join(', ');
}

export function skillMpAt(overview: HeroOverview, skill: HeroSkill, level: number): number {
  return skill.passive ? 0 : Math.round(skill.mp * (1 + overview.skillRules.mpPerLevel * (level - 1)));
}

export function skillNeedAt(overview: HeroOverview, skill: HeroSkill, level: number): number {
  return skill.level + (level - 1) * overview.skillRules.levelStep;
}

export const passiveText = (passives: Record<string, number>) =>
  Object.entries(passives).filter(([, value]) => value > 0).map(([key, value]) => `+${pct(value)} ${EFFECTS[key] ?? key}`);
