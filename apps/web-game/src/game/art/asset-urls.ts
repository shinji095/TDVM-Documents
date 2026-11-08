/** Runtime artwork paths live here, separate from image generation and source atlases. */
export const CIVILIZATION_CODES = ['ROME', 'EGYPT', 'PERSIA', 'ZHONGGUO'] as const;
export type ArtCivilization = typeof CIVILIZATION_CODES[number];
export const iconUrl = (name: string): string => `/assets/icons/${name}.webp`;
export function civilizationIllustration(code: string): string | null {
  return CIVILIZATION_CODES.includes(code.toUpperCase() as ArtCivilization)
    ? `/assets/ui/civilization-${code.toLowerCase()}.webp` : null;
}
