import { terrainCrossing, terrainPath, type BattleRules } from '@tdvm/battle-engine';

type Point = { x: number; y: number };
type Sample = Point & { distance: number };
type Station = { point: Point; angle: number };

/** A short trail of the squad leader's footsteps, sampled in world units. */
export class MarchTrail {
  private samples: Sample[] = [];
  private head?: Sample;
  private initialAngle: number;
  private travelAngle: number;
  angle: number;

  constructor(facing: number) {
    this.angle = this.initialAngle = this.travelAngle = facing === 1 ? 0 : Math.PI;
  }

  update(center: Point, look: Point | undefined, ms: number) {
    const before = this.head;
    const travel = before ? Math.hypot(center.x - before.x, center.y - before.y) : 0;
    // A fresh snapshot can place an army on another part of the field.
    if (!before || travel > 180) {
      this.head = { ...center, distance: 0 };
      this.samples = [this.head];
      this.initialAngle = this.angle;
      return { travel: 0, reset: true };
    }
    if (travel > .001) {
      const tangent = Math.atan2(center.y - before.y, center.x - before.x);
      const last = this.samples[this.samples.length - 1];
      if (before.distance > last.distance &&
        (before.distance - last.distance >= 8 || Math.cos(tangent - this.travelAngle) < .98)) {
        this.samples.push(before);
      }
      this.travelAngle = tangent;
      this.head = { ...center, distance: before.distance + travel };
      while (this.samples.length > 1 && this.samples[1].distance < this.head.distance - 160) this.samples.shift();
    }
    const direction = look ? Math.atan2(look.y, look.x) : this.travelAngle;
    const turn = Math.atan2(Math.sin(direction - this.angle), Math.cos(direction - this.angle));
    this.angle += Math.sign(turn) * Math.min(Math.abs(turn), ms * .006);
    return { travel, reset: false };
  }

  station(depth: number, marching: boolean): Station {
    const head = this.head!;
    if (!marching || depth <= 0) return {
      point: { x: head.x - Math.cos(this.angle) * depth, y: head.y - Math.sin(this.angle) * depth }, angle: this.angle,
    };
    const distance = head.distance - depth;
    let front = head;
    for (let i = this.samples.length - 1; i >= 0; i--) {
      const back = this.samples[i];
      if (back.distance < front.distance && distance >= back.distance) {
        const t = (distance - back.distance) / (front.distance - back.distance);
        return { point: { x: back.x + (front.x - back.x) * t, y: back.y + (front.y - back.y) * t },
          angle: Math.atan2(front.y - back.y, front.x - back.x) };
      }
      front = back;
    }
    const extra = front.distance - distance;
    return { point: { x: front.x - Math.cos(this.initialAngle) * extra, y: front.y - Math.sin(this.initialAngle) * extra }, angle: this.initialAngle };
  }
}

function canPass(rules: BattleRules | undefined, from: Point, to: Point) {
  return !rules || (to.x >= 0 && to.x <= rules.width && to.y >= 0 && to.y <= rules.height && !terrainCrossing(rules, from, to));
}

/** Shorten only the part of a rank that would extend through stone or water. */
function reachable(rules: BattleRules | undefined, from: Point, to: Point) {
  if (canPass(rules, from, to)) return to;
  let low = 0, high = 1;
  for (let i = 0; i < 5; i++) {
    const t = (low + high) / 2;
    const p = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
    if (canPass(rules, from, p)) low = t;
    else high = t;
  }
  return { x: from.x + (to.x - from.x) * low, y: from.y + (to.y - from.y) * low };
}

export function rankPosition(trail: MarchTrail, center: Point, along: number, across: number, marching: boolean,
  previous: (Point & { detour?: Point }) | undefined, maxStep: number, rules?: BattleRules): Point & { detour?: Point } {
  if (along === 0 && across === 0) return center;
  const { point, angle } = trail.station(-along, marching);
  // Historical points may be around a bend, but an extrapolated or rotating
  // slot needs to stay on the leader's side of an obstacle.
  const spine = marching && along < 0 && previous && canPass(rules, previous, point)
    ? point : reachable(rules, center, point);
  const desired = reachable(rules, spine, {
    x: spine.x - Math.sin(angle) * across, y: spine.y + Math.cos(angle) * across,
  });
  if (!previous) return desired;
  let next = desired;
  let detour: Point | undefined;
  if (!canPass(rules, previous, desired)) {
    if (canPass(rules, previous, spine)) next = spine;
    else if (rules) {
      const cached = previous.detour;
      detour = cached && Math.hypot(previous.x - cached.x, previous.y - cached.y) > 2 && canPass(rules, previous, cached)
        ? cached : terrainPath(rules, previous, desired)[0];
      next = detour ?? previous;
    }
  }
  const dx = next.x - previous.x, dy = next.y - previous.y;
  const distance = Math.hypot(dx, dy);
  const t = distance ? Math.min(1, maxStep / distance) : 0;
  return { x: previous.x + dx * t, y: previous.y + dy * t, detour };
}
