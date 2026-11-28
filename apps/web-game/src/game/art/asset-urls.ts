/** Runtime artwork paths live here, separate from image generation and source atlases. */
export const CIVILIZATION_CODES = ['ROME', 'EGYPT', 'PERSIA', 'ZHONGGUO'] as const;
export type ArtCivilization = typeof CIVILIZATION_CODES[number];
export const iconUrl = (name: string): string => `/assets/icons/${name}.webp`;
export function civilizationIllustration(code: string): string | null {
  return CIVILIZATION_CODES.includes(code.toUpperCase() as ArtCivilization)
    ? `/assets/ui/civilization-${code.toLowerCase()}.webp` : null;
}

/** Each skill shows the picture closest to what it does. */
const SKILL_ICONS: Record<string, string> = {
  BODY_TRAINING: 'skill_wall', DUEL_STANCE: 'skill_berserk', SECOND_WIND: 'skill_rally',
  OFFICER_DRILL: 'skill_leadership', PIKE_RESERVE: 'skill_spear_wall', COVERING_VOLLEY: 'skill_volley',
  CHARGE: 'skill_charge', WAR_DRUM: 'skill_drum', FIRE_ARROWS: 'skill_fire', BERSERK: 'skill_berserk',
  IRON_WALL: 'skill_wall', RALLY: 'skill_rally', SHIELD_WALL: 'skill_shield_wall', FIELD_MEDIC: 'skill_medic', BANNER: 'skill_banner',
  SWORD_DANCE: 'skill_sword_dance', SPEAR_WALL: 'skill_spear_wall', VOLLEY: 'skill_volley', CAVALRY_RAID: 'skill_cavalry', SIEGE_CRAFT: 'skill_siege',
  FORCED_MARCH: 'skill_march', SUPPLY: 'skill_supply', PLUNDER: 'skill_plunder', LEADERSHIP: 'skill_leadership',
};
export const skillArt = (code: string) => iconUrl(SKILL_ICONS[code] ?? 'skill_book');
