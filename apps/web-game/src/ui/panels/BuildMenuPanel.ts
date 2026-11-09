import { panelHeader, panelError, panelLoading, revealPanel } from '../components/panel';
import { el, formatDuration } from '../dom';
import { progressionApi, type ProgressionState } from '../../services/api/progression-api';
import { requirementList } from '../components/requirements';
import { RESOURCE_LABELS, BUILDING_LABELS, type ResourceCode } from '../../types/game.types';
import { iconMarkup, type IconName } from '../icons';
import { buildingPreview } from '../art';
import { t } from '../../i18n';

const RESOURCE_ICONS: Record<ResourceCode, IconName> = {
  GOLD: 'resource-gold',
  WOOD: 'resource-wood',
  STONE: 'resource-stone',
  FOOD: 'resource-food',
};

export interface BuildMenuPanelOptions {
  onSelectBuilding: (buildingCode: string, instant: boolean) => void;
  onClose: () => void;
  /** Mines are built on the Region's plots, not in the city. */
  onOpenRegion?: () => void;
}

export class BuildMenuPanel {
  readonly element: HTMLElement;
  private options: BuildMenuPanelOptions;

  constructor(options: BuildMenuPanelOptions) {
    this.options = options;
    this.element = el('div', { className: 'side-panel build-panel', attrs: { 'data-panel': 'build' } });
  }

  async refresh() {
    panelLoading(this.element);
    try { this.render(await progressionApi.getState()); } catch { panelError(this.element, t('Không thể tải công trình'), () => void this.refresh()); }
  }

  private render(state: ProgressionState) {
    const scrollTop = this.element.scrollTop;
    this.element.innerHTML = '';

    const header = panelHeader(t('Xây Dựng Công Trình'), () => this.options.onClose(), 'action-build');

    const body = el('div', { className: 'side-panel-body' });

    const groups: [string, typeof state.buildings][] = [
      [t('Công trình'), state.buildings.filter((building) => !building.instant && building.area !== 'REGION')],
      [t('Phòng thủ: bấm hoặc kéo để xây theo ý bạn'), state.buildings.filter((building) => building.instant)],
    ];
    for (const [title, buildings] of groups) {
      if (buildings.length) body.appendChild(el('h4', { className: 'panel-group', text: title }));
      for (const building of buildings) body.appendChild(this.row(building, state));
    }
    const mines = state.buildings.filter((building) => building.area === 'REGION');
    if (mines.length) {
      body.appendChild(el('h4', { className: 'panel-group', text: t('Mỏ tài nguyên: xây trên các mỏ ngoài Vùng') }));
      for (const building of mines) body.appendChild(this.row(building, state, true));
    }

    this.element.appendChild(header);
    this.element.appendChild(body);
    this.element.scrollTop = scrollTop;
  }

  private row(building: ProgressionState['buildings'][number], state: ProgressionState, inRegion = false): HTMLElement {
      const item = el('div', { className: 'list-item art-row' });
      const built = building.count >= building.limit;
      item.appendChild(buildingPreview(building.code, { size: 'large', dim: !building.canBuild && !built, rarity: building.canBuild ? 'gold' : 'white', badge: `${building.count}/${building.limit}` }));

      const info = el('div', { className: 'list-item-info' });
      info.appendChild(el('h4', { text: BUILDING_LABELS[building.code] ?? building.code }));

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
      info.appendChild(el('p', { text: building.instant ? t('Xây ngay, không cần chờ') : t('Thời gian: {0}', formatDuration(building.duration)) }));
      if (!building.canBuild) {
        info.appendChild(requirementList(building.requirements, true));
      }

      const action = el('div', { className: 'list-item-action' });
      const buildBtn = el('button', { className: 'small-btn primary', text: building.canBuild ? t('Chọn vị trí') : built ? t('Đã xây') : t('Khóa') }) as HTMLButtonElement;
      if (inRegion) {
        // Which plot is the player's choice, on the Region map.
        buildBtn.textContent = t('Ra Vùng');
        buildBtn.addEventListener('click', () => this.options.onOpenRegion?.());
      } else {
        buildBtn.disabled = !building.canBuild || (!building.instant && state.queues.construction !== null);
        buildBtn.addEventListener('click', () => this.options.onSelectBuilding(building.code, building.instant));
      }
      action.appendChild(buildBtn);

      item.appendChild(info);
      item.appendChild(action);
      return item;
  }

  show() {
    void revealPanel(this.element, () => this.refresh());
  }

  hide() {
    this.element.classList.remove('visible');
  }
}
