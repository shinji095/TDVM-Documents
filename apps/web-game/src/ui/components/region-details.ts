import { el, formatDuration, formatNumber } from '../dom';
import { showToast } from './Toast';
import { requirementList } from './requirements';
import { BuildingCard } from './BuildingCard';
import { iconMarkup, type IconName } from '../icons';
import { buildingPreview } from '../art';
import { buildingApi } from '../../services/api/building-api';
import { ApiRequestError } from '../../services/api/api-client';
import { eventBus } from '../../app/event-bus';
import type { ProgressionState } from '../../services/api/progression-api';
import type { RegionDeposit, RegionOverview } from '../../services/api/region-api';
import { BUILDING_LABELS, RESOURCE_LABELS, type ResourceCode } from '../../types/game.types';
import { t } from '../../i18n';

const RESOURCE_ICONS: Record<ResourceCode, IconName> = {
  GOLD: 'resource-gold',
  WOOD: 'resource-wood',
  STONE: 'resource-stone',
  FOOD: 'resource-food',
};
const MINE_ORDER = ['SAWMILL', 'QUARRY', 'FARM', 'GOLD_MINE'];

/** Mines of each kind built, against what the Town Hall allows. */
export function mineSummary(data: RegionOverview): HTMLElement {
  const box = el('section', { className: 'region-mines' });
  box.appendChild(el('h4', { className: 'panel-group', text: t('Mỏ tài nguyên · tối đa {0} mỗi loại', data.mines.perType) }));
  const grid = el('div', { className: 'region-mine-grid' });
  for (const code of MINE_ORDER) {
    const count = data.mines.counts[code] ?? 0;
    const cell = el('div', { className: `region-mine${count >= data.mines.perType ? ' full' : ''}` });
    cell.appendChild(el('span', { className: 'region-mine-name', text: BUILDING_LABELS[code] ?? code }));
    cell.appendChild(el('span', { className: 'region-mine-count', text: `${count}/${data.mines.perType}` }));
    grid.appendChild(cell);
  }
  box.appendChild(grid);
  if (data.mines.nextAt !== null) {
    box.appendChild(el('p', { className: 'unit-subtitle', text: t('Tòa Thị Chính cấp {0} mở thêm 1 mỏ mỗi loại (hiện cấp {1}).', data.mines.nextAt, data.mines.townHallLevel) }));
  }
  return box;
}

/**
 * A plot around the city: its mine's upgrade if one stands there, or what building one costs.
 * `onChanged` runs after anything is started, so the map can redraw; `destroy` lets go of the card.
 */
export function depositDetails(deposit: RegionDeposit, data: RegionOverview, state: ProgressionState | null, onChanged: () => void): { element: HTMLElement; destroy: () => void } {
  const box = el('section', { className: 'region-selected' });
  const name = BUILDING_LABELS[deposit.buildingCode] ?? deposit.buildingCode;
  const resource = (RESOURCE_LABELS[deposit.resource] ?? deposit.resource).toLowerCase();
  if (!data.permissions?.canInteract) {
    box.appendChild(el('p', { text: t('Chỉ chủ thành được tương tác với mỏ và quái này.') }));
    return { element: box, destroy: () => {} };
  }
  if (deposit.building) {
    // The same card the city's buildings use, inline here.
    const card = new BuildingCard({ onClose: () => card.hide(), onUpgraded: onChanged });
    card.element.classList.add('inline');
    card.show(deposit.building.id);
    box.appendChild(el('p', { className: 'unit-subtitle', text: t('Khai thác {0} cho thành của bạn.', resource) }));
    box.appendChild(card.element);
    return { element: box, destroy: () => card.destroy() };
  }

  const row = el('div', { className: 'list-item art-row' });
  row.appendChild(buildingPreview(deposit.buildingCode, { size: 'large', rarity: 'gold' }));
  const info = el('div', { className: 'list-item-info' });
  info.appendChild(el('h4', { text: t('Mỏ {0} trống', resource) }));
  const definition = state?.buildings.find((building) => building.code === deposit.buildingCode);
  const build = el('button', { className: 'small-btn primary', text: t('Xây {0}', name) }) as HTMLButtonElement;
  build.disabled = !definition;
  if (!definition) info.appendChild(el('p', { text: t('Tải lại dữ liệu xây dựng trước khi xây mỏ.') }));
  if (definition) {
    const costs = el('div', { className: 'cost-row' });
    for (const [code, amount] of Object.entries(definition.cost)) {
      if (amount <= 0) continue;
      const chip = el('span', { className: 'cost-chip', attrs: { title: RESOURCE_LABELS[code as ResourceCode] ?? code } });
      chip.appendChild(el('span', { className: 'icon', html: iconMarkup(RESOURCE_ICONS[code as ResourceCode] ?? 'resource-gold') }));
      chip.appendChild(document.createTextNode(` ${formatNumber(amount)}`));
      costs.appendChild(chip);
    }
    info.appendChild(costs);
    info.appendChild(el('p', { text: t('Thời gian: {0}', formatDuration(definition.duration)) }));
    const full = (data.mines.counts[deposit.buildingCode] ?? 0) >= data.mines.perType;
    if (full) {
      info.appendChild(el('p', { className: 'unit-subtitle warn', text: data.mines.nextAt !== null ? t('Đã đủ {0} mỏ loại này. Cần Tòa Thị Chính cấp {1}.', data.mines.perType, data.mines.nextAt) : t('Đã đủ số mỏ tối đa.') }));
    } else if (!definition.canBuild) {
      info.appendChild(requirementList(definition.requirements, true));
    }
    const busy = state?.queues.construction !== null;
    if (busy) info.appendChild(el('p', { className: 'unit-subtitle', text: t('Đội thợ đang bận với công trình khác.') }));
    build.disabled = full || !definition.canBuild || busy;
  }
  build.addEventListener('click', () => {
    build.disabled = true;
    // Plots are named by their place in the Region; the server knows where that is.
    void buildingApi.build(deposit.buildingCode, deposit.x, deposit.y, deposit.worldSpotId).then(() => {
      showToast(t('Bắt đầu xây {0}', name), 'success');
      eventBus.emit('progress:refresh', undefined);
      onChanged();
    }).catch((error: unknown) => {
      build.disabled = false;
      showToast(error instanceof ApiRequestError ? error.message : t('Không thể xây'), 'error');
    });
  });
  row.appendChild(info);
  const action = el('div', { className: 'list-item-action' });
  action.appendChild(build);
  row.appendChild(action);
  box.appendChild(row);
  return { element: box, destroy: () => {} };
}
