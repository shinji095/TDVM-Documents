export type CivilizationCode = 'ROME' | 'EGYPT' | 'PERSIA' | 'ZHONGGUO';

export interface CivilizationVisualTheme {
  code: CivilizationCode;
  terrain: [number, number, number];
  terrainAccent: number;
  roof: number;
  wall: number;
  stone: number;
  trim: number;
  shadow: number;
  decoration: { tree: number; leaf: number; rock: number };
}

export const CIVILIZATION_THEMES: Record<CivilizationCode, CivilizationVisualTheme> = {
  ROME: {
    code: 'ROME',
    terrain: [0x63784a, 0x718655, 0x586d43],
    terrainAccent: 0xb2c37a,
    roof: 0xb04d38,
    wall: 0xd0b27b,
    stone: 0xa68c68,
    trim: 0xe0c47c,
    shadow: 0x2d2019,
    decoration: { tree: 0x3e743f, leaf: 0x8db56c, rock: 0xa59c83 },
  },
  EGYPT: {
    code: 'EGYPT',
    terrain: [0xc6a45d, 0xd4b873, 0xb99150],
    terrainAccent: 0xf0d894,
    roof: 0x2f8c9b,
    wall: 0xe3c17d,
    stone: 0xc49652,
    trim: 0xefd36d,
    shadow: 0x62482c,
    decoration: { tree: 0x8c5b2a, leaf: 0x4f9a73, rock: 0x9e835d },
  },
  PERSIA: {
    code: 'PERSIA',
    terrain: [0x667b61, 0x748d6b, 0x5b7157],
    terrainAccent: 0xb4c98a,
    roof: 0x2e7d86,
    wall: 0xc79c61,
    stone: 0x8e755c,
    trim: 0xd9bd69,
    shadow: 0x29241d,
    decoration: { tree: 0x426c4d, leaf: 0x9ebd75, rock: 0x9c9076 },
  },
  ZHONGGUO: {
    code: 'ZHONGGUO',
    terrain: [0x557b55, 0x638d5f, 0x4b704c],
    terrainAccent: 0xa7cc78,
    roof: 0x9d302c,
    wall: 0xc99a5b,
    stone: 0x8b6f50,
    trim: 0xd8bd68,
    shadow: 0x271b18,
    decoration: { tree: 0x315f3c, leaf: 0x8dbd70, rock: 0x8d9180 },
  },
};

export function getCivilizationTheme(code?: string | null): CivilizationVisualTheme {
  return CIVILIZATION_THEMES[(code ?? 'ROME') as CivilizationCode] ?? CIVILIZATION_THEMES.ROME;
}

export function themeTexturePrefix(theme: CivilizationVisualTheme) {
  return `civ-${theme.code.toLowerCase()}`;
}
