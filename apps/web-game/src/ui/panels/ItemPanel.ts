import { el, formatNumber } from '../dom';
import { artFrame, itemArt } from '../art';
import { itemApi, type InventoryItem } from '../../services/api/item-api';
import { progressionApi, type ProgressionState } from '../../services/api/progression-api';
import { ApiRequestError } from '../../services/api/api-client';
import { showToast } from '../components/Toast';
import { eventBus } from '../../app/event-bus';
import { RESOURCE_LABELS, type ResourceCode } from '../../types/game.types';

export interface ItemPanelOptions {
  onClose: () => void;
  onUsed: () => void;
}

const QUEUE_LABELS = { construction: 'Xây dựng', research: 'Nghiên cứu', training: 'Huấn luyện' } as const;
type QueueKey = keyof typeof QUEUE_LABELS;

export class ItemPanel {
  readonly element: HTMLElement;
  private options: ItemPanelOptions;

  constructor(options: ItemPanelOptions) {
    this.options = options;
    this.element = el('div', { className: 'side-panel' });
  }

  async refresh() {
    try {
      const [{ items }, state] = await Promise.all([itemApi.list(), progressionApi.getState()]);
      // Equipment, potions and skill books belong to heroes and are used from the hero panel.
      this.render(items.filter((item) => item.kind === 'CHEST' || item.kind === 'SPEEDUP'), state);
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : 'Không thể tải túi đồ', 'error');
    }
  }

  private render(items: InventoryItem[], state: ProgressionState) {
    const scrollTop = this.element.scrollTop;
    this.element.innerHTML = '';
    const header = el('div', { className: 'side-panel-header' });
    header.appendChild(el('h3', { text: 'Túi Đồ' }));
    const close = el('button', { className: 'side-panel-close', text: '✕' });
    close.addEventListener('click', () => this.options.onClose());
    header.appendChild(close);
    this.element.appendChild(header);

    const body = el('div', { className: 'side-panel-body' });
    if (items.length === 0) {
      body.appendChild(el('div', { className: 'empty-state', text: 'Túi đồ trống. Đánh hang boss trên bản đồ để nhận vật phẩm.' }));
    }
    for (const item of items) body.appendChild(this.row(item, state));
    this.element.appendChild(body);
    this.element.scrollTop = scrollTop;
  }

  private row(item: InventoryItem, state: ProgressionState): HTMLElement {
    const row = el('div', { className: 'list-item art-row' });
    row.appendChild(artFrame(itemArt(item), { badge: formatNumber(item.quantity), rarity: item.kind === 'CHEST' ? 'gold' : 'white' }));
    const info = el('div', { className: 'list-item-info' });
    info.appendChild(el('h4', { text: item.name }));
    info.appendChild(el('p', { text: item.description }));
    row.appendChild(info);

    const action = el('div', { className: 'list-item-action' });
    if (item.kind === 'CHEST') {
      const open = el('button', { className: 'small-btn primary', text: 'Mở' }) as HTMLButtonElement;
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
        showToast(`Nhận được: ${gained}`, 'success');
      } else {
        showToast(`Đã tăng tốc ${target ? QUEUE_LABELS[target].toLowerCase() : ''}`, 'success');
      }
      eventBus.emit('progress:refresh', undefined);
      this.options.onUsed();
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : 'Không thể dùng vật phẩm', 'error');
    }
    await this.refresh();
  }

  show() {
    this.element.classList.add('visible');
    void this.refresh();
  }

  hide() {
    this.element.classList.remove('visible');
  }
}
