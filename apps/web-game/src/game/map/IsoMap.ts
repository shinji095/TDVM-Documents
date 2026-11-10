import Phaser from 'phaser';
import { CoordinateConverter } from './CoordinateConverter';
import { BUILDING_FOOTPRINTS, TILE_WIDTH, TILE_HEIGHT, SMOKE_PUFF_TEXTURE, generateCivilizationTextures } from '../textures/generateTextures';
import type { CityMapTile } from '../../types/api.types';
import { eventBus } from '../../app/event-bus';
import { BUILDING_LABELS } from '../../types/game.types';
import { getCivilizationTheme, themeTexturePrefix } from '../themes/civilization-theme';
import { constructionSprites, constructionTexture, getCivArtKit, type CivArtKit, type KitSprite } from '../art/civ-art-kit';

/** A site being built or upgraded: redrawn every frame from its server timestamps. */
interface ConstructionWork {
  startedAt: number;
  completesAt: number;
  label: Phaser.GameObjects.Text;
  barFill: Phaser.GameObjects.Rectangle;
  barWidth: number;
  /** Set for a new building, which rises out of the ground by cropping its sprite. */
  rising?: { sprite: Phaser.GameObjects.Image; data: KitSprite };
  finished: boolean;
}

// Invisible but not zero: Phaser skips input on anything that doesn't render, and an
// alpha of exactly 0 doesn't render, which would make every tile unclickable.
const TILE_IDLE_ALPHA = 0.001;

const DEFENSE_CODES = new Set(['WALL', 'WATCH_TOWER', 'GATE']);

/** How far the pointer may travel between press and release and still count as a click. */
export const CLICK_DISTANCE = 6;

export class IsoMap {
  private scene: Phaser.Scene;
  private width: number;
  private height: number;
  private converter: CoordinateConverter;
  private tileSprites = new Map<string, Phaser.GameObjects.Image>();
  private buildingSprites = new Map<string, Phaser.GameObjects.Container>();
  private decorationSprites: Phaser.GameObjects.GameObject[] = [];
  private groundSurface: Phaser.GameObjects.Graphics | Phaser.GameObjects.Image | null = null;
  private tileData = new Map<string, CityMapTile>();
  private selectedKey: string | null = null;
  private placementActive = false;
  private placementCode = '';
  private placementPaints = false;
  private placementFootprint = { width: 1, height: 1 };
  private ghostSprites: Phaser.GameObjects.Image[] = [];
  private theme = getCivilizationTheme('ROME');
  private artKit: CivArtKit | null = null;
  private works: ConstructionWork[] = [];

  constructor(scene: Phaser.Scene, width: number, height: number, originX: number, originY: number, civilizationCode?: string | null) {
    this.scene = scene;
    this.width = width;
    this.height = height;
    this.converter = new CoordinateConverter(TILE_WIDTH, TILE_HEIGHT, originX, originY);
    this.theme = getCivilizationTheme(civilizationCode);
    this.artKit = getCivArtKit(civilizationCode);
    generateCivilizationTextures(scene, this.theme);
  }

  /** World-space rectangle of the rendered environment, if this civilization has one. */
  get environmentBounds(): Phaser.Geom.Rectangle | null {
    const environment = this.artKit?.environment;
    if (!environment) return null;
    const center = this.converter.gridToScreen(environment.gridCenter.x, environment.gridCenter.y);
    const width = environment.size.width * environment.scale;
    const height = environment.size.height * environment.scale;
    return new Phaser.Geom.Rectangle(center.x - width / 2, center.y - height / 2, width, height);
  }

  /** Screen position of the middle of the grid, used to frame the camera. */
  get mapCenter() {
    return this.converter.gridToScreen((this.width - 1) / 2, (this.height - 1) / 2);
  }

  private key(x: number, y: number) {
    return `${x}:${y}`;
  }

