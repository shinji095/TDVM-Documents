import { panelHeader, panelError, panelLoading, revealPanel } from '../components/panel';
import { el, formatDuration } from '../dom';
import { progressionApi, type Technology } from '../../services/api/progression-api';
import { ApiRequestError } from '../../services/api/api-client';
import { showToast } from '../components/Toast';
import { requirementList } from '../components/requirements';
import { artFrame, techArt } from '../art';
import { BUILDING_LABELS, RESOURCE_LABELS, type ResourceCode } from '../../types/game.types';
import { eventBus } from '../../app/event-bus';
import { t } from '../../i18n';

export interface ResearchPanelOptions {
  onClose: () => void;
}

export class ResearchPanel {
  readonly element: HTMLElement;
  private options: ResearchPanelOptions;
  private pendingFocus: string | null = null;

  constructor(options: ResearchPanelOptions) {
    this.options = options;
    this.element = el('div', { className: 'side-panel research-panel', attrs: { 'data-panel': 'research' } });
  }

  async refresh() {
    panelLoading(this.element);
    try {
      const { technologies, queue } = await progressionApi.getResearch();
      this.render(technologies, queue !== null);
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : t('Không thể tải nghiên cứu'), 'error');
      panelError(this.element, error instanceof ApiRequestError ? error.message : t('Không thể tải nghiên cứu'), () => void this.refresh());
    }
  }

  private render(technologies: Technology[], busy: boolean) {
    const scrollTop = this.element.scrollTop;
    this.element.innerHTML = '';
    const header = panelHeader(t('Nghiên Cứu'), () => this.options.onClose(), 'action-research');
    const body = el('div', { className: 'side-panel-body' });

    const groups = [...new Set(technologies.map((tech) => tech.building))];
    for (const building of groups) {
      body.appendChild(el('h4', { className: 'panel-group', text: BUILDING_LABELS[building] ?? building, attrs: { 'data-building': building } }));
      for (const tech of technologies.filter((candidate) => candidate.building === building)) {
        body.appendChild(this.item(tech, busy));
      }
    }
    this.element.appendChild(header);
    this.element.appendChild(body);
    this.element.scrollTop = scrollTop;
    if (this.pendingFocus) {
      body.querySelector(`[data-building="${this.pendingFocus}"]`)?.scrollIntoView({ block: 'start' });
      this.pendingFocus = null;
    }
  }

  /** Opened from a research building: start at that building's own technologies. */
  focusBuilding(code: string) {
    this.pendingFocus = code;
  }

  private item(tech: Technology, busy: boolean): HTMLElement {
    const item = el('div', { className: 'list-item art-row' });
    item.appendChild(artFrame(techArt(tech), { portrait: Boolean(tech.art), rarity: tech.art ? 'purple' : tech.level >= tech.maxLevel ? 'gold' : 'white', badge: String(tech.level) }));
    const info = el('div', { className: 'list-item-info' });
    info.appendChild(el('h4', { text: tech.name }));
    const track = el('div', { className: 'art-progress', attrs: { title: t('Cấp {0}/{1}', tech.level, tech.maxLevel) } });
    const fill = el('div');
    fill.style.width = `${(tech.level / tech.maxLevel) * 100}%`;
    track.appendChild(fill);
    info.appendChild(track);
    info.appendChild(el('p', { text: tech.description }));
    if (tech.cost) {
      const costRow = el('div', { className: 'cost-row' });
      for (const [code, amount] of Object.entries(tech.cost)) {
        costRow.appendChild(el('span', { className: 'cost-chip', text: `${RESOURCE_LABELS[code as ResourceCode] ?? code}: ${amount}` }));
      }
      info.appendChild(costRow);
      info.appendChild(el('p', { text: t('Thời gian: {0}', formatDuration(tech.duration ?? 0)) }));
    }
    if (!tech.canResearch && tech.requirements.length) {
      info.appendChild(requirementList(tech.requirements, true));
    }
    const action = el('div', { className: 'list-item-action' });
    const button = el('button', { className: 'small-btn primary', text: tech.cost ? t('Nghiên cứu') : t('Tối đa') }) as HTMLButtonElement;
    button.disabled = busy || !tech.canResearch;
    button.addEventListener('click', () => void this.start(tech.code, button));
    action.appendChild(button);
    item.appendChild(info);
    item.appendChild(action);
    return item;
  }

  private async start(code: string, button: HTMLButtonElement) {
    button.disabled = true;
    try {
      await progressionApi.startResearch(code);
      showToast(t('Đã bắt đầu nghiên cứu!'), 'success');
      eventBus.emit('progress:refresh', undefined);
      await this.refresh();
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : t('Không thể nghiên cứu'), 'error');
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
