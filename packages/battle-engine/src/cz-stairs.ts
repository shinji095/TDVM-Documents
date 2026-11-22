import type { BattleRules } from './types';

/** The 1200 × 720 projection in which the terrain landmarks were surveyed. */
export const CZ_TERRAIN_PLATE = { width: 1200, height: 720 } as const;

type Point = { x: number; y: number };
type Stair = {
  side: 'west' | 'east' | 'north' | 'south';
  foot: Point;
  landing: Point;
  footHalf: Point;
  landingHalf: Point;
  treads: number;
  railHeight: number;
  apronX: number;
};

// Half-vectors run along a tread from its centre to its near/right edge. The
// splayed feet are wider than the landings. A short level apron joins each flank to the court.
const flights: Stair[] = [
  { side: 'west', foot: { x: 204, y: 339 }, landing: { x: 264, y: 304 },
    footHalf: { x: 13.2, y: 6.6 }, landingHalf: { x: 8.4, y: 7.2 }, treads: 13, railHeight: 4, apronX: 11 },
  { side: 'east', foot: { x: 983, y: 339 }, landing: { x: 923, y: 304 },
    footHalf: { x: -13.2, y: 6.6 }, landingHalf: { x: -8.4, y: 7.2 }, treads: 13, railHeight: 4, apronX: -11 },
  { side: 'north', foot: { x: 595, y: 164 }, landing: { x: 595, y: 199 },
    footHalf: { x: 44.4, y: 0 }, landingHalf: { x: 48, y: 0 }, treads: 9, railHeight: 5, apronX: 0 },
  { side: 'south', foot: { x: 601, y: 502 }, landing: { x: 600, y: 446 },
    footHalf: { x: 58.8, y: 0 }, landingHalf: { x: 48, y: 0 }, treads: 14, railHeight: 6, apronX: 0 },
];

/** Bilinear position on a flight. Progress runs uphill from 0 to 1, across runs from -1 to +1. */
export function czStairPoint(stair: Stair, progress: number, across = 0): Point {
  const { foot, landing, footHalf, landingHalf } = stair;
  return {
    x: foot.x + (landing.x - foot.x) * progress + (footHalf.x + (landingHalf.x - footHalf.x) * progress) * across,
    y: foot.y + (landing.y - foot.y) * progress + (footHalf.y + (landingHalf.y - footHalf.y) * progress) * across,
  };
}

export const CZ_HIGHLANDS_STAIRS = flights.map(stair => {
  const corners = [czStairPoint(stair, 0, -1), czStairPoint(stair, 0, 1), czStairPoint(stair, 1, -1), czStairPoint(stair, 1, 1)];
  const xs = corners.map(p => p.x), ys = corners.map(p => p.y);
  return { ...stair, left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
});

export function czStairAt(rules: BattleRules, x: number, y: number) {
  if (rules.terrain !== 'cz-highlands') return;
  const u = x * CZ_TERRAIN_PLATE.width / rules.width, v = y * CZ_TERRAIN_PLATE.height / rules.height;
  for (const stair of CZ_HIGHLANDS_STAIRS) {
    if (u < stair.left || u > stair.right || v < stair.top || v > stair.bottom) continue;
    const { foot, landing, footHalf, landingHalf } = stair;
    const dx = landing.x - foot.x, dy = landing.y - foot.y;
    const px = u - foot.x, py = v - foot.y;
    const ex = landingHalf.x - footHalf.x, ey = landingHalf.y - footHalf.y;
    // Intersect the point with the row of an oblique, tapering flight. The root of
    // cross(P - centre(t), halfWidth(t)) gives the same tread all across its width.
    const c = px * footHalf.y - py * footHalf.x;
    const b = px * ey - py * ex - dx * footHalf.y + dy * footHalf.x;
    const a = dy * ex - dx * ey;
    const discriminant = b * b - 4 * a * c;
    if (discriminant < 0) continue;
    const t = -2 * c / (b + Math.sign(b) * Math.sqrt(discriminant));
    if (t < -1e-8 || t > 1 + 1e-8) continue;
    const progress = Math.min(1, Math.max(0, t));
    const hx = footHalf.x + progress * ex, hy = footHalf.y + progress * ey;
    const half = Math.hypot(hx, hy);
    const offset = ((px - progress * dx) * hx + (py - progress * dy) * hy) / half;
    const clearance = half - Math.abs(offset);
    if (clearance > 0) return { stair, progress, clearance };
  }
}
