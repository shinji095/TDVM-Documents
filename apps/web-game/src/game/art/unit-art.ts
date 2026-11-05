/**
 * Soldier portraits and reference stats written by tools/blender/render_units.py. Sprites
 * carry a lot of transparent canvas for their cast shadow, so portraits crop to the solid
 * figure using the bounds in units.json.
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

/** Fills `box` with the sprite, scaled so the solid figure fits inside it. */
export function applyPortrait(box: HTMLElement, civilizationCode: string, unit: UnitArt, boxSize: number) {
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

/** Close-up from tools/blender/render_portraits.py, drawn over a card's own background. */
export function portraitUrl(art: string): string | null {
  const civilizationCode = document.body.getAttribute('data-civ');
  return civilizationCode ? `${unitBaseUrl(civilizationCode)}portraits/${art}.png` : null;
}

/** This civilization's own name for a soldier: the same tier is a Roman Warrior or a Peltast. */
export async function unitArtName(art: string): Promise<string | null> {
  const civilizationCode = document.body.getAttribute('data-civ');
  if (!civilizationCode) return null;
  return (await loadUnitArt(civilizationCode)).find((unit) => unit.id === art)?.name ?? null;
}
