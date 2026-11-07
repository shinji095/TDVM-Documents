import { CIVILIZATION_LABELS } from '../../types/game.types';
import { el, formatNumber } from '../dom';
import { artFrame, personArt } from '../art';
import { playerApi, type PlayerOverview, type Tally } from '../../services/api/player-api';
import { ApiRequestError } from '../../services/api/api-client';
import { showToast } from '../components/Toast';

export interface ProfilePanelOptions {
  onClose: () => void;
  /** Opens another of the HUD's panels: the heroes or the guild, from here. */
  onOpen: (panel: 'heroes' | 'guild' | 'army') => void;
}

/** The lord's own page, like Ministry of War's personal information: standing, realm, forces and record. */
export class ProfilePanel {
  readonly element: HTMLElement;
  private options: ProfilePanelOptions;

  constructor(options: ProfilePanelOptions) {
    this.options = options;
    this.element = el('div', { className: 'side-panel profile-panel' });
  }

  async refresh() {
    try {
      this.render(await playerApi.getOverview());
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : 'Không thể tải hồ sơ', 'error');
    }
  }

  private render(data: PlayerOverview) {
    const scrollTop = this.element.scrollTop;
    this.element.innerHTML = '';
    const header = el('div', { className: 'side-panel-header' });
    header.appendChild(el('h3', { text: 'Hồ Sơ Chủ Thành' }));
    const close = el('button', { className: 'side-panel-close', text: '✕' });
    close.addEventListener('click', () => this.options.onClose());
    header.appendChild(close);
    this.element.appendChild(header);

    const body = el('div', { className: 'side-panel-body' });
    const top = el('div', { className: 'profile-top' });
    top.appendChild(artFrame(personArt('hero', data.name, true), { size: 'large', portrait: true, rarity: 'gold', badge: `Lv.${data.level}` }));
    const who = el('div', { className: 'profile-who' });
    who.appendChild(el('h4', { className: 'profile-name', text: data.name }));
    who.appendChild(el('p', { text: `${CIVILIZATION_LABELS[data.civilization?.code ?? ''] ?? data.civilization?.name ?? 'Chưa chọn nước'} · Thành ${data.cityName}` }));
    who.appendChild(el('p', { className: 'profile-title', text: `Quân hàm: ${data.title.name}` }));
    who.appendChild(el('p', { className: 'unit-subtitle', text: data.guild ? `Bang ${data.guild.name}${data.guild.role === 'LEADER' ? ' · Bang chủ' : ''}` : 'Chưa vào bang hội' }));
    const bar = el('div', { className: 'progress-bar-outer' });
    const fill = el('div', { className: 'progress-bar-inner' });
    fill.style.width = `${Math.min(100, (data.exp / Math.max(1, data.expRequired)) * 100)}%`;
    bar.appendChild(fill);
    who.appendChild(bar);
    who.appendChild(el('p', { className: 'unit-subtitle', text: `${formatNumber(data.exp)} / ${formatNumber(data.expRequired)} kinh nghiệm` }));
    top.appendChild(who);
    body.appendChild(top);

    const highlights = el('div', { className: 'profile-highlights' });
    const highlight = (label: string, value: string, note?: string) => {
      const cell = el('div', { className: 'profile-highlight' });
      cell.appendChild(el('strong', { text: value }));
      cell.appendChild(el('span', { text: label }));
      if (note) cell.appendChild(el('span', { className: 'unit-subtitle', text: note }));
      highlights.appendChild(cell);
    };
    highlight('Xếp hạng', `#${formatNumber(data.rank.position)}`, `trên ${formatNumber(data.rank.of)} người chơi`);
    highlight('Vinh quang', formatNumber(data.glory));
    highlight('Thời đại', data.age.name, `${data.age.index}/${data.age.of}`);
    highlight('Lãnh thổ', `${formatNumber(data.territory)} ô`);
    body.appendChild(highlights);

    body.appendChild(this.civic(data));

    body.appendChild(this.section('Lãnh địa', [
      ['Tọa độ thành', data.coordinates ? `${data.coordinates.x}:${data.coordinates.y}` : '—'],
      ['Công trình', `${data.realm.buildings} · tổng ${formatNumber(data.realm.buildingLevels)} cấp`],
      ['Tường, tháp, cổng', formatNumber(data.realm.defenses)],
      ['Tiền đồn', formatNumber(data.realm.outposts)],
      ['Đền thờ', formatNumber(data.realm.temples)],
      ['Vật phẩm', formatNumber(data.realm.items)],
    ]));

    const forces = data.forces;
    const forcesSection = this.section('Quân lực', [
      ['Tổng quân', forces.cap ? `${formatNumber(forces.total)} / ${formatNumber(forces.cap)}` : formatNumber(forces.total)],
      ['Trong thành', formatNumber(forces.home)],
      ['Đang hành quân', formatNumber(forces.away)],
      ['Đồn trú ở tiền đồn', formatNumber(forces.stationed)],
      ['Anh hùng', `${forces.heroes}${forces.heroesOut ? ` · ${forces.heroesOut} đang đi` : ''}`],
      ['Tướng cấp cao nhất', `Lv.${forces.topHeroLevel}`],
    ]);
    if (forces.cap) {
      const capBar = el('div', { className: 'progress-bar-outer' });
      const capFill = el('div', { className: 'progress-bar-inner' });
      capFill.style.width = `${Math.min(100, (forces.total / forces.cap) * 100)}%`;
      capBar.appendChild(capFill);
      forcesSection.insertBefore(capBar, forcesSection.children[1]);
    }
    body.appendChild(forcesSection);

    const record = (tally: Tally) => {
      const all = tally.won + tally.lost;
      return all ? `${tally.won} thắng · ${tally.lost} thua (${Math.round((tally.won / all) * 100)}%)` : 'Chưa có';
    };
    body.appendChild(this.section('Chiến tích', [
      ['Đánh trại và hang', record(data.record.camps)],
      ['Cướp phá thành', record(data.record.raids)],
      ['Giữ thành', record(data.record.defenses)],
      ['Tham gia từ', new Date(data.joinedAt).toLocaleDateString('vi-VN')],
    ]));

    const actions = el('div', { className: 'profile-actions' });
    for (const [label, panel] of [['Anh hùng', 'heroes'], ['Quân đội', 'army'], ['Bang hội', 'guild']] as const) {
      const button = el('button', { className: 'small-btn', text: label });
      button.addEventListener('click', () => this.options.onOpen(panel));
      actions.appendChild(button);
    }
    body.appendChild(actions);

    this.element.appendChild(body);
    this.element.scrollTop = scrollTop;
  }

  /** Population, loyalty and military rank: the three numbers Ministry of War keeps under the avatar. */
  private civic(data: PlayerOverview) {
    const box = el('div', { className: 'profile-section' });
    box.appendChild(el('h4', { className: 'panel-group', text: 'Dân chúng và quân hàm' }));
    const meter = (label: string, value: string, fraction: number, note: string, tone = '') => {
      const row = el('div', { className: `profile-meter ${tone}` });
      const head = el('div', { className: 'profile-meter-head' });
      head.appendChild(el('span', { text: label }));
      head.appendChild(el('strong', { text: value }));
      row.appendChild(head);
      const bar = el('div', { className: 'progress-bar-outer' });
      const fill = el('div', { className: 'progress-bar-inner' });
      fill.style.width = `${Math.max(0, Math.min(100, fraction * 100))}%`;
      bar.appendChild(fill);
      row.appendChild(bar);
      row.appendChild(el('span', { className: 'unit-subtitle', text: note }));
      box.appendChild(row);
    };
    const people = data.population;
    meter('Dân số', `${formatNumber(people.used)} / ${formatNumber(people.cap)}`, people.used / Math.max(1, people.cap),
      `Lính và mỗi cấp công trình đều cần dân. Nhà Dân: ${people.houses}/${people.maxHouses}, nâng cấp để có thêm chỗ.`,
      people.used >= people.cap ? 'bad' : people.used >= people.cap * 0.9 ? 'warn' : '');
    const loyalty = data.loyalty;
    meter('Độ trung thành', `${Math.floor(loyalty.value)} / 100`, loyalty.value / 100,
      `Sản lượng tài nguyên ${Math.round(loyalty.production * 100)}%. Dưới ${loyalty.fullAt} sản lượng giảm, tới ${loyalty.zeroAt} thì dừng. Xây dựng và nghiên cứu làm tăng; mất lính, nghiên cứu quân sự, tuyển quá đông làm giảm; mỗi ngày giảm ${loyalty.decayPerDay}.`,
      loyalty.value < loyalty.zeroAt + (loyalty.fullAt - loyalty.zeroAt) / 2 ? 'bad' : loyalty.value < loyalty.fullAt ? 'warn' : '');
    const donate = el('button', { className: 'small-btn primary', text: loyalty.donate.waitSeconds > 0 ? 'Đã quyên góp hôm nay' : `Quyên góp ${formatNumber(loyalty.donate.gold)} vàng · +${loyalty.donate.points} trung thành` }) as HTMLButtonElement;
    donate.disabled = loyalty.donate.waitSeconds > 0 || loyalty.value >= 100;
    donate.addEventListener('click', async () => {
      donate.disabled = true;
      try {
        await playerApi.donateLoyalty();
        showToast('Dân chúng cảm kích món quà của bạn', 'success');
      } catch (error) {
        showToast(error instanceof ApiRequestError ? error.message : 'Không thể quyên góp', 'error');
      }
      await this.refresh();
    });
    box.appendChild(donate);
    const title = data.title;
    const span = title.next ? title.next.at - title.from : 1;
    meter('Quân hàm', title.name, title.next ? (title.carnage - title.from) / span : 1,
      title.next ? `${formatNumber(title.carnage)} / ${formatNumber(title.next.at)} điểm sát thương để lên ${title.next.name}. Có điểm khi diệt quân của người chơi khác hoặc ở vùng tranh chấp.` : `${formatNumber(title.carnage)} điểm sát thương. Đã đạt quân hàm cao nhất.`);
    return box;
  }

  private section(title: string, rows: [string, string][]) {
    const section = el('div', { className: 'profile-section' });
    section.appendChild(el('h4', { className: 'panel-group', text: title }));
    const grid = el('div', { className: 'profile-rows' });
    for (const [label, value] of rows) {
      const row = el('div', { className: 'profile-row' });
      row.appendChild(el('span', { text: label }));
      row.appendChild(el('strong', { text: value }));
      grid.appendChild(row);
    }
    section.appendChild(grid);
    return section;
  }

  show() {
    this.element.classList.add('visible');
    void this.refresh();
  }

  hide() {
    this.element.classList.remove('visible');
  }
}
