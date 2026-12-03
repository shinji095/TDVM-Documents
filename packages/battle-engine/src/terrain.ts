import { distance, stepToward } from './math';
import { isCzSiegeTerrain } from './cz-siege';
import { CZ_HIGHLANDS_STAIRS, CZ_TERRAIN_PLATE, czStairPoint } from './cz-stairs';
import type { BattleRules, BattleState, Squad } from './types';

type Point = { x: number; y: number };
type AreaKind = 'rock' | 'water' | 'slope';
type Area = { kind: AreaKind; left: number; top: number; right: number; bottom: number; outline?: Point[] };

/** Field coordinates as thousandths of the map, shared by the renderer and the engine. */
const MAPS = {
  // Match the interiors of the painted rock faces and inlet. Their irregular edges stay walkable.
  'kamixin-road': [
    ['rock', 0, 0, 276, 178], ['rock', 0, 176, 126, 295],
    ['rock', 800, 70, 1000, 160], ['rock', 924, 155, 1000, 210],
    ['rock', 0, 663, 103, 1000], ['rock', 95, 826, 254, 1000],
    ['rock', 250, 923, 453, 1000], ['rock', 807, 821, 906, 890],
    ['rock', 897, 790, 957, 850],
  ],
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
  // Collision follows the bases of the two terraces. The east stairs stay open;
  // the west stair openings hold the two destructible gates from czSiegeLayout.
  'cz-siege': [
    // Outer terrace, north and south arcs.
    ['rock', 146, 342, 184, 454],
    ['rock', 157, 253, 203, 353],
    ['rock', 183, 190, 242, 270],
    ['rock', 222, 154, 310, 215],
    ['rock', 285, 128, 414, 173],
    ['rock', 398, 125, 610, 151],
    ['rock', 592, 134, 710, 175],
    ['rock', 690, 149, 785, 229],
    ['rock', 766, 211, 821, 330],
    ['rock', 806, 314, 855, 454],
    ['rock', 150, 524, 186, 675],
    ['rock', 164, 662, 219, 764],
    ['rock', 202, 734, 291, 843],
    ['rock', 275, 817, 409, 915],
    ['rock', 390, 896, 610, 952],
    ['rock', 592, 848, 728, 921],
    ['rock', 704, 787, 785, 864],
    ['rock', 768, 661, 827, 800],
    ['rock', 813, 524, 855, 679],
    // Inner terrace, north and south arcs.
    ['rock', 266, 375, 300, 455],
    ['rock', 280, 319, 338, 392],
    ['rock', 322, 278, 410, 329],
    ['rock', 391, 265, 609, 294],
    ['rock', 590, 278, 678, 329],
    ['rock', 662, 319, 720, 392],
    ['rock', 700, 375, 734, 455],
    ['rock', 266, 524, 300, 607],
    ['rock', 280, 590, 338, 665],
    ['rock', 322, 647, 410, 717],
    ['rock', 391, 701, 609, 750],
    ['rock', 590, 647, 678, 717],
    ['rock', 662, 590, 720, 665],
    ['rock', 700, 524, 734, 607],
    ['slope', 158, 456, 202, 523],
    ['slope', 274, 456, 319, 523],
    ['slope', 680, 456, 725, 523],
    ['slope', 798, 456, 842, 523],
  ],
  // Ground-level outer openings are staggered from the raised inner stairs.
  // The clear circulation corridor between both rings is part of the battlefield.
  'cz-highlands': [
    // Outer northern arc, with the north opening at x=555..651.
    ['rock', 105, 354, 125, 480],
    ['rock', 115, 286, 150, 366],
    ['rock', 140, 225, 190, 299],
    ['rock', 177, 181, 251, 239],
    ['rock', 239, 145, 330, 193],
    ['rock', 318, 123, 420, 156],
    ['rock', 408, 119, 555, 144],
    ['rock', 651, 123, 698, 155],
    ['rock', 686, 143, 765, 192],
    ['rock', 752, 179, 819, 239],
    ['rock', 806, 225, 851, 299],
    ['rock', 839, 283, 872, 361],
    // Outer southern arc; west/east openings sit at different latitudes.
    ['rock', 103, 542, 128, 623],
    ['rock', 116, 606, 160, 682],
    ['rock', 148, 663, 215, 730],
    ['rock', 202, 712, 279, 770],
    ['rock', 267, 755, 318, 792],
    ['rock', 418, 766, 494, 811],
    ['rock', 480, 777, 591, 815],
    ['rock', 579, 765, 691, 805],
    ['rock', 679, 734, 765, 785],
    ['rock', 752, 691, 820, 749],
    ['rock', 808, 633, 856, 706],
    ['rock', 844, 560, 878, 650],
    ['rock', 868, 415, 890, 575],
    // Inner ring and supporting rock faces. Four separate staircase gaps.
    ['rock', 224, 313, 249, 389],
    ['rock', 240, 274, 289, 326],
    ['rock', 277, 239, 349, 284],
    ['rock', 337, 221, 420, 249],
    ['rock', 408, 219, 455, 242],
    ['rock', 540, 219, 599, 245],
    ['rock', 587, 227, 664, 263],
    ['rock', 652, 249, 716, 297],
    ['rock', 704, 281, 750, 336],
    ['rock', 738, 324, 766, 389],
    ['rock', 224, 484, 250, 544],
    ['rock', 239, 527, 284, 587],
    ['rock', 272, 567, 340, 623],
    ['rock', 328, 605, 409, 655],
    ['rock', 397, 625, 450, 671],
    ['rock', 549, 625, 609, 671],
    ['rock', 597, 605, 672, 655],
    ['rock', 660, 567, 723, 623],
    ['rock', 711, 527, 750, 587],
    ['rock', 738, 484, 765, 544],
    // Compact keep footprint; its front target and all surrounding court are clear.
    ['rock', 444, 397, 548, 451],
    ['rock', 347, 335, 379, 360],
    ['rock', 609, 335, 641, 360],
    ['rock', 339, 526, 371, 554],
    ['rock', 621, 526, 653, 554],
    ['water', 0, 165, 48, 255],
    ['water', 45, 125, 94, 184],
    ['water', 87, 82, 144, 134],
    ['water', 137, 48, 176, 93],
    ['water', 172, 0, 199, 51],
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
  // River and boulder footprints sampled from npc/boss-river.webp. Leave the two
  // plank decks open at y=264–302 and y=695–734 for cross-river orders.
  'boss-river': [
    ['water', 368, 0, 451, 48],
    ['water', 393, 48, 479, 92],
    ['water', 421, 92, 519, 136],
    ['water', 456, 136, 555, 180],
    ['water', 481, 180, 574, 225],
    ['water', 484, 225, 572, 263],
    ['water', 451, 303, 552, 362],
    ['water', 417, 362, 534, 420],
    ['water', 385, 420, 497, 465],
    ['water', 366, 465, 458, 523],
    ['water', 364, 523, 432, 581],
    ['water', 379, 581, 457, 636],
    ['water', 404, 636, 491, 694],
    ['water', 428, 735, 526, 797],
    ['water', 429, 797, 526, 849],
    ['water', 407, 849, 506, 903],
    ['water', 388, 903, 484, 956],
    ['water', 381, 956, 466, 1000],
    ['rock', 581, 438, 643, 495],
    ['rock', 573, 495, 656, 542],
    ['rock', 167, 691, 204, 736],
    ['rock', 790, 228, 828, 271],
  ],
} as const;

export type EncounterTerrain = keyof typeof MAPS;

const layouts = new WeakMap<BattleRules, Area[]>();

const cross = (a: Point, b: Point, p: Point) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);

