import { el, formatDuration } from '../dom';
import { progressionApi, type ProgressionState } from '../../services/api/progression-api';
import { requirementList } from '../components/requirements';
import { RESOURCE_LABELS, BUILDING_LABELS, type ResourceCode } from '../../types/game.types';
import { iconMarkup, type IconName } from '../icons';

const RESOURCE_ICONS: Record<ResourceCode, IconName> = {
  GOLD: 'resource-gold',
  WOOD: 'resource-wood',
  STONE: 'resource-stone',
  FOOD: 'resource-food',
};

export interface BuildMenuPanelOptions {
  onSelectBuilding: (buildingCode: string) => void;
  onClose: () => void;
}

export class BuildMenuPanel {
  readonly element: HTMLElement;
  private options: BuildMenuPanelOptions;

  constructor(options: BuildMenuPanelOptions) {
    this.options = options;
    this.element = el('div', { className: 'side-panel' });
  }

  async refresh() {
    this.render(await progressionApi.getState());
  }

  private render(state: ProgressionState) {
    const scrollTop = this.element.scrollTop;
    this.element.innerHTML = '';

    const header = el('div', { className: 'side-panel-header' });
    header.appendChild(el('h3', { text: 'Xây Dựng Công Trình' }));
    const closeBtn = el('button', { className: 'side-panel-close', text: '✕' });
    closeBtn.addEventListener('click', () => this.options.onClose());
    header.appendChild(closeBtn);

    const body = el('div', { className: 'side-panel-body' });

    for (const building of state.buildings) {
      const item = el('div', { className: 'list-item' });

      const info = el('div', { className: 'list-item-info' });
      info.appendChild(el('h4', { text: `${BUILDING_LABELS[building.code] ?? building.code} (${building.count}/${building.limit})` }));

      const costRow = el('div', { className: 'cost-row' });
      for (const [resCode, amount] of Object.entries(building.cost)) {
        if (amount <= 0) continue;
        const code = resCode as ResourceCode;
        const chip = el('span', { className: 'cost-chip' });
        chip.appendChild(el('span', { className: 'icon', html: iconMarkup(RESOURCE_ICONS[code] ?? 'resource-gold') }));
        chip.appendChild(document.createTextNode(` ${amount}`));
        chip.title = RESOURCE_LABELS[code] ?? resCode;
        costRow.appendChild(chip);
      }
      info.appendChild(costRow);
      info.appendChild(el('p', { text: `Thời gian: ${formatDuration(building.duration)}` }));
      if (!building.canBuild) {
        info.appendChild(requirementList(building.requirements, true));
        if (building.count >= building.limit) info.appendChild(el('p', { text: 'Đã đạt số lượng tối đa.' }));
      }

      const action = el('div', { className: 'list-item-action' });
      const buildBtn = el('button', { className: 'small-btn primary', text: building.canBuild ? 'Chọn vị trí' : 'Khóa' }) as HTMLButtonElement;
      buildBtn.disabled = !building.canBuild || state.queues.construction !== null;
      buildBtn.addEventListener('click', () => this.options.onSelectBuilding(building.code));
      action.appendChild(buildBtn);

      item.appendChild(info);
      item.appendChild(action);
      body.appendChild(item);
    }

    this.element.appendChild(header);
    this.element.appendChild(body);
    this.element.scrollTop = scrollTop;
  }

  show() {
    this.element.classList.add('visible');
    void this.refresh();
  }

  hide() {
    this.element.classList.remove('visible');
  }
}
