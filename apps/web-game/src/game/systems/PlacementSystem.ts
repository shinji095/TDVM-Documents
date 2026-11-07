import { eventBus } from '../../app/event-bus';
import { buildingApi } from '../../services/api/building-api';
import { ApiRequestError } from '../../services/api/api-client';
import type { IsoMap } from '../map/IsoMap';
import { BUILDING_FOOTPRINTS } from '../textures/generateTextures';
import { showToast } from '../../ui/components/Toast';
import { t } from '../../i18n';

export class PlacementSystem {
  private isoMap: IsoMap;
  private activeBuildingCode: string | null = null;
  private unsubscribeConfirm: (() => void) | null = null;
  private onComplete: (() => void) | null = null;
  private instant = false;
  private inFlight = new Set<string>();
  private lastError = 0;

  constructor(isoMap: IsoMap) {
    this.isoMap = isoMap;
  }

  start(buildingCode: string, onComplete: () => void, instant = false) {
    // Choosing a second building mid-placement must replace the first, not add a listener.
    this.unsubscribeConfirm?.();
    this.activeBuildingCode = buildingCode;
    this.onComplete = onComplete;
    this.instant = instant;
    const footprint = BUILDING_FOOTPRINTS[buildingCode] ?? { width: 1, height: 1 };
    this.isoMap.startPlacement(footprint, buildingCode, instant);

    this.unsubscribeConfirm = eventBus.on('placement:confirm', async ({ x, y }) => {
      await this.confirmPlacement(x, y, footprint);
    });
  }

  private async confirmPlacement(x: number, y: number, footprint: { width: number; height: number }) {
    if (!this.activeBuildingCode) return;
    if (this.instant) {
      await this.placeDefense(x, y, footprint);
      return;
    }

    if (!this.isoMap.isPlacementValid(x, y, footprint)) {
      showToast(t('Vị trí không hợp lệ hoặc bị chồng lấn'), 'error');
      return;
    }

    try {
      await buildingApi.build(this.activeBuildingCode, x, y);
      showToast(t('Đã bắt đầu xây dựng!'), 'success');
      this.cancel();
      this.onComplete?.();
      eventBus.emit('city:reload', undefined);
      eventBus.emit('progress:refresh', undefined);
    } catch (error) {
      if (error instanceof ApiRequestError) {
        showToast(error.message, 'error');
      } else {
        showToast(t('Không thể xây dựng công trình'), 'error');
      }
    }
  }

  /** Stays in placement afterwards, so a whole line can be laid by dragging. */
  private async placeDefense(x: number, y: number, footprint: { width: number; height: number }) {
    const key = `${x}:${y}`;
    if (this.inFlight.has(key) || !this.isoMap.isPlacementValid(x, y, footprint)) return;
    this.inFlight.add(key);
    try {
      const { building } = await buildingApi.buildDefense(this.activeBuildingCode!, x, y);
      this.isoMap.setDefensePiece(x, y, building);
      this.onComplete?.();
    } catch (error) {
      // A drag can hit the same failure on every tile: out of stone, say.
      if (Date.now() - this.lastError > 1500) {
        this.lastError = Date.now();
        showToast(error instanceof ApiRequestError ? error.message : t('Không thể xây'), 'error');
      }
    }
    this.inFlight.delete(key);
  }

  cancel() {
    const wasInstant = this.instant && this.activeBuildingCode !== null;
    this.instant = false;
    if (wasInstant) eventBus.emit('city:reload', undefined);
    this.activeBuildingCode = null;
    this.isoMap.stopPlacement();
    this.unsubscribeConfirm?.();
    this.unsubscribeConfirm = null;
    eventBus.emit('placement:cancelled', undefined);
  }

  get isActive() {
    return this.activeBuildingCode !== null;
  }
}
