import { el, formatDuration, formatNumber as n } from '../dom';
import { personArt } from '../art';
import { t } from '../../i18n';
import { eventBus } from '../../app/event-bus';
import { questApi } from '../../services/api/quest-api';
import { heroApi } from '../../services/api/hero-api';
import { religionApi } from '../../services/api/religion-api';
import { tradeApi } from '../../services/api/trade-api';
import { marchApi } from '../../services/api/march-api';
import { playerApi } from '../../services/api/player-api';
import { cityApi } from '../../services/api/city-api';
import type { QuestEntry } from '../../types/api.types';
import { OBJECTIVE_LABELS } from '../panels/QuestPanel';
import { WorldRoster, type WorldRosterData } from './world-roster';

const REFRESH_MS = 60000;

export type RailPanel = 'quests' | 'build' | 'army' | 'world';
export type RailDestination = { kind: 'city' } | { kind: 'region' } | { kind: 'world'; point: { x: number; y: number } };

export interface KingdomRailOptions {
  /** The tracker's own element, which the rail hosts under the objective. */
  tracker: HTMLElement;
  onOpen: (panel: RailPanel) => void;
  onLocate: (destination: RailDestination) => void;
  /** How many heroes and missionaries have points waiting to be spent. */
  onBadges: (badges: { heroes: number; religion: number }) => void;
}

/** Where a quest's first unfinished objective is done. */
const OBJECTIVE_PANELS: Record<string, RailPanel> = { BUILD: 'build', UPGRADE: 'build', TRAIN: 'army', DEFEAT_NPC: 'world' };

/** The left column of every scene: what to do next, what's running and who's where. */
export class KingdomRail {
  readonly element = el('aside', { className: 'kingdom-rail', attrs: { 'aria-label': t('Vương quốc') } });
  private readonly toggle = el('button', { className: 'rail-toggle', attrs: { type: 'button' } }) as HTMLButtonElement;
  private readonly objective = el('section', { className: 'rail-card rail-objective', attrs: { 'aria-label': t('Nhiệm vụ') } });
  private readonly rosterHost = el('div', { className: 'rail-roster-host' });
  private readonly ownRoster = new WorldRoster();
  private readonly unsubscribe: () => void;
  private readonly pollHandle: number;
  private generation = 0;
  private destroyed = false;
  private claimable = false;

  constructor(private readonly options: KingdomRailOptions) {
    this.toggle.addEventListener('click', () => this.setCollapsed(!this.element.classList.contains('collapsed')));
    const roster = el('section', { className: 'rail-card rail-roster', attrs: { 'aria-label': t('Nhân vật') } });
    roster.append(el('h4', { text: t('Nhân vật') }), this.rosterHost);
    options.tracker.classList.add('rail-card');
    this.element.append(this.toggle, this.objective, options.tracker, roster);
    this.rosterHost.appendChild(this.ownRoster.element);
    this.setCollapsed(!matchMedia('(min-width: 1101px)').matches);
    this.pollHandle = window.setInterval(() => void this.refresh(), REFRESH_MS);
    this.unsubscribe = eventBus.on('progress:changed', () => void this.refresh());
    void this.refresh();
  }

  /** The World map shows its own live roster here; every other scene uses this one. */
  setRoster(roster: HTMLElement | null) {
    this.rosterHost.replaceChildren(roster ?? this.ownRoster.element);
  }

  private setCollapsed(collapsed: boolean) {
    this.element.classList.toggle('collapsed', collapsed);
    this.toggle.setAttribute('aria-expanded', String(!collapsed));
    this.renderToggle();
  }

  private renderToggle() {
    const collapsed = this.element.classList.contains('collapsed');
    this.toggle.replaceChildren(el('span', { text: t('Vương quốc') }), el('span', { text: collapsed ? '‹' : '›', attrs: { 'aria-hidden': 'true' } }));
    this.toggle.setAttribute('aria-label', collapsed ? t('Mở cột vương quốc') : t('Thu gọn cột vương quốc'));
    if (this.claimable) this.toggle.appendChild(el('span', { className: 'hud-badge', text: '!', attrs: { title: t('Có thưởng chưa nhận') } }));
  }

