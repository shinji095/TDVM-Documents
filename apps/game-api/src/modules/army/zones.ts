import { readFileSync } from 'fs';
import { join } from 'path';

export const PLOTS: { provinces: Record<string, { owner: string; plots: [number, number][] }> } = JSON.parse(
  readFileSync(join(__dirname, 'world-plots.json'), 'utf8'),
);

const LAND: { width: number; height: number; rows: string[] } = JSON.parse(readFileSync(join(__dirname, 'world-land.json'), 'utf8'));

export function isLand(x: number, y: number): boolean {
  return y >= 0 && y < LAND.height && x >= 0 && x < LAND.width && LAND.rows[y][x] === '1';
}

/** The plot nearest a province's middle: where armies meet and where the map marks it. */
export function zoneCenter(code: string): { x: number; y: number } {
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
  const cached = touching.get(code);
  if (cached) return cached;
  const near = new Set<string>();
  for (const [x, y] of PLOTS.provinces[code].plots) {
    for (let dx = -reach; dx <= reach; dx++) for (let dy = -reach; dy <= reach; dy++) near.add(`${x + dx}:${y + dy}`);
  }
  const found = Object.keys(PLOTS.provinces).filter((other) => other !== code && PLOTS.provinces[other].plots.some(([x, y]) => near.has(`${x}:${y}`)));
  touching.set(code, found);
  return found;
}
