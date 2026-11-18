import { panelHeader, panelError, panelLoading, revealPanel } from '../components/panel';
import { el, formatDuration, formatNumber } from '../dom';
import { eventBus } from '../../app/event-bus';
import { appendCampInfo } from '../components/camp-info';
import { progressionApi, type ProgressionState } from '../../services/api/progression-api';
import { worldApi } from '../../services/api/world-api';
import { ApiRequestError } from '../../services/api/api-client';
import { showToast } from '../components/Toast';
import type { NPCEnemySummary } from '../../types/api.types';
import { t } from '../../i18n';
import { npcLevelLabel } from '../components/npc-label';

export interface WorldPanelOptions {
  onClose: () => void;
}

export class WorldPanel {
  readonly element: HTMLElement;
  private options: WorldPanelOptions;
  private activeAge: string | null = null;
  private pollHandle: number | null = null;

  constructor(options: WorldPanelOptions) {
    this.options = options;
    this.element = el('div', { className: 'side-panel world-panel', attrs: { 'data-panel': 'world' } });
    this.renderLoading();
  }

  private buildHeader(): HTMLElement {
    const header = panelHeader(t('Trại & Hang'), () => this.options.onClose(), 'action-world');
    return header;
  }

  private renderLoading() {
    this.element.innerHTML = '';
    this.element.appendChild(this.buildHeader());
    const body = el('div', { className: 'side-panel-body' });
    body.appendChild(el('div', { className: 'empty-state', text: t('Đang tải...') }));
    this.element.appendChild(body);
  }

  async refresh() {
    panelLoading(this.element);
    try {
      const [{ enemies }, state] = await Promise.all([worldApi.listNpcs(), progressionApi.getState()]);
      this.activeAge ??= state.age.code;
      // Lairs live on the map: 35 more rows here would bury the camps.
      this.render(enemies.filter((npc) => npc.kind !== 'LAIR'), state);
    } catch (error) {
      const message = error instanceof ApiRequestError ? error.message : t('Không thể tải danh sách NPC');
      showToast(message, 'error');
      panelError(this.element, message, () => void this.refresh());
    }
  }

  private render(enemies: NPCEnemySummary[], state: ProgressionState) {
    const scrollTop = this.element.scrollTop;
    this.element.innerHTML = '';
    this.element.appendChild(this.buildHeader());
    const body = el('div', { className: 'side-panel-body' });

    const tabs = el('div', { className: 'unit-tabs' });
    for (const age of state.ages) {
      if (!enemies.some((npc) => npc.age === age.code)) continue;
      const tab = el('button', { className: `unit-tab${age.code === this.activeAge ? ' active' : ''}`, text: age.name });
      tab.addEventListener('click', () => {
        this.activeAge = age.code;
        this.render(enemies, state);
      });
      tabs.appendChild(tab);
    }
    body.appendChild(tabs);

    const shown = enemies.filter((npc) => npc.age === this.activeAge);
    if (shown.length === 0) {
      body.appendChild(el('div', { className: 'empty-state', text: t('Không có NPC nào') }));
    }

    for (const npc of shown) {
      const item = el('div', { className: 'list-item unit-row' });
      const info = el('div', { className: 'list-item-info' });
      info.appendChild(el('h4', { text: `${npc.name} (${npcLevelLabel(npc)})` }));

      appendCampInfo(info, npc);
      if (npc.distance !== null && npc.secondsOneWay !== null) {
        info.appendChild(el('p', { className: 'unit-subtitle', text: t('Cách {0} ô · hành quân {1} mỗi chiều', formatNumber(npc.distance), formatDuration(npc.secondsOneWay)) }));
      }

      const action = el('div', { className: 'list-item-action' });
      const cooling = npc.cooldownRemainingSeconds > 0;
      const attackBtn = el('button', {
        className: 'small-btn primary',
        text: cooling ? t('Tập hợp lại: {0}', formatDuration(npc.cooldownRemainingSeconds)) : t('Xem trên bản đồ'),
      }) as HTMLButtonElement;
      attackBtn.disabled = cooling;
      attackBtn.addEventListener('click', () => eventBus.emit('map:focus-camp', { campId: npc.id }));
      action.appendChild(attackBtn);

      item.appendChild(info);
      item.appendChild(action);
      body.appendChild(item);
    }

    this.element.appendChild(body);
    this.element.scrollTop = scrollTop;

    this.stopPolling();
    if (shown.some((npc) => npc.cooldownRemainingSeconds > 0)) {
      this.pollHandle = window.setTimeout(() => void this.refresh(), 5000);
    }
  }

  private stopPolling() {
    if (this.pollHandle !== null) {
      window.clearTimeout(this.pollHandle);
      this.pollHandle = null;
    }
  }

  show() {
    void revealPanel(this.element, () => this.refresh());
  }

  hide() {
    this.element.classList.remove('visible');
    this.stopPolling();
  }
}
