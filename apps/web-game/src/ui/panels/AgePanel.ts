import { el, formatNumber } from '../dom';
import { progressionApi, type ProgressionState } from '../../services/api/progression-api';
import { ApiRequestError } from '../../services/api/api-client';
import { showToast } from '../components/Toast';
import { requirementList } from '../components/requirements';
import { eventBus } from '../../app/event-bus';

export interface AgePanelOptions {
  onClose: () => void;
}

export class AgePanel {
  readonly element: HTMLElement;
  private options: AgePanelOptions;

  constructor(options: AgePanelOptions) {
    this.options = options;
    this.element = el('div', { className: 'side-panel' });
  }

  async refresh() {
    try {
      this.render(await progressionApi.getState());
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : 'Không thể tải thời kỳ', 'error');
    }
  }

  private render(state: ProgressionState) {
    const scrollTop = this.element.scrollTop;
    this.element.innerHTML = '';
    const header = el('div', { className: 'side-panel-header' });
    header.appendChild(el('h3', { text: 'Thời Kỳ' }));
    const closeBtn = el('button', { className: 'side-panel-close', text: '✕' });
    closeBtn.addEventListener('click', () => this.options.onClose());
    header.appendChild(closeBtn);
    const body = el('div', { className: 'side-panel-body' });

    const ladder = el('ol', { className: 'age-ladder' });
    state.ages.forEach((age, index) => {
      const row = el('li', { className: index < state.age.index ? 'done' : index === state.age.index ? 'current' : '' });
      row.appendChild(el('strong', { text: age.name }));
      row.appendChild(el('span', { text: `${formatNumber(age.glory)} vinh quang` }));
      ladder.appendChild(row);
    });
    body.appendChild(ladder);
    body.appendChild(el('p', { text: `Vinh quang hiện có: ${formatNumber(state.glory)} · Cấp công trình tối đa: ${state.age.maxBuildingLevel}` }));

    if (state.nextAge) {
      body.appendChild(el('h4', { className: 'panel-group', text: `Tiến lên ${state.nextAge.name}` }));
      body.appendChild(requirementList(state.nextAge.requirements));
      body.appendChild(el('p', { text: `Mở khóa: ${state.nextAge.unlocks.join(', ')}` }));
      const button = el('button', { className: 'btn', text: `Tiến lên ${state.nextAge.name}` }) as HTMLButtonElement;
      button.disabled = !state.nextAge.canAdvance;
      button.addEventListener('click', () => void this.advance(button));
      body.appendChild(button);
    } else {
      body.appendChild(el('p', { text: 'Đã đạt thời kỳ cao nhất.' }));
    }
    this.element.appendChild(header);
    this.element.appendChild(body);
    this.element.scrollTop = scrollTop;
  }

  private async advance(button: HTMLButtonElement) {
    button.disabled = true;
    try {
      const result = await progressionApi.advanceAge();
      showToast(`Đã tiến lên thời kỳ ${result.name}! Hãy nâng Tòa Thị Chính trước.`, 'success');
      eventBus.emit('city:reload', undefined);
      eventBus.emit('progress:refresh', undefined);
      await this.refresh();
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : 'Không thể tiến thời kỳ', 'error');
      button.disabled = false;
    }
  }

  show() {
    this.element.classList.add('visible');
    void this.refresh();
  }

  hide() {
    this.element.classList.remove('visible');
  }
}
