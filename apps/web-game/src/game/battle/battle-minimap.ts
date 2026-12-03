import type { OrderTrail } from './battle-orders';
import { isActive, isBarrier, CZ_HIGHLANDS_STAIRS, CZ_TERRAIN_PLATE, czStairPoint, terrainAreas, type BattleState, type Side } from '@tdvm/battle-engine';

export function drawBattleMinimap(
  canvas: HTMLCanvasElement,
  state: BattleState,
  side: Side,
  selected: ReadonlySet<number>,
  image: HTMLImageElement | undefined,
  viewport?: { left: number; top: number; width: number; height: number },
  terrainOverlay?: (context: CanvasRenderingContext2D) => void,
  orders: readonly OrderTrail[] = [],
  alert?: { x: number; y: number; tick: number },
) {
  const c = canvas.getContext('2d');
  if (!c) return;
  const { width, height } = canvas;
  const { rules } = state;
  const sx = width / rules.width, sy = height / rules.height;
  c.fillStyle = '#443c29';
  c.fillRect(0, 0, width, height);
  // Keep broad land colours and lose the high-frequency texture beneath unit markers.
  if (image?.complete && image.naturalWidth) {
    c.save();
    c.filter = 'saturate(.48) contrast(.66) brightness(.9)';
    c.drawImage(image, 0, 0, width, height);
    terrainOverlay?.(c);
    c.restore();
  }
  const areas = terrainAreas(rules);
  for (const area of areas) {
    if (area.kind === 'slope') continue;
    c.fillStyle = area.kind === 'water' ? '#547f87' : '#383a2d96';
    if (area.outline) {
      c.beginPath();
      for (const [i, p] of area.outline.entries()) {
        if (i === 0) c.moveTo(p.x * sx, p.y * sy); else c.lineTo(p.x * sx, p.y * sy);
      }
      c.closePath();
      c.fill();
    } else c.fillRect(area.left * sx, area.top * sy, (area.right - area.left) * sx, (area.bottom - area.top) * sy);
  }
  c.save();
  if (rules.terrain === 'cz-highlands') {
    c.lineWidth = Math.max(2, width / 100);
    c.strokeStyle = '#eed59c';
    for (const stair of CZ_HIGHLANDS_STAIRS) {
      c.beginPath();
      for (const t of [0, 1]) {
        const p = czStairPoint(stair, t);
        const x = p.x * width / CZ_TERRAIN_PLATE.width, y = p.y * height / CZ_TERRAIN_PLATE.height;
        if (t === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.stroke();
    }
  }
  const marked = new Set<number>();
  for (const trail of orders) {
    if (trail.targetId != null && marked.has(trail.targetId)) continue;
    if (trail.targetId != null) marked.add(trail.targetId);
    const from = state.squads[trail.squadId];
    c.strokeStyle = trail.attack ? '#ffaf89' : '#ffe4a6';
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(from.x * sx, from.y * sy);
    for (const p of trail.points) c.lineTo(p.x * sx, p.y * sy);
    c.stroke();
    const end = trail.points[trail.points.length - 1];
    if (end && trail.targetId == null) c.strokeRect(end.x * sx - 2, end.y * sy - 2, 4, 4);
  }
  c.restore();
  if (rules.rally) {
    c.save();
    c.fillStyle = '#ffdf77'; c.strokeStyle = '#31230e'; c.lineWidth = 2;
    const x = rules.rally.x*sx, y = rules.rally.y*sy;
    c.beginPath(); c.moveTo(x, y-6); c.lineTo(x+6, y); c.lineTo(x, y+6); c.lineTo(x-6,y);
    c.closePath(); c.fill(); c.stroke(); c.restore();
  }
  const occupied = new Set<string>();
  for (const squad of state.squads) {
    if (!isActive(squad)) continue;
    const x = squad.x * sx, y = squad.y * sy;
    if (rules.individualMelee && !squad.structure) {
      const key = [squad.side, Math.floor(x / 7), Math.floor(y / 7), selected.has(squad.id)].join('/');
      if (occupied.has(key)) continue;
      occupied.add(key);
    }
    c.fillStyle = squad.side === side ? '#72ee87' : '#ff7666';
    c.strokeStyle = selected.has(squad.id) ? '#fff5d2' : '#181810';
    c.lineWidth = selected.has(squad.id) ? 3 : 2;
    if (marked.has(squad.id)) {
      c.save();
      c.strokeStyle = '#ffbd8a';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(x, y, 7.5, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }
    if (isBarrier(squad)) {
      const span = (squad.span ?? 0) * sy;
      c.fillStyle = squad.structure === 'GATE' ? '#d6a55e' : '#e3d4b6';
      c.fillRect(x - 2, y - span, 4, span * 2);
    } else {
      c.beginPath();
      if (squad.structure) c.rect(x - 4, y - 4, 8, 8);
      else if (squad.heroId) {
        c.moveTo(x, y-6); c.lineTo(x+5, y); c.lineTo(x, y+6); c.lineTo(x-5, y); c.closePath();
      } else c.arc(x, y, rules.individualMelee ? 2.3 : 3.6, 0, Math.PI * 2);
      c.stroke();
      c.fill();
    }
  }
  if (alert) {
    const age = (state.tick - alert.tick) / rules.ticksPerSecond;
    if (age >= 0 && age < 1.5) {
      c.save();
      c.globalAlpha = 1 - age / 1.5;
      c.strokeStyle = '#ffcf7d';
      c.lineWidth = 2;
      c.beginPath(); c.arc(alert.x * sx, alert.y * sy, 5 + age * 10, 0, Math.PI*2); c.stroke();
      c.restore();
    }
  }
  if (viewport) {
    c.strokeStyle = '#fff2cc';
    c.lineWidth = 2;
    const x = viewport.left * sx, y = viewport.top * sy;
    const w = viewport.width * sx, h = viewport.height * sy;
    if (rules.terrain === 'cz-highlands') {
      c.beginPath();
      c.roundRect(x + 1, y + 1, Math.max(1, w - 2), Math.max(1, h - 2), 4);
      c.stroke();
    } else c.strokeRect(x, y, w, h);
  }
}
