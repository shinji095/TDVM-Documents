import { distance } from './math';
import { profileOf } from './rules';
import { terrainCrossing } from './terrain';
import type { BattleState, Squad } from './types';
import { barrierAt } from './walls';

type Point = { x: number; y: number };

/** Assign destinations once, when the order lands. The click marks the front of an advance. */
export function formationDestinations(state: BattleState, squads: Squad[], goal: Point, advance: boolean) {
  const result = new Map<number, Point>();
  if (!squads.length) return result;
  const { rules } = state;
  if (squads.length === 1) return result.set(squads[0].id, goal);
  const cx = squads.reduce((sum, s) => sum + s.x, 0) / squads.length;
  const cy = squads.reduce((sum, s) => sum + s.y, 0) / squads.length;
  const length = Math.hypot(goal.x - cx, goal.y - cy);
  const dx = length ? (goal.x - cx) / length : squads[0].side === 0 ? 1 : -1;
  const dy = length ? (goal.y - cy) / length : 0;
  const spacing = Math.max(1, rules.spacing);
  const used: Point[] = [];
  const assign = (squad: Squad, x: number, y: number) => {
    const available = (p: Point) => p.x >= 0 && p.x <= rules.width && p.y >= 0 && p.y <= rules.height
      && !barrierAt(state, p.x, p.y) && !terrainCrossing(rules, goal, p)
      && used.every(q => distance(q.x, q.y, p.x, p.y) >= spacing * .8);
    let slot = { x: Math.round(x), y: Math.round(y) };
    if (!available(slot)) {
      // Find the closest free file on the same patch of ground as the click.
      let best = Infinity;
      slot = goal;
      const reach = Math.ceil(Math.sqrt(squads.length)) + 1;
      for (let row = -reach; row <= reach; row++) for (let file = -reach; file <= reach; file++) {
        const p = { x: Math.round(goal.x + (dx * row - dy * file) * spacing),
          y: Math.round(goal.y + (dy * row + dx * file) * spacing) };
        const d = (p.x - x) ** 2 + (p.y - y) ** 2;
        if (d < best && available(p)) { slot = p; best = d; }
      }
    }
    used.push(slot);
    result.set(squad.id, slot);
  };

  if (!advance) {
    const radius = Math.max(1, ...squads.map(s => Math.hypot(s.x - cx, s.y - cy)));
    const scale = Math.min(1, spacing * Math.ceil(Math.sqrt(squads.length)) / radius);
    for (const squad of squads) assign(squad, goal.x + (squad.x - cx) * scale, goal.y + (squad.y - cy) * scale);
    return result;
  }
  const ranged = (s: Squad) => profileOf(rules, s.troopType).range > rules.closeQuartersRange;
  const columns = Math.ceil(Math.sqrt(squads.length));
  let rank = 0;
  for (const band of [squads.filter(s => !ranged(s)), squads.filter(ranged)]) {
    // Preserve left/right order within each line so troops take fewer crossing paths.
    band.sort((a, b) => (a.y - b.y) * dx - (a.x - b.x) * dy || a.id - b.id);
    for (let i = 0; i < band.length; i += columns, rank++) {
      const count = Math.min(columns, band.length - i);
      for (let k = 0; k < count; k++) {
        const lateral = (k - (count - 1) / 2) * spacing;
        assign(band[i + k], goal.x - rank * spacing * dx - lateral * dy, goal.y - rank * spacing * dy + lateral * dx);
      }
    }
  }
  return result;
}
