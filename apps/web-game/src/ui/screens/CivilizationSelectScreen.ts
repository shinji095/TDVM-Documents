import { el, getUiRoot } from '../dom';
import { civilizationApi } from '../../services/api/civilization-api';
import { playerApi } from '../../services/api/player-api';
import { civilizationIllustration } from '../../game/art/asset-urls';
import { ApiRequestError } from '../../services/api/api-client';
import { showToast } from '../components/Toast';
import type { CivilizationSummary, Gender } from '../../types/api.types';
import { t } from '../../i18n';

export interface CivilizationSelectOptions { onSelected: () => void }
const CIVILIZATION_COPY: Record<string, [string, string]> = {
  ROME: ['La Mã', 'Những đạo quân kỷ luật dưới ngọn cờ đại bàng.'],
  EGYPT: ['Ai Cập', 'Một đế chế bên dòng sông và những ngôi đền cổ.'],
  PERSIA: ['Ba Tư', 'Những đoàn lữ hành và chiến binh từ phương Đông.'],
  ZHONGGUO: ['Trung Hoa', 'Thành lũy, cung thủ và truyền thống ngàn năm.'],
};

export class CivilizationSelectScreen {
  private root: HTMLElement;
  private selected: CivilizationSummary | null = null;
  private gender: Gender = 'FEMALE';
  private busy = false;

  constructor(private options: CivilizationSelectOptions) {
    this.root = el('div', { className: 'civ-select-screen' });
    getUiRoot().appendChild(this.root);
    void this.load();
  }
  destroy() { this.root.remove(); }

  private async load() {
    this.root.replaceChildren(el('p', { text: t('Đang tải danh sách nền văn minh...'), attrs: { role: 'status' } }));
    try {
      const { civilizations } = await civilizationApi.list();
      this.render(civilizations);
    } catch (error) {
      this.root.replaceChildren();
      this.showError(error instanceof ApiRequestError ? error.message : t('Không thể tải danh sách'));
      const retry = el('button', { className: 'btn civ-confirm', text: t('Thử lại') });
      retry.addEventListener('click', () => void this.load());
      this.root.appendChild(retry);
    }
  }

  private render(civilizations: CivilizationSummary[]) {
    this.root.replaceChildren();
    this.root.append(el('h1', { text: t('Chọn nền văn minh của bạn') }), el('p', { className: 'subtitle', text: t('Lưu ý: quyết định này không thể thay đổi sau khi chọn.') }));
    const grid = el('div', { className: 'civ-grid', attrs: { role: 'group', 'aria-label': t('Nền văn minh') } });
    const confirm = el('button', { className: 'btn civ-confirm', text: t('Chọn một nền văn minh'), attrs: { type: 'button' } });
    confirm.disabled = true;
    for (const civ of civilizations.filter(civ => civ.isActive !== false)) {
      const [name, description] = CIVILIZATION_COPY[civ.code] ?? [civ.name, civ.description ?? ''];
      const card = el('button', { className: 'civ-card', attrs: { type: 'button', 'aria-pressed': 'false', 'data-civilization': civ.code } });
      const art = civilizationIllustration(civ.code);
      if (art) card.appendChild(el('img', { attrs: { src: art, alt: '', width: '512', height: '512' } }));
      const copy = el('span', { className: 'civ-card-copy' });
      copy.append(el('span', { className: 'civ-card-name', text: t(name) }), el('span', { className: 'civ-card-description', text: civ.description || t(description) }));
      card.appendChild(copy);
      card.addEventListener('click', () => {
        if (this.busy) return;
        this.selected = civ;
        grid.querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed', String(button === card)));
        confirm.disabled = false;
        confirm.textContent = t('Bắt đầu với {0}', t(name));
      });
      grid.appendChild(card);
    }
    confirm.addEventListener('click', () => void this.handleSelect(confirm));
    this.root.append(grid, this.genderPicker(), confirm);
  }

  private genderPicker() {
    const group = el('div', { className: 'civ-gender', attrs: { role: 'group', 'aria-label': t('Giới tính anh hùng chính') } });
    group.appendChild(el('span', { text: t('Anh hùng chính') }));
    for (const [value, label] of [['FEMALE', t('Nữ')], ['MALE', t('Nam')]] as [Gender, string][]) {
      const button = el('button', { className: 'small-btn', text: label, attrs: { type: 'button', 'aria-pressed': String(value === this.gender), 'data-gender': value } });
      button.addEventListener('click', () => {
        if (this.busy) return;
        this.gender = value;
        group.querySelectorAll('button').forEach(other => other.setAttribute('aria-pressed', String(other === button)));
      });
      group.appendChild(button);
    }
    return group;
  }

  private showError(message: string) {
    this.root.querySelector('.civ-select-error')?.remove();
    this.root.appendChild(el('p', { className: 'civ-select-error', text: message, attrs: { role: 'alert' } }));
  }

  private async handleSelect(confirm: HTMLButtonElement) {
    if (!this.selected || this.busy) return;
    this.busy = true;
    confirm.disabled = true;
    const label = confirm.textContent;
    confirm.textContent = t('Đang thiết lập thành phố...');
    this.root.setAttribute('aria-busy', 'true');
    try {
      await playerApi.selectCivilization(this.selected.id, this.gender);
      showToast(t('Đã chọn {0}! Thành phố của bạn đã được thiết lập.', this.selected.name), 'success');
      this.options.onSelected();
    } catch (error) {
      this.showError(error instanceof ApiRequestError ? error.message : t('Không thể chọn nền văn minh'));
      confirm.disabled = false;
      confirm.textContent = label;
    } finally {
      this.busy = false;
      this.root.removeAttribute('aria-busy');
    }
  }
}
