import Phaser from 'phaser';
import { Minimap, type MinimapData } from '../../ui/components/minimap';
import { BUILDING_LABELS } from '../../types/game.types';
import { CLICK_DISTANCE, IsoMap } from '../map/IsoMap';
import { TILE_WIDTH, TILE_HEIGHT } from '../textures/generateTextures';
import { PlacementSystem } from '../systems/PlacementSystem';
import { buildingApi } from '../../services/api/building-api';
import { cityApi } from '../../services/api/city-api';
import { ApiRequestError } from '../../services/api/api-client';
import { showToast } from '../../ui/components/Toast';
import { CityHud } from '../../ui/screens/CityHud';
import { eventBus } from '../../app/event-bus';
import { clearAuthenticated } from '../../stores/auth.store';
import { authApi } from '../../services/api/auth-api';
import { tokenStorage } from '../../services/token-storage';
import { playerApi } from '../../services/api/player-api';
import type { CityMapTile } from '../../types/api.types';
import { ensureEra, eraForAge, getCivArtKit, loadCivArtKit } from '../art/civ-art-kit';
import { t } from '../../i18n';

// In CSS pixels per world pixel. Sprites are authored at 2x, which keeps them sharp up to MAX_ZOOM.
// A city with an environment painting zooms out only until the painting just fills the screen.
const MIN_ZOOM = 0.7;
const MAX_ZOOM = 1.8;

const CITY_REFRESH_MS = 10000;

function citySignature(tiles: CityMapTile[], age: string) {
  const buildings = tiles
    .filter((tile) => tile.building)
    .map((tile) => `${tile.building!.id}:${tile.gridX},${tile.gridY}:${tile.building!.buildingCode}:${tile.building!.level}:${tile.building!.construction?.completesAt ?? ''}`);
  return `${age}|${buildings.join('|')}`;
}

export class CityScene extends Phaser.Scene {
  private isoMap!: IsoMap;
  private minimap: Minimap | null = null;
  private minimapUpdatedAt = -Infinity;
  private placementSystem!: PlacementSystem;
  private hud: CityHud | null = null;
  private unsubscribers: Array<() => void> = [];
  private civilizationCode: string | null = null;
  private citySignature = '';
  private refreshHandle: number | null = null;

  constructor() {
    super({ key: 'CityScene' });
  }

  async create() {
    const { width, height } = this.scale;
    const originX = width / 2;
    const originY = Math.max(120, height * 0.16);

    let civilizationCode: string | null = null;
    try {
      const profile = await playerApi.getProfile();
      civilizationCode = profile.civilization?.code ?? null;
      if (!profile.civilization) {
        this.scene.start('CivilizationSelectScene');
        return;
      }
    } catch {
      // API failures are surfaced by loadCity() and the global API client.
    }

    // Drives the per-civilization HUD accent color defined in main.css
    // (e.g. body[data-civ='EGYPT']) so the UI chrome matches the city theme.
    if (civilizationCode) {
      document.body.setAttribute('data-civ', civilizationCode);
    }

    const loadingLabel = this.add.text(width / 2, height / 2, t('Đang tải thành phố...'), { fontSize: '18px', color: '#f1e6c8' }).setOrigin(0.5).setScale(this.renderScale);
    await loadCivArtKit(this, civilizationCode);

    this.isoMap = new IsoMap(this, 10, 10, originX, originY, civilizationCode);
    this.civilizationCode = civilizationCode;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.shutdown());
    this.placementSystem = new PlacementSystem(this.isoMap);

    this.setupCameraControls();
    this.minimap = new Minimap({ label: t('Bản đồ thành phố'), onNavigate: ({ x, y }) => {
      const point = this.isoMap.gridToScreen(Math.min(9, Math.floor(x * 10)), Math.min(9, Math.floor(y * 10)));
      this.cameras.main.centerOn(point.x, point.y);
    } });
    this.minimap.element.dataset.cityMinimap = '';
    document.getElementById('ui-root')?.append(this.minimap.element);

    this.unsubscribers.push(
      eventBus.on('building:clicked', ({ buildingId, buildingCode }) => this.hud?.selectBuilding(buildingId, buildingCode)),
      eventBus.on('city:reload', () => void this.loadCity()),
      eventBus.on('navigate', ({ screen }) => this.handleNavigate(screen)),
    );

    this.hud = new CityHud({
      placementSystem: this.placementSystem,
      onReloadCity: () => void this.loadCity(),
    });
    this.hud.setCityMinimap(this.minimap.element);

