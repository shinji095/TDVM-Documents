import { panelHeader, panelError, panelLoading, revealPanel } from '../components/panel';
import { el, formatNumber } from '../dom';
import { progressionApi, type ProgressionState } from '../../services/api/progression-api';
import { ApiRequestError } from '../../services/api/api-client';
import { showToast } from '../components/Toast';
import { requirementList } from '../components/requirements';
import { eventBus } from '../../app/event-bus';
import { t } from '../../i18n';

export interface AgePanelOptions {
  onClose: () => void;
}

export class AgePanel {
  readonly element: HTMLElement;
  private options: AgePanelOptions;

  constructor(options: AgePanelOptions) {
    this.options = options;
    this.element = el('div', { className: 'side-panel age-panel', attrs: { 'data-panel': 'age' } });
  }

  async refresh() {
    panelLoading(this.element);
    try {
      this.render(await progressionApi.getState());
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : t('Không thể tải thời kỳ'), 'error');
      panelError(this.element, error instanceof ApiRequestError ? error.message : t('Không thể tải thời kỳ'), () => void this.refresh());
    }
  }

  private render(state: ProgressionState) {
    const scrollTop = this.element.scrollTop;
    this.element.innerHTML = '';
    const header = panelHeader(t('Thời Đại'), () => this.options.onClose(), 'action-world');
    const body = el('div', { className: 'side-panel-body' });

    const ladder = el('ol', { className: 'age-ladder' });
    state.ages.forEach((age, index) => {
      const row = el('li', { className: index < state.age.index ? 'done' : index === state.age.index ? 'current' : '' });
      row.appendChild(el('strong', { text: age.name }));
      row.appendChild(el('span', { text: t('{0} vinh quang', formatNumber(age.glory)) }));
      ladder.appendChild(row);
    });
    body.appendChild(ladder);
    body.appendChild(el('p', { text: t('Vinh quang hiện có: {0} · Cấp công trình tối đa: {1}', formatNumber(state.glory), state.age.maxBuildingLevel) }));

    if (state.nextAge) {
      body.appendChild(el('h4', { className: 'panel-group', text: t('Tiến lên {0}', state.nextAge.name) }));
      body.appendChild(requirementList(state.nextAge.requirements));
      body.appendChild(el('p', { text: t('Mở khóa: {0}', state.nextAge.unlocks.join(', ')) }));
      const button = el('button', { className: 'btn', text: t('Tiến lên {0}', state.nextAge.name) }) as HTMLButtonElement;
      button.disabled = !state.nextAge.canAdvance;
      button.addEventListener('click', () => void this.advance(button));
      body.appendChild(button);
    } else {
      body.appendChild(el('p', { text: t('Đã đạt thời kỳ cao nhất.') }));
    }
    this.element.appendChild(header);
    this.element.appendChild(body);
    this.element.scrollTop = scrollTop;
  }

  private async advance(button: HTMLButtonElement) {
    button.disabled = true;
    try {
      const result = await progressionApi.advanceAge();
      showToast(t('Đã tiến lên thời kỳ {0}! Hãy nâng Tòa Thị Chính trước.', result.name), 'success');
      eventBus.emit('city:reload', undefined);
      eventBus.emit('progress:refresh', undefined);
      await this.refresh();
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : t('Không thể tiến thời kỳ'), 'error');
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
