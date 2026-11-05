import Phaser from 'phaser';
import { IsoMap } from '../map/IsoMap';
import { TILE_WIDTH, TILE_HEIGHT } from '../textures/generateTextures';
import { PlacementSystem } from '../systems/PlacementSystem';
import { buildingApi } from '../../services/api/building-api';
import { cityApi } from '../../services/api/city-api';
import { ApiRequestError } from '../../services/api/api-client';
import { showToast } from '../../ui/components/Toast';
import { CityHud } from '../../ui/screens/CityHud';
import { BuildingDetailModal } from '../../ui/modals/BuildingDetailModal';
import { eventBus } from '../../app/event-bus';
import { clearAuthenticated } from '../../stores/auth.store';
import { authApi } from '../../services/api/auth-api';
import { tokenStorage } from '../../services/token-storage';
import { playerApi } from '../../services/api/player-api';
import type { CityMapTile } from '../../types/api.types';
import { ensureEra, eraForAge, getCivArtKit, loadCivArtKit } from '../art/civ-art-kit';

// The kit's environment image is sized to fill a 1080p viewport at MIN_ZOOM; sprites
// are authored at 2x, which is what keeps them sharp up to MAX_ZOOM.
const MIN_ZOOM = 0.7;
const MAX_ZOOM = 1.8;

const CITY_REFRESH_MS = 10000;

function citySignature(tiles: CityMapTile[], age: string) {
  const buildings = tiles
    .filter((tile) => tile.building)
    .map((tile) => `${tile.building!.id}:${tile.building!.level}:${tile.building!.construction?.completesAt ?? ''}`);
  return `${age}|${buildings.join('|')}`;
}

export class CityScene extends Phaser.Scene {
  private isoMap!: IsoMap;
  private placementSystem!: PlacementSystem;
  private hud: CityHud | null = null;
  private currentModal: BuildingDetailModal | null = null;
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

    const loadingLabel = this.add.text(width / 2, height / 2, 'Đang tải thành phố...', { fontSize: '18px', color: '#f1e6c8' }).setOrigin(0.5);
    await loadCivArtKit(this, civilizationCode);

    this.isoMap = new IsoMap(this, 10, 10, originX, originY, civilizationCode);
    this.civilizationCode = civilizationCode;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.shutdown());
    this.placementSystem = new PlacementSystem(this.isoMap);

    this.setupCameraControls();

    this.unsubscribers.push(
      eventBus.on('building:clicked', ({ buildingId }) => this.openBuildingDetail(buildingId)),
      eventBus.on('city:reload', () => void this.loadCity()),
      eventBus.on('navigate', ({ screen }) => this.handleNavigate(screen)),
    );

    this.hud = new CityHud({
      placementSystem: this.placementSystem,
      onReloadCity: () => void this.loadCity(),
    });

    // The camera frames the environment image, which is known only once the era is.
    await this.loadCity();
    loadingLabel.destroy();
    this.setupCamera();
    // A DOM timer, as the HUD's resource poll uses: Phaser's clock stops with the game loop,
    // which would leave a finished upgrade unseen in a tab that isn't rendering.
    this.refreshHandle = window.setInterval(() => void this.refreshIfCityChanged(), CITY_REFRESH_MS);
  }

  private setupCamera() {
    const camera = this.cameras.main;
    const environment = this.isoMap.environmentBounds;
    const center = this.isoMap.mapCenter;
    if (environment) {
      camera.setBounds(environment.x, environment.y, environment.width, environment.height);
    } else {
      // Margins scale with the map so the whole city stays reachable at any tile size.
      const marginX = this.scale.width + TILE_WIDTH * 5;
      const marginY = this.scale.height + TILE_HEIGHT * 5;
      camera.setBounds(center.x - marginX, center.y - marginY, marginX * 2, marginY * 2);
    }
    camera.setZoom(1);
    camera.centerOn(center.x, center.y);
  }

  private setupCameraControls() {
    let isDragging = false;
    let dragStart = { x: 0, y: 0 };
    let cameraStart = { x: 0, y: 0 };

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (pointer.rightButtonDown()) return;
      isDragging = true;
      dragStart = { x: pointer.x, y: pointer.y };
      cameraStart = { x: this.cameras.main.scrollX, y: this.cameras.main.scrollY };
    });

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!isDragging) return;
      // The browser's own record of the button, for a release outside the window that nothing heard.
      const event = pointer.event as MouseEvent | TouchEvent;
      const held = 'buttons' in event ? (event.buttons & 1) !== 0 : pointer.isDown;
      if (!held) {
        isDragging = false;
        return;
      }
      const dx = pointer.x - dragStart.x;
      const dy = pointer.y - dragStart.y;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        this.cameras.main.scrollX = cameraStart.x - dx;
        this.cameras.main.scrollY = cameraStart.y - dy;
      }
    });

    // Phaser only hears the canvas (see windowEvents in game-config), but a click on a building opens
    // a panel under the cursor, and the button is often released over that. So listen on the window.
    const endDrag = () => {
      isDragging = false;
    };
    window.addEventListener('pointerup', endDrag, true);
    window.addEventListener('pointercancel', endDrag, true);
    window.addEventListener('blur', endDrag);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener('pointerup', endDrag, true);
      window.removeEventListener('pointercancel', endDrag, true);
      window.removeEventListener('blur', endDrag);
    });

    this.input.on('wheel', (_pointer: unknown, _objects: unknown, _dx: number, dy: number) => {
      const newZoom = Phaser.Math.Clamp(this.cameras.main.zoom - dy * 0.001, MIN_ZOOM, MAX_ZOOM);
      this.cameras.main.setZoom(newZoom);
    });
  }

  private async loadCity() {
    try {
      const { map } = await cityApi.getMap();
      this.citySignature = citySignature(map.tiles, map.age);
      const kit = getCivArtKit(this.civilizationCode);
      if (kit) await ensureEra(this, kit, eraForAge(map.age));
      this.isoMap.render(map.tiles);
    } catch (error) {
      const message = error instanceof ApiRequestError ? error.message : 'Không thể tải bản đồ thành phố';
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

  private openBuildingDetail(buildingId: string) {
    if (this.currentModal) return;
    this.currentModal = new BuildingDetailModal({
      buildingId,
      onClose: () => {
        this.currentModal = null;
      },
      onUpgraded: () => {
        this.currentModal = null;
        void this.loadCity();
      },
    });
    document.getElementById('ui-root')?.appendChild(this.currentModal.element);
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
  }

  shutdown() {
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
