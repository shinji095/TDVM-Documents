import { ISO_TILE, isoProject, isoUnproject, type IsoView } from '../../game/map/isometric-world';
import type { WorldPoint } from '../../game/map/world-coordinates';
import type { WorldBiome } from '../../game/map/world-biomes';

export type WorldTerrainTile = { land: boolean; owner: string; biome?: WorldBiome };

export function worldHash(x: number, y: number, seed = 0) {
  let n = Math.imul(x + 173, 374761393) ^ Math.imul(y + 317, 668265263) ^ seed;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return (n ^ (n >>> 16)) >>> 0;
}

const mix = (a: number, b: number, weight: number) => a + (b - a) * weight;
const smooth = (n: number) => {
  const t = Math.max(0, Math.min(1, n));
  return t * t * (3 - 2 * t);
};

function sample(x: number, y: number, cell: (x: number, y: number) => number) {
  const left = Math.floor(x), top = Math.floor(y);
  const u = smooth(x - left), v = smooth(y - top);
  return mix(
    mix(cell(left, top), cell(left + 1, top), u),
    mix(cell(left, top + 1), cell(left + 1, top + 1), u),
    v,
  );
}

export function terrainNoise(x: number, y: number, frequency: number, seed: number) {
  return sample(x * frequency, y * frequency, (i, j) => worldHash(i, j, seed) / 0xffffffff);
}
const noise = terrainNoise;

/** The same contours shape the ground light and the distribution of landscape props. */
export function terrainRelief(x: number, y: number) {
  const foothill = noise(x + y * .28, y, .115, 41);
  const along = x * .78 + y * .63;
  const across = y * .78 - x * .63;
  const bend = (noise(x, y, .13, 829) - .5) * 3.6;
  const fold = noise((across + bend) * 1.18, along * .46, .24, 121);
  const crest = smooth((1 - Math.abs(fold * 2 - 1) - .20) / .80);
  return foothill * .55 + crest * (.27 + foothill * .13) + noise(x, y, .52, 313) * .05;
}

function streamPhase(x: number, y: number) {
  return x * .076 + y * .039 + Math.sin(y * .37 + x * .14) * .19
    + Math.sin(y * .64 - x * .14) * .052;
}

function bentStreamPhase(x: number, y: number, bends: readonly (WorldPoint & { shift: number })[]) {
  let flow = streamPhase(x, y);
  for (const site of bends) {
    const distance = (site.x - x) ** 2 + (site.y - y) ** 2;
    if (distance < 16) flow += site.shift * smooth(1 - distance / 16);
  }
  return flow;
}

export function streamDistance(x: number, y: number, bends: ReturnType<typeof settlementStreamBends>) {
  const flow = bentStreamPhase(x, y, bends);
  return Math.abs(flow - Math.round(flow));
}

export function settlementStreamBends(settlements: readonly WorldPoint[]) {
  return settlements.flatMap(site => {
    const flow = streamPhase(site.x, site.y);
    const offset = flow - Math.round(flow);
    return Math.abs(offset) < .18
      ? [{ x: site.x, y: site.y, shift: (Math.sign(offset) || 1) * (.18 - Math.abs(offset)) }]
      : [];
  });
}

export type GroundMaterial = 'meadow' | 'sand' | 'stone';
export type GroundTexture = HTMLCanvasElement;

export function readGroundTexture(image: HTMLImageElement, material: GroundMaterial): GroundTexture {
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(image, 0, 0);
  const texture = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const { data, width, height } = texture;
  if (material === 'meadow') {
    // Preserve the city's variation in grass color. Center the tones for soft-light blending.
    const means = [0, 0, 0];
    for (let pixel = 0; pixel < data.length; pixel += 4) {
      for (let channel = 0; channel < 3; channel++) means[channel] += data[pixel + channel];
    }
    for (let channel = 0; channel < 3; channel++) means[channel] /= width * height;
    for (let pixel = 0; pixel < data.length; pixel += 4) {
      for (let channel = 0; channel < 3; channel++) {
        data[pixel + channel] = 128 + (data[pixel + channel] - means[channel]) * 1.85;
      }
    }
  } else {
    const lightness = new Float32Array(width * height);
    let mean = 0;
    for (let i = 0; i < lightness.length; i++) {
      const pixel = i * 4;
      const light = data[pixel] * .2126 + data[pixel + 1] * .7152 + data[pixel + 2] * .0722;
      lightness[i] = light;
      mean += light;
    }
    mean /= lightness.length;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const neighbors = (lightness[y * width + Math.max(x - 3, 0)]
          + lightness[y * width + Math.min(x + 3, width - 1)]
          + lightness[Math.max(y - 3, 0) * width + x]
          + lightness[Math.min(y + 3, height - 1) * width + x]) / 4;
        const grain = 128 + (lightness[i] - neighbors) * .95 + (lightness[i] - mean) * .8;
        data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = grain;
      }
    }
  }
  ctx.putImageData(texture, 0, 0);

  // Mirror the borders so that the texture has no seams when used as a pattern.
  const tile = document.createElement('canvas');
  tile.width = width * 2;
  tile.height = height * 2;
  const pattern = tile.getContext('2d')!;
  for (let y = 0; y < 2; y++) {
    for (let x = 0; x < 2; x++) {
      pattern.setTransform(x ? -1 : 1, 0, 0, y ? -1 : 1, x * tile.width, y * tile.height);
      pattern.drawImage(canvas, 0, 0);
    }
  }
  return tile;
}

