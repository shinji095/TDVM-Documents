/**
 * Integer-only helpers. The client and the server must reach the same state bit for bit, so
 * nothing in the simulation may depend on how a platform rounds floating point.
 */

/** FNV-1a, 32 bit. */
export function hashString(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Mulberry32: advances the state and returns it with a 32 bit draw. */
export function nextRandom(state: number): { state: number; value: number } {
  const next = (state + 0x6d2b79f5) >>> 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { state: next, value: (t ^ (t >>> 14)) >>> 0 };
}

/** Exact floor of the square root, corrected in case the platform's sqrt is off by one ulp. */
export function isqrt(n: number): number {
  if (n <= 0) return 0;
  let root = Math.floor(Math.sqrt(n));
  while (root * root > n) root--;
  while ((root + 1) * (root + 1) <= n) root++;
  return root;
}

export function distance(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  return isqrt(dx * dx + dy * dy);
}

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/** Where a walker at (x, y) is after `step` units toward (tx, ty). Arrives exactly, never overshoots. */
export function stepToward(x: number, y: number, tx: number, ty: number, step: number): { x: number; y: number } {
  const d = distance(x, y, tx, ty);
  if (d <= step || d === 0) return { x: tx, y: ty };
  const nx = x + Math.trunc(((tx - x) * step) / d);
  const ny = y + Math.trunc(((ty - y) * step) / d);
  // A short step on a slant rounds to nothing on both axes; a squad one pace out of reach would
  // then never close it. Take at least that one pace along the longer axis.
  if (nx === x && ny === y && step > 0) {
    return Math.abs(tx - x) >= Math.abs(ty - y) ? { x: x + Math.sign(tx - x), y } : { x, y: y + Math.sign(ty - y) };
  }
  return { x: nx, y: ny };
}
