import type { WorldPoint } from './world-coordinates';

export const ISO_TILE = { width: 128, height: 64 };
export interface IsoView { center: WorldPoint; scale: number; width: number; height: number }

/** Projection affects drawing only; every object and order keeps its integer world coordinate. */
export function isoProject(point: WorldPoint, view: IsoView): WorldPoint {
  const dx = point.x - view.center.x, dy = point.y - view.center.y;
  return { x: view.width / 2 + (dx - dy) * ISO_TILE.width / 2 * view.scale, y: view.height / 2 + (dx + dy) * ISO_TILE.height / 2 * view.scale };
}
export function isoUnproject(point: WorldPoint, view: IsoView): WorldPoint {
  const x = (point.x - view.width / 2) / view.scale, y = (point.y - view.height / 2) / view.scale;
  return { x: view.center.x + x / ISO_TILE.width + y / ISO_TILE.height, y: view.center.y + y / ISO_TILE.height - x / ISO_TILE.width };
}
export function isoViewport(view: IsoView): WorldPoint[] {
  return [{ x: 0, y: 0 }, { x: view.width, y: 0 }, { x: view.width, y: view.height }, { x: 0, y: view.height }].map(p => isoUnproject(p, view));
}
