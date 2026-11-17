import { t } from '../../i18n';

export type WorldBiome = 'plains' | 'forest' | 'steppe' | 'desert' | 'highlands' | 'riverland';

// Landscape interpretation of the approved map's stable province codes.
const regions: Partial<Record<Exclude<WorldBiome, 'plains'>, string[]>> = {
  forest: ['R3', 'R4', 'R7', 'E4', 'C2', 'C7', 'A2', 'A3', 'A4', 'A5', 'A6', 'A17', 'A18', 'A19'],
  steppe: ['C1', 'P1', 'P2', 'A7', 'A8', 'A9', 'A10', 'A13', 'D9', 'D12', 'D16'],
  desert: ['A1', 'A11', 'A12', 'B10', 'B13', 'B14', 'B15', 'B17', 'D6', 'D7', 'D8', 'D10', 'D11', 'D13', 'D14', 'D15'],
  highlands: ['E3', 'E6', 'P3', 'P4', 'P5', 'P7', 'C5', 'A14', 'A15', 'A16', 'B2', 'B3', 'B16'],
  riverland: ['R6', 'E1', 'E2', 'P6', 'C3', 'C4', 'C6', 'B7', 'B11', 'B12'],
};

const biomes = new Map(Object.entries(regions).flatMap(([biome, codes]) =>
  codes.map(code => [code, biome as WorldBiome] as const)));

export const biomeOf = (mapId?: string): WorldBiome => biomes.get(mapId ?? '') ?? 'plains';

export function biomeName(biome: WorldBiome) {
  switch (biome) {
    case 'forest': return t('Rừng');
    case 'steppe': return t('Thảo nguyên');
    case 'desert': return t('Sa mạc');
    case 'highlands': return t('Cao nguyên');
    case 'riverland': return t('Đồng bằng ven sông');
    default: return t('Đồng bằng');
  }
}
