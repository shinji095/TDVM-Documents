import { panelHeader, panelError, panelLoading, revealPanel } from '../components/panel';
import { el, formatDuration, formatNumber } from '../dom';
import { portraitUrl, unitArtName } from '../../game/art/unit-art';
import { progressionApi, type ProgressionState, type TrainableUnit } from '../../services/api/progression-api';
import { requirementList } from '../components/requirements';
import { armyApi } from '../../services/api/army-api';
import { ApiRequestError } from '../../services/api/api-client';
import { showToast } from '../components/Toast';
import { eventBus } from '../../app/event-bus';
import { RESOURCE_LABELS, UNIT_LABELS, UNIT_LINES, UNIT_TIER_NAMES } from '../../types/game.types';
import type { ArmyResponse, TrainingQueueEntry } from '../../types/api.types';
import { t } from '../../i18n';

/** The tab a training building opens on. */
const BUILDING_LINES: Record<string, string> = { BARRACKS: 'foot', ARCHERY_RANGE: 'archer', STABLE: 'cavalry', CASTLE: 'special', ARSENAL: 'siege' };

const TIER_NUMERALS = ['I', 'II', 'III', 'IV', 'V'];
const STAT_ROWS = [['HP', 'hp'], [t('Công'), 'attack'], [t('Thủ'), 'defense']] as const;

export interface ArmyPanelOptions {
  onClose: () => void;
}

export class ArmyPanel {
  readonly element: HTMLElement;
  private options: ArmyPanelOptions;
  private bannerHandle: number | null = null;
  private activeLine = 'foot';
  /** Quantity typed per unit, kept across redraws. */
  private quantities = new Map<string, string>();
  private buildingContext = el('details', { className: 'army-building-context' });

  /** Keep the selected building in the panel's flow instead of floating over recruits. */
  setBuildingContext(card: HTMLElement | null) {
    this.buildingContext.replaceChildren();
    this.buildingContext.open = false;
    this.buildingContext.hidden = !card;
    if (card) {
      this.buildingContext.append(el('summary', { text: t('Thông tin & nâng cấp công trình') }), card);
      this.element.querySelector('.side-panel-body')?.prepend(this.buildingContext);
    }
  }

  constructor(options: ArmyPanelOptions) {
    this.options = options;
    this.element = el('div', { className: 'side-panel army-panel', attrs: { 'data-panel': 'army' } });
    this.renderLoading();
  }

  async refresh() {
    panelLoading(this.element);
    try {
      const [army, queueResp, state] = await Promise.all([armyApi.getAll(), armyApi.getTrainingQueue(), progressionApi.getState()]);
      this.render(army, queueResp.queue, state);
    } catch (error) {
      const message = error instanceof ApiRequestError ? error.message : t('Không thể tải dữ liệu quân đội');
      showToast(message, 'error');
      panelError(this.element, message, () => void this.refresh());
    }
  }

  /** Opened from a training building: start at what that building trains. */
  focusBuilding(code: string) {
    this.activeLine = BUILDING_LINES[code] ?? this.activeLine;
    const body = this.element.querySelector('.side-panel-body');
    if (body) body.scrollTop = 0;
  }

  private renderLoading() {
    this.element.innerHTML = '';
    const header = this.buildHeader();
    const body = el('div', { className: 'side-panel-body' });

    if (this.buildingContext.childElementCount) body.appendChild(this.buildingContext);
    body.appendChild(el('div', { className: 'empty-state', text: t('Đang tải...') }));
    this.element.appendChild(header);
    this.element.appendChild(body);
  }

  private buildHeader(): HTMLElement {
    const header = panelHeader(t('Binh Lính'), () => this.options.onClose(), 'action-army');
    return header;
  }

