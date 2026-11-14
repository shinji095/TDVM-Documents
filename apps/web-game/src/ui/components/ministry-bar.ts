import { el } from '../dom';
import { iconMarkup, type IconName } from '../icons';
import { t } from '../../i18n';

export type MinistryPanel = 'build' | 'research' | 'age' | 'army' | 'heroes' | 'world' | 'guild' | 'trade' | 'religion';
/** A tab opens a panel where the player is, except the world map, which is a scene of its own. */
export type MinistryTarget = MinistryPanel | 'world-map' | 'find-target';

interface Ministry {
  key: string;
  icon: IconName;
  label: string;
  tabs: Array<{ target: MinistryTarget; label: string }>;
}

const MINISTRIES: Ministry[] = [
  { key: 'interior', icon: 'action-build', label: t('Nội chính'), tabs: [
    { target: 'build', label: t('Công trình') }, { target: 'research', label: t('Nghiên cứu') }, { target: 'age', label: t('Thời đại') },
  ] },
  { key: 'military', icon: 'action-army', label: t('Quân đội'), tabs: [
    { target: 'army', label: t('Binh lính') }, { target: 'heroes', label: t('Anh hùng') },
  ] },
  { key: 'world', icon: 'action-map', label: t('Bản đồ thế giới'), tabs: [{ target: 'world-map', label: t('Bản đồ thế giới') }] },
  { key: 'guild', icon: 'action-guild', label: t('Bang hội'), tabs: [{ target: 'guild', label: t('Bang hội') }] },
  { key: 'trade', icon: 'action-trade', label: t('Thương nhân'), tabs: [{ target: 'trade', label: t('Thương nhân') }] },
  { key: 'religion', icon: 'action-religion', label: t('Tôn giáo'), tabs: [{ target: 'religion', label: t('Tôn giáo') }] },
  { key: 'find', icon: 'action-world', label: t('Tìm mục tiêu'), tabs: [{ target: 'find-target', label: t('Tìm mục tiêu') }] },
];

/** The ministries on the dock, and the tabs of whichever one is open. */
export class MinistryBar {
  readonly element = el('nav', { className: 'ministry-bar', attrs: { 'aria-label': t('Các bộ') } });
  readonly tabs = el('nav', { className: 'ministry-tabs', attrs: { 'aria-label': t('Chức năng của bộ') } });
  private readonly buttons = new Map<string, HTMLButtonElement>();
  private readonly lastTab = new Map<string, MinistryTarget>();
  private active: Ministry | null = null;
  private target: string | null = null;
  private badges: Partial<Record<MinistryTarget, number>> = {};

  constructor(private readonly onSelect: (target: MinistryTarget) => void, private readonly onClose: () => void) {
    for (const ministry of MINISTRIES) {
      const button = el('button', { className: 'ministry-btn', attrs: { type: 'button', 'data-ministry': ministry.key, 'aria-pressed': 'false' } }) as HTMLButtonElement;
      button.append(el('span', { className: 'icon', html: iconMarkup(ministry.icon) }), el('span', { text: ministry.label }));
      button.addEventListener('click', () => {
        if (this.active === ministry) this.onClose();
        else this.onSelect(this.lastTab.get(ministry.key) ?? ministry.tabs[0].target);
      });
      this.buttons.set(ministry.key, button);
      this.element.appendChild(button);
    }
    this.tabs.hidden = true;
  }

  /** Whether the open ministry shows a strip of tabs (a ministry of one panel has none). */
  get showsTabs() { return !!this.active && this.active.tabs.length > 1; }

  /** Lights what's open. Returns whether the panel belongs to a ministry and so shows the tabs. */
  setActive(panel: string | null): boolean {
    const ministry = MINISTRIES.find((candidate) => candidate.tabs.some((tab) => tab.target === panel)) ?? null;
    if (ministry && panel && panel !== 'world-map' && panel !== 'find-target') this.lastTab.set(ministry.key, panel as MinistryTarget);
    this.active = ministry;
    this.target = panel;
    this.buttons.forEach((button, key) => {
      button.classList.toggle('active', key === ministry?.key);
      button.setAttribute('aria-pressed', String(key === ministry?.key));
    });
    this.renderTabs();
    return ministry !== null;
  }

  /** The world map is a scene, not a panel: light its button while that scene is showing. */
  markWorldScene(on: boolean) {
    const button = this.buttons.get('world');
    button?.classList.toggle('active', on);
    button?.setAttribute('aria-pressed', String(on));
  }

  setBadges(badges: Partial<Record<MinistryTarget, number>>) {
    this.badges = badges;
    for (const ministry of MINISTRIES) {
      const button = this.buttons.get(ministry.key)!;
      button.querySelector('.hud-badge')?.remove();
      const count = ministry.tabs.reduce((sum, tab) => sum + (badges[tab.target] ?? 0), 0);
      if (count) button.appendChild(el('span', { className: 'hud-badge', text: String(count), attrs: { title: t('{0} việc cần xử lý', count) } }));
    }
    this.renderTabs();
  }

  private renderTabs() {
    this.tabs.hidden = !this.active || this.active.tabs.length < 2;
    this.tabs.replaceChildren();
    for (const tab of this.active?.tabs ?? []) {
      const button = el('button', { className: 'ministry-tab', text: tab.label, attrs: { type: 'button' } });
      if (tab.target === this.target) button.setAttribute('aria-current', 'page');
      if (this.badges[tab.target]) button.appendChild(el('span', { className: 'hud-badge', text: String(this.badges[tab.target]) }));
      button.addEventListener('click', () => this.onSelect(tab.target));
      this.tabs.appendChild(button);
    }
  }
}
