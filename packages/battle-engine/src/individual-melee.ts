import { terrainCrossing } from './terrain';
import { clamp } from './math';
import type { BattleState, Squad } from './types';

type Point = { x: number; y: number };

/** Advance one soldier into an unoccupied space. Try the other shoulder when a file is blocked. */
export function stepAroundBodies(state: BattleState, soldier: Squad, next: Point): Point {
  const dx = next.x - soldier.x, dy = next.y - soldier.y;
  if (!dx && !dy) return soldier;
  const radius = (unit: Squad) => unit.troopType === 'CAVALRY' ? 17 : 13;
  const neighbours = state.squads.filter(other => other.id !== soldier.id && !other.structure &&
    other.hpPool > 0 && !other.escaped && Math.hypot(other.x-soldier.x, other.y-soldier.y) < 65);
  const hand = soldier.id % 2 ? 1 : -1;
  // Fixed direction cosines in thousandths keep the replay independent of libm.
  const bearings = [[1000, 0], [878, 479], [878, -479], [557, 830], [557, -830], [91, 996], [91, -996]];
  for (const [cos, sin] of bearings) {
    const point = {
      x: clamp(Math.round(soldier.x + (dx*cos - dy*sin*hand)/1000), 0, state.rules.width),
      y: clamp(Math.round(soldier.y + (dy*cos + dx*sin*hand)/1000), 0, state.rules.height),
    };
    if (terrainCrossing(state.rules, soldier, point)) continue;
    if (neighbours.every(other => {
      const gap = Math.hypot(other.x-point.x, other.y-point.y);
      return gap >= Math.min(radius(soldier)+radius(other), Math.hypot(other.x-soldier.x, other.y-soldier.y));
    })) return point;
  }
  return soldier;
}
