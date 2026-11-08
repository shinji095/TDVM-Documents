/**
 * Realistic soldier portraits share the original unit IDs with the Blender sprite catalog.
 * Reference names/stats and map-sprite bounds still come from units.json. UI portraits are
 * opaque WebP scenes; non-soldier sprites retain their original bounds-based presentation.
 */
export interface UnitArt {
  id: string;
  line: 'foot' | 'pike' | 'archer' | 'cavalry' | 'special';
  tier: number;
  tierName: string;
  name: string;
  file: string;
  size: { width: number; height: number };
  bounds: { left: number; top: number; right: number; bottom: number } | null;
  /** Ministry of War wiki reference values; null where the wiki doesn't list one. */
  stats: { hp: number; attack: number; defense: number; range: string | null; speed: number | null };
}

const manifests = new Map<string, Promise<UnitArt[]>>();

export function unitBaseUrl(civilizationCode: string) {
  return `/assets/civilizations/${civilizationCode.toLowerCase()}/units/`;
}

export function loadUnitArt(civilizationCode: string): Promise<UnitArt[]> {
  const cached = manifests.get(civilizationCode);
  if (cached) return cached;
  const loading = fetch(`${unitBaseUrl(civilizationCode)}units.json`)
    .then((response) => (response.ok ? response.json() : { units: [] }))
    .then((manifest: { units: UnitArt[] }) => manifest.units)
    .catch(() => []);
  manifests.set(civilizationCode, loading);
  return loading;
}

/** Fills `box` with the realistic portrait, or fits an older sprite using its solid bounds. */
export function applyPortrait(box: HTMLElement, civilizationCode: string, unit: UnitArt, boxSize: number) {
  if (isSoldierPortrait(unit.id)) {
    box.style.backgroundImage = `url("${unitBaseUrl(civilizationCode)}portraits/${unit.id}-realistic.webp")`;
    box.style.backgroundRepeat = 'no-repeat';
    box.style.backgroundSize = 'cover';
    box.style.backgroundPosition = 'center';
    box.title = unit.name;
    return;
  }
  const bounds = unit.bounds ?? { left: 0, top: 0, right: unit.size.width, bottom: unit.size.height };
  const figureWidth = bounds.right - bounds.left;
  const figureHeight = bounds.bottom - bounds.top;
  const scale = (boxSize * 0.92) / Math.max(figureWidth, figureHeight);
  const offsetX = (boxSize - figureWidth * scale) / 2 - bounds.left * scale;
  const offsetY = (boxSize - figureHeight * scale) / 2 - bounds.top * scale;
  box.style.backgroundImage = `url("${unitBaseUrl(civilizationCode)}${unit.file}")`;
  box.style.backgroundRepeat = 'no-repeat';
  box.style.backgroundSize = `${unit.size.width * scale}px ${unit.size.height * scale}px`;
  box.style.backgroundPosition = `${offsetX}px ${offsetY}px`;
  box.title = unit.name;
}

/** All four civilizations share these soldier portrait keys. */
export function isSoldierPortrait(art: string): boolean {
  return /^(?:(?:foot|pike|archer|cavalry)-t[1-4]|special-[12])$/.test(art);
}

/** Shared by training, troop assignment, research and character lists. */
export function portraitUrl(art: string, extension: 'png' | 'webp' = 'png'): string | null {
  const civilizationCode = document.body.getAttribute('data-civ');
  if (civilizationCode && (isSoldierPortrait(art) || /^siege-[12]$/.test(art))) return `${unitBaseUrl(civilizationCode)}portraits/${art}-realistic.webp`;
  return civilizationCode ? `${unitBaseUrl(civilizationCode)}portraits/${art}.${extension}` : null;
}

/** This civilization's own name for a soldier: the same tier is a Roman Warrior or a Peltast. */
export async function unitArtName(art: string): Promise<string | null> {
  const civilizationCode = document.body.getAttribute('data-civ');
  if (!civilizationCode) return null;
  return (await loadUnitArt(civilizationCode)).find((unit) => unit.id === art)?.name ?? null;
}
