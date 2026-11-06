import { apiDelete, apiGet, apiPost } from './api-client';

export type HeroRarity = 'WHITE' | 'GREEN' | 'BLUE' | 'PURPLE';
export const HERO_ATTRIBUTES = { power: 'Sức mạnh', command: 'Chỉ huy', physique: 'Thể chất', intelligence: 'Trí tuệ' } as const;
export type HeroAttribute = keyof typeof HERO_ATTRIBUTES;

export interface Hero {
  id: string;
  name: string;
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
  troops: Record<string, number>;
  capacity: number;
  bonus: { attack: number; hp: number; defense: number };
  foodDiscount: number;
  busy: boolean;
  woundedSeconds: number;
  lairRestSeconds: number;
}

export interface HeroOffer {
  offerKey: string;
  name: string;
  rarity: HeroRarity;
  rarityName: string;
  pointsPerLevel: number;
  gold: number;
  attributes: Record<HeroAttribute, number>;
}

export interface OwnedEquipment {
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
  items: Record<string, { name: string; level: number; rarity: string; bonus: Record<string, number> }>;
  rules: { pointsPerLevel: Record<string, number>; capacityPerCommand: number; baseCapacity: number; maxPerMarch: number };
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
  troops(id: string, troops: Record<string, number>) {
    return apiPost<Hero>(`/heroes/${id}/troops`, { troops });
  },
  dismiss(id: string) {
    return apiDelete<{ ok: boolean }>(`/heroes/${id}`);
  },
};
