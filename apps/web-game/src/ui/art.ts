import { el } from './dom';
import { portraitUrl } from '../game/art/unit-art';
import { getCivArtKit, type KitSprite } from '../game/art/civ-art-kit';
import { iconUrl as icon } from '../game/art/asset-urls';
import type { Gender } from '../types/api.types';


const TECH_ICONS: Record<string, string> = {
  HEAVY_PLOW: 'plow',
  BOW_SAW: 'saw',
  PICK_AXE: 'pickaxe',
  SMELTING: 'ingots',
  CONSTRUCTION: 'hammer',
  BOWYER: 'bow',
  BLACKSMITH: 'anvil',
  MELEE_VIGOR: 'potion_red',
  MELEE_ASSAULT: 'sword',
  MELEE_ARMOR: 'breastplate',
  RANGE_VIGOR: 'potion_green',
  RANGE_ASSAULT: 'arrows',
  RANGE_ARMOR: 'leather_helm',
  PROSELYTIZE: 'censer',
};

const SLOT_ICONS: Record<string, string> = {
  WEAPON: 'sword', ARMOR: 'breastplate', HELM: 'helm', RING: 'ring',
  BELT: 'belt', PANTS: 'greaves', BOOTS: 'boots', EARRING: 'earring', NECKLACE: 'necklace', GLOVES: 'gauntlets',
};

const GOOD_ICONS: Record<string, string> = {
  POEM: 'scroll',
  COTTON: 'herb',
  CORAL: 'coral',
  AGATE: 'agate',
  CROWN: 'crown',
  STATUE: 'statue',
  SILVER: 'silver',
  VIOLIN: 'lute',
  WHISKY: 'jug',
  WALNUT: 'walnut',
  AMBER: 'amber',
  LINEN: 'linen',
};

/** Which numbered portraits show a man and which a woman. */
const PORTRAITS = {
  hero: { FEMALE: [1, 3, 5], MALE: [2, 4, 6] },
  merchant: { MALE: [1], FEMALE: [2] },
  missionary: { MALE: [1], FEMALE: [2] },
} as const;

const HERO_ART_SUFFIX = { mounted: 'mounted', bust: 'realistic', standing: 'realistic-full' } as const;

/** Technologies that improve one soldier show that soldier. */
export function techArt(tech: { code: string; art?: string | null }): string | null {
  if (tech.art) return portraitUrl(tech.art);
  const name = TECH_ICONS[tech.code];
  return name ? icon(name) : null;
}

export const slotArt = (slot: string) => icon(SLOT_ICONS[slot] ?? 'sword');
export const goodArt = (code: string) => icon(GOOD_ICONS[code] ?? 'scroll');

/** Equipment codes end in their grade. */
export function equipmentRarity(code: string): string {
  return { G: 'green', B: 'blue', P: 'purple' }[code.slice(-1)] ?? 'white';
}

export function itemArt(item: { code: string; kind: string; slot?: string | null }): string {
  if (item.kind === 'CHEST') return icon('chest');
  if (item.kind === 'SPEEDUP') return icon('hourglass');
  if (item.kind === 'POTION') return potionArt(item.code);
  if (item.kind === 'SKILL') return 'skill' in item && item.skill ? skillArt(String(item.skill)) : icon('skill_book');
  return slotArt(item.slot ?? item.code.split('_')[0]);
}

export const censerArt = () => icon('censer');
export const potionArt = (code: string) => icon(code.startsWith('MP') ? 'potion_blue' : 'potion_red');

/** Each skill shows the picture closest to what it does. */
const SKILL_ICONS: Record<string, string> = {
  CHARGE: 'skill_charge', WAR_DRUM: 'skill_drum', FIRE_ARROWS: 'skill_fire', BERSERK: 'skill_berserk',
  IRON_WALL: 'skill_wall', RALLY: 'skill_rally', SHIELD_WALL: 'skill_shield_wall', FIELD_MEDIC: 'skill_medic', BANNER: 'skill_banner',
  SWORD_DANCE: 'skill_sword_dance', SPEAR_WALL: 'skill_spear_wall', VOLLEY: 'skill_volley', CAVALRY_RAID: 'skill_cavalry', SIEGE_CRAFT: 'skill_siege',
  FORCED_MARCH: 'skill_march', SUPPLY: 'skill_supply', PLUNDER: 'skill_plunder', LEADERSHIP: 'skill_leadership',
};
export const skillArt = (code: string) => icon(SKILL_ICONS[code] ?? 'skill_book');

