import type { Gender } from '../../types/api.types';
import { apiDelete, apiGet, apiPost } from './api-client';
import { t } from '../../i18n';

export type HeroRarity = 'WHITE' | 'GREEN' | 'BLUE' | 'PURPLE';
export const HERO_ATTRIBUTES = { power: t('Sức mạnh'), command: t('Chỉ huy'), physique: t('Thể chất'), intelligence: t('Trí tuệ') } as const;
export type HeroAttribute = keyof typeof HERO_ATTRIBUTES;

export interface Hero {
  id: string;
  name: string;
  gender: Gender;
  rarity: HeroRarity;
  rarityName: string;
  isMain: boolean;
  level: number;
  exp: number;
  expToNext: number;
  base: Record<HeroAttribute, number>;
  attributes: Record<HeroAttribute, number>;
  unspent: number;
  equipment: Record<string, string>;
  equipmentSets?: {
    code: string; name: string; specialty?: string; count: number; pieces: Record<string, string>;
    tiers: { count: number; bonus: Record<string, number>; description?: string; active: boolean }[];
  }[];
  troops: Record<string, number>;
  /** The six soldier slots; two may hold the same kind. */
  troopSlots: { code: string; quantity: number }[];
  capacity: number;
  bonus: { attack: number; hp: number; defense: number };
  foodDiscount: number;
  busy: boolean;
  woundedSeconds: number;
  lairRestSeconds: number;
  vitals: { hp: number; mp: number; maxHp: number; maxMp: number };
  regenPerHour: number;
  /** Six skill slots, null when empty; only the first skillSlotsOpen can be filled. */
  skills: ({ code: string; level: number } | null)[];
  /** What the hero's Hậu cần skills add, always on. */
  passives: { march_speed: number; food: number; loot: number; capacity: number };
  skillSlotsOpen: number;
  belt: ({ code: string; quantity: number } | null)[];
}

export type SkillGroup = 'ATTACK' | 'DEFENSE' | 'TROOP' | 'LOGISTICS' | 'MARTIAL' | 'COMMAND';

export interface HeroSkill {
  code: string;
  name: string;
  group: SkillGroup;
  /** Hero level needed for skill level 1. */
  level: number;
  /** Mana per battle at skill level 1; 0 for passive skills. */
  mp: number;
  passive: boolean;
  /** Only this troop type gets the effect. */
  troop?: string;
  selfOnly?: boolean;
  /** Added once per skill level. */
  effect: Record<string, number>;
  description: string;
}

/** Something in the city's store a hero can use. */
export interface HeroKit {
  specialty?: string;
  code: string;
  name: string;
  kind: 'EQUIPMENT' | 'POTION' | 'SKILL';
  slot: string | null;
  level: number | null;
  rarity: string | null;
  skill: string | null;
  restore: { hp?: number; mp?: number } | null;
  description: string;
  bonus: Record<string, number>;
  quantity: number;
}

export interface HeroOffer {
  offerKey: string;
  name: string;
  gender: Gender;
  rarity: HeroRarity;
  rarityName: string;
  pointsPerLevel: number;
  gold: number;
  attributes: Record<HeroAttribute, number>;
}

export interface OwnedEquipment {
  specialty?: string;
  code: string;
  name: string;
  slot: string;
  level: number;
  rarity: string;
  description: string;
  quantity: number;
  bonus: Record<string, number>;
}

export interface HeroOverview {
  heroes: Hero[];
  tavern: { level: number; slots: number };
  offers: HeroOffer[];
  nextOffersInSeconds: number;
  equipment: OwnedEquipment[];
  slots: Record<string, string>;
  items: Record<string, { specialty?: string; name: string; level: number; rarity: string; bonus: Record<string, number> }>;
  inventory: HeroKit[];
  skills: Record<string, HeroSkill>;
  skillSlots: number[];
  skillGroups: Partial<Record<SkillGroup, string>>;
  skillRules: { maxLevel: number; levelStep: number; mpPerLevel: number };
  beltSize: number;
  beltStack: number;
  potions: Record<string, { name: string; restore: { hp?: number; mp?: number } }>;
  rules: { pointsPerLevel: Record<string, number>; capacityPerCommand: number; baseCapacity: number; maxPerMarch: number; troopSlots: number; troopSlotMax: number };
}

export const heroApi = {
  overview() {
    return apiGet<HeroOverview>('/heroes');
  },
  recruit(offerKey: string) {
    return apiPost<Hero>('/heroes/recruit', { offerKey });
  },
  assign(id: string, points: Partial<Record<HeroAttribute, number>>) {
    return apiPost<Hero>(`/heroes/${id}/assign`, points);
  },
  equip(id: string, itemCode: string) {
    return apiPost<Hero>(`/heroes/${id}/equip`, { itemCode });
  },
  unequip(id: string, slot: string) {
    return apiPost<Hero>(`/heroes/${id}/unequip/${slot}`, {});
  },
  troops(id: string, slots: { code: string; quantity: number }[]) {
    return apiPost<Hero>(`/heroes/${id}/troops`, { slots });
  },
  setGender(id: string, gender: Gender) {
    return apiPost<Hero>(`/heroes/${id}/gender`, { gender });
  },
  rename(id: string, name: string) {
    return apiPost<Hero>(`/heroes/${id}/rename`, { name });
  },
  learn(id: string, itemCode: string, slot?: number) {
    return apiPost<Hero>(`/heroes/${id}/skills`, { itemCode, slot });
  },
  forget(id: string, slot: number) {
    return apiPost<Hero>(`/heroes/${id}/skills/${slot}/forget`, {});
  },
  loadBelt(id: string, itemCode: string, slot: number, quantity: number) {
    return apiPost<Hero>(`/heroes/${id}/belt`, { itemCode, slot, quantity });
  },
  unloadBelt(id: string, slot: number) {
    return apiPost<Hero>(`/heroes/${id}/belt/${slot}/unload`, {});
  },
  drink(id: string, source: { slot?: number; itemCode?: string }) {
    return apiPost<Hero>(`/heroes/${id}/drink`, source);
  },
  dismiss(id: string) {
    return apiDelete<{ ok: boolean }>(`/heroes/${id}`);
  },
};