  render(tiles: CityMapTile[]) {
    this.clear();
    this.renderGroundSurface();
    // All of it first: a piece of wall looks at its neighbours to see which way to join.
    for (const tile of tiles) this.tileData.set(this.key(tile.gridX, tile.gridY), tile);
    for (const tile of tiles) {
      const pos = this.converter.gridToScreen(tile.gridX, tile.gridY);

      const prefix = themeTexturePrefix(this.theme);
      const terrainTexture = `${prefix}-terrain-${(tile.gridX * 7 + tile.gridY * 11) % 3}`;
      const sprite = this.scene.add.image(pos.x, pos.y, terrainTexture);
      sprite.setOrigin(0.5, 0.5);
      sprite.setDepth((tile.gridX + tile.gridY) * 10);
      // The ground is rendered as one continuous landmass. These transparent
      // hit targets preserve precise grid interaction without showing a
      // visible checkerboard over the artwork.
      sprite.setAlpha(TILE_IDLE_ALPHA);
      // Diamond hit area: the default rectangle would claim clicks on neighbouring tiles.
      sprite.setInteractive({
        hitArea: new Phaser.Geom.Polygon([TILE_WIDTH / 2, 0, TILE_WIDTH, TILE_HEIGHT / 2, TILE_WIDTH / 2, TILE_HEIGHT, 0, TILE_HEIGHT / 2]),
        hitAreaCallback: Phaser.Geom.Polygon.Contains,
        useHandCursor: true,
      });

      sprite.on('pointerover', (pointer: Phaser.Input.Pointer) => {
        this.handleTileHover(tile.gridX, tile.gridY, true);
        // Laying a wall: drag across the ground and it goes up behind the cursor.
        if (this.placementActive && this.placementPaints && pointer.leftButtonDown()) eventBus.emit('placement:confirm', { x: tile.gridX, y: tile.gridY });
      });
      sprite.on('pointerout', () => this.handleTileHover(tile.gridX, tile.gridY, false));
      sprite.on('pointerdown', (pointer: Phaser.Input.Pointer) => { if (!pointer.rightButtonDown()) this.handleTileClick(tile.gridX, tile.gridY); });

      this.tileSprites.set(this.key(tile.gridX, tile.gridY), sprite);

      if (tile.building && tile.gridX === this.findBuildingOrigin(tile)?.x && tile.gridY === this.findBuildingOrigin(tile)?.y) {
        this.renderBuilding(tile);
      }
    }
    this.renderDecorations();
  }

  private renderGroundSurface() {
    if (this.artKit?.environment) {
      const bounds = this.environmentBounds!;
      this.groundSurface = this.scene.add
        .image(bounds.centerX, bounds.centerY, this.artKit.environmentTexture)
        .setScale(this.artKit.environment.scale)
        .setDepth(-20);
      return;
    }

    const top = this.converter.gridToScreen(0, 0);
    const right = this.converter.gridToScreen(this.width, 0);
    const bottom = this.converter.gridToScreen(this.width, this.height);
    const left = this.converter.gridToScreen(0, this.height);
    const graphics = this.scene.add.graphics();
    graphics.fillStyle(this.theme.terrain[1], 1);
    graphics.beginPath();
    graphics.moveTo(top.x, top.y);
    graphics.lineTo(right.x, right.y);
    graphics.lineTo(bottom.x, bottom.y);
    graphics.lineTo(left.x, left.y);
    graphics.closePath();
    graphics.fillPath();
    graphics.lineStyle(2, this.theme.terrainAccent, 0.22);
    graphics.strokePath();
    // Broad internal paths provide visual structure without showing a grid.
    graphics.lineStyle(10, this.theme.terrain[2], 0.28);
    const pathA = this.converter.gridToScreen(0, this.height * 0.58);
    const pathB = this.converter.gridToScreen(this.width, this.height * 0.58);
    graphics.lineBetween(pathA.x, pathA.y, pathB.x, pathB.y);
    const pathC = this.converter.gridToScreen(this.width * 0.42, 0);
    const pathD = this.converter.gridToScreen(this.width * 0.42, this.height);
    graphics.lineBetween(pathC.x, pathC.y, pathD.x, pathD.y);
    graphics.setDepth(-20);
    this.groundSurface = graphics;
  }