/**
 * Each hero keeps the same character design across their mounted and unmounted illustrations.
 */
export function personArt(kind: keyof typeof PORTRAITS, name: string, gender: Gender, main = false, heroPose: keyof typeof HERO_ART_SUFFIX = 'mounted'): string | null {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const faces: readonly number[] = PORTRAITS[kind][gender];
  const stem = `${kind}-${main ? faces[0] : faces[hash % faces.length]}`;
  const suffix = kind === 'hero' ? HERO_ART_SUFFIX[heroPose] : 'realistic';
  return portraitUrl(`${stem}-${suffix}`, 'webp');
}

export interface ArtFrameOptions {
  size?: 'tiny' | 'small' | 'medium' | 'large';
  rarity?: string;
  badge?: string;
  dim?: boolean;
  portrait?: boolean;
}

/** A picture in a frame coloured by its grade, with an optional corner badge. */
export function artFrame(url: string | null, options: ArtFrameOptions = {}): HTMLElement {
  const classes = ['art-frame', options.size ?? 'medium', `rarity-${(options.rarity ?? 'white').toLowerCase()}`];
  if (options.dim) classes.push('dim');
  if (options.portrait) classes.push('portrait');
  const frame = el('div', { className: classes.join(' ') });
  if (url) frame.appendChild(el('img', { attrs: { src: url, alt: '', draggable: 'false', loading: 'lazy' } }));
  if (options.badge) frame.appendChild(el('span', { className: 'art-badge', text: options.badge }));
  return frame;
}

/** Which sprites make up a building's picture: a wall reads better as a run than as one post. */
const PREVIEW_PIECES: Record<string, string[]> = {
  WALL: ['WALL_ARM_X_MINUS', 'WALL_POST', 'WALL_ARM_X_PLUS'],
  WATCH_TOWER: ['WALL_ARM_X_MINUS', 'WATCH_TOWER', 'WALL_ARM_X_PLUS'],
  GATE: ['GATE_X'],
};

/**
 * A building's own sprite in a frame, as the player's civilization and age draw it. Some unlock in a
 * later Age, and those are shown as they'll first look. Sprites have a lot of empty canvas, so this
 * scales and places them by their solid bounds.
 */
export function buildingPreview(code: string, options: ArtFrameOptions = {}): HTMLElement {
  const frame = artFrame(null, options);
  const kit = getCivArtKit(document.body.getAttribute('data-civ'));
  if (!kit) return frame;
  const eras = [kit.era, 'dark', 'feudal', 'castle', 'empire'] as const;
  const names = PREVIEW_PIECES[code] ?? [code];
  const era = eras.find((candidate) => names.every((name) => kit.manifest.eras[candidate]?.buildings[name]));
  if (!era) return frame;
  const sprites = names.map((name) => kit.manifest.eras[era].buildings[name]) as KitSprite[];
  const bounds = sprites.reduce(
    (all, sprite) => {
      const b = sprite.bounds ?? { left: 0, top: 0, right: sprite.size.width, bottom: sprite.size.height };
      return { left: Math.min(all.left, b.left), top: Math.min(all.top, b.top), right: Math.max(all.right, b.right), bottom: Math.max(all.bottom, b.bottom) };
    },
    { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity },
  );
  const box = { tiny: 22, small: 34, medium: 56, large: 84 }[options.size ?? 'medium'];
  const width = bounds.right - bounds.left;
  const height = bounds.bottom - bounds.top;
  const scale = (box * 0.94) / Math.max(width, height);
  const x = (box - width * scale) / 2 - bounds.left * scale;
  const y = (box - height * scale) / 2 - bounds.top * scale;
  const layer = el('div', { className: 'art-sprite' });
  // CSS draws the first background on top, and the pieces are listed back to front.
  layer.style.backgroundImage = [...sprites].reverse().map((sprite) => `url("${kit.baseUrl}${sprite.file}")`).join(',');
  layer.style.backgroundRepeat = 'no-repeat';
  layer.style.backgroundSize = `${sprites[0].size.width * scale}px ${sprites[0].size.height * scale}px`;
  layer.style.backgroundPosition = `${x}px ${y}px`;
  frame.prepend(layer);
  return frame;
}