function polygonArea(points: Point[], kind: AreaKind = 'rock'): Area {
  const winding = points.reduce((sum, p, i) => {
    const q = points[(i + 1) % points.length];
    return sum + p.x * q.y - p.y * q.x;
  }, 0);
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  return { kind, left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys),
    outline: winding > 0 ? points : points.reverse() };
}

function outward(a: Point, b: Point) {
  const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
  return { x: dy / length, y: -dx / length };
}

function expanded(area: Area, margin: number): Area {
  const ring = area.outline;
  if (!ring) return { ...area, left: area.left - margin, top: area.top - margin, right: area.right + margin, bottom: area.bottom + margin };
  // Intersect adjacent offset edges. This keeps navigation clearance on the
  // actual stone cheek rather than reserving its entire bounding rectangle.
  const normals = ring.map((p, i) => outward(p, ring[(i + 1) % ring.length]));
  return polygonArea(ring.map((p, i) => {
    const a = normals[(i + ring.length - 1) % ring.length], b = normals[i];
    const factor = margin / (1 + a.x * b.x + a.y * b.y);
    return { x: Math.round(p.x + (a.x + b.x) * factor), y: Math.round(p.y + (a.y + b.y) * factor) };
  }));
}

function stairWorld(rules: BattleRules, p: Point): Point {
  return { x: Math.round(p.x * rules.width / CZ_TERRAIN_PLATE.width), y: Math.round(p.y * rules.height / CZ_TERRAIN_PLATE.height) };
}