  private renderDecorations() {
    if (this.artKit?.environment?.integratedScenery) return;
    // Keep decoration placement deterministic so the city does not visually
    // shuffle every time a lazy API refresh redraws the map.
    for (const tile of this.tileData.values()) {
      if (tile.building || !tile.isBuildable || tile.outer) continue;
      const seed = (tile.gridX * 17 + tile.gridY * 31) % 19;
      if (seed !== 2 && seed !== 7 && seed !== 13) continue;

      const pos = this.converter.gridToScreen(tile.gridX, tile.gridY);
      if (this.artKit && this.renderKitDecoration(tile, seed, pos)) continue;

      const prefix = themeTexturePrefix(this.theme);
      const texture = seed === 2 ? `${prefix}-tree` : `${prefix}-rock`;
      const sprite = this.scene.add.image(pos.x + (seed % 3) * 5 - 5, pos.y - 5, texture);
      sprite.setOrigin(0.5, 1);
      sprite.setDepth((tile.gridX + tile.gridY) * 10 + 2);
      sprite.setAlpha(0.88);
      this.decorationSprites.push(sprite);
    }
  }

  private renderKitDecoration(tile: CityMapTile, seed: number, pos: { x: number; y: number }): boolean {
    const names = Object.keys(this.artKit!.decorations).sort();
    if (!names.length) return false;
    const name = names[(seed + tile.gridX) % names.length];
    const sprite = this.scene.add.image(pos.x, pos.y, this.artKit!.decorationTexture(name));
    this.applyKitAnchor(sprite, this.artKit!.decorations[name]);
    sprite.setDepth((tile.gridX + tile.gridY) * 10 + 2);
    this.decorationSprites.push(sprite);
    return true;
  }

  /** Pins a kit sprite so its footprint centre lands exactly on the object's position. */
  private applyKitAnchor(sprite: Phaser.GameObjects.Image, data: KitSprite) {
    sprite.setOrigin(data.anchor.x / data.size.width, data.anchor.y / data.size.height);
    sprite.setScale(data.scale);
  }

  /** Buildings occupy multiple tiles but should only render once, anchored at their top-left grid cell. */
  private findBuildingOrigin(tile: CityMapTile): { x: number; y: number } | null {
    if (!tile.building) return null;
    return { x: tile.gridX, y: tile.gridY };
  }

