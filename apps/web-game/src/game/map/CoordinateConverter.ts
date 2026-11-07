import type { GridPosition, ScreenPosition } from '../../types/game.types';

/**
 * Converts between grid (game logic) coordinates and screen (render)
 * coordinates for a 2D isometric diamond-tile map, following the formulas
 * defined in docs/ARCHITECTURE.md section 5.3.
 */
export class CoordinateConverter {
  constructor(
    private tileWidth: number,
    private tileHeight: number,
    private originX: number,
    private originY: number,
  ) {}

  gridToScreen(x: number, y: number): ScreenPosition {
    return {
      x: (x - y) * (this.tileWidth / 2) + this.originX,
      y: (x + y) * (this.tileHeight / 2) + this.originY,
    };
  }

  screenToGrid(screenX: number, screenY: number): GridPosition {
    const adjustedX = screenX - this.originX;
    const adjustedY = screenY - this.originY;

    const x = adjustedX / this.tileWidth + adjustedY / this.tileHeight;
    const y = adjustedY / this.tileHeight - adjustedX / this.tileWidth;

    return {
      x: Math.round(x),
      y: Math.round(y),
    };
  }

  get tileSize() {
    return { width: this.tileWidth, height: this.tileHeight };
  }
}