    // The camera frames the environment image, which is known only once the era is.
    await this.loadCity();
    loadingLabel.destroy();
    this.setupCamera();
    // A DOM timer, as the HUD's resource poll uses: Phaser's clock stops with the game loop,
    // which would leave a finished upgrade unseen in a tab that isn't rendering.
    this.refreshHandle = window.setInterval(() => void this.refreshIfCityChanged(), CITY_REFRESH_MS);
  }

  /** Canvas pixels per CSS pixel: pointer positions and camera zoom are both in canvas pixels. */
  private get renderScale() {
    return 1 / this.scale.zoom;
  }

  private get minZoom() {
    const environment = this.isoMap.environmentBounds;
    if (!environment) return MIN_ZOOM * this.renderScale;
    return Math.max(this.cameras.main.width / environment.width, this.cameras.main.height / environment.height);
  }

  private keepCameraFramed = () => {
    if (this.isoMap && this.cameras.main.zoom < this.minZoom) this.cameras.main.setZoom(this.minZoom);
    this.frameCamera();
  };

  /** CSS pixels along each screen edge that the HUD bars and the kingdom rail cover. */
  private coveredEdges() {
    const shell = document.querySelector('.shared-game-shell');
    const style = shell ? getComputedStyle(shell) : null;
    const length = (name: string) => parseFloat(style?.getPropertyValue(name) ?? '') || 0;
    const rail = document.querySelector('.kingdom-rail:not(.collapsed)')?.getBoundingClientRect();
    return { top: length('--shell-top'), bottom: length('--shell-bottom'), left: 0, right: rail?.width ? Math.max(0, window.innerWidth - rail.left) : 0 };
  }

  /**
   * Lets the camera go past the painting's edge by as much as the HUD covers there, so every tile of
   * the wall ground, corners included, can be brought out from under the bars and the rail.
   */
  private frameCamera() {
    const environment = this.isoMap?.environmentBounds;
    if (!environment) return;
    const camera = this.cameras.main;
    const edges = this.coveredEdges();
    const toWorld = this.renderScale / camera.zoom;
    camera.setBounds(
      environment.x - edges.left * toWorld,
      environment.y - edges.top * toWorld,
      environment.width + (edges.left + edges.right) * toWorld,
      environment.height + (edges.top + edges.bottom) * toWorld,
    );
  }

  /** Pans just enough to bring a tile out from under the HUD, as the keyboard cursor walks to an edge. */
  private keepTileInView(x: number, y: number) {
    const camera = this.cameras.main;
    const point = this.isoMap.gridToScreen(x, y);
    const toCss = camera.zoom / this.renderScale;
    const screenX = (point.x - camera.worldView.x) * toCss;
    const screenY = (point.y - camera.worldView.y) * toCss;
    const edges = this.coveredEdges();
    const margin = 56;
    const shiftX = Math.min(0, screenX - edges.left - margin) + Math.max(0, screenX - (window.innerWidth - edges.right - margin));
    const shiftY = Math.min(0, screenY - edges.top - margin) + Math.max(0, screenY - (window.innerHeight - edges.bottom - margin));
    if (!shiftX && !shiftY) return;
    this.frameCamera();
    camera.setScroll(camera.scrollX + shiftX / toCss, camera.scrollY + shiftY / toCss);
  }

  private setupCamera() {
    const camera = this.cameras.main;
    const environment = this.isoMap.environmentBounds;
    const center = this.isoMap.mapCenter;
    if (!environment) {
      // Margins scale with the map so the whole city stays reachable at any tile size.
      const marginX = this.scale.width + TILE_WIDTH * 5;
      const marginY = this.scale.height + TILE_HEIGHT * 5;
      camera.setBounds(center.x - marginX, center.y - marginY, marginX * 2, marginY * 2);
    }
    camera.setZoom(environment ? this.minZoom : this.renderScale);
    this.frameCamera();
    camera.centerOn(center.x, center.y);
    const offPreview = eventBus.on('placement:cursor', ({ x, y }) => this.keepTileInView(x, y));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, offPreview);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.keepCameraFramed);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off(Phaser.Scale.Events.RESIZE, this.keepCameraFramed));
  }

  private setupCameraControls() {
    let isDragging = false;
    let dragStart = { x: 0, y: 0 };
    let cameraStart = { x: 0, y: 0 };

    // The right button always moves the map: while walls are laid, the left button draws them.
    this.input.mouse?.disableContextMenu();
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!pointer.rightButtonDown() && this.isoMap.paintingDefenses) return;
      // The rail may have been opened or closed since the bounds were set.
      this.frameCamera();
      isDragging = true;
      dragStart = { x: pointer.x, y: pointer.y };
      cameraStart = { x: this.cameras.main.scrollX, y: this.cameras.main.scrollY };
    });

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!isDragging) return;
      // The browser's own record of the button, for a release outside the window that nothing heard.
      const event = pointer.event as MouseEvent | TouchEvent;
      const held = 'buttons' in event ? (event.buttons & 3) !== 0 : pointer.isDown;
      if (!held) {
        isDragging = false;
        return;
      }
      const dx = pointer.x - dragStart.x;
      const dy = pointer.y - dragStart.y;
      if (Math.abs(dx) > 4 * this.renderScale || Math.abs(dy) > 4 * this.renderScale) {
        this.cameras.main.scrollX = cameraStart.x - dx / this.cameras.main.zoom;
        this.cameras.main.scrollY = cameraStart.y - dy / this.cameras.main.zoom;
      }
    });

    // Phaser only hears the canvas (see windowEvents in game-config), but a click on a building opens
    // a panel under the cursor, and the button is often released over that. So listen on the window.
    const endDrag = () => {
      isDragging = false;
    };
    // A plain click on open ground puts away whatever a building had opened.
    this.input.on('pointerup', (pointer: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (pointer.getDistance() <= CLICK_DISTANCE * this.renderScale && !over.some((object) => object.getData('building'))) {
        eventBus.emit('city:background-clicked', undefined);
      }
    });
    window.addEventListener('pointerup', endDrag, true);
    window.addEventListener('pointercancel', endDrag, true);
    window.addEventListener('blur', endDrag);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener('pointerup', endDrag, true);
      window.removeEventListener('pointercancel', endDrag, true);
      window.removeEventListener('blur', endDrag);
    });

    this.input.on('wheel', (_pointer: unknown, _objects: unknown, _dx: number, dy: number) => {
      const newZoom = Phaser.Math.Clamp(this.cameras.main.zoom - dy * 0.001 * this.renderScale, this.minZoom, MAX_ZOOM * this.renderScale);
      this.cameras.main.setZoom(newZoom);
      this.frameCamera();
    });
  }

  private async loadCity() {
    try {
      const { map } = await cityApi.getMap();
      this.citySignature = citySignature(map.tiles, map.age);
      const kit = getCivArtKit(this.civilizationCode);
      if (kit) await ensureEra(this, kit, eraForAge(map.age));
      this.isoMap.render(map.tiles);
      this.minimap?.setData({ width: 10, height: 10,
        markers: map.tiles.filter(tile => tile.building).map(tile => ({
          x: tile.gridX + (tile.building!.footprint?.width ?? 1) / 2,
          y: tile.gridY + (tile.building!.footprint?.height ?? 1) / 2,
          color: '#f1e6c8', label: t(BUILDING_LABELS[tile.building!.buildingCode] ?? tile.building!.buildingCode),
        })), viewport: cityMinimapViewport(this.isoMap, this.cameras.main),
      });
    } catch (error) {
      const message = error instanceof ApiRequestError ? error.message : t('Không thể tải bản đồ thành phố');
      showToast(message, 'error');
    }
  }

  /** Construction finishes server-side with no push, so watch for it and redraw on change. */
  private async refreshIfCityChanged() {
    try {
      // The backend completes finished construction only when this queue is read.
      await buildingApi.getConstructionQueue();
      const { map } = await cityApi.getMap();
      if (citySignature(map.tiles, map.age) !== this.citySignature) await this.loadCity();
    } catch {
      // A failed background check is harmless; the next tick retries.
    }
  }

  private handleNavigate(screen: string) {
    if (screen === 'LOGOUT') {
      // Revoke on the server too: refresh tokens live for 30 days. Failing here mustn't block leaving.
      const refreshToken = tokenStorage.getRefreshToken();
      if (refreshToken) void authApi.logout(refreshToken).catch(() => undefined);
      clearAuthenticated();
      this.hud?.destroy();
      this.hud = null;
      this.scene.start('LoginScene');
    }
  }

  update() {
    this.isoMap?.tickConstruction();
    if (this.minimap && this.game.loop.time - this.minimapUpdatedAt >= 50) {
      this.minimapUpdatedAt = this.game.loop.time;
      this.minimap.setViewport(cityMinimapViewport(this.isoMap, this.cameras.main));
    }
  }

  shutdown() {
    this.placementSystem?.cancel(true);
    this.minimap?.destroy();
    this.minimap = null;
    this.minimapUpdatedAt = -Infinity;
    if (this.refreshHandle !== null) {
      window.clearInterval(this.refreshHandle);
      this.refreshHandle = null;
    }
    this.unsubscribers.forEach((unsub) => unsub());
    this.unsubscribers = [];
    this.hud?.destroy();
    this.hud = null;
  }
}