  private renderBuilding(tile: CityMapTile) {
    if (!tile.building) return;
    const { gridX, gridY, building } = tile;
    const footprint = building.footprint ?? BUILDING_FOOTPRINTS[building.buildingCode] ?? { width: 1, height: 1 };

    // Anchor point: center of the footprint area for a nicer visual.
    const centerX = gridX + (footprint.width - 1) / 2;
    const centerY = gridY + (footprint.height - 1) / 2;
    const pos = this.converter.gridToScreen(centerX, centerY);

    if (DEFENSE_CODES.has(building.buildingCode) && this.artKit?.buildings.WALL_POST) {
      this.renderDefense(tile, pos);
      return;
    }

    const kitSprite = this.artKit?.buildings[building.buildingCode];
    if (kitSprite) {
      this.renderKitBuilding(tile, kitSprite, pos, footprint);
      return;
    }

    // Fallback when the civilization's rendered kit failed to load: a building drawn in code.
    const key = this.textureExistsOrFallback(`${themeTexturePrefix(this.theme)}-building-${building.buildingCode}`);

    // The texture includes the whole footprint. Its bottom edge is aligned
    // with the footprint's south corner, so adjacent buildings no longer
    // share the same visual anchor.
    const container = this.scene.add.container(pos.x, pos.y + TILE_HEIGHT * 0.5);
    const sprite = this.scene.add.image(0, 0, key).setOrigin(0.5, 1);
    sprite.setScale(TILE_WIDTH / 80); // the drawn buildings were sized for an 80px tile
    const label = this.scene.add
      .text(0, 6, `${BUILDING_LABELS[building.buildingCode] ?? building.buildingCode} Lv.${building.level}`, {
        resolution: 1 / this.scene.scale.zoom,
        fontSize: '11px',
        color: '#ffffff',
        backgroundColor: '#102019e8',
        stroke: '#d9b86c',
        strokeThickness: 2,
        padding: { x: 4, y: 2 },
      })
      .setOrigin(0.5, 1);
    label.y = -sprite.displayHeight - 4;

    const prefix = themeTexturePrefix(this.theme);
    container.add([sprite, label]);

    if (building.buildingCode === 'TOWN_HALL' || building.buildingCode === 'BARRACKS' || building.buildingCode === 'STABLE') {
      const flag = this.scene.add.image(sprite.width * 0.2, -sprite.height + 10, `${prefix}-flag`).setOrigin(0.5, 1);
      container.add(flag);
      this.scene.tweens.add({ targets: flag, angle: { from: -3, to: 3 }, duration: 1200, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    }

    if (building.buildingCode === 'SAWMILL' || building.buildingCode === 'GOLD_MINE') {
      const smoke = this.scene.add.image(-sprite.width * 0.16, -sprite.height + 12, `${prefix}-smoke`).setOrigin(0.5, 1).setAlpha(0.32);
      container.add(smoke);
      this.scene.tweens.add({ targets: smoke, y: smoke.y - 14, x: smoke.x + 5, alpha: 0, duration: 2200, repeat: -1, ease: 'Sine.out' });
    }
    container.setDepth(this.buildingDepth(gridX, gridY, footprint));
    container.setSize(sprite.width, sprite.height);
    sprite.setInteractive({ useHandCursor: true });
    this.bindBuildingClick(sprite, building);

    this.buildingSprites.set(this.key(gridX, gridY), container);
  }

  private isDefense(x: number, y: number) {
    const code = this.tileData.get(this.key(x, y))?.building?.buildingCode;
    return Boolean(code && DEFENSE_CODES.has(code));
  }

  /** A wall is a post and an arm toward each neighbour, stacked back to front at one anchor. */
  private renderDefense(tile: CityMapTile, pos: { x: number; y: number }) {
    const building = tile.building!;
    const { gridX: x, gridY: y } = tile;
    const arm = (dx: number, dy: number, code: string) => (this.isDefense(x + dx, y + dy) ? [code] : []);
    let pieces: string[];
    if (building.buildingCode === 'GATE') {
      pieces = [this.isDefense(x, y - 1) || this.isDefense(x, y + 1) ? 'GATE_Y' : 'GATE_X'];
    } else {
      pieces = [
        ...arm(-1, 0, 'WALL_ARM_X_MINUS'),
        ...arm(0, -1, 'WALL_ARM_Y_MINUS'),
        building.buildingCode === 'WATCH_TOWER' ? 'WATCH_TOWER' : 'WALL_POST',
        ...arm(1, 0, 'WALL_ARM_X_PLUS'),
        ...arm(0, 1, 'WALL_ARM_Y_PLUS'),
      ];
    }
    const container = this.scene.add.container(pos.x, pos.y);
    for (const code of pieces) {
      const data = this.artKit!.buildings[code];
      if (!data) continue;
      const sprite = this.scene.add.image(0, 0, this.artKit!.buildingTexture(code));
      this.applyKitAnchor(sprite, data);
      sprite.setInteractive({ pixelPerfect: true, alphaTolerance: 180, useHandCursor: true });
      this.bindBuildingClick(sprite, building);
      container.add(sprite);
    }
    container.setDepth(this.buildingDepth(x, y, { width: 1, height: 1 }));
    this.buildingSprites.set(this.key(x, y), container);
  }

  /** Puts a new or removed piece on the map without redrawing the city, for laying out a long wall. */
  setDefensePiece(x: number, y: number, building: NonNullable<CityMapTile['building']> | null) {
    const tile = this.tileData.get(this.key(x, y));
    if (!tile) return;
    tile.building = building;
    tile.isBuildable = !building;
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const key = this.key(x + dx, y + dy);
      this.buildingSprites.get(key)?.destroy();
      this.buildingSprites.delete(key);
      const near = this.tileData.get(key);
      if (near?.building && DEFENSE_CODES.has(near.building.buildingCode)) {
        this.renderDefense(near, this.converter.gridToScreen(x + dx, y + dy));
      }
    }
  }

  private renderKitBuilding(
    tile: CityMapTile,
    data: KitSprite,
    pos: { x: number; y: number },
    footprint: { width: number; height: number },
  ) {
    const building = tile.building!;
    const container = this.scene.add.container(pos.x, pos.y);
    const sprite = this.scene.add.image(0, 0, this.artKit!.buildingTexture(building.buildingCode));
    this.applyKitAnchor(sprite, data);

    // Sprites overhang their footprint, so hit-test solid pixels only. Otherwise
    // a building's transparent corners would swallow clicks meant for tiles behind it.
    sprite.setInteractive({ pixelPerfect: true, alphaTolerance: 180, useHandCursor: true });
    this.bindBuildingClick(sprite, building);

    const visualTop = data.bounds ? (data.bounds.top - data.anchor.y) * data.scale : -sprite.displayHeight;
    const name = BUILDING_LABELS[building.buildingCode] ?? building.buildingCode;
    const label = this.scene.add
      .text(0, visualTop - 4, building.level > 0 ? `${name} · ${building.level}` : name, {
        fontFamily: 'Georgia, "Times New Roman", serif',
        fontSize: '12px',
        color: '#f3e7c9',
        backgroundColor: '#1a120bcc',
        padding: { x: 6, y: 2 },
        resolution: 2,
      })
      .setOrigin(0.5, 1);
    container.add([sprite, label]);
    container.setDepth(this.buildingDepth(tile.gridX, tile.gridY, footprint));

    if (building.construction) {
      this.addConstruction(container, building, data, sprite, visualTop);
    } else {
      for (const point of data.smoke) {
        this.addChimneySmoke(container, point.x * data.scale, point.y * data.scale);
      }
    }

    this.buildingSprites.set(this.key(tile.gridX, tile.gridY), container);
  }

  /**
   * Shows work in progress: a new building rises out of a worked site behind scaffolding; an
   * upgrade keeps its old building with scaffolding over it. Either way dust drifts up and a
   * countdown with a progress bar sits above it.
   */
  private addConstruction(
    container: Phaser.GameObjects.Container,
    building: NonNullable<CityMapTile['building']>,
    data: KitSprite,
    sprite: Phaser.GameObjects.Image,
    visualTop: number,
  ) {
    const construction = building.construction!;
    const isNew = building.level === 0;
    const tiles = building.footprint?.width ?? data.footprint.width;
    const kit = constructionSprites(tiles);

    if (kit && this.scene.textures.exists(constructionTexture(tiles, 'site'))) {
      if (isNew) {
        const site = this.scene.add.image(0, 0, constructionTexture(tiles, 'site'));
        this.applyKitAnchor(site, kit.site);
        container.addAt(site, 0);
      }
      const scaffold = this.scene.add.image(0, 0, constructionTexture(tiles, 'scaffold'));
      this.applyKitAnchor(scaffold, kit.scaffold);
      container.addAt(scaffold, container.getIndex(sprite) + 1);
    }

    const dustSpread = 22 * tiles;
    const dust = this.scene.add.particles(0, -10, SMOKE_PUFF_TEXTURE, {
      lifespan: { min: 900, max: 1800 },
      frequency: 170,
      x: { min: -dustSpread, max: dustSpread },
      y: { min: -24 * tiles, max: 4 },
      speedY: { min: -18, max: -6 },
      speedX: { min: -10, max: 10 },
      scale: { start: 0.06, end: 0.3 },
      alpha: { start: 0.55, end: 0 },
      tint: 0xc9b48f,
    });
    container.add(dust);

    const barWidth = 76;
    const barY = visualTop - 26;
    const track = this.scene.add.rectangle(0, barY, barWidth + 2, 7, 0x1a120b, 0.9).setStrokeStyle(1, 0xd9b86c, 0.8);
    const fill = this.scene.add.rectangle(-barWidth / 2, barY, barWidth, 5, 0xe0a93a).setOrigin(0, 0.5);
    const timer = this.scene.add
      .text(0, barY - 5, '', {
        fontFamily: 'Georgia, "Times New Roman", serif',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#ffe9b0',
        stroke: '#1a120b',
        strokeThickness: 3,
        resolution: 2,
      })
      .setOrigin(0.5, 1);
    container.add([track, fill, timer]);

    this.works.push({
      startedAt: new Date(construction.startedAt).getTime(),
      completesAt: new Date(construction.completesAt).getTime(),
      label: timer,
      barFill: fill,
      barWidth,
      rising: isNew ? { sprite, data } : undefined,
      finished: false,
    });
    this.tickConstruction();
  }

  /** Called every frame. Timestamps come from the server, so the bar can't drift. */
  tickConstruction() {
    const now = Date.now();
    for (const work of this.works) {
      if (work.finished) continue;
      const span = Math.max(1, work.completesAt - work.startedAt);
      const progress = Phaser.Math.Clamp((now - work.startedAt) / span, 0, 1);
      const remaining = Math.max(0, Math.ceil((work.completesAt - now) / 1000));
      const hours = Math.floor(remaining / 3600);
      const minutes = Math.floor((remaining % 3600) / 60);
      const seconds = remaining % 60;
      const pad = (value: number) => String(value).padStart(2, '0');
      work.label.setText(hours > 0 ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`);
      work.barFill.setDisplaySize(Math.max(1, work.barWidth * progress), 5);
      if (work.rising) this.cropRising(work.rising.sprite, work.rising.data, progress);
      if (progress >= 1) {
        work.finished = true;
        eventBus.emit('city:reload', undefined);
      }
    }
  }

  /** Reveals only the bottom of the sprite, plus a small head start so a foundation shows at once. */
  private cropRising(sprite: Phaser.GameObjects.Image, data: KitSprite, progress: number) {
    const top = data.bounds?.top ?? 0;
    const bottom = data.bounds?.bottom ?? data.size.height;
    const shown = 0.12 + 0.88 * progress;
    const cut = Math.round(bottom - (bottom - top) * shown);
    sprite.setCrop(0, cut, data.size.width, data.size.height - cut);
  }

  private addChimneySmoke(container: Phaser.GameObjects.Container, x: number, y: number) {
    const emitter = this.scene.add.particles(x, y, SMOKE_PUFF_TEXTURE, {
      lifespan: { min: 2800, max: 4200 },
      frequency: 650,
      speedY: { min: -20, max: -11 },
      speedX: { min: -3, max: 8 },
      scale: { start: 0.1, end: 0.55 },
      alpha: { start: 0.5, end: 0 },
      rotate: { min: 0, max: 360 },
    });
    // Pre-warm so smoke is already rising when the city first appears.
    emitter.fastForward(3500);
    container.add(emitter);
  }

  /** Sort by footprint centre: back-to-front order that holds for mixed 1x1 and 2x2 buildings. */
  private buildingDepth(gridX: number, gridY: number, footprint: { width: number; height: number }) {
    return (gridX + gridY + (footprint.width + footprint.height) / 2 - 1) * 10 + 5;
  }

  private textureExistsOrFallback(key: string): string {
    return this.scene.textures.exists(key) ? key : `${themeTexturePrefix(this.theme)}-selected`;
  }

  private handleTileHover(x: number, y: number, isOver: boolean) {
    if (this.placementActive) {
      this.renderGhost(x, y);
      return;
    }

    const sprite = this.tileSprites.get(this.key(x, y));
    if (!sprite || this.tileData.get(this.key(x, y))?.outer) return;
    const isSelected = this.selectedKey === this.key(x, y);
    if (isSelected) return;
    const prefix = themeTexturePrefix(this.theme);
    sprite.setTexture(isOver ? `${prefix}-hover` : `${prefix}-terrain-0`);
    sprite.setAlpha(isOver ? 0.42 : TILE_IDLE_ALPHA);
  }

  /** On release, not press, and not at the end of a drag: dragging the city often starts on a building. */
  private bindBuildingClick(sprite: Phaser.GameObjects.GameObject, building: NonNullable<CityMapTile['building']>) {
    sprite.setData('building', true);
    const placementPoint=(pointer:Phaser.Input.Pointer)=>{
      const world=this.scene.cameras.main.getWorldPoint(pointer.x,pointer.y);
      return this.converter.screenToGrid(world.x,world.y);
    };
    sprite.on('pointermove',(pointer:Phaser.Input.Pointer)=>{if(this.placementActive){const p=placementPoint(pointer);this.renderGhost(p.x,p.y);}});
    sprite.on('pointerdown',(pointer:Phaser.Input.Pointer)=>{if(this.placementActive&&!pointer.rightButtonDown()){const p=placementPoint(pointer);eventBus.emit('placement:confirm',p);}});
    sprite.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (this.placementActive || pointer.getDistance() > CLICK_DISTANCE / this.scene.scale.zoom) return;
      eventBus.emit('building:clicked', { buildingId: building.id, buildingCode: building.buildingCode });
    });
  }

  private handleTileClick(x: number, y: number) {
    if (this.placementActive) {
      eventBus.emit('placement:confirm', { x, y });
      return;
    }

    const tile = this.tileData.get(this.key(x, y));
    if (!tile || tile.outer) return;

    if (this.selectedKey) {
      const prevSprite = this.tileSprites.get(this.selectedKey);
      prevSprite?.setTexture(`${themeTexturePrefix(this.theme)}-terrain-0`);
      prevSprite?.setAlpha(TILE_IDLE_ALPHA);
    }

    this.selectedKey = this.key(x, y);
    const sprite = this.tileSprites.get(this.selectedKey);
    sprite?.setTexture(`${themeTexturePrefix(this.theme)}-selected`);
    sprite?.setAlpha(0.5);

    eventBus.emit('tile:selected', { x, y, isBuildable: tile.isBuildable && !tile.building });
  }

  private movingBuildingId: string | null = null;
  private placementBoundary: Phaser.GameObjects.Graphics | null = null;

  startPlacement(footprint: { width: number; height: number }, buildingCode: string, paints = false, movingBuildingId: string | null = null) {
    this.movingBuildingId = movingBuildingId;
    this.placementActive = true;
    this.placementFootprint = footprint;
    this.placementCode = buildingCode;
    this.placementPaints = paints;
    this.placementBoundary?.destroy();
    const edge=paints?.5-this.defenseArea.minX:.5, points=[[-edge,-edge],[this.width-1+edge,-edge],[this.width-1+edge,this.height-1+edge],[-edge,this.height-1+edge]].map(([x,y])=>this.converter.gridToScreen(x,y));
    const outline=this.scene.add.graphics().setDepth(9990);outline.lineStyle(1.5,0xcab582,.65);outline.fillStyle(0xe8d6a4,.025);outline.beginPath();outline.moveTo(points[0].x,points[0].y);for(const p of points.slice(1))outline.lineTo(p.x,p.y);outline.closePath();outline.fillPath();outline.strokePath();this.placementBoundary=outline;
  }

  /** Dragging lays the piece being placed, rather than moving the camera. */
  get paintingDefenses() {
    return this.placementActive && this.placementPaints;
  }

  private placementPoint: {x:number;y:number}|null=null;
  get placementCursor() { return this.placementPoint; }

  stopPlacement() {
    this.placementBoundary?.destroy();this.placementBoundary=null;
    this.placementPoint=null;
    this.movingBuildingId=null;
    this.placementActive = false;
    this.clearGhost();
  }

  private clearGhost() {
    this.ghostSprites.forEach((sprite) => sprite.destroy());
    this.ghostSprites = [];
  }

  private renderGhost(originX: number, originY: number) {
    this.placementPoint={x:originX,y:originY};
    this.clearGhost();
    const valid = this.isPlacementValid(originX, originY, this.placementFootprint);
    eventBus.emit('placement:preview',{x:originX,y:originY,valid});

    for (let dx = 0; dx < this.placementFootprint.width; dx++) {
      for (let dy = 0; dy < this.placementFootprint.height; dy++) {
        const gx = originX + dx;
        const gy = originY + dy;
        const pos = this.converter.gridToScreen(gx, gy);
        const sprite = this.scene.add.image(pos.x, pos.y, valid ? 'tile-ghost-valid' : 'tile-ghost-invalid');
        sprite.setDepth(1000);
        this.ghostSprites.push(sprite);
      }
    }
    this.renderGhostBuilding(originX, originY, valid);
  }

  /** The building itself, see-through, standing where it would go. */
  private renderGhostBuilding(originX: number, originY: number, valid: boolean) {
    if (!this.artKit) return;
    const code = { WALL: 'WALL_POST', GATE: 'GATE_X' }[this.placementCode] ?? this.placementCode;
    const data = this.artKit.buildings[code];
    if (!data || !this.scene.textures.exists(this.artKit.buildingTexture(code))) return;
    const pos = this.converter.gridToScreen(originX + (this.placementFootprint.width - 1) / 2, originY + (this.placementFootprint.height - 1) / 2);
    const ghost = this.scene.add.image(pos.x, pos.y, this.artKit.buildingTexture(code));
    this.applyKitAnchor(ghost, data);
    ghost.setAlpha(valid ? 0.72 : 0.35);
    if (!valid) ghost.setTint(0xff7a6a);
    ghost.setDepth(1001);
    this.ghostSprites.push(ghost);
  }

  isPlacementValid(originX: number, originY: number, footprint: { width: number; height: number }): boolean {
    for (let dx = 0; dx < footprint.width; dx++) {
      for (let dy = 0; dy < footprint.height; dy++) {
        const gx = originX + dx;
        const gy = originY + dy;
        const tile = this.tileData.get(this.key(gx, gy));
        const source = this.movingBuildingId ? [...this.tileData.values()].find(t => t.building?.id === this.movingBuildingId) : undefined;
        const sourceSize = source?.building?.footprint;
        const own = source && sourceSize && gx >= source.gridX && gy >= source.gridY && gx < source.gridX + sourceSize.width && gy < source.gridY + sourceSize.height;
        if (!tile || ((!tile.isBuildable || tile.building) && !own)) return false;
        if (tile.outer && !this.placementPaints) return false;
      }
    }
    return true;
  }

  get gridSize() { return { width:this.width,height:this.height }; }
  /** The tiles walls may stand on: the city and the ring of ground around it. */
  get defenseArea() {
    const tiles = [...this.tileData.values()];
    const xs = tiles.map((tile) => tile.gridX), ys = tiles.map((tile) => tile.gridY);
    return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
  }
  getBuildingPosition(id: string) { const t=[...this.tileData.values()].find(t=>t.building?.id===id);return t?{x:t.gridX,y:t.gridY}:null; }
  previewPlacement(x:number,y:number) { this.renderGhost(x,y); }

  screenToGrid(screenX: number, screenY: number) {
    return this.converter.screenToGrid(screenX, screenY);
  }

  gridToScreen(x: number, y: number) {
    return this.converter.gridToScreen(x, y);
  }

  getTile(x: number, y: number): CityMapTile | undefined {
    return this.tileData.get(this.key(x, y));
  }

  clearSelection() {
    if (this.selectedKey) {
      this.tileSprites.get(this.selectedKey)?.setTexture(`${themeTexturePrefix(this.theme)}-terrain-0`);
      this.tileSprites.get(this.selectedKey)?.setAlpha(TILE_IDLE_ALPHA);
      this.selectedKey = null;
    }
  }

  private clear() {
    this.works = [];
    this.tileSprites.forEach((sprite) => sprite.destroy());
    this.buildingSprites.forEach((sprite) => sprite.destroy());
    this.groundSurface?.destroy();
    this.decorationSprites.forEach((sprite) => sprite.destroy());
    this.tileSprites.clear();
    this.buildingSprites.clear();
    this.groundSurface = null;
    this.decorationSprites = [];
    this.tileData.clear();
    this.selectedKey = null;
  }
}
