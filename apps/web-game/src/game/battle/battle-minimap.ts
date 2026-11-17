import { isActive, isBarrier, terrainAreas, type BattleState, type Side } from '@tdvm/battle-engine';

export function drawBattleMinimap(
  canvas: HTMLCanvasElement,
  state: BattleState,
  side: Side,
  selected: ReadonlySet<number>,
  image: HTMLImageElement | undefined,
  viewport?: { left: number; top: number; width: number; height: number },
) {
  const c = canvas.getContext('2d');
  if (!c) return;
  const { width, height } = canvas;
  const { rules } = state;
  const sx = width / rules.width, sy = height / rules.height;
  c.fillStyle = '#443c29';
  c.fillRect(0, 0, width, height);
  if (image?.complete && image.naturalWidth) c.drawImage(image, 0, 0, width, height);
  c.fillStyle = '#171a1840';
  c.fillRect(0, 0, width, height);
  for (const area of terrainAreas(rules)) {
    if (area.kind === 'slope') continue;
    c.fillStyle = area.kind === 'water' ? '#62aab66a' : '#322d2899';
    c.fillRect(area.left * sx, area.top * sy, (area.right - area.left) * sx, (area.bottom - area.top) * sy);
  }
  for (const squad of state.squads) {
    if (!isActive(squad)) continue;
    const x = squad.x * sx, y = squad.y * sy;
    c.fillStyle = squad.side === side ? '#72ee87' : '#ff7666';
    c.strokeStyle = selected.has(squad.id) ? '#fff5d2' : '#181810';
    c.lineWidth = selected.has(squad.id) ? 3 : 2;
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
    c.strokeRect(viewport.left * sx, viewport.top * sy, viewport.width * sx, viewport.height * sy);
  }
}
