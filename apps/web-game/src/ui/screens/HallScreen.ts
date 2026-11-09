import { el } from '../dom';
import { HallDashboard } from '../components/hall-dashboard';
import '../styles/hall.css';
import { iconMarkup, type IconName } from '../icons';
import { civilizationIllustration } from '../../game/art/asset-urls';
import { t } from '../../i18n';

/** The management panels the Hall's offices open; a subset of the HUD's panel keys. */
export type HallPanel = 'profile' | 'age' | 'quests' | 'heroes' | 'items' | 'research' | 'army' | 'world' | 'guild' | 'trade' | 'religion';

export interface HallNavigation {
  onCity: () => void;
  onRegion?: () => void;
  onWorld: (point?: { x: number; y: number }) => void;
}

interface Office {
  panel: HallPanel;
  icon: IconName;
  label: string;
  hint: string;
}

const COURTS: Array<{ title: string; offices: Office[] }> = [
  {
    title: t('Triều chính'),
    offices: [
      { panel: 'profile', icon: 'action-heroes', label: t('Chủ thành'), hint: t('Cấp, danh hiệu, dân số, lòng dân') },
      { panel: 'age', icon: 'action-research', label: t('Thời đại'), hint: t('Vinh quang và điều kiện lên thời đại') },
      { panel: 'quests', icon: 'action-quest', label: t('Nhiệm vụ'), hint: t('Nhiệm vụ chính và phát triển') },
    ],
  },
  {
    title: t('Nhân tài'),
    offices: [
      { panel: 'heroes', icon: 'action-heroes', label: t('Anh hùng'), hint: t('Chiêu mộ, kỹ năng, trang bị') },
      { panel: 'items', icon: 'action-items', label: t('Kho báu'), hint: t('Vật phẩm và rương') },
      { panel: 'research', icon: 'action-research', label: t('Học viện'), hint: t('Nghiên cứu sản xuất và quân sự') },
    ],
  },
  {
    title: t('Quân vụ'),
    offices: [
      { panel: 'army', icon: 'action-army', label: t('Quân đội'), hint: t('Tuyển và xem binh lính') },
      { panel: 'world', icon: 'action-world', label: t('Phòng chiến tranh'), hint: t('Trại và hang có thể tấn công') },
      { panel: 'guild', icon: 'action-guild', label: t('Bang hội'), hint: t('Thành viên, vùng tranh chấp') },
    ],
  },
  {
    title: t('Ngoại thương & tín ngưỡng'),
    offices: [
      { panel: 'trade', icon: 'action-trade', label: t('Thương nhân'), hint: t('Đoàn buôn và tuyến giao thương') },
      { panel: 'religion', icon: 'action-religion', label: t('Tôn giáo'), hint: t('Giáo sĩ và đền thờ') },
    ],
  },
];

/**
 * The Hall: the court where the realm is run. Every management office is here in one place,
 * while the City keeps the buildings, and each office opens the same panel its building does.
 */
export class HallScreen {
  readonly element: HTMLElement;
  private readonly dashboard: HallDashboard;
  private readonly events = new AbortController();
  private offices = new Map<HallPanel, HTMLButtonElement>();

  constructor(onOpen: (panel: HallPanel) => void, navigation?: HallNavigation) {
    this.element = el('section', { className: 'hall-screen', attrs: { 'aria-labelledby': 'hall-title' } });
    const art = civilizationIllustration(document.body.getAttribute('data-civ') ?? '');
    if (art) this.element.style.setProperty('--hall-art', `url("${art}")`);

    const inner = el('div', { className: 'hall-inner' });
    const heading = el('header', { className: 'hall-heading' });
    heading.append(
      el('h2', { text: t('Đại Sảnh'), attrs: { id: 'hall-title', tabindex: '-1' } }),
      el('p', { text: t('Theo dõi vương quốc và điều hành các văn phòng.') }),
    );
    inner.appendChild(heading);
    this.dashboard = new HallDashboard(onOpen, navigation);
    inner.appendChild(this.dashboard.element);

    for (const court of COURTS) {
      const group = el('section', { className: 'hall-court' });
      group.appendChild(el('h3', { text: court.title }));
      const grid = el('div', { className: 'hall-offices' });
      for (const office of court.offices) {
        const button = el('button', { className: 'hall-office' }) as HTMLButtonElement;
        button.append(
          el('span', { className: 'icon-medallion', html: `<span class="icon">${iconMarkup(office.icon)}</span>` }),
          el('span', { className: 'hall-office-label', text: office.label }),
          el('span', { className: 'hall-office-hint', text: office.hint }),
        );
        button.type = 'button';
        button.addEventListener('click', () => onOpen(office.panel), { signal: this.events.signal });
        this.offices.set(office.panel, button);
        grid.appendChild(button);
      }
      group.appendChild(grid);
      inner.appendChild(group);
    }
    this.element.appendChild(inner);
  }

  /** Lights the office whose panel is open. */
  setActive(panel: string | null) {
    this.offices.forEach((button, key) => {
      button.classList.toggle('active', key === panel);
      button.setAttribute('aria-pressed', String(key === panel));
    });
  }

  focus() {
    this.element.scrollTop = 0;
    this.element.querySelector<HTMLElement>('#hall-title')?.focus({ preventScroll: true });
  }

  destroy() {
    this.events.abort();
    this.dashboard.destroy();
    this.offices.clear();
    this.element.remove();
  }
}
