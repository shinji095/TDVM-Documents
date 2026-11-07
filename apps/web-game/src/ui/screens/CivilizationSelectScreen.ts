import { el, getUiRoot } from '../dom';
import { civilizationApi } from '../../services/api/civilization-api';
import { playerApi } from '../../services/api/player-api';
import { ApiRequestError } from '../../services/api/api-client';
import { showToast } from '../components/Toast';
import type { CivilizationSummary } from '../../types/api.types';
import { t } from '../../i18n';

export interface CivilizationSelectOptions {
  onSelected: () => void;
}

export class CivilizationSelectScreen {
  private root: HTMLElement;
  private options: CivilizationSelectOptions;

  constructor(options: CivilizationSelectOptions) {
    this.options = options;
    this.root = el('div', { className: 'civ-select-screen' });
    getUiRoot().appendChild(this.root);
    void this.load();
  }

  destroy() {
    this.root.remove();
  }

  private async load() {
    this.root.innerHTML = t('<div class="loading-screen" style="position: static;">Đang tải danh sách nền văn minh...</div>');
    try {
      const { civilizations } = await civilizationApi.list();
      this.render(civilizations);
    } catch (error) {
      this.root.innerHTML = '';
      const message = error instanceof ApiRequestError ? error.message : t('Không thể tải danh sách');
      this.root.appendChild(el('div', { text: message }));
    }
  }

  private render(civilizations: CivilizationSummary[]) {
    this.root.innerHTML = '';

    const title = el('h1', { text: t('Chọn nền văn minh của bạn') });
    const hint = el('div', {
      className: 'subtitle',
      text: t('Lưu ý: quyết định này không thể thay đổi sau khi chọn.'),
    });
    hint.style.color = '#ccc';

    const grid = el('div', { className: 'civ-grid' });

    for (const civ of civilizations) {
      const card = el('div', { className: 'civ-card' });
      const nameEl = el('h3', { text: `${civ.name} (${civ.code})` });
      const descEl = el('p', { text: civ.description ?? '' });
      card.appendChild(nameEl);
      card.appendChild(descEl);
      card.addEventListener('click', () => void this.handleSelect(civ));
      grid.appendChild(card);
    }

    this.root.appendChild(title);
    this.root.appendChild(hint);
    this.root.appendChild(grid);
  }

  private async handleSelect(civ: CivilizationSummary) {
    try {
      await playerApi.selectCivilization(civ.id);
      showToast(t('Đã chọn {0}! Thành phố của bạn đã được thiết lập.', civ.name), 'success');
      this.options.onSelected();
    } catch (error) {
      const message = error instanceof ApiRequestError ? error.message : t('Không thể chọn nền văn minh');
      showToast(message, 'error');
    }
  }
}