function addHighlandStairs(areas: Area[], rules: BattleRules) {
  const sx = rules.width / CZ_TERRAIN_PLATE.width, sy = rules.height / CZ_TERRAIN_PLATE.height;
  const add = (points: Point[], kind: AreaKind = 'rock') => areas.push(polygonArea(points.map(p => stairWorld(rules, p)), kind));
  const curb = (a: Point, b: Point) => {
    const normal = outward(a, b);
    const side = (p: Point, offset: number) => ({ x: p.x + offset * normal.x, y: p.y + offset * normal.y });
    add([side(a, 1.4), side(b, 1.4), side(b, -1.4), side(a, -1.4)]);
  };
  for (const stair of CZ_HIGHLANDS_STAIRS) {
    add([czStairPoint(stair, 0, -1), czStairPoint(stair, 1, -1), czStairPoint(stair, 1, 1), czStairPoint(stair, 0, 1)], 'slope');
    for (const side of [-1, 1]) {
      const toe = czStairPoint(stair, 0, side), head = czStairPoint(stair, 1, side);
      curb(toe, head);
      if (!stair.apronX) {
        // Close the narrow seam between the curb and the terminal wall pier.
        const join = stair.side === 'north' ? toe : head;
        const outside = join.x + side * 14;
        areas.push({ kind: 'rock', left: Math.min(join.x, outside) * sx, top: (join.y - 5) * sy,
          right: Math.max(join.x, outside) * sx, bottom: (join.y + 14) * sy });
        continue;
      }
      const apron = { x: head.x + stair.apronX, y: head.y };
      curb(head, apron);
      if (side === 1) add([toe, head, apron, { x: apron.x, y: toe.y }]);
    }
    if (!stair.apronX) continue;
    const far = czStairPoint(stair, 1, -1), near = czStairPoint(stair, 1, 1);
    areas.push({ kind: 'rock', left: (Math.min(far.x, near.x) + stair.apronX) * sx, top: (far.y - 22) * sy,
      right: (Math.max(far.x, near.x) + stair.apronX) * sx, bottom: far.y * sy });
  }
}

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
    if (rules.terrain === 'cz-highlands') addHighlandStairs(areas, rules);
    layouts.set(rules, areas);
  }
  return areas;
}

function inside(area: Area, x: number, y: number) {
  if (x < area.left || x > area.right || y < area.top || y > area.bottom) return false;
  const ring = area.outline;
  return !ring || ring.every((a, i) => cross(a, ring[(i + 1) % ring.length], { x, y }) >= 0);
}

export function terrainBlocked(rules: BattleRules, x: number, y: number) {
  return terrainAreas(rules).some((area) => area.kind !== 'slope' && inside(area, x, y));
}

export function terrainSpeed(rules: BattleRules, squad: Squad, speed: number) {
  if (speed <= 0) return speed;
  const onStairs = terrainAreas(rules).some((area) => area.kind === 'slope' && inside(area, squad.x, squad.y));
  return onStairs ? Math.max(1, Math.floor(speed * 0.65)) : speed;
}

function intersects(from: Point, to: Point, area: Area) {
  // Closed slab intersection. Most short steps miss the rectangle entirely.
  if ((from.x < area.left && to.x < area.left) || (from.x > area.right && to.x > area.right)
    || (from.y < area.top && to.y < area.top) || (from.y > area.bottom && to.y > area.bottom)) return false;
  if (area.outline) {
    let enter = 0, leave = 1;
    const ring = area.outline;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const begin = cross(a, b, from), end = cross(a, b, to);
      if (begin < 0 && end < 0) return false;
      if (begin < 0) enter = Math.max(enter, begin / (begin - end));
      if (end < 0) leave = Math.min(leave, begin / (begin - end));
      if (enter > leave) return false;
    }
    return true;
  }
  const dx = to.x - from.x, dy = to.y - from.y;
  if (dx === 0 || dy === 0) return true;
  const x1 = (area.left - from.x) / dx, x2 = (area.right - from.x) / dx;
  const y1 = (area.top - from.y) / dy, y2 = (area.bottom - from.y) / dy;
  return Math.max(0, Math.min(x1, x2), Math.min(y1, y2)) <= Math.min(1, Math.max(x1, x2), Math.max(y1, y2));
}

export function terrainCrossing(rules: BattleRules, from: Point, to: Point) {
  return terrainAreas(rules).some((area) => area.kind !== 'slope' && intersects(from, to, area));
}

