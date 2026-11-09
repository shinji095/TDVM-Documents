import { el, formatDuration } from '../dom';
import { buildingPreview } from '../art';
import { buildingApi } from '../../services/api/building-api';
import { ApiRequestError } from '../../services/api/api-client';
import { showToast } from './Toast';
import { requirementList } from './requirements';
import { BUILDING_LABELS, RESOURCE_LABELS } from '../../types/game.types';
import { eventBus } from '../../app/event-bus';
import { t } from '../../i18n';

const DEFENSES = new Set(['WALL', 'WATCH_TOWER', 'GATE']);

const STATUS_LABELS: Record<string, string> = {
  UNDER_CONSTRUCTION: t('Đang xây dựng'),
  UPGRADING: t('Đang nâng cấp'),
};

export interface BuildingCardOptions {
  onClose: () => void;
  onUpgraded: () => void;
  onMove?: (id: string, code: string) => void;
}

/**
 * What a clicked building can do right now, without covering the city or asking for another click:
 * its upgrade sits here, ready to press, beside whatever panel the building opened.
 */
export class BuildingCard {
  readonly element: HTMLElement;
  private options: BuildingCardOptions;
  private buildingId: string | null = null;
  private unsubscribe: () => void;

  private readonly onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && this.buildingId) this.options.onClose();
  };

  constructor(options: BuildingCardOptions) {
    this.options = options;
    this.element = el('div', { className: 'building-card' });
    // The queue may free up, or this building finish, while the card is open.
    this.unsubscribe = eventBus.on('progress:changed', () => {
      if (this.buildingId) void this.load(this.buildingId);
    });
    document.addEventListener('keydown', this.onKey);
  }

  show(buildingId: string) {
    this.buildingId = buildingId;
    this.element.classList.add('visible');
    void this.load(buildingId);
  }

  hide() {
    this.buildingId = null;
    this.element.classList.remove('visible');
    this.element.innerHTML = '';
  }

  private async load(buildingId: string) {
    try {
      const { building, upgradeInfo } = await buildingApi.getOne(buildingId);
      // Another building may have been clicked while this one loaded.
      if (this.buildingId === buildingId) this.render(building.buildingCode, building.level, building.status, upgradeInfo);
    } catch (error) {
      if (this.buildingId === buildingId) showToast(error instanceof ApiRequestError ? error.message : t('Không thể tải thông tin công trình'), 'error');
    }
  }

  private render(
    code: string,
    level: number,
    status: string,
    upgradeInfo: Awaited<ReturnType<typeof buildingApi.getOne>>['upgradeInfo'],
  ) {
    this.element.innerHTML = '';
    const header = el('div', { className: 'building-card-header' });
    const title = el('div', { className: 'art-slot-name' });
    title.appendChild(buildingPreview(code, { rarity: 'gold' }));
    title.appendChild(el('h3', { text: DEFENSES.has(code) ? BUILDING_LABELS[code] ?? code : `${BUILDING_LABELS[code] ?? code} · Lv.${level}` }));
    header.appendChild(title);
    const close = el('button', { className: 'side-panel-close', text: '✕', attrs: { 'aria-label': t('Đóng') } });
    close.addEventListener('click', () => this.options.onClose());
    header.appendChild(close);
    this.element.appendChild(header);

    if (this.options.onMove && !['SAWMILL','FARM','QUARRY','GOLD_MINE'].includes(code)) {
      const move = el('button', { className: 'small-btn building-card-action', text: t('Di chuyển công trình') });
      move.disabled = !['ACTIVE','COMPLETED'].includes(status);
      if (move.disabled) move.title = t('Chờ công trình xây hoặc nâng cấp xong trước khi di chuyển');
      move.onclick = () => { if (this.buildingId) this.options.onMove?.(this.buildingId, code); };
      this.element.append(move);
    }

    if (DEFENSES.has(code)) {
      this.element.appendChild(el('p', { className: 'unit-subtitle', text: t('Tường, tháp và cổng giúp quân giữ thành chống lại kẻ cướp phá.') }));
      const demolish = el('button', { className: 'small-btn building-card-action', text: t('Phá bỏ (hoàn một nửa chi phí)') }) as HTMLButtonElement;
      demolish.addEventListener('click', () => void this.demolish(demolish));
      this.element.appendChild(demolish);
      return;
    }

    if (!upgradeInfo) {
      this.element.appendChild(el('p', { className: 'unit-subtitle', text: STATUS_LABELS[status] ?? t('Đã đạt cấp tối đa') }));
      return;
    }
    const costs = el('div', { className: 'cost-row' });
    for (const [resource, amount] of Object.entries(upgradeInfo.cost)) {
      costs.appendChild(el('span', { className: 'cost-chip', text: `${RESOURCE_LABELS[resource as keyof typeof RESOURCE_LABELS] ?? resource}: ${amount}` }));
    }
    this.element.appendChild(costs);
    if (!upgradeInfo.canUpgrade) {
      this.element.appendChild(requirementList(upgradeInfo.prerequisites.requirements as never));
      if (upgradeInfo.queueBusy) this.element.appendChild(el('p', { className: 'unit-subtitle', text: t('Đang có công trình khác thi công.') }));
    }
    const upgrade = el('button', { className: 'small-btn primary building-card-action', text: t('Nâng cấp lên Lv.{0} · {1}', upgradeInfo.nextLevel, formatDuration(upgradeInfo.duration)) }) as HTMLButtonElement;
    upgrade.disabled = !upgradeInfo.canUpgrade;
    upgrade.addEventListener('click', () => void this.upgrade(upgrade));
    this.element.appendChild(upgrade);
  }

  private async demolish(button: HTMLButtonElement) {
    const id = this.buildingId;
    if (!id) return;
    button.disabled = true;
    try {
      await buildingApi.demolish(id);
      this.options.onUpgraded();
      this.options.onClose();
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : t('Không thể phá'), 'error');
      button.disabled = false;
    }
  }

  private async upgrade(button: HTMLButtonElement) {
    const id = this.buildingId;
    if (!id) return;
    button.disabled = true;
    try {
      await buildingApi.upgrade(id);
      showToast(t('Đã bắt đầu nâng cấp!'), 'success');
      eventBus.emit('progress:refresh', undefined);
      this.options.onUpgraded();
      void this.load(id);
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : t('Không thể nâng cấp'), 'error');
      button.disabled = false;
    }
  }

  destroy() {
    this.unsubscribe();
    document.removeEventListener('keydown', this.onKey);
    this.element.remove();
  }
}
