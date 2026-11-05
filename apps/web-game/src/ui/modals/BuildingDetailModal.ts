import { el, formatDuration } from '../dom';
import { buildingApi } from '../../services/api/building-api';
import { ApiRequestError } from '../../services/api/api-client';
import { showToast } from '../components/Toast';
import { BUILDING_LABELS, RESOURCE_LABELS } from '../../types/game.types';
import { requirementList } from '../components/requirements';
import { eventBus } from '../../app/event-bus';

const STATUS_LABELS: Record<string, string> = {
  ACTIVE: 'Hoạt động',
  UNDER_CONSTRUCTION: 'Đang xây dựng',
  UPGRADING: 'Đang nâng cấp',
};

export interface BuildingDetailModalOptions {
  buildingId: string;
  onClose: () => void;
  onUpgraded: () => void;
}

export class BuildingDetailModal {
  readonly element: HTMLElement;
  private options: BuildingDetailModalOptions;
  private unsubscribe: () => void;

  constructor(options: BuildingDetailModalOptions) {
    this.options = options;
    this.element = el('div', { className: 'modal-overlay visible' });
    // Opened while this building was being worked on, or while the queue was busy elsewhere.
    this.unsubscribe = eventBus.on('progress:changed', ({ finished }) => {
      if (finished) void this.load();
    });
    void this.load();
  }

  private async load() {
    this.element.innerHTML = '';
    const box = el('div', { className: 'modal-box', text: 'Đang tải...' });
    this.element.appendChild(box);

    try {
      const { building, upgradeInfo } = await buildingApi.getOne(this.options.buildingId);
      this.render(box, building.buildingCode, building.level, building.status, upgradeInfo);
    } catch (error) {
      box.textContent = error instanceof ApiRequestError ? error.message : 'Không thể tải thông tin công trình';
    }
  }

  private render(
    box: HTMLElement,
    buildingCode: string,
    level: number,
    status: string,
    upgradeInfo: Awaited<ReturnType<typeof buildingApi.getOne>>['upgradeInfo'],
  ) {
    box.innerHTML = '';
    box.appendChild(el('h2', { text: `${BUILDING_LABELS[buildingCode] ?? buildingCode} — Lv.${level}` }));
    box.appendChild(el('p', { text: `Trạng thái: ${STATUS_LABELS[status] ?? status}` }));

    if (upgradeInfo) {
      box.appendChild(el('p', { text: `Nâng cấp lên Lv.${upgradeInfo.nextLevel} — thời gian ${formatDuration(upgradeInfo.duration)}` }));

      const costRow = el('div', { className: 'cost-row' });
      for (const [code, amount] of Object.entries(upgradeInfo.cost)) {
        costRow.appendChild(
          el('span', { className: 'cost-chip', text: `${RESOURCE_LABELS[code as keyof typeof RESOURCE_LABELS] ?? code}: ${amount}` }),
        );
      }
      box.appendChild(costRow);

      box.appendChild(requirementList(upgradeInfo.prerequisites.requirements as never));

      if (upgradeInfo.queueBusy) box.appendChild(el('p', { text: 'Đang có công trình khác thi công, bảng này sẽ tự cập nhật khi xong.' }));

      const upgradeBtn = el('button', { className: 'btn', text: 'Nâng cấp' }) as HTMLButtonElement;
      upgradeBtn.style.marginTop = '12px';
      upgradeBtn.disabled = !upgradeInfo.canUpgrade;
      upgradeBtn.addEventListener('click', () => void this.handleUpgrade(upgradeBtn));
      box.appendChild(upgradeBtn);
    } else if (status !== 'ACTIVE') {
      box.appendChild(el('p', { text: 'Công trình đang thi công, xem bộ đếm trên bản đồ.' }));
    } else {
      box.appendChild(el('p', { text: 'Công trình đã đạt cấp tối đa.' }));
    }

    const closeBtn = el('button', { className: 'btn btn-secondary', text: 'Đóng' });
    closeBtn.style.marginTop = '8px';
    closeBtn.addEventListener('click', () => {
      this.destroy();
      this.options.onClose();
    });
    box.appendChild(closeBtn);
  }

  private async handleUpgrade(button: HTMLButtonElement) {
    button.disabled = true;
    button.textContent = 'Đang nâng cấp...';
    try {
      await buildingApi.upgrade(this.options.buildingId);
      showToast('Đã bắt đầu nâng cấp!', 'success');
      eventBus.emit('progress:refresh', undefined);
      this.destroy();
      this.options.onUpgraded();
    } catch (error) {
      const message = error instanceof ApiRequestError ? error.message : 'Không thể nâng cấp';
      showToast(message, 'error');
      button.disabled = false;
      button.textContent = 'Nâng cấp';
    }
  }

  destroy() {
    this.unsubscribe();
    this.element.remove();
  }
}
