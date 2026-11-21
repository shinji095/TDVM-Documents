import { aimPoint, isActive, profileOf, route, terrainCrossing, terrainPath, type BattleState, type Squad } from '@tdvm/battle-engine';

export type FieldPoint = { x: number; y: number };
export type OrderTrail = { squadId: number; attack: boolean; points: readonly FieldPoint[]; targetId?: number };

/** The visible approach ends where the squad can engage its target. */
function approach(points: readonly FieldPoint[], squad: Squad, aim: FieldPoint, state: BattleState) {
  const { rules } = state;
  const range = profileOf(rules, squad.troopType).range;
  const clear = (p: FieldPoint) => range > rules.closeQuartersRange || !terrainCrossing(rules, p, aim);
  if (Math.hypot(squad.x - aim.x, squad.y - aim.y) <= range && clear(squad)) return [];
  let from: FieldPoint = squad;
  for (let i = 0; i < points.length; i++) {
    const end = points[i], dx = end.x - from.x, dy = end.y - from.y;
    const ax = from.x - aim.x, ay = from.y - aim.y;
    const len2 = dx * dx + dy * dy;
    if (len2 > 0) {
      const dot = ax * dx + ay * dy, disc = dot * dot - len2 * (ax * ax + ay * ay - range * range);
      if (disc >= 0) {
        const t = Math.max(0, (-dot - Math.sqrt(disc)) / len2);
        if (t <= 1 && (-dot + Math.sqrt(disc)) >= 0) {
          const p = { x: from.x + dx * t, y: from.y + dy * t };
          if (clear(p)) return [...points.slice(0, i), p];
        }
      }
    }
    from = end;
  }
  return points;
}

export function orderTrail(state: BattleState, squad: Squad): OrderTrail | undefined {
  const order = squad.order;
  let goal: FieldPoint;
  let target: Squad | undefined;
  switch (order.type) {
    case 'ATTACK':
      target = state.squads[order.targetId];
      if (!target || !isActive(target)) return;
      goal = aimPoint(target, squad.x, squad.y, state.rules);
      break;
    case 'MOVE': case 'ADVANCE': goal = order; break;
    case 'RETREAT': goal = { x: squad.side === 0 ? 0 : state.rules.width, y: squad.y }; break;
    default: return;
  }
  const points = state.rules.terrain === 'cz-highlands' ? terrainPath(state.rules, squad, goal)
    : [route(state, squad, goal.x, goal.y)];
  return { squadId: squad.id, targetId: target?.id, attack: !!target || order.type === 'ADVANCE',
    points: target ? approach(points, squad, goal, state) : points };
}