export interface GroundPaintBuffers {
  terrain: HTMLCanvasElement;
  mask: HTMLCanvasElement;
  detail: HTMLCanvasElement;
}

function paintGroundDetail(
  ctx: CanvasRenderingContext2D, buffers: GroundPaintBuffers, view: IsoView,
  textures: ReadonlyMap<GroundMaterial, GroundTexture>, masks: ReadonlyMap<GroundMaterial, ImageData>,
) {
  if (!masks.size) return;
  const { width, height } = view;
  const { detail, mask, terrain } = buffers;
  if (detail.width !== ctx.canvas.width) detail.width = ctx.canvas.width;
  if (detail.height !== ctx.canvas.height) detail.height = ctx.canvas.height;
  if (mask.width !== terrain.width) mask.width = terrain.width;
  if (mask.height !== terrain.height) mask.height = terrain.height;
  const layer = detail.getContext('2d')!;
  const maskContext = mask.getContext('2d')!;
  layer.setTransform(detail.width / width, 0, 0, detail.height / height, 0, 0);
  const origin = isoProject({ x: 0, y: 0 }, view);
  ctx.save();
  ctx.globalCompositeOperation = 'soft-light';
  for (const [material, alpha] of masks) {
    const texture = textures.get(material)!;
    const pattern = layer.createPattern(texture, 'repeat')!;
    if (material === 'meadow') {
      // The city material already has the same viewing angle as the world map.
      const density = view.scale;
      pattern.setTransform(new DOMMatrix([density, 0, 0, density, origin.x, origin.y]));
    } else {
      const horizontal = isoProject({ x: 8, y: -2 }, view);
      const vertical = isoProject({ x: 3, y: 11 }, view);
      pattern.setTransform(new DOMMatrix([
        (horizontal.x - origin.x) / texture.width, (horizontal.y - origin.y) / texture.width,
        (vertical.x - origin.x) / texture.height, (vertical.y - origin.y) / texture.height,
        origin.x, origin.y,
      ]));
    }
    maskContext.putImageData(alpha, 0, 0);
    layer.globalCompositeOperation = 'copy';
    layer.fillStyle = pattern;
    layer.fillRect(0, 0, width, height);
    layer.globalCompositeOperation = 'destination-in';
    layer.drawImage(mask, 0, 0, width, height);
    ctx.drawImage(detail, 0, 0, width, height);
  }
  ctx.restore();
}

type RGB = readonly [number, number, number];
const grass: RGB = [153, 133, 76];
const moss: RGB = [126, 121, 66];
const earth: RGB = [166, 137, 79];
const sand: RGB = [176, 143, 92];
const rock: RGB = [126, 123, 104];
const snow: RGB = [197, 204, 196];
const shore: RGB = [161, 151, 102];
const shallows: RGB = [63, 107, 100];
const water: RGB = [34, 72, 76];
const stream: RGB = [42, 82, 88];
const streamShallows: RGB = [76, 114, 107];
const bank: RGB = [94, 96, 69];
const biomeAridity: Record<WorldBiome, number> = { plains: .16, forest: 0, steppe: .62, desert: 1, highlands: .35, riverland: .02 };

type Soil = 'meadow' | 'dry' | 'snow';
const settlementSoil: Record<Soil, RGB> = { meadow: [144, 124, 83], dry: [161, 130, 88], snow: [152, 140, 119] };
const foundationShade: RGB = [42, 38, 25];
const foundationDecals = new Map<string, HTMLCanvasElement>();

