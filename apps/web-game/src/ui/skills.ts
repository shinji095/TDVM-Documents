import { HERO_ATTRIBUTES, type HeroAttribute, type HeroOverview, type HeroSkill } from '../services/api/hero-api';
import { t } from '../i18n';

/** Words for skill effects and troop types, and the numbers a skill has at each level. */
const EFFECTS: Record<string, string> = {
  attack: t('công'),
  defense: t('thủ'),
  hp: t('máu'),
  march_speed: t('tốc độ hành quân'),
  food: t('giảm lương thực hành quân'),
  loot: t('sức chở chiến lợi phẩm'),
  capacity: t('số lính dẫn được'),
};
export const TROOPS: Record<string, string> = { FOOT: t('Bộ binh'), PIKE: t('Giáo binh'), ARCHER: t('Cung thủ'), CAVALRY: t('Kỵ binh'), SIEGE: t('Công thành') };

const pct = (value: number) => `${Math.round(value * 1000) / 10}%`;

export function skillEffectText(skill: HeroSkill, level: number): string {
  const who = skill.selfOnly ? t('Bản thân tướng: ') : skill.troop ? `${TROOPS[skill.troop] ?? skill.troop}: ` : skill.passive ? '' : t('Cả đạo quân: ');
  const parts = Object.entries(skill.effect).map(([key, value]) => {
    const amount = value * level;
    if (key in HERO_ATTRIBUTES) return `+${amount} ${HERO_ATTRIBUTES[key as HeroAttribute]}`;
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