  async refresh() {
    const generation = ++this.generation;
    const [quests, heroes, religion, trade, marches, player, city] = await Promise.allSettled([
      questApi.getAll(), heroApi.overview(), religionApi.overview(), tradeApi.overview(), marchApi.overview(), playerApi.getOverview(), cityApi.getOverview(),
    ]);
    if (this.destroyed || generation !== this.generation) return;

    if (quests.status === 'fulfilled') this.renderObjective(quests.value.quests);
    const value = <T>(result: PromiseSettledResult<T>) => (result.status === 'fulfilled' ? result.value : null);
    const heroData = value(heroes), religionData = value(religion), tradeData = value(trade), marchData = value(marches), home = value(player)?.coordinates ?? null, cityData = value(city);
    this.options.onBadges({
      heroes: heroData?.heroes.filter((hero) => hero.unspent > 0).length ?? 0,
      religion: religionData?.missionaries.filter((missionary) => missionary.unspent > 0).length ?? 0,
    });

    const locate = (point: { x: number; y: number } | null | undefined) => () => {
      if (point) this.options.onLocate({ kind: 'world', point: { x: point.x, y: point.y } });
    };
    const data: WorldRosterData = { cities: [], heroes: [], missionaries: [], merchants: [] };
    if (cityData) data.cities.push({
      id: 'home', name: cityData.city.name, portrait: null,
      subtitle: home ? `${home.x}:${home.y}` : t('{0} công trình', n(cityData.buildingCount)),
      onSelect: () => this.options.onLocate({ kind: 'city' }),
    });
    for (const hero of heroData?.heroes ?? []) {
      const march = marchData?.marches.find((entry) => entry.status !== 'DONE' && entry.heroIds.includes(hero.id));
      const status = hero.busy ? t('Đang làm nhiệm vụ') : hero.woundedSeconds > 0 ? t('Đang hồi phục') : hero.lairRestSeconds > 0 ? t('Đang nghỉ') : t('Sẵn sàng');
      data.heroes.push({
        id: hero.id, name: hero.name, rarity: hero.rarity, portrait: personArt('hero', hero.name, hero.gender, hero.isMain), subtitle: `Lv.${hero.level} · ${status}`,
        onSelect: march?.coordinateSpace?.startsWith('REGION') ? () => this.options.onLocate({ kind: 'region' }) : locate(march ? (march.status === 'RETURNING' ? march.from : march.to) : home),
      });
    }
    for (const missionary of religionData?.missionaries ?? []) {
      const temple = religionData?.temples.find((entry) => entry.id === missionary.templeId);
      data.missionaries.push({
        id: missionary.id, name: missionary.name, rarity: missionary.rarity, portrait: personArt('missionary', missionary.name, missionary.gender),
        subtitle: `Lv.${missionary.level} · ${missionary.busySeconds > 0 ? formatDuration(missionary.busySeconds) : temple ? `${temple.x}:${temple.y}` : t('Chưa phân công')}`,
        onSelect: locate(temple ?? home),
      });
    }
    for (const merchant of tradeData?.merchants ?? []) {
      data.merchants.push({
        id: merchant.id, name: merchant.name, rarity: merchant.rarity, portrait: personArt('merchant', merchant.name, merchant.gender),
        subtitle: `Lv.${merchant.level} · ${merchant.travelling ? t('Đang đến {0}', merchant.travelling.toName) : merchant.locationName ?? `${merchant.x}:${merchant.y}`}`,
        onSelect: locate({ x: merchant.x, y: merchant.y }),
      });
    }
    this.ownRoster.setData(data);
  }

  /** A reward waiting beats anything still in progress. */
  private renderObjective(quests: QuestEntry[]) {
    const ready = quests.find((quest) => quest.status === 'COMPLETED');
    const quest = ready ?? quests.find((candidate) => candidate.status === 'ACTIVE') ?? null;
    this.claimable = Boolean(ready);
    this.renderToggle();
    this.objective.classList.toggle('ready', Boolean(ready));

    const open = el('button', { className: 'rail-objective-open', attrs: { type: 'button' } });
    open.addEventListener('click', () => this.options.onOpen('quests'));
    open.appendChild(el('span', { className: 'rail-heading', text: ready ? t('Có thưởng chưa nhận') : t('Mục tiêu tiếp theo') }));
    open.appendChild(el('strong', { text: quest?.name ?? t('Đã xong mọi nhiệm vụ') }));
    const step = quest?.progress.find((entry) => entry.current < entry.target);
    if (step) open.appendChild(el('span', { className: 'rail-detail', text: `${OBJECTIVE_LABELS[step.type] ?? step.type}: ${n(step.current)}/${n(step.target)}` }));
    this.objective.replaceChildren(open);

    const panel = step ? OBJECTIVE_PANELS[step.type] : undefined;
    if (ready || panel) {
      const action = el('button', { className: 'small-btn primary', text: ready ? t('Nhận thưởng') : t('Đi tới'), attrs: { type: 'button' } });
      action.addEventListener('click', () => this.options.onOpen(ready ? 'quests' : panel!));
      this.objective.appendChild(action);
    }
  }

  destroy() {
    this.destroyed = true;
    window.clearInterval(this.pollHandle);
    this.unsubscribe();
    this.ownRoster.destroy();
    this.element.remove();
  }
}
