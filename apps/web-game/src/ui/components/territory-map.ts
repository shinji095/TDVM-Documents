/** Political ownership is a live data layer; never bake it into the terrain artwork. */
export const TERRITORY_COLORS: Record<string, [number, number, number]> = {
  ROME: [190, 60, 48], EGYPT: [46, 139, 196], PERSIA: [220, 164, 48],
  ZHONGGUO: [60, 159, 112], CONTESTED: [112, 92, 119], WILD: [74, 84, 85],
};
export interface TerritoryRegion { code: number; province: string; owner: string }
export interface TerritoryView {
  mode: 'political' | 'terrain'; hovered: number; pinned: number;
  focusedOwner: string | null; provinceBorders: boolean; plotBorders: boolean;
}

export function territoryPixels(ids: Uint8ClampedArray, width: number, height: number,
  regions: Iterable<TerritoryRegion>, view: TerritoryView): Uint8ClampedArray {
  const owners: string[] = []; const provinces: string[] = [];
  for (const region of regions) { owners[region.code] = region.owner; provinces[region.code] = region.province; }
  const output = new Uint8ClampedArray(width * height * 4);
  const directions = [[-1,0],[1,0],[0,-1],[0,1]];
  const at = (x: number, y: number) => x < 0 || y < 0 || x >= width || y >= height ? 0 : ids[(y * width + x) * 4];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const offset = (y * width + x) * 4, code = ids[offset];
    if (!code) continue;
    const owner = owners[code] ?? 'WILD';
    let [r, g, b] = TERRITORY_COLORS[owner] ?? TERRITORY_COLORS.WILD;
    let alpha = view.mode === 'political' ? 222 : 54;
    if (owner === 'CONTESTED' && (x + y) % 20 < 3) { r = 208; g = 189; b = 155; }
    if (owner === 'WILD') alpha = view.mode === 'political' ? 160 : 18;
    const selected = code === view.hovered || code === view.pinned;
    if (selected) { r += (255-r)*.3; g += (246-g)*.3; b += (217-b)*.3; alpha = Math.max(alpha, 190); }
    if (view.focusedOwner && owner !== view.focusedOwner && !selected) { r = 40; g = 49; b = 51; alpha = 205; }
    let boundary = false, outer = false, provincial = false, plot = false;
    for (const [dx, dy] of directions) {
      const near = at(x+dx, y+dy), far = at(x+dx*2, y+dy*2);
      if (!near || owners[near] !== owner) boundary = true;
      if (!far || owners[far] !== owner) outer = true;
      if (near && provinces[near] !== provinces[code]) provincial = true;
      if (near && near !== code) plot = true;
    }
    if (outer) { r = 27; g = 30; b = 26; alpha = 240; }
    if (boundary) { r = 255; g = 226; b = 162; alpha = 255; }
    if (!outer && ((view.provinceBorders && provincial) || (view.plotBorders && plot))) {
      r = 246; g = 230; b = 193; alpha = view.plotBorders ? 100 : 150;
    }
    output[offset] = r; output[offset+1] = g; output[offset+2] = b; output[offset+3] = alpha;
  }
  return output;
}
