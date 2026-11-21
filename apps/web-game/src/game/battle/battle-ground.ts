import { CZ_TERRAIN_PLATE, czStairAt, type BattleRules } from '@tdvm/battle-engine';
import type { SiegeArt } from './siege-art';
import { smoothStep } from './battle-motion';

export type GroundSample = { shade: number; stone: number; rise: number; uphillX: number; uphillY: number };
const sunlit: GroundSample = { shade: 0, stone: 0, rise: 0, uphillX: 0, uphillY: 0 };
const clamp = (v: number) => Math.max(0, Math.min(1, v));

export function siegeSurface(x: number, y: number, rules: BattleRules): GroundSample {
  const sample = czStairAt(rules, x, y);
  if (!sample) return sunlit;
  const { stair, progress, clearance } = sample;
  const dx = stair.landing.x - stair.foot.x, dy = stair.landing.y - stair.foot.y;
  const along = Math.min(progress, 1 - progress) * Math.hypot(dx, dy);
  const stone = smoothStep(along / 3) * smoothStep(clearance / 2.5);
  const step = progress * stair.treads, phase = step - Math.floor(step);
  // The climb is already projected into the map. Add just the change at each tread nose.
  const rise = (smoothStep((phase - .28) / .44) - phase) * 1.65 * stone * rules.height / CZ_TERRAIN_PLATE.height;
  const worldDx = dx * rules.width / CZ_TERRAIN_PLATE.width, worldDy = dy * rules.height / CZ_TERRAIN_PLATE.height;
  const length = Math.hypot(worldDx, worldDy);
  return { shade: 0, stone, rise, uphillX: worldDx / length, uphillY: worldDy / length };
}

const W = 160, H = 96;

/** Bake low-frequency ambient shade once for each painting. Keep individual cracks and grass blades out of the light field. */
function readLight(image: HTMLImageElement, ready: (light: Float32Array) => void) {
  const build = () => {
    if (!image.naturalWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const c = canvas.getContext('2d', { willReadFrequently: true });
    if (!c) return;
    c.imageSmoothingQuality = 'high';
    c.drawImage(image, 0, 0, W, H);
    const pixels = c.getImageData(0, 0, W, H).data;
    const luma = new Float32Array(W * H), shade = new Float32Array(W * H);
    for (let i = 0; i < luma.length; i++) {
      luma[i] = pixels[i * 4] * .3 + pixels[i * 4 + 1] * .59 + pixels[i * 4 + 2] * .11;
    }
    const read = (x: number, y: number) => luma[Math.max(0, Math.min(H - 1, y)) * W + Math.max(0, Math.min(W - 1, x))];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const local = (4 * read(x, y) + read(x - 1, y) + read(x + 1, y) + read(x, y - 1) + read(x, y + 1)) / 8;
        const surround = (read(x - 5, y) + read(x + 5, y) + read(x, y - 5) + read(x, y + 5)) / 4;
        shade[y * W + x] = clamp((surround - local) / 48 + (120 - local) / 135);
      }
    }
    ready(shade);
  };
  if (image.complete && image.naturalWidth) build();
  else image.addEventListener('load', build, { once: true });
}

export class BattleGround {
  private light?: Float32Array;
  private rubbleLight?: Float32Array;
  readonly grade?: string;

  constructor(private readonly rules: BattleRules, terrain?: { image: HTMLImageElement; shade: string } | null,
    private readonly siege?: Pick<SiegeArt, 'depth' | 'demolished'> | null) {
    this.grade = terrain?.shade;
    if (terrain) readLight(terrain.image, light => { this.light = light; });
    if (siege?.demolished) readLight(siege.demolished, light => { this.rubbleLight = light; });
  }

  sample(x: number, y: number): GroundSample {
    const surface = siegeSurface(x, y, this.rules);
    const u = clamp(x / this.rules.width), v = clamp(y / this.rules.height);
    const field = this.rubbleLight && this.siege?.depth?.hasRubbleAt(u, v) ? this.rubbleLight : this.light;
    if (!field) return surface;
    const px = u * (W - 1), py = v * (H - 1);
    const left = Math.floor(px), top = Math.floor(py), right = Math.min(W - 1, left + 1), bottom = Math.min(H - 1, top + 1);
    const fx = px - left, fy = py - top;
    const upper = field[top * W + left] * (1 - fx) + field[top * W + right] * fx;
    const lower = field[bottom * W + left] * (1 - fx) + field[bottom * W + right] * fx;
    return { ...surface, shade: upper * (1 - fy) + lower * fy };
  }
}
