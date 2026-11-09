/** World tiles are the only public coordinate system; image pixels never determine grid size. */
export interface WorldPoint { x: number; y: number }
export interface WorldGrid { width: number; height: number }

export function tileFraction(point: WorldPoint, grid: WorldGrid): [number, number] {
  return [point.x / grid.width, point.y / grid.height];
}

export function fractionTile(x: number, y: number, grid: WorldGrid): WorldPoint | null {
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= 1 || y >= 1) return null;
  return { x: Math.floor(x * grid.width), y: Math.floor(y * grid.height) };
}

export function worldDistance(from: WorldPoint, to: WorldPoint): number {
  return Math.hypot(to.x - from.x, to.y - from.y);
}
