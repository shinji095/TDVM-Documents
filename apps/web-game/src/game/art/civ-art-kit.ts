import Phaser from 'phaser';
import { buildingEra } from './building-style';

/**
 * Runtime access to a civilization's pre-rendered art kit: the per-era sprites and
 * `kit.json` written by tools/blender/render.py. A civilization without a kit
 * keeps using the older Town Pack / procedural fallbacks in IsoMap.
 */
export interface KitSprite {
  file: string;
  footprint: { width: number; height: number };
  size: { width: number; height: number };
  /** Texel the footprint centre projects onto. */
  anchor: { x: number; y: number };
  /** Game pixels per texel; sprites are authored at 2x. */
  scale: number;
  /** Solid pixels only, excluding the soft cast shadow. */
  bounds: { left: number; top: number; right: number; bottom: number } | null;
  /** Chimney positions in texels, relative to the anchor. */
  smoke: Array<{ x: number; y: number }>;
}

export interface KitEnvironment {
  integratedScenery?: boolean;
  file: string;
  size: { width: number; height: number };
  scale: number;
  /** Grid coordinate that lines up with the centre of the image. */
  gridCenter: { x: number; y: number };
  background: string;
}

export interface ConstructionKit {
  site: KitSprite;
  scaffold: KitSprite;
}

const CONSTRUCTION_URL = '/assets/construction/';
let constructionKit: Record<string, ConstructionKit> | null = null;

export function constructionSprites(tiles: number): ConstructionKit | null {
  return constructionKit?.[String(tiles)] ?? null;
}

export function constructionTexture(tiles: number, layer: 'site' | 'scaffold') {
  return `construction-${layer}-${tiles}`;
}

/** Bare timber and earth, so one overlay set serves every civilization. */
async function loadConstructionKit(scene: Phaser.Scene) {
  if (!constructionKit) {
    try {
      const response = await fetch(`${CONSTRUCTION_URL}kit.json`);
      if (!response.ok) return;
      constructionKit = await response.json();
    } catch { return; }
  }
  for (const [tiles, kit] of Object.entries(constructionKit ?? {})) {
    for (const layer of ['site', 'scaffold'] as const) {
      const key = constructionTexture(Number(tiles), layer);
      if (!scene.textures.exists(key)) scene.load.image(key, `${CONSTRUCTION_URL}${kit[layer].file}`);
    }
  }
}

export type EraId = 'dark' | 'feudal' | 'castle' | 'empire';

export const ERA_ORDER: EraId[] = ['dark', 'feudal', 'castle', 'empire'];

interface KitManifest {
  eras: Record<EraId, { buildings: Record<string, KitSprite>; environment: KitEnvironment | null }>;
  decorations: Record<string, KitSprite>;
}

export interface CivArtKit {
  readonly baseUrl: string;
  readonly manifest: KitManifest;
  /** The era whose art is currently drawn. Set through `ensureEra`. */
  era: EraId;
  readonly buildings: Record<string, KitSprite>;
  readonly decorations: Record<string, KitSprite>;
  readonly environment: KitEnvironment | null;
  buildingTexture(code: string): string;
  decorationTexture(name: string): string;
  readonly environmentTexture: string;
}

const KIT_URLS: Partial<Record<string, string>> = {
  ROME: '/assets/civilizations/rome/rendered/',
  EGYPT: '/assets/civilizations/egypt/rendered/',
  PERSIA: '/assets/civilizations/persia/rendered/',
  ZHONGGUO: '/assets/civilizations/zhongguo/rendered/',
};

const loadedKits = new Map<string, CivArtKit>();

export function getCivArtKit(civilizationCode?: string | null): CivArtKit | null {
  return loadedKits.get(civilizationCode ?? '') ?? null;
}

/** Art starts at Dark: a Savage Age city is drawn with the Dark Age kit. */
export function eraForAge(age: string | undefined): EraId {
  return buildingEra(age);
}

function loadQueued(scene: Phaser.Scene): Promise<void> {
  if (scene.load.list.size === 0) return Promise.resolve();
  return new Promise((resolve) => {
    scene.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
    scene.load.start();
  });
}

/** Metadata may survive a game instance; GPU textures belong to its texture manager. */
async function loadSharedKitTextures(scene: Phaser.Scene, kit: CivArtKit) {
  for (const [name, sprite] of Object.entries(kit.decorations)) {
    const key = kit.decorationTexture(name);
    if (!scene.textures.exists(key)) scene.load.image(key, `${kit.baseUrl}${sprite.file}`);
  }
  await loadConstructionKit(scene);
  await loadQueued(scene);
}

/**
 * Loaded after the player profile is known so nobody downloads a civilization
 * they are not playing. Failure is non-fatal: the map falls back to older art.
 */
export async function loadCivArtKit(scene: Phaser.Scene, civilizationCode?: string | null): Promise<CivArtKit | null> {
  const code = civilizationCode ?? '';
  const baseUrl = KIT_URLS[code];
  if (!baseUrl) return null;
  const cached = loadedKits.get(code);
  if (cached) { await loadSharedKitTextures(scene, cached); return cached; }

  let manifest: KitManifest;
  try {
    const response = await fetch(`${baseUrl}kit.json`);
    if (!response.ok) return null;
    manifest = await response.json();
  } catch {
    return null;
  }

  const prefix = `kit-${code.toLowerCase()}`;
  const kit: CivArtKit = {
    baseUrl,
    manifest,
    era: 'dark',
    get buildings() {
      return manifest.eras[this.era].buildings;
    },
    decorations: manifest.decorations,
    get environment() {
      return manifest.eras[this.era].environment;
    },
    buildingTexture(buildingCode) {
      return `${prefix}-${this.era}-building-${buildingCode}`;
    },
    decorationTexture: (name) => `${prefix}-deco-${name}`,
    get environmentTexture() {
      return `${prefix}-${this.era}-environment`;
    },
  };

  await loadSharedKitTextures(scene, kit);

  loadedKits.set(code, kit);
  return kit;
}

/** Downloads an era's sprites only when a city reaches it, then makes it current. */
export async function ensureEra(scene: Phaser.Scene, kit: CivArtKit, era: EraId): Promise<void> {
  kit.era = era;
  for (const [buildingCode, sprite] of Object.entries(kit.buildings)) {
    const key = kit.buildingTexture(buildingCode);
    if (!scene.textures.exists(key)) scene.load.image(key, `${kit.baseUrl}${sprite.file}`);
  }
  if (kit.environment && !scene.textures.exists(kit.environmentTexture)) {
    scene.load.image(kit.environmentTexture, `${kit.baseUrl}${kit.environment.file}`);
  }
  await loadQueued(scene);
}