/** Paint the ground in tile coordinates so it fits the same projection as the walls. */
function settlementDecal(soil: Soil, fortified: boolean) {
  const key = `${soil}:${fortified}`;
  const cached = foundationDecals.get(key);
  if (cached) return cached;

  const stamp = document.createElement('canvas');
  stamp.width = 480;
  stamp.height = 288;
  const raster = stamp.getContext('2d')!;
  const image = raster.createImageData(stamp.width, stamp.height);
  const color = settlementSoil[soil];
  for (let row = 0, offset = 0; row < stamp.height; row++) {
    for (let column = 0; column < stamp.width; column++, offset += 4) {
      // The canvas is rendered at half the scale of the unzoomed map projection.
      const screenX = (column + .5 - stamp.width / 2) * 2;
      const screenY = (row + .5 - stamp.height / 2) * 2;
      const u = screenX / ISO_TILE.width + screenY / ISO_TILE.height;
      const v = screenY / ISO_TILE.height - screenX / ISO_TILE.width;
      const a = fortified ? u : v;
      const b = fortified ? v : u;
      const step = fortified ? 1 : .78;
      const edge = Math.max(Math.abs(a), Math.abs(b)) - step;
      if (edge > 2.52) continue;

      const patches = noise(a, b, 3.5, 493);
      const grit = noise(a, b, 27, 1129);
      const roundedEdge = Math.hypot(Math.max(0, Math.abs(a) - step), Math.max(0, Math.abs(b) - step));
      const roughness = (patches - .5) * .36 + (grit - .5) * .09;
      const wornGround = .64 * (1 - smooth((roundedEdge + roughness - .09) / .59));

      // Fortified halls face the positive-v wall. The separate keep art faces positive u.
      const road = b - step;
      const bend = Math.sin(road * 2.35) * .19;
      const roadDistance = Math.abs(a - bend);
      const shoulders = 1 - smooth((roadDistance + (patches - .5) * .13 - .12) / .21);
      const trail = .88 * shoulders * smooth((road + .15) / .18) * (1 - smooth((road - 1.02) / 1.42));
      const earthAlpha = Math.max(wornGround, trail) * (.82 + patches * .18);

      // Existing building light comes from the upper right. The wide shadow falls left,
      // with a narrower dark edge against the foot of the walls.
      const cast = Math.max(Math.abs(u + .27), Math.abs(v - .16)) - step;
      const shadow = .27 * (1 - smooth((cast - .15) / .34));
      const contact = .25 * (1 - smooth((edge - .11) / .17));
      const shade = 1 - (1 - shadow) * (1 - contact);
      const alpha = shade + earthAlpha * (1 - shade);
      if (alpha < .01) continue;

      const ruts = (1 - smooth(Math.abs(roadDistance - .07) / .035)) * trail * 9;
      const texture = (patches - .5) * 24 + (grit - .5) * 30 + smooth((grit - .76) / .22) * 18 - ruts;
      const dirtWeight = earthAlpha * (1 - shade) / alpha;
      for (let channel = 0; channel < 3; channel++) {
        image.data[offset + channel] = mix(foundationShade[channel], color[channel] + texture, dirtWeight);
      }
      image.data[offset + 3] = alpha * 255;
    }
  }
  raster.putImageData(image, 0, 0);
  foundationDecals.set(key, stamp);
  return stamp;
}

export function paintSettlementGround(
  ctx: CanvasRenderingContext2D, point: WorldPoint, scale: number, soil: Soil, fortified: boolean,
) {
  const stamp = settlementDecal(soil, fortified);
  const width = stamp.width * 2 * scale;
  const height = stamp.height * 2 * scale;
  ctx.drawImage(stamp, point.x - width / 2, point.y - height / 2, width, height);
}

