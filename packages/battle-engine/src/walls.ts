import { clamp } from './math';
import { czBuildingFootprint, isCzSiegeTerrain } from './cz-siege';
import { terrainBlocked, terrainCrossing, terrainRoute } from './terrain';
import type { BattleRules, BattleState, Squad } from './types';

/**
 * Walls on the field. A wall runs along one `x` and is cut into stretches, each a squad of its own
 * (a WALL, or the GATE) reaching `span` up and down from its `y`. A standing stretch is a solid
 * block `wallThickness` either side of its line: nobody walks into it, from either side. A fallen
 * one is an opening anyone may pass. Shots fly over walls; only feet are stopped.
 */

export function isBarrier(squad: Squad): boolean {
  return squad.structure === 'WALL' || squad.structure === 'GATE';
}

function thickness(state: BattleState): number {
  return state.rules.wallThickness ?? 30;
}

/** The standing stretch of wall whose block holds this point, if any. */
export function barrierAt(state: BattleState, x: number, y: number): Squad | null {
  const half = thickness(state);
  for (const squad of state.squads) {
    if (!isBarrier(squad) || squad.hpPool <= 0) continue;
    if (Math.abs(x - squad.x) < half && Math.abs(y - squad.y) <= (squad.span ?? 0)) return squad;
  }
  return null;
}

/** Where to aim at a squad from (x, y): its nearest point, which for a wall is along its length. */
export function aimPoint(target: Squad, x: number, y: number, rules?: BattleRules): { x: number; y: number } {
  const base = rules?.siegeFootprints && czBuildingFootprint(rules, target);
  if (base) {
    const dx = x - base.x, dy = y - base.y;
    const radius = Math.hypot(dx / base.rx, dy / base.ry);
    if (radius <= 1) return { x, y };
    const edge = { x: Math.round(base.x + dx / radius), y: Math.round(base.y + dy / radius) };
    if (rules && terrainBlocked(rules, edge.x, edge.y)) {
      // A tower can overhang the terrace wall. Approach its walkable base via the stairs.
      return { x: target.x, y: target.y };
    }
    return edge;
  }
  if (!target.span) return { x: target.x, y: target.y };
  return { x: target.x, y: clamp(y, target.y - target.span, target.y + target.span) };
}

/**
 * Where a step from (x0, y0) toward (x1, y1) actually ends with the walls in the way: the full step
 * if it stays clear, else pressed against the wall's face, else sliding along one axis, else not
 * at all. A step is far shorter than a wall is thick, so none can hop through one.
 */
export function settle(state: BattleState, x0: number, y0: number, x1: number, y1: number): { x: number; y: number } {
  if (state.rules.terrain && terrainCrossing(state.rules, { x: x0, y: y0 }, { x: x1, y: y1 })) return { x: x0, y: y0 };
  const wall = barrierAt(state, x1, y1);
  if (!wall) return { x: x1, y: y1 };
  const half = thickness(state);
  const candidates: Array<{ x: number; y: number }> = [];
  if (x0 <= wall.x - half) candidates.push({ x: wall.x - half, y: y1 });
  else if (x0 >= wall.x + half) candidates.push({ x: wall.x + half, y: y1 });
  candidates.push({ x: x1, y: y0 }, { x: x0, y: y1 });
  for (const candidate of candidates) if (!barrierAt(state, candidate.x, candidate.y)) return candidate;
  return { x: x0, y: y0 };
}

export interface Path {
  /** Where to head now: the goal itself, or an opening on the way to it. */
  x: number;
  y: number;
  /** Set when the way is shut with no opening: the stretch to break, an enemy's wall or gate. */
  wall?: Squad;
}

/**
 * The way from a squad to (tx, ty). Straight, unless a standing stretch of wall lies across it; then
 * through the opening that makes the shortest detour. With no opening at all, an enemy wall is to
 * be broken: the gate if there is one standing, being the weakest point, else the stretch in the
 * way. A squad shut in by its own wall simply walks up to it and waits.
 */
export function route(state: BattleState, squad: Squad, tx: number, ty: number): Path {
  const half = thickness(state);
  const czSiege = isCzSiegeTerrain(state.rules.terrain);
  const barriers = czSiege ? state.squads.filter(isBarrier)
    .sort((a, b) => Math.abs(a.x - squad.x) - Math.abs(b.x - squad.x)) : state.squads;
  for (const wall of barriers) {
    if (!isBarrier(wall) || wall.hpPool <= 0) continue;
    const line = wall.x;
    const from = Math.sign(squad.x - line);
    const to = Math.sign(tx - line);
    if (from === 0 || to === 0 || to === from) continue;
    const crossing = squad.y + Math.trunc(((ty - squad.y) * (line - squad.x)) / (tx - squad.x));
    // Every stretch on this line, standing or fallen; this one blocks only if the crossing is its.
    const stretches = state.squads.filter((other) => isBarrier(other) && other.x === line);
    const blocker = stretches.find((other) => other.hpPool > 0 && Math.abs(crossing - other.y) <= (other.span ?? 0));
    if (!blocker) continue;
    let best: Squad | null = null;
    let bestCost = Infinity;
    for (const opening of stretches) {
      if (opening.hpPool > 0) continue;
      const cost = Math.abs(squad.y - opening.y) + Math.abs(opening.y - ty);
      if (cost < bestCost) {
        best = opening;
        bestCost = cost;
      }
    }
    const approach = (x: number, y: number) => czSiege ? terrainRoute(state, squad, { x, y }) : { x, y };
    if (best) return approach(line, best.y);
    if (blocker.side === squad.side) return approach(line + from * half, crossing);
    const gate = stretches.find((other) => other.structure === 'GATE' && other.hpPool > 0);
    const breach = gate ?? blocker;
    return { ...approach(line + from * half, gate ? gate.y : crossing), wall: breach };
  }
  return state.rules.terrain ? terrainRoute(state, squad, { x: tx, y: ty }) : { x: tx, y: ty };
}
