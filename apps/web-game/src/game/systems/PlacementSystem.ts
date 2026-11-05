import { eventBus } from '../../app/event-bus';
import { buildingApi } from '../../services/api/building-api';
import { ApiRequestError } from '../../services/api/api-client';
import type { IsoMap } from '../map/IsoMap';
import { BUILDING_FOOTPRINTS } from '../textures/generateTextures';
import { showToast } from '../../ui/components/Toast';

export class PlacementSystem {
  private isoMap: IsoMap;
  private activeBuildingCode: string | null = null;
  private unsubscribeConfirm: (() => void) | null = null;
  private onComplete: (() => void) | null = null;

  constructor(isoMap: IsoMap) {
    this.isoMap = isoMap;
  }

  start(buildingCode: string, onComplete: () => void) {
    // Choosing a second building mid-placement must replace the first, not add a listener.
    this.unsubscribeConfirm?.();
    this.activeBuildingCode = buildingCode;
    this.onComplete = onComplete;
    const footprint = BUILDING_FOOTPRINTS[buildingCode] ?? { width: 1, height: 1 };
    this.isoMap.startPlacement(footprint);

    this.unsubscribeConfirm = eventBus.on('placement:confirm', async ({ x, y }) => {
      await this.confirmPlacement(x, y, footprint);
    });
  }

  private async confirmPlacement(x: number, y: number, footprint: { width: number; height: number }) {
    if (!this.activeBuildingCode) return;

    if (!this.isoMap.isPlacementValid(x, y, footprint)) {
      showToast('Vị trí không hợp lệ hoặc bị chồng lấn', 'error');
      return;
    }

    try {
      await buildingApi.build(this.activeBuildingCode, x, y);
      showToast('Đã bắt đầu xây dựng!', 'success');
      this.cancel();
      this.onComplete?.();
      eventBus.emit('city:reload', undefined);
      eventBus.emit('progress:refresh', undefined);
    } catch (error) {
      if (error instanceof ApiRequestError) {
        showToast(error.message, 'error');
      } else {
        showToast('Không thể xây dựng công trình', 'error');
      }
    }
  }

  cancel() {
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