/** Invert the map's basis without CoordinateConverter.screenToGrid's cell rounding.
 * Camera corners use current scroll/zoom directly, avoiding stale pre-render matrices.
 */
export function cityMinimapViewport(map: IsoMap, camera: Phaser.Cameras.Scene2D.Camera): MinimapData['viewport'] {
  const origin = map.gridToScreen(0, 0);
  const basis = map.gridToScreen(1, 0);
  const halfW = basis.x - origin.x;
  const halfH = basis.y - origin.y;
  const centerX = camera.scrollX + camera.width / 2;
  const centerY = camera.scrollY + camera.height / 2;
  const hw = camera.width / camera.zoom / 2;
  const hh = camera.height / camera.zoom / 2;
  const polygon = [[centerX - hw, centerY - hh], [centerX + hw, centerY - hh],
    [centerX + hw, centerY + hh], [centerX - hw, centerY + hh]].map(([x, y]) => ({
      x: ((x - origin.x) / halfW + (y - origin.y) / halfH) / 2 + .5,
      y: ((y - origin.y) / halfH - (x - origin.x) / halfW) / 2 + .5,
    }));
  const x = Math.min(...polygon.map(p => p.x));
  const y = Math.min(...polygon.map(p => p.y));
  return { x, y, width: Math.max(...polygon.map(p => p.x)) - x, height: Math.max(...polygon.map(p => p.y)) - y, polygon };
}