/** Sample in world space so the ground stays continuous while panning and zooming. */
export function paintWorldGround(
  ctx: CanvasRenderingContext2D,
  buffers: GroundPaintBuffers,
  view: IsoView,
  tileAt: (x: number, y: number) => WorldTerrainTile,
  worldHeight: number,
  textures: ReadonlyMap<GroundMaterial, GroundTexture>,
  settlements: readonly WorldPoint[],
  bends: ReturnType<typeof settlementStreamBends>,
  moving: boolean,
) {
  const { width, height, scale } = view;
  // The finer settled pass resolves the river banks while camera movement keeps a cheaper preview.
  const stride = Math.max(moving ? 3.4 : scale < .7 ? 1.65 : 1.25, Math.max(width, height) / 1250);
  const columns = Math.ceil(width / stride), rows = Math.ceil(height / stride);
  const scratch = buffers.terrain;
  if (scratch.width !== columns) scratch.width = columns;
  if (scratch.height !== rows) scratch.height = rows;
  const raster = scratch.getContext('2d')!;
  const pixels = raster.createImageData(columns, rows);
  const origin = isoUnproject({ x: width / columns / 2, y: height / rows / 2 }, view);
  const stepX = width / columns / (ISO_TILE.width * scale);
  const stepY = height / rows / (ISO_TILE.height * scale);
  // The relief changes over several tiles. Evaluate it on a world-aligned half-tile lattice
  // and interpolate both height and sun slope into the higher-resolution ground raster.
  const reliefLeft = Math.floor(origin.x * 2) - 2;
  const reliefTop = Math.floor((origin.y - columns * stepX) * 2) - 2;
  const reliefWidth = Math.ceil((columns * stepX + rows * stepY) * 2) + 6;
  const elevation = new Float32Array(reliefWidth * reliefWidth);
  const sunlight = new Float32Array(elevation.length);
  const slope = new Float32Array(elevation.length);
  const clearings = new Float32Array(elevation.length);
  const streams = new Float32Array(elevation.length);
  for (let row = 0; row < reliefWidth; row++) {
    for (let col = 0; col < reliefWidth; col++) {
      const x = (reliefLeft + col) / 2, y = (reliefTop + row) / 2;
      const i = row * reliefWidth + col;
      const dx = terrainRelief(x + .25, y) - terrainRelief(x - .25, y);
      const dy = terrainRelief(x, y + .25) - terrainRelief(x, y - .25);
      elevation[i] = terrainRelief(x, y);
      sunlight[i] = -dx + dy * .67;
      slope[i] = Math.hypot(dx, dy);
      let clearing = 0;
      for (const site of settlements) {
        const distance = (x - site.x) ** 2 + (y - site.y) ** 2;
        if (distance < 9) clearing = Math.max(clearing, 1 - smooth((distance - 1.15) / 7.85));
      }
      clearings[i] = clearing;
      streams[i] = bentStreamPhase(x, y, bends);
    }
  }
  const interpolate = (grid: Float32Array, index: number, x: number, y: number) =>
    mix(mix(grid[index], grid[index + 1], x), mix(grid[index + reliefWidth], grid[index + reliefWidth + 1], x), y);
  const tileLeft = Math.floor(reliefLeft / 2);
  const tileTop = Math.floor(reliefTop / 2);
  const tileWidth = Math.ceil(reliefWidth / 2) + 2;
  const landMask = new Uint8Array(tileWidth * tileWidth);
  const aridity = new Float32Array(landMask.length);
  const upland = new Uint8Array(landMask.length);
  const river = new Uint8Array(landMask.length);
  for (let row = 0; row < tileWidth; row++) {
    for (let col = 0; col < tileWidth; col++) {
      const { land, owner, biome } = tileAt(tileLeft + col, tileTop + row);
      const i = row * tileWidth + col;
      landMask[i] = land ? 1 : 0;
      aridity[i] = biome ? biomeAridity[biome] : Number(owner === 'EGYPT' || owner === 'PERSIA');
      upland[i] = biome === 'highlands' ? 1 : 0;
      river[i] = biome === 'riverland' ? 1 : 0;
    }
  }
  const sampleTile = (grid: Uint8Array | Float32Array, index: number, u: number, v: number) =>
    mix(mix(grid[index], grid[index + 1], u), mix(grid[index + tileWidth], grid[index + tileWidth + 1], u), v);
  const masks = new Map<GroundMaterial, ImageData>();
  const materialMask = (material: GroundMaterial) => {
    if (!textures.has(material)) return;
    let mask = masks.get(material);
    if (!mask) {
      mask = raster.createImageData(columns, rows);
      masks.set(material, mask);
    }
    return mask.data;
  };
  let meadowMask: Uint8ClampedArray | undefined;
  let sandMask: Uint8ClampedArray | undefined;
  let stoneMask: Uint8ClampedArray | undefined;

  for (let row = 0, offset = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++, offset += 4) {
      const x = origin.x + column * stepX + row * stepY;
      const y = origin.y - column * stepX + row * stepY;
      const detail = noise(x, y, 4.8, 7919);
      const coastX = x + (detail - .5) * .18, coastY = y - (detail - .5) * .13;
      const coastCol = Math.floor(coastX), coastRow = Math.floor(coastY);
      const coastIndex = (coastRow - tileTop) * tileWidth + coastCol - tileLeft;
      const coast = sampleTile(landMask, coastIndex, smooth(coastX - coastCol), smooth(coastY - coastRow));
      const land = smooth((coast - .43) / .14);
      const waterTint = smooth((coast - .05) / .48);
      const beach = 1 - smooth((coast - .51) / .28);
      const tileCol = Math.floor(x), tileRow = Math.floor(y);
      const tileIndex = (tileRow - tileTop) * tileWidth + tileCol - tileLeft;
      const tileU = smooth(x - tileCol), tileV = smooth(y - tileRow);
      const dry = land ? sampleTile(aridity, tileIndex, tileU, tileV) : 0;
      const nx = x * 2 - reliefLeft, ny = y * 2 - reliefTop;
      const ix = Math.floor(nx), iy = Math.floor(ny);
      const cell = iy * reliefWidth + ix;
      const relief = interpolate(elevation, cell, nx - ix, ny - iy);
      const ridges = land ? sampleTile(upland, tileIndex, tileU, tileV) : 0;
      const clearing = interpolate(clearings, cell, nx - ix, ny - iy);
      const grade = interpolate(slope, cell, nx - ix, ny - iy);
      const exposed = smooth((relief + detail * .07 - .49) / .38);
      const shaded = smooth((.54 - relief) / .31);
      const rocky = smooth((relief + grade * 1.2 - .50) / .38) * (.09 + ridges * .91) * (1 - clearing);
      const hillshade = interpolate(sunlight, cell, nx - ix, ny - iy) * (142 + ridges * 165);
      const frost = smooth((Math.abs(y / worldHeight - .5) - .41) / .07);
      const texture = (detail - .5) * (3 + dry * 5);
      let flow = 0, bankTone = 0, shallow = 0, ripple = 0;
      const phase = interpolate(streams, cell, nx - ix, ny - iy);
      const distance = land && dry < .56 ? Math.abs(phase - Math.round(phase)) + (detail - .5) * .004 : 1;
      const floodplain = 1 - smooth((distance - .025) / .12);
      const sun = Math.max(-41, Math.min(40, hillshade)) * (1 - clearing * .8) * (1 - floodplain * .72);
      if (distance < .058) {
        const riverland = sampleTile(river, tileIndex, tileU, tileV);
        const valley = smooth((.67 - relief) / .27);
        const reach = (.008 + .018 * riverland + .010 * valley) * (1 - dry);
        if (distance < reach + .012) {
          const presence = (.93 + riverland * .07) * smooth((.65 - dry) / .29);
          const feather = moving ? .006 : .0025;
          flow = presence * (1 - smooth((distance - reach + feather) / (2 * feather)));
          bankTone = presence * .44 * (1 - smooth((distance - reach) / .012));
          shallow = smooth((distance / reach - .51) / .47);
          // Vary reflections along the channel and use the cross-section to stretch the ripples.
          if (flow > .01) ripple = (noise(x - y * .95, phase * 42, 3.8, 6113) - .5) * 18 + (detail - .5) * 8;
        }
      }

      if (land > 0 && textures.size) {
        const stone = smooth((rocky - .22) / .43);
        const sand = smooth((dry - .41) / .47) * (1 - stone);
        const meadow = 1 - stone - sand;
        const opacity = land * (1 - flow) * 255 * (1 - frost * .68);
        if (meadow > .003) {
          meadowMask ??= materialMask('meadow');
          if (meadowMask) meadowMask[offset + 3] = opacity * meadow;
        }
        if (sand > .003) {
          sandMask ??= materialMask('sand');
          if (sandMask) sandMask[offset + 3] = opacity * sand;
        }
        if (stone > .003) {
          stoneMask ??= materialMask('stone');
          if (stoneMask) stoneMask[offset + 3] = opacity * stone;
        }
      }

      for (let channel = 0; channel < 3; channel++) {
        const meadow = mix(mix(grass[channel], moss[channel], shaded), earth[channel], exposed);
        const desert = sand[channel] + (relief - .5) * 44;
        const surface = mix(mix(mix(meadow, desert, dry), rock[channel], rocky * .76), snow[channel], frost);
        const dryLand = mix(surface, shore[channel], beach * .85) + texture + sun;
        const waterColor = mix(stream[channel], streamShallows[channel], shallow) + ripple;
        const landColor = mix(mix(dryLand, bank[channel] + texture * .65, bankTone), waterColor, flow);
        const seaColor = mix(water[channel], shallows[channel], waterTint) + texture * .26;
        pixels.data[offset + channel] = mix(seaColor, landColor, land);
      }
      pixels.data[offset + 3] = 255;
    }
  }
  raster.putImageData(pixels, 0, 0);
  ctx.drawImage(scratch, 0, 0, width, height);
  paintGroundDetail(ctx, buffers, view, textures, masks);
}