  private render(army: ArmyResponse, queue: TrainingQueueEntry | null, state: ProgressionState) {
    const scrollTop = this.element.querySelector('.side-panel-body')?.scrollTop ?? 0;
    const focused = this.element.contains(document.activeElement) ? document.activeElement?.getAttribute('data-army-focus') : null;
    this.stopBanner();
    this.element.innerHTML = '';
    const header = this.buildHeader();
    const body = el('div', { className: 'side-panel-body' });

    if (this.buildingContext.childElementCount) body.appendChild(this.buildingContext);

    if (queue) {
      const banner = el('div', { className: 'queue-banner' });
      const name = UNIT_LABELS[queue.unitCode] ?? queue.unitName;
      const update = () => {
        const remaining = Math.max(0, Math.ceil((new Date(queue.completesAt).getTime() - Date.now()) / 1000));
        banner.textContent = t('Đang huấn luyện {0} {1} — còn {2}', queue.quantity, name, formatDuration(remaining));
      };
      update();
      this.bannerHandle = window.setInterval(update, 1000);
      body.appendChild(banner);
    }

    body.appendChild(el('h4', { text: t('Tổng quân: {0} / {1}', formatNumber(army.totalSize), formatNumber(army.maxSize)) }));
    if (army.marching > 0) body.appendChild(el('p', { className: 'unit-subtitle', text: t('Đang hành quân: {0}', formatNumber(army.marching)) }));
    body.appendChild(this.buildLineTabs(army, state, () => this.render(army, queue, state)));

    const quantities = new Map(army.units.map((unit) => [unit.unitCode, unit.quantity]));
    const strongest = {
      hp: Math.max(...state.units.map((unit) => unit.stats.hp)),
      attack: Math.max(...state.units.map((unit) => unit.stats.attack)),
      defense: Math.max(...state.units.map((unit) => unit.stats.defense)),
    };
    const units = state.units.filter((candidate) => candidate.line === this.activeLine);
    const grid = el('div', { className: 'army-unit-grid' });
    for (const unit of units) {
      grid.appendChild(this.buildUnitRow(unit, quantities.get(unit.code) ?? 0, Boolean(queue), strongest));
    }
    if (!units.length) grid.appendChild(el('div', { className: 'empty-state', text: t('Chưa có đơn vị quân thuộc nhóm này.') }));
    body.appendChild(grid);

    this.element.appendChild(header);
    this.element.appendChild(body);
    body.scrollTop = scrollTop;
    if (focused) this.element.querySelector<HTMLElement>(`[data-army-focus="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  }

  private buildLineTabs(army: ArmyResponse, state: ProgressionState, onChange: () => void): HTMLElement {
    const tabs = el('div', { className: 'unit-tabs', attrs: { role: 'group', 'aria-label': t('Binh chủng') } });
    const owned = new Map(army.units.map((unit) => [unit.unitCode, unit.quantity]));
    for (const [line, label] of Object.entries(UNIT_LINES)) {
      const total = state.units
        .filter((unit) => unit.line === line)
        .reduce((sum, unit) => sum + (owned.get(unit.code) ?? 0), 0);
      const tab = el('button', {
        className: `unit-tab${line === this.activeLine ? ' active' : ''}`,
        text: total ? `${label} (${formatNumber(total)})` : label,
        attrs: { 'aria-pressed': String(line === this.activeLine), 'data-army-focus': `line-${line}` },
      });
      tab.addEventListener('click', () => {
        this.activeLine = line;
        onChange();
      });
      tabs.appendChild(tab);
    }
    return tabs;
  }

  private buildUnitRow(unit: TrainableUnit, quantity: number, queueBusy: boolean, strongest: TrainableUnit['stats']): HTMLElement {
    const item = el('div', { className: `unit-card${unit.canTrain ? '' : ' locked'}`, attrs: { 'data-tier': String(unit.tier) } });

    const frame = el('div', { className: 'unit-frame' });
    const url = portraitUrl(unit.art);
    if (url) {
      const image = el('img', { attrs: { src: url, alt: unit.name, draggable: 'false', decoding: 'async' } });
      frame.appendChild(image);
    }
    frame.appendChild(el('span', { className: 'unit-rank', text: TIER_NUMERALS[unit.tier - 1] }));
    if (quantity > 0) frame.appendChild(el('span', { className: 'unit-count', text: formatNumber(quantity) }));
    item.appendChild(frame);

    const info = el('div', { className: 'unit-info' });
    info.appendChild(el('h4', { className: 'unit-name', text: unit.name }));
    // Siege engines aren't a soldier's rank; their tier only orders them.
    const subtitle = el('p', { className: 'unit-subtitle', text: unit.line === 'siege' ? t('Máy công thành') : UNIT_TIER_NAMES[unit.tier - 1] });
    info.appendChild(subtitle);
    if (unit.line !== 'siege') void unitArtName(unit.art).then((name) => {
      if (name) subtitle.textContent = `${UNIT_TIER_NAMES[unit.tier - 1]} · ${name}`;
    });

    const stats = el('div', { className: 'unit-stats' });
    for (const [label, key] of STAT_ROWS) {
      const row = el('div', { className: 'unit-stat' });
      row.appendChild(el('span', { className: 'unit-stat-label', text: label }));
      const track = el('span', { className: 'unit-stat-track' });
      const fill = el('span', { className: 'unit-stat-fill' });
      // Square root, so a tier 1 soldier still shows beside a war elephant.
      fill.style.width = `${Math.sqrt(unit.stats[key] / Math.max(1, strongest[key])) * 100}%`;
      track.appendChild(fill);
      row.appendChild(track);
      row.appendChild(el('span', { className: 'unit-stat-value', text: formatNumber(unit.stats[key]) }));
      stats.appendChild(row);
    }
    info.appendChild(stats);

    if (!unit.canTrain) info.appendChild(requirementList(unit.requirements, true));

    const costRow = el('div', { className: 'cost-row' });
    for (const [resCode, amount] of Object.entries(unit.cost)) {
      costRow.appendChild(
        el('span', { className: 'cost-chip', text: `${RESOURCE_LABELS[resCode as keyof typeof RESOURCE_LABELS] ?? resCode}: ${formatNumber(amount)}` }),
      );
    }
    costRow.appendChild(el('span', { className: 'cost-chip', text: t('{0}/lính', formatDuration(unit.durationPerUnit)) }));
    if (unit.buildingDamage) costRow.appendChild(el('span', { className: 'cost-chip siege-chip', text: t('Phá thành: {0}', formatNumber(unit.buildingDamage)) }));
    if (unit.population > 1) costRow.appendChild(el('span', { className: 'cost-chip', text: t('{0} dân/lính', unit.population) }));
    info.appendChild(costRow);
    item.appendChild(info);
    if (!unit.canTrain) return item;

    const action = el('div', { className: 'unit-action' });
    const qtyInput = el('input', {
      attrs: { type: 'number', min: '1', max: '100', value: this.quantities.get(unit.code) ?? '10', 'aria-label': t('Số lượng {0}', unit.name), 'data-army-focus': `quantity-${unit.code}` },
    }) as HTMLInputElement;
    qtyInput.addEventListener('input', () => this.quantities.set(unit.code, qtyInput.value));
    const trainBtn = el('button', { className: 'small-btn primary', text: t('Huấn luyện'), attrs: { 'data-army-focus': `train-${unit.code}` } });
    trainBtn.disabled = queueBusy;
    trainBtn.addEventListener('click', () => void this.handleTrain(unit.code, qtyInput, trainBtn));
    action.appendChild(qtyInput);
    action.appendChild(trainBtn);
    info.appendChild(action);
    return item;
  }

  private async handleTrain(unitCode: string, qtyInput: HTMLInputElement, button: HTMLButtonElement) {
    const quantity = Math.max(1, Math.min(100, Number(qtyInput.value) || 1));
    button.disabled = true;
    try {
      await armyApi.train(unitCode, quantity);
      showToast(t('Đã bắt đầu huấn luyện!'), 'success');
      eventBus.emit('progress:refresh', undefined);
      await this.refresh();
    } catch (error) {
      const message = error instanceof ApiRequestError ? error.message : t('Không thể huấn luyện quân');
      showToast(message, 'error');
      button.disabled = false;
    }
  }

  private stopBanner() {
    if (this.bannerHandle !== null) {
      window.clearInterval(this.bannerHandle);
      this.bannerHandle = null;
    }
  }

  show() {
    void revealPanel(this.element, () => this.refresh());
  }

  hide() {
    this.element.classList.remove('visible');
    this.stopBanner();
  }
}
