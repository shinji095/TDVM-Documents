import { distance } from './math';
import type { BattleRules, BattleState, Squad } from './types';

type Point = { x: number; y: number };
type AreaKind = 'rock' | 'water' | 'slope';
type Area = { kind: AreaKind; left: number; top: number; right: number; bottom: number };

/** Field coordinates as thousandths of the map, shared by the renderer and the engine. */
const MAPS = {
  // Match the interiors of the painted rock faces and inlet. Their irregular edges stay walkable.
  coast: [
    ['rock', 0, 0, 97, 127],
    ['rock', 300, 76, 568, 176],
    ['rock', 0, 393, 161, 508],
    ['rock', 677, 546, 830, 620],
    ['rock', 0, 871, 164, 1000],
    ['rock', 826, 776, 942, 860],
    ['water', 966, 701, 1000, 1000],
    ['water', 901, 844, 1000, 1000],
    ['water', 815, 924, 1000, 1000],
  ],
  'terraced-siege': [
    ['rock', 144, 0, 415, 151],
    ['rock', 676, 0, 870, 101],
    ['rock', 296, 260, 590, 291],
    ['rock', 227, 907, 606, 1000],
    ['rock', 812, 851, 1000, 1000],
  ],
  camp: [
    ['rock', 355, 0, 585, 363],
    ['rock', 410, 715, 685, 1000],
    ['slope', 590, 140, 735, 473],
  ],
  hunt: [
    ['water', 420, 0, 550, 437],
    ['water', 415, 574, 555, 1000],
    ['rock', 644, 206, 730, 336],
  ],
  boss: [
    ['rock', 245, 0, 572, 305],
    ['rock', 292, 305, 510, 455],
    ['rock', 425, 720, 665, 1000],
    ['rock', 687, 170, 747, 348],
    ['slope', 525, 423, 813, 643],
  ],
} as const;

export type EncounterTerrain = keyof typeof MAPS;

const layouts = new WeakMap<BattleRules, Area[]>();

export function terrainAreas(rules: BattleRules): readonly Area[] {
  if (!rules.terrain) return [];
  let areas = layouts.get(rules);
  if (!areas) {
    areas = MAPS[rules.terrain].map(([kind, left, top, right, bottom]) => ({
      kind,
      left: Math.round(left * rules.width / 1000),
      top: Math.round(top * rules.height / 1000),
      right: Math.round(right * rules.width / 1000),
      bottom: Math.round(bottom * rules.height / 1000),
    }));
    layouts.set(rules, areas);
  }
  return areas;
}

function inside(area: Area, x: number, y: number) {
  return x >= area.left && x <= area.right && y >= area.top && y <= area.bottom;
}

export function terrainBlocked(rules: BattleRules, x: number, y: number) {
  return terrainAreas(rules).some((area) => area.kind !== 'slope' && inside(area, x, y));
}

export function terrainSpeed(rules: BattleRules, squad: Squad, speed: number) {
  return speed > 0 && terrainAreas(rules).some((area) => area.kind === 'slope' && inside(area, squad.x, squad.y))
    ? Math.max(1, Math.floor(speed * 0.65)) : speed;
}

function intersects(from: Point, to: Point, area: Area) {
  let enter = 0, leave = 1;
  for (const [origin, delta, min, max] of [
    [from.x, to.x - from.x, area.left, area.right],
    [from.y, to.y - from.y, area.top, area.bottom],
  ]) {
    if (delta === 0) {
      if (origin < min || origin > max) return false;
      continue;
    }
    const a = (min - origin) / delta, b = (max - origin) / delta;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
    if (enter > leave) return false;
  }
  return true;
}

export function terrainCrossing(rules: BattleRules, from: Point, to: Point) {
  return terrainAreas(rules).some((area) => area.kind !== 'slope' && intersects(from, to, area));
}

/** Find a short detour through the visible corners of the blocking terrain. */
export function terrainRoute(state: BattleState, from: Point, target: Point): Point {
  const { rules } = state;
  const blockers = terrainAreas(rules).filter((area) => area.kind !== 'slope');
  const clear = (a: Point, b: Point) => blockers.every((area) => !intersects(a, b, area));
  if (clear(from, target)) return target;
  if (terrainBlocked(rules, target.x, target.y)) return from;
  const margin = Math.max(1, Math.min(18, Math.floor(Math.min(rules.width, rules.height) / 60)));
  const corners = blockers.flatMap((area) => [
    { x: area.left - margin, y: area.top - margin },
    { x: area.left - margin, y: area.bottom + margin },
    { x: area.right + margin, y: area.top - margin },
    { x: area.right + margin, y: area.bottom + margin },
  ]).filter(({ x, y }) => x >= 0 && x <= rules.width && y >= 0 && y <= rules.height && !terrainBlocked(rules, x, y));
  const nodes = [from, target, ...corners];
  const cost = nodes.map(() => Infinity);
  const first = nodes.map(() => from);
  const visited = new Set<number>();
  cost[0] = 0;
  for (;;) {
    let current = -1;
    for (let i = 0; i < nodes.length; i++) {
      if (!visited.has(i) && Number.isFinite(cost[i]) && (current < 0 || cost[i] < cost[current])) current = i;
    }
    if (current < 0) return from;
    if (current === 1) return first[current];
    visited.add(current);
    for (let i = 1; i < nodes.length; i++) {
      if (visited.has(i) || !clear(nodes[current], nodes[i])) continue;
      const next = cost[current] + distance(nodes[current].x, nodes[current].y, nodes[i].x, nodes[i].y);
      if (next >= cost[i]) continue;
      cost[i] = next;
      first[i] = current === 0 ? nodes[i] : first[current];
    }
  }
}
