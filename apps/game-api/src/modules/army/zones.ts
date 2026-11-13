import { readFileSync } from 'fs';
import { join } from 'path';

export const PLOTS: { adjacency?: Record<string, string[]>; provinces: Record<string, { owner: string; plots: [number, number][]; center?: [number, number] }> } = JSON.parse(
  readFileSync(join(__dirname, 'world-plots.json'), 'utf8'),
);

const LAND: { width: number; height: number; rows: string[] } = JSON.parse(readFileSync(join(__dirname, 'world-land.json'), 'utf8'));

export function isLand(x: number, y: number): boolean {
  return y >= 0 && y < LAND.height && x >= 0 && x < LAND.width && LAND.rows[y][x] === '1';
}

/** The plot nearest a province's middle: where armies meet and where the map marks it. */
export function zoneCenter(code: string): { x: number; y: number } {
  const center = PLOTS.provinces[code].center;
  if (center) return { x: center[0], y: center[1] };
  const plots = PLOTS.provinces[code].plots;
  const mx = plots.reduce((sum, [x]) => sum + x, 0) / plots.length;
  const my = plots.reduce((sum, [, y]) => sum + y, 0) / plots.length;
  const [x, y] = plots.reduce((best, plot) => (
    Math.hypot(plot[0] - mx, plot[1] - my) < Math.hypot(best[0] - mx, best[1] - my) ? plot : best
  ));
  return { x, y };
}

const touching = new Map<string, string[]>();

/** Provinces within `reach` tiles of this one, which is what "touching" means on this tile grid. */
export function provincesTouching(code: string, reach: number): string[] {
  // The approved atlas has an exact shared-border graph; placement spacing isn't a border.
  if (PLOTS.adjacency) return PLOTS.adjacency[code] ?? [];
  const key = `${code}:${reach}`;
  const cached = touching.get(key);
  if (cached) return cached;
  const near = new Set<string>();
  for (const [x, y] of PLOTS.provinces[code].plots) {
    for (let dx = -reach; dx <= reach; dx++) for (let dy = -reach; dy <= reach; dy++) near.add(`${x + dx}:${y + dy}`);
  }
  const found = Object.keys(PLOTS.provinces).filter((other) => other !== code && PLOTS.provinces[other].plots.some(([x, y]) => near.has(`${x}:${y}`)));
  touching.set(key, found);
  return found;
}
