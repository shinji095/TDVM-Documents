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
  private movingId: string | null = null;
  private saving = false;
  private inFlight = new Set<string>();
  private lastError = 0;
  private cursor = {x:4,y:4};
  private onKey = (e:KeyboardEvent) => {
    if(!this.isActive || (e.target as HTMLElement)?.matches('input,select,textarea,[contenteditable=true]'))return;
    this.cursor=this.isoMap.placementCursor??this.cursor;
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();this.cancel();return;}
    const step:Record<string,[number,number]>={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    if(e.key==='Enter'){e.preventDefault();e.stopPropagation();void this.confirmPlacement(this.cursor.x,this.cursor.y,BUILDING_FOOTPRINTS[this.activeBuildingCode!]??{width:1,height:1});return;}
    if(!step[e.key])return;
    e.preventDefault();e.stopPropagation();const [dx,dy]=step[e.key];
    // Walls may go anywhere in the ring around the city; buildings stay on the city's own ground.
    const size=BUILDING_FOOTPRINTS[this.activeBuildingCode!]??{width:1,height:1};
    const area=['WALL','WATCH_TOWER','GATE'].includes(this.activeBuildingCode!)?this.isoMap.defenseArea:{minX:0,minY:0,maxX:this.isoMap.gridSize.width-1,maxY:this.isoMap.gridSize.height-1};
    this.cursor={x:Math.max(area.minX,Math.min(area.maxX-size.width+1,this.cursor.x+dx)),y:Math.max(area.minY,Math.min(area.maxY-size.height+1,this.cursor.y+dy))};this.isoMap.previewPlacement(this.cursor.x,this.cursor.y);eventBus.emit('placement:cursor',this.cursor);
  };

  constructor(isoMap: IsoMap) {
    this.isoMap = isoMap;
  }

  start(buildingCode: string, onComplete: () => void, instant = false) {
    if (this.saving) return;
    // Choosing a second building mid-placement must replace the first, not add a listener.
    this.unsubscribeConfirm?.();
    this.movingId = null;
    this.activeBuildingCode = buildingCode;
    this.onComplete = onComplete;
    this.instant = instant;
    document.removeEventListener('keydown',this.onKey,true);document.addEventListener('keydown',this.onKey,true);
    const footprint = BUILDING_FOOTPRINTS[buildingCode] ?? { width: 1, height: 1 };
    this.isoMap.startPlacement(footprint, buildingCode, instant);

    this.unsubscribeConfirm = eventBus.on('placement:confirm', async ({ x, y }) => {
      await this.confirmPlacement(x, y, footprint);
    });
  }

  startMove(buildingId: string, code: string, onComplete: () => void) {
    if(this.saving)return;
    this.start(code, onComplete);
    this.movingId = buildingId;
    this.isoMap.startPlacement(BUILDING_FOOTPRINTS[code] ?? { width: 1, height: 1 }, code, ['WALL','WATCH_TOWER','GATE'].includes(code), buildingId);
    this.cursor = this.isoMap.getBuildingPosition(buildingId) ?? {x:4,y:4};
    this.isoMap.previewPlacement(this.cursor.x,this.cursor.y);
  }

  private async confirmPlacement(x: number, y: number, footprint: { width: number; height: number }) {
    if (!this.activeBuildingCode || this.saving) return;
    if (this.instant) {
      await this.placeDefense(x, y, footprint);
      return;
    }

    if (!this.isoMap.isPlacementValid(x, y, footprint)) {
      showToast(t('Vị trí không hợp lệ hoặc bị chồng lấn'), 'error');
      return;
    }

    try {
      this.saving = true;
      eventBus.emit('placement:saving',true);
      const moving = Boolean(this.movingId);
      if (this.movingId) await buildingApi.move(this.movingId, x, y);
      else await buildingApi.build(this.activeBuildingCode, x, y);
      if (moving) showToast(t('Đã di chuyển công trình'), 'success');
      else showToast(t('Đã bắt đầu xây dựng!'), 'success');
      this.cancel(true);
      this.onComplete?.();
      eventBus.emit('city:reload', undefined);
      eventBus.emit('progress:refresh', undefined);
    } catch (error) {
      if (error instanceof ApiRequestError) {
        showToast(error.message, 'error');
      } else {
        showToast(t('Không thể lưu vị trí công trình'), 'error');
      }
    } finally { this.saving = false;eventBus.emit('placement:saving',false); }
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

  cancel(force = false) {
    if (this.saving && !force) return;
    const wasInstant = this.instant && this.activeBuildingCode !== null;
    this.instant = false;
    if (wasInstant) eventBus.emit('city:reload', undefined);
    document.removeEventListener('keydown',this.onKey,true);
    this.movingId = null;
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
