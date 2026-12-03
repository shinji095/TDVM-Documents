export const FRAME_WIDTH = 144;
export const FRAME_HEIGHT = 124;

type Contact = { x: number; radius: number };
export type GroundedFrame = {
  paint: HTMLCanvasElement;
  mask: HTMLCanvasElement;
  x: number;
  y: number;
  pivotX: number;
  pivotY: number;
  contacts: Contact[];
  groundOrigin?: number;
};

const cache = new WeakMap<HTMLImageElement, { grade?: string; frames: GroundedFrame[] }>();
const castCache = new WeakMap<GroundedFrame, Map<number, HTMLCanvasElement>>();
const CAST_WIDTH = 260, CAST_HEIGHT = 48, CAST_X = 86, CAST_Y = 36;

/** Trace solid rows down from the torso. Some cells have a fleck from the next pose below the boots. */
export function soleOf(pixels: Uint8ClampedArray, stride: number, left: number, top: number) {
  const alpha = (x: number, y: number) => pixels[((top + y) * stride + left + x) * 4 + 3];
  let sole = 0;
  let gap = 0;
  for (let y = Math.floor(FRAME_HEIGHT * .46); y < FRAME_HEIGHT; y++) {
    let ink = 0;
    for (let x = 3; x < FRAME_WIDTH - 3; x++) if (alpha(x, y) > 136) ink++;
    if (ink >= 2) {
      sole = y;
      gap = 0;
    } else if (sole && ++gap >= 3) break;
  }
  const contacts: Contact[] = [];
  let start = -1;
  for (let x = 0; x <= FRAME_WIDTH; x++) {
    let planted = false;
    if (x < FRAME_WIDTH) {
      for (let y = Math.max(0, sole - 4); y <= sole; y++) {
        if (alpha(x, y) > 152) { planted = true; break; }
      }
    }
    if (planted && start < 0) start = x;
    if (!planted && start >= 0) {
      if (x - start >= 2) contacts.push({ x: (x - 1 + start) / 2, radius: Math.min(13, (x - start) * .43 + 2) });
      start = -1;
    }
  }
  return { pivotY: sole ? sole + 1 : 116, contacts };
}

function prepare(image: HTMLImageElement, columns: number, rows: number, pivotX: number, grade?: string) {
  const paint = document.createElement('canvas');
  paint.width = FRAME_WIDTH * columns;
  paint.height = FRAME_HEIGHT * rows;
  const color = paint.getContext('2d')!;
  color.imageSmoothingQuality = 'high';
  color.drawImage(image, 0, 0, paint.width, paint.height);
  const pixels = color.getImageData(0, 0, paint.width, paint.height).data;
  const mask = document.createElement('canvas');
  mask.width = paint.width;
  mask.height = paint.height;
  const shadow = mask.getContext('2d')!;
  shadow.drawImage(paint, 0, 0);
  shadow.globalCompositeOperation = 'source-in';
  shadow.fillStyle = '#302d24';
  shadow.fillRect(0, 0, mask.width, mask.height);
  if (grade) {
    // The terrain receives the same scene tint in BattlefieldScreen. Preserve transparent edges.
    color.globalCompositeOperation = 'source-atop';
    color.fillStyle = grade;
    color.fillRect(0, 0, paint.width, paint.height);
  }
  const frames: GroundedFrame[] = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const x = column * FRAME_WIDTH, y = row * FRAME_HEIGHT;
      frames.push({ paint, mask, x, y, pivotX, ...soleOf(pixels, paint.width, x, y) });
    }
  }
  return frames;
}

export function groundedFrame(image: HTMLImageElement, columns: number, rows: number, column: number, row: number,
  pivotX: number, grade?: string) {
  let entry = cache.get(image);
  if (!entry || entry.grade !== grade) {
    entry = { grade, frames: prepare(image, columns, rows, pivotX, grade) };
    cache.set(image, entry);
  }
  return entry.frames[row * columns + column];
}

/** A planted boot stays with the ground while the knee passes over it. The torso and weapon remain rigid. */
export function drawGroundedFrame(c: CanvasRenderingContext2D, frame: GroundedFrame, mask = false, bendX = 0, bendY = 0) {
  const { x, y, pivotX, pivotY } = frame;
  const image = mask ? frame.mask : frame.paint;
  const height = Math.min(FRAME_HEIGHT, pivotY + 1);
  if (Math.abs(bendX) + Math.abs(bendY) < .1) {
    c.drawImage(image, x, y, FRAME_WIDTH, height, -pivotX, -(frame.groundOrigin ?? pivotY), FRAME_WIDTH, height);
    return;
  }
  const leg = Math.min(30, pivotY), knee = pivotY - leg;
  c.drawImage(image, x, y, FRAME_WIDTH, knee, -pivotX, -pivotY, FRAME_WIDTH, knee);
  c.save();
  c.translate(0, -leg);
  c.transform(1, 0, bendX / leg, 1 + bendY / leg, 0, 0);
  const overlap = mask ? 0 : .5;
  c.drawImage(image, x, y + knee - overlap, FRAME_WIDTH, height - knee + overlap,
    -pivotX, -overlap, FRAME_WIDTH, height - knee + overlap);
  c.restore();
}

/** The broadening penumbra is baked in ground space. Even thin spears and shields soften at the end of a long shadow. */
export function drawCastShadow(c: CanvasRenderingContext2D, frame: GroundedFrame, facing: number,
  x: number, y: number, scaleX: number, scaleY: number) {
  let casts = castCache.get(frame);
  if (!casts) {
    casts = new Map();
    castCache.set(frame, casts);
  }
  let stamp = casts.get(facing);
  if (!stamp) {
    stamp = document.createElement('canvas');
    stamp.width = CAST_WIDTH;
    stamp.height = CAST_HEIGHT;
    const shadow = stamp.getContext('2d')!;
    shadow.filter = 'blur(1px)';
    for (const [pitch, alpha] of [[.13, .30], [.24, .30], [.185, .72]]) {
      shadow.globalAlpha = alpha;
      shadow.setTransform(facing, 0, -.78, pitch, CAST_X, CAST_Y);
      drawGroundedFrame(shadow, frame, true);
    }
    casts.set(facing, stamp);
  }
  c.drawImage(stamp, x - CAST_X * scaleX, y - CAST_Y * scaleY, CAST_WIDTH * scaleX, CAST_HEIGHT * scaleY);
}
