import { panelHeader, panelError, panelLoading, revealPanel } from '../components/panel';
import { RESOURCE_LABELS } from '../../types/game.types';
import { el, formatNumber } from '../dom';
import { questApi } from '../../services/api/quest-api';
import { ApiRequestError } from '../../services/api/api-client';
import { showToast } from '../components/Toast';
import type { QuestEntry } from '../../types/api.types';
import { t } from '../../i18n';

export interface QuestPanelOptions {
  onClose: () => void;
  onRewardClaimed?: () => void;
}

/** Quest objectives and rewards come from the config as codes; these are what the player reads. */
export const OBJECTIVE_LABELS: Record<string, string> = {
  SELECT_CIVILIZATION: t('Chọn nền văn minh'),
  BUILD: t('Xây dựng'),
  UPGRADE: t('Nâng cấp'),
  COLLECT: t('Thu thập'),
  TRAIN: t('Huấn luyện'),
  DEFEAT_NPC: t('Đánh bại trại'),
  REACH_PLAYER_LEVEL: t('Đạt cấp'),
};

const REWARD_LABELS: Record<string, string> = { ...RESOURCE_LABELS, EXP: t('Kinh nghiệm') };

export class QuestPanel {
  readonly element: HTMLElement;
  private options: QuestPanelOptions;

  constructor(options: QuestPanelOptions) {
    this.options = options;
    this.element = el('div', { className: 'side-panel quest-panel', attrs: { 'data-panel': 'quest' } });
    this.renderLoading();
  }

  private buildHeader(): HTMLElement {
    const header = panelHeader(t('Nhiệm Vụ'), () => this.options.onClose(), 'action-quest');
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
      const { quests } = await questApi.getAll();
      this.render(quests);
    } catch (error) {
      const message = error instanceof ApiRequestError ? error.message : t('Không thể tải nhiệm vụ');
      showToast(message, 'error');
      panelError(this.element, message, () => void this.refresh());
    }
  }

  private render(quests: QuestEntry[]) {
    const scrollTop = this.element.scrollTop;
    this.element.innerHTML = '';
    this.element.appendChild(this.buildHeader());
    const body = el('div', { className: 'side-panel-body' });

    const visibleQuests = quests.filter((q) => q.status !== 'CLAIMED' || true); // show all, claimed included for history
    if (visibleQuests.length === 0) {
      body.appendChild(el('div', { className: 'empty-state', text: t('Chưa có nhiệm vụ nào') }));
    }

    for (const quest of visibleQuests) {
      const statusClass = quest.status === 'COMPLETED' ? 'completed' : quest.status === 'CLAIMED' ? 'claimed' : '';
      const item = el('div', { className: `list-item quest-item ${statusClass}` });

      const info = el('div', { className: 'list-item-info' });
      const titleRow = el('div', { className: 'quest-heading' });
      titleRow.appendChild(el('h4', { text: quest.name }));
      titleRow.appendChild(el('span', { className: 'quest-status', text: this.statusLabel(quest.status) }));
      info.appendChild(titleRow);
      info.appendChild(el('p', { text: quest.description }));

      for (const progress of quest.progress) {
        const pct = progress.target > 0 ? Math.min(100, (progress.current / progress.target) * 100) : 0;
        const progressWrap = el('div', { className: 'quest-progress' });
        progressWrap.appendChild(el('p', { text: `${OBJECTIVE_LABELS[progress.type] ?? progress.type}: ${progress.current}/${progress.target}` }));
        const bar = el('div', { className: 'progress-bar-outer' });
        const inner = el('div', { className: 'progress-bar-inner', attrs: { style: `width:${pct}%` } });
        bar.appendChild(inner);
        progressWrap.appendChild(bar);
        info.appendChild(progressWrap);
      }

      const rewards = el('div', { className: 'cost-row' });
      for (const [code, amount] of Object.entries(quest.rewards)) {
        rewards.appendChild(el('span', { className: 'cost-chip', text: `${REWARD_LABELS[code] ?? code} +${formatNumber(amount)}` }));
      }
      info.appendChild(rewards);

      const action = el('div', { className: 'list-item-action' });
      if (quest.status === 'COMPLETED') {
        const claimBtn = el('button', { className: 'small-btn primary', text: t('Nhận thưởng') }) as HTMLButtonElement;
        claimBtn.addEventListener('click', () => void this.handleClaim(quest.questCode, claimBtn));
        action.appendChild(claimBtn);
      }

      item.appendChild(info);
      item.appendChild(action);
      body.appendChild(item);
    }

    this.element.appendChild(body);
    this.element.scrollTop = scrollTop;
  }

  private statusLabel(status: string): string {
    if (status === 'ACTIVE') return t('Đang làm');
    if (status === 'COMPLETED') return t('Hoàn thành');
    if (status === 'CLAIMED') return t('Đã nhận');
    return status;
  }

  private async handleClaim(questCode: string, button: HTMLButtonElement) {
    button.disabled = true;
    try {
      await questApi.claim(questCode);
      showToast(t('Đã nhận thưởng nhiệm vụ!'), 'success');
      await this.refresh();
      this.options.onRewardClaimed?.();
    } catch (error) {
      const message = error instanceof ApiRequestError ? error.message : t('Không thể nhận thưởng');
      showToast(message, 'error');
      button.disabled = false;
    }
  }

  show() {
    void revealPanel(this.element, () => this.refresh());
  }

  hide() {
    this.element.classList.remove('visible');
  }
}
