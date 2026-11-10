import type { Gender } from '../../types/api.types';
import { apiGet, apiPost } from './api-client';

export interface AgentOffer {
  offerKey: string;
  name: string;
  gender: Gender;
  rarity: string;
  rarityName: string;
  pointsPerLevel: number;
  gold: number;
  attributes: Record<string, number>;
}

export interface TradePlace {
  code: string;
  name: string;
  kind: 'CITY' | 'VILLAGE';
  x: number;
  y: number;
  goods: string[];
}

export interface TradeGood {
  code: string;
  name: string;
  price: number;
  weight: number;
}

export interface Merchant {
  id: string;
  name: string;
  gender: Gender;
  rarity: string;
  rarityName: string;
  level: number;
  exp: number;
  expToNext: number;
  gold: number;
  capacity: number;
  load: number;
  cargo: { good: string; name: string; quantity: number; price: number; saleEach: number | null }[];
  location: string | null;
  locationName: string | null;
  canSell: boolean;
  travelling: { to: string; toName: string; remainingSeconds: number; from: { x: number; y: number }; departedAt: string; arrivesAt: string } | null;
  x: number;
  y: number;
  destinations: { code: string; name: string; kind?: string; distance: number; seconds: number }[];
}

export interface TradeOverview {
  level: number;
  slots: number;
  home: { x: number; y: number };
  goods: TradeGood[];
  places: TradePlace[];
  offers: AgentOffer[];
  nextOffersInSeconds: number;
  merchants: Merchant[];
}

export const tradeApi = {
  overview: () => apiGet<TradeOverview>('/trade'),
  hire: (offerKey: string) => apiPost<unknown>('/trade/hire', { offerKey }),
  load: (id: string, gold: number) => apiPost<unknown>(`/trade/merchants/${id}/load`, { gold }),
  unload: (id: string, gold: number) => apiPost<unknown>(`/trade/merchants/${id}/unload`, { gold }),
  buy: (id: string, good: string, quantity: number) => apiPost<unknown>(`/trade/merchants/${id}/buy`, { good, quantity }),
  sell: (id: string) => apiPost<{ revenue: number; profit: number; level: number }>(`/trade/merchants/${id}/sell`, {}),
  travel: (id: string, place: string) => apiPost<unknown>(`/trade/merchants/${id}/travel`, { place }),
};
