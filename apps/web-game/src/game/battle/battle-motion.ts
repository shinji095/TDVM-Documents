export const BATTLE_MOTION = {
  foot:  { stride: 1,    rise: 1.25, sway: 1.1, lean: .022, recoil: 4, lunge: 10, recover: 240, turn: 160 },
  rider: { stride: 1.15, rise: 1.7, sway: 1.4, lean: .016, recoil: 4, lunge: 13, recover: 290, turn: 230 },
  beast: { stride: 1.2,  rise: 1.6, sway: 2.5, lean: .030, recoil: 4, lunge: 12, recover: 255, turn: 155 },
  heavy: { stride: 1.4,  rise: .55, sway: 1.5, lean: .018, recoil: 3, lunge: 8,  recover: 330, turn: 270 },
  siege: { stride: 1.25, rise: .15, sway: .7,  lean: .008, recoil: 2, lunge: 2,  recover: 280, turn: 205 },
} as const;

export type BattleMotion = typeof BATTLE_MOTION[keyof typeof BATTLE_MOTION];

export function smoothStep(progress: number) {
  const t = Math.min(1, Math.max(0, progress));
  return t * t * (3 - 2 * t);
}

/** Advance by ground distance; settle onto the next planted foot on stopping.
 * Limit catch-up so a delayed frame cannot skip most of a gait cycle. */
export function locomotionPhase(phase: number, distance: number, elapsed: number, settling = false) {
  if (elapsed <= 0) return phase;
  const advance = Math.min(Math.max(0, distance), elapsed / 320);
  if (!settling) return (phase + advance) % 1;
  const nextPlant = Math.ceil((phase + .000001) * 2) / 2;
  const remaining = nextPlant - phase;
  // A small dead zone prevents a planted foot immediately starting another step.
  if (Math.abs(phase * 2 - Math.round(phase * 2)) < .002) return phase;
  return (phase + Math.min(remaining, elapsed / 400)) % 1;
}

type StepSupport = { originX: number; originY: number; half: number; facing: number; dx: number; dy: number };

/** Keep the sole on its touchdown point early in a half-stride, then release into the next step. */
export function plantedStep(x: number, y: number, phase: number, facing: number, previous?: StepSupport): StepSupport {
  const half = Math.floor(phase * 2);
  const holding = previous?.half === half && previous.facing === facing;
  const originX = holding ? previous.originX : x;
  const originY = holding ? previous.originY : y;
  const weight = 1 - smoothStep((phase * 2 - half - .43) / .57);
  return { originX, originY, half, facing, dx: (originX - x) * weight, dy: (originY - y) * weight };
}

type PoseTiming = {
  phase: number; gait: number; age: number; contact: number;
  recoil: number; reset: number; end: number; frames: number;
  sparse: boolean; heavy: boolean; reduced: boolean; combat: boolean;
};

/** Shared logical poses: idle 0, walk 1..6, contact 7, combat stages 8..11. */
export function battlePose(pose: PoseTiming) {
  if (pose.age >= 0 && pose.age < pose.end) {
    if (pose.reduced || !pose.combat) return 7;
    if (pose.sparse) return pose.age >= pose.contact * .72
      && pose.age < pose.contact + (pose.end - pose.contact) * .6 ? 7 : 0;
    return pose.age < pose.contact ? 8 : pose.age < pose.recoil ? 9 : pose.age < pose.reset ? 10 : 11;
  }
  if (pose.reduced || pose.gait <= .22) return 0;
  const phase = ((pose.phase % 1) + 1) % 1;
  if (pose.heavy || pose.frames === 2) return [1, 0, 2, 0][Math.floor(phase * 4)];
  return 1 + Math.floor(phase * pose.frames);
}

/** Physical atlas columns. Impact starts at the same instant as the combat event. */
export function actionColumn(timing: PoseTiming, axial: boolean) {
  const { age, contact, recoil, reset, end, phase, gait, reduced } = timing;
  if (age >= 0 && age < end) {
    if (reduced) return axial ? 6 : 12;
    if (age < contact * .30) return axial ? 0 : 9;
    if (age < contact * .72) return axial ? 4 : 10;
    if (age < contact) return axial ? 5 : 11;
    if (age < recoil) return axial ? 6 : 12;
    if (age < (recoil + reset) / 2) return axial ? 6 : 13;
    if (age < reset) return axial ? 7 : 14;
    return axial ? 0 : 15;
  }
  if (reduced || gait <= .22) return 0;
  const cycle = phase - Math.floor(phase);
  return axial ? Math.floor(cycle * 4) : 1 + Math.floor(cycle * 8);
}

/** Load weight onto the rear foot, commit the strike, then settle into guard. */
export function attackMotion(age: number, contact: number, end: number) {
  if (age <= 0 || age >= end) return 0;
  const windup = contact * .52;
  if (age < windup) return -.28 * smoothStep(age / windup);
  if (age < contact) return -.28 + 1.28 * smoothStep((age - windup) / (contact - windup));
  const followThrough = contact + Math.min(45, (end - contact) * .18);
  if (age < followThrough) return 1;
  return 1 - smoothStep((age - followThrough) / (end - followThrough));
}

/** Short recoil on impact, slower return to the fighting stance. */
export function hitMotion(age: number, recover: number) {
  if (age < 0 || age >= recover) return 0;
  const impact = 42;
  return age < impact ? smoothStep(age / impact) : 1 - smoothStep((age - impact) / (recover - impact));
}

/** Rotate toward the requested bearing on the shortest arc. Keep the last bearing at rest. */
export function turningHeading(previous: number, dx: number, dy: number, elapsed: number, turnMs: number, reduced: boolean) {
  if (Math.hypot(dx, dy) < .015) return previous;
  const target = Math.atan2(dy, dx);
  const difference = Math.atan2(Math.sin(target - previous), Math.cos(target - previous));
  if (reduced) return target;
  const change = Math.min(Math.abs(difference), Math.PI * elapsed / turnMs);
  return previous + Math.sign(difference) * change;
}

/** Stable octants for the painted bearings. Keep a four-degree margin at either seam. */
export function fieldBearing(heading: number, previous?: number) {
  const sector = Math.PI/4;
  if (previous !== undefined) {
    const offset = heading - previous*sector;
    if (Math.abs(Math.atan2(Math.sin(offset), Math.cos(offset))) < sector*.59) return previous;
  }
  return ((Math.round(heading/sector) % 8) + 8) % 8;
}

/** Hysteresis keeps a diagonal march from alternating between two sprite views. */
export function axialView(heading: number, previous: boolean) {
  return Math.abs(Math.cos(heading)) < (previous ? .72 : .57);
}
