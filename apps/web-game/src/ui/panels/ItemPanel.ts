import { panelHeader, panelError, panelLoading, revealPanel } from '../components/panel';
import { el, formatNumber } from '../dom';
import { artFrame, equipmentRarity, itemArt } from '../art';
import { itemApi, type InventoryItem } from '../../services/api/item-api';
import { progressionApi, type ProgressionState } from '../../services/api/progression-api';
import { ApiRequestError } from '../../services/api/api-client';
import { showToast } from '../components/Toast';
import { eventBus } from '../../app/event-bus';
import { RESOURCE_LABELS, type ResourceCode } from '../../types/game.types';
import { t } from '../../i18n';

export interface ItemPanelOptions {
  onClose: () => void;
  onUsed: () => void;
}

const QUEUE_LABELS = { construction: t('Xây dựng'), research: t('Nghiên cứu'), training: t('Huấn luyện') } as const;
type QueueKey = keyof typeof QUEUE_LABELS;

export class ItemPanel {
  readonly element: HTMLElement;
  private options: ItemPanelOptions;

  constructor(options: ItemPanelOptions) {
    this.options = options;
    this.element = el('div', { className: 'side-panel item-panel', attrs: { 'data-panel': 'item' } });
  }

  async refresh() {
    panelLoading(this.element);
    try {
      const [{ items }, state] = await Promise.all([itemApi.list(), progressionApi.getState()]);
      // Equipment, potions and skill books belong to heroes and are used from the hero panel.
      this.render(items.filter((item) => item.kind === 'CHEST' || item.kind === 'SPEEDUP'), state);
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : t('Không thể tải túi đồ'), 'error');
      panelError(this.element, error instanceof ApiRequestError ? error.message : t('Không thể tải túi đồ'), () => void this.refresh());
    }
  }

  private render(items: InventoryItem[], state: ProgressionState) {
    const scrollTop = this.element.scrollTop;
    this.element.innerHTML = '';
    const header = panelHeader(t('Túi Đồ'), () => this.options.onClose(), 'action-items');
    this.element.appendChild(header);

    const body = el('div', { className: 'side-panel-body' });
    if (items.length === 0) {
      body.appendChild(el('div', { className: 'empty-state', text: t('Túi đồ trống. Đánh hang boss trên bản đồ để nhận vật phẩm.') }));
    }
    for (const item of items) body.appendChild(this.row(item, state));
    this.element.appendChild(body);
    this.element.scrollTop = scrollTop;
  }

  private row(item: InventoryItem, state: ProgressionState): HTMLElement {
    const row = el('div', { className: 'list-item art-row' });
    row.appendChild(artFrame(itemArt(item), { equipment: item.kind === 'EQUIPMENT', badge: formatNumber(item.quantity), rarity: item.kind === 'EQUIPMENT' ? equipmentRarity(item.code) : item.kind === 'CHEST' ? 'gold' : 'white' }));
    const info = el('div', { className: 'list-item-info' });
    info.appendChild(el('h4', { text: item.name }));
    info.appendChild(el('p', { text: item.description }));
    row.appendChild(info);

    const action = el('div', { className: 'list-item-action' });
    if (item.kind === 'CHEST') {
      const open = el('button', { className: 'small-btn primary', text: t('Mở') }) as HTMLButtonElement;
      open.addEventListener('click', () => void this.use(item, open));
      action.appendChild(open);
    } else {
      const targets = el('div', { className: 'item-targets' });
      for (const key of Object.keys(QUEUE_LABELS) as QueueKey[]) {
        const button = el('button', { className: 'small-btn', text: QUEUE_LABELS[key] }) as HTMLButtonElement;
        button.disabled = state.queues[key] === null;
        button.addEventListener('click', () => void this.use(item, button, key));
        targets.appendChild(button);
      }
      action.appendChild(targets);
    }
    row.appendChild(action);
    return row;
  }

  private async use(item: InventoryItem, button: HTMLButtonElement, target?: QueueKey) {
    button.disabled = true;
    try {
      const result = await itemApi.use(item.code, target);
      if (result.granted) {
        const gained = Object.entries(result.granted)
          .filter(([, amount]) => amount > 0)
          .map(([code, amount]) => `${RESOURCE_LABELS[code as ResourceCode] ?? code} +${formatNumber(amount)}`)
          .join(', ');
        showToast(t('Nhận được: {0}', gained), 'success');
      } else {
        showToast(t('Đã tăng tốc {0}', target ? QUEUE_LABELS[target].toLowerCase() : ''), 'success');
      }
      eventBus.emit('progress:refresh', undefined);
      this.options.onUsed();
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : t('Không thể dùng vật phẩm'), 'error');
    }
    await this.refresh();
  }

  show() {
    void revealPanel(this.element, () => this.refresh());
  }

  hide() {
    this.element.classList.remove('visible');
  }
}