export function marchToward(rules: BattleRules, from: Point, waypoint: Point, speed: number): Point {
  const next = stepToward(from.x, from.y, waypoint.x, waypoint.y, speed);
  if (rules.terrain !== 'cz-highlands' || speed <= 0 || !terrainCrossing(rules, from, next)) return next;
  // Integer rounding can drop the short component of a step along a slanted curb.
  // Take a single clear pace toward the waypoint before resuming the climb.
  const dx = Math.sign(waypoint.x - from.x), dy = Math.sign(waypoint.y - from.y);
  const sideways = { x: from.x + dx, y: from.y };
  const vertical = { x: from.x, y: from.y + dy };
  if (dx && !terrainCrossing(rules, from, sideways)) return sideways;
  if (dy && !terrainCrossing(rules, from, vertical)) return vertical;
  return { x: from.x, y: from.y };
}

function buildNavigation(rules: BattleRules) {
  const blockers = terrainAreas(rules).filter((area) => area.kind !== 'slope');
  // Allow for integer-rounded steps near banks and along diagonal stair curbs. An order to a
  // walkable point by the water can still approach the shoreline itself.
  const padded = (rules.terrain === 'boss-river' || isCzSiegeTerrain(rules.terrain)) ? blockers.map(area => expanded(area, rules.terrain === 'cz-highlands' ? 4 : 2)) : blockers;
  const clear = (a: Point, b: Point) => padded.every((area, index) =>
    !intersects(a, b, inside(area, a.x, a.y) || inside(area, b.x, b.y) ? blockers[index] : area));
  const margin = Math.max(1, Math.min(18, Math.floor(Math.min(rules.width, rules.height) / 60)));
  const waypoints = blockers.flatMap(area => {
    const rim = expanded(area, margin);
    return rim.outline ?? [
      { x: rim.left, y: rim.top }, { x: rim.left, y: rim.bottom },
      { x: rim.right, y: rim.top }, { x: rim.right, y: rim.bottom },
    ];
  });
  if (rules.terrain === 'cz-highlands') {
    for (const stair of CZ_HIGHLANDS_STAIRS) {
      const exit = stair.apronX ? { x: stair.landing.x + 2 * stair.apronX, y: stair.landing.y } : czStairPoint(stair, 1.15);
      for (const p of [czStairPoint(stair, -.15), stair.foot, stair.landing, exit]) waypoints.push(stairWorld(rules, p));
    }
  }
  const corners = waypoints.filter(({ x, y }) => x >= 0 && x <= rules.width && y >= 0 && y <= rules.height && !terrainBlocked(rules, x, y));
  const edges = corners.map(a => corners.flatMap((b, index) =>
    clear(a, b) ? [{ index, cost: distance(a.x, a.y, b.x, b.y) }] : []));
  return { clear, corners, edges, goals: new Map<string, number[]>() };
}

const navigation = new WeakMap<BattleRules, ReturnType<typeof buildNavigation>>();

/** Waypoints beyond the origin, including the destination. An empty list means no route. */
export function terrainPath(rules: BattleRules, from: Point, target: Point): readonly Point[] {
  let graph = navigation.get(rules);
  if (!graph) {
    graph = buildNavigation(rules);
    navigation.set(rules, graph);
  }
  const { clear, corners, edges, goals } = graph;
  if (clear(from, target)) return [target];
  if (terrainBlocked(rules, target.x, target.y)) return [];
  // A marching army asks for the same destination on successive ticks.
  const key = target.x + ',' + target.y;
  let lastLeg = goals.get(key);
  if (!lastLeg) {
    lastLeg = corners.map(corner => clear(corner, target) ? distance(corner.x, corner.y, target.x, target.y) : Infinity);
    if (goals.size >= 64) goals.delete(goals.keys().next().value!);
    goals.set(key, lastLeg);
  }

  const n = corners.length;
  const cost = new Float64Array(n);
  const parent = new Int32Array(n).fill(-1);
  const visited = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const p = corners[i];
    cost[i] = clear(from, p) ? distance(from.x, from.y, p.x, p.y) : Infinity;
  }
  let finish = -1, total = Infinity;
  for (;;) {
    let best = -1, bestCost = total;
    for (let i = 0; i < n; i++) {
      if (!visited[i] && cost[i] < bestCost) { best = i; bestCost = cost[i]; }
    }
    if (best < 0) break;
    visited[best] = 1;
    const arrival = bestCost + lastLeg[best];
    if (arrival < total) { finish = best; total = arrival; }
    for (const edge of edges[best]) {
      const via = bestCost + edge.cost;
      if (via >= cost[edge.index]) continue;
      cost[edge.index] = via;
      parent[edge.index] = best;
    }
  }
  if (finish < 0) return [];
  const path = [target];
  for (let i = finish; i >= 0; i = parent[i]) path.push(corners[i]);
  return path.reverse();
}

export function terrainRoute(state: BattleState, from: Point, target: Point): Point {
  return terrainPath(state.rules, from, target)[0] ?? from;
}
