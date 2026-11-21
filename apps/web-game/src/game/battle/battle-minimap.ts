import type { OrderTrail } from './battle-orders';
import { isActive, isBarrier, isCzSiegeTerrain, terrainAreas, type BattleState, type Side } from '@tdvm/battle-engine';

export function drawBattleMinimap(
  canvas: HTMLCanvasElement,
  state: BattleState,
  side: Side,
  selected: ReadonlySet<number>,
  image: HTMLImageElement | undefined,
  viewport?: { left: number; top: number; width: number; height: number },
  terrainOverlay?: (context: CanvasRenderingContext2D) => void,
  orders: readonly OrderTrail[] = [],
) {
  const c = canvas.getContext('2d');
  if (!c) return;
  const { width, height } = canvas;
  const { rules } = state;
  const sx = width / rules.width, sy = height / rules.height;
  c.fillStyle = '#443c29';
  c.fillRect(0, 0, width, height);
  const painted = Boolean(image?.complete && image.naturalWidth);
  if (painted && image) c.drawImage(image, 0, 0, width, height);
  if (painted) terrainOverlay?.(c);
  c.fillStyle = '#171a1840';
  c.fillRect(0, 0, width, height);
  const areas = painted && (rules.terrain === 'boss-river' || isCzSiegeTerrain(rules.terrain)) ? [] : terrainAreas(rules);
  for (const area of areas) {
    if (area.kind === 'slope') continue;
    c.fillStyle = area.kind === 'water' ? '#62aab66a' : '#322d2899';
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
  for (const squad of state.squads) {
    if (!isActive(squad)) continue;
    const x = squad.x * sx, y = squad.y * sy;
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
      else c.arc(x, y, squad.heroId ? 5 : 3.6, 0, Math.PI * 2);
      c.stroke();
      c.fill();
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
