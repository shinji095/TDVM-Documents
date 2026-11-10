import { panelHeader, panelError, panelLoading, revealPanel } from '../components/panel';
import { CIVILIZATION_LABELS } from '../../types/game.types';
import { el, formatNumber } from '../dom';
import { artFrame, personArt } from '../art';
import { playerApi, type PlayerOverview, type Tally } from '../../services/api/player-api';
import { ApiRequestError } from '../../services/api/api-client';
import { showToast } from '../components/Toast';
import { getLang, LANGUAGES, locale, setLang, t } from '../../i18n';

export interface ProfilePanelOptions {
  onClose: () => void;
  onLogout: () => void;
}

/** The lord's own page, like Ministry of War's personal information: standing, realm, forces and record. */
export class ProfilePanel {
  readonly element: HTMLElement;
  private options: ProfilePanelOptions;

  constructor(options: ProfilePanelOptions) {
    this.options = options;
    this.element = el('div', { className: 'side-panel profile-panel', attrs: { 'data-panel': 'profile' } });
  }

  async refresh() {
    panelLoading(this.element);
    try {
      this.render(await playerApi.getOverview());
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : t('Không thể tải hồ sơ'), 'error');
      panelError(this.element, error instanceof ApiRequestError ? error.message : t('Không thể tải hồ sơ'), () => void this.refresh());
    }
  }

  private render(data: PlayerOverview) {
    const scrollTop = this.element.scrollTop;
    this.element.innerHTML = '';
    const header = panelHeader(t('Hồ Sơ Chủ Thành'), () => this.options.onClose(), 'action-heroes');
    this.element.appendChild(header);

    const body = el('div', { className: 'side-panel-body' });
    const top = el('div', { className: 'profile-top' });
    top.appendChild(artFrame(personArt('hero', data.name, data.mainHeroGender, true), { size: 'large', portrait: true, rarity: 'gold', badge: `Lv.${data.level}` }));
    const who = el('div', { className: 'profile-who' });
    who.appendChild(el('h4', { className: 'profile-name', text: data.name }));
    who.appendChild(el('p', { text: t('{0} · Thành {1}', CIVILIZATION_LABELS[data.civilization?.code ?? ''] ?? data.civilization?.name ?? t('Chưa chọn nước'), data.cityName) }));
    who.appendChild(el('p', { className: 'profile-title', text: t('Quân hàm: {0}', data.title.name) }));
    who.appendChild(el('p', { className: 'unit-subtitle', text: data.guild ? t('Bang {0}', data.guild.name) + (data.guild.role === 'LEADER' ? t(' · Bang chủ') : '') : t('Chưa vào bang hội') }));
    const bar = el('div', { className: 'progress-bar-outer' });
    const fill = el('div', { className: 'progress-bar-inner' });
    fill.style.width = `${Math.min(100, (data.exp / Math.max(1, data.expRequired)) * 100)}%`;
    bar.appendChild(fill);
    who.appendChild(bar);
    who.appendChild(el('p', { className: 'unit-subtitle', text: t('{0} / {1} kinh nghiệm', formatNumber(data.exp), formatNumber(data.expRequired)) }));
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
    highlight(t('Xếp hạng'), `#${formatNumber(data.rank.position)}`, t('trên {0} người chơi', formatNumber(data.rank.of)));
    highlight(t('Vinh quang'), formatNumber(data.glory));
    highlight(t('Thời đại'), data.age.name, `${data.age.index}/${data.age.of}`);
    highlight(t('Lãnh thổ'), t('{0} ô', formatNumber(data.territory)));
    body.appendChild(highlights);

    body.appendChild(this.civic(data));

    body.appendChild(this.section(t('Lãnh địa'), [
      [t('Tọa độ thành'), data.coordinates ? `${data.coordinates.x}:${data.coordinates.y}` : '—'],
      [t('Công trình'), t('{0} · tổng {1} cấp', data.realm.buildings, formatNumber(data.realm.buildingLevels))],
      [t('Tường, tháp, cổng'), formatNumber(data.realm.defenses)],
      [t('Tiền đồn'), formatNumber(data.realm.outposts)],
      [t('Đền thờ'), formatNumber(data.realm.temples)],
      [t('Vật phẩm'), formatNumber(data.realm.items)],
    ]));

    const forces = data.forces;
    const forcesSection = this.section(t('Quân lực'), [
      [t('Tổng quân'), forces.cap ? `${formatNumber(forces.total)} / ${formatNumber(forces.cap)}` : formatNumber(forces.total)],
      [t('Trong thành'), formatNumber(forces.home)],
      [t('Đang hành quân'), formatNumber(forces.away)],
      [t('Đồn trú ở tiền đồn'), formatNumber(forces.stationed)],
      [t('Anh hùng'), `${forces.heroes}${forces.heroesOut ? t(' · {0} đang đi', forces.heroesOut) : ''}`],
      [t('Tướng cấp cao nhất'), `Lv.${forces.topHeroLevel}`],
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
      return all ? t('{0} thắng · {1} thua ({2}%)', tally.won, tally.lost, Math.round((tally.won / all) * 100)) : t('Chưa có');
    };
    body.appendChild(this.section(t('Chiến tích'), [
      [t('Đánh trại và hang'), record(data.record.camps)],
      [t('Cướp phá thành'), record(data.record.raids)],
      [t('Giữ thành'), record(data.record.defenses)],
      [t('Tham gia từ'), new Date(data.joinedAt).toLocaleDateString(locale())],
    ]));

    const actions = el('div', { className: 'profile-actions' });
    for (const lang of LANGUAGES.filter((entry) => entry.code !== getLang())) {
      const button = el('button', { className: 'small-btn', text: lang.label });
      button.addEventListener('click', () => setLang(lang.code));
      actions.appendChild(button);
    }
    const logout = el('button', { className: 'small-btn', text: t('Đăng xuất') });
    logout.addEventListener('click', () => this.options.onLogout());
    actions.appendChild(logout);
    body.appendChild(actions);

    this.element.appendChild(body);
    this.element.scrollTop = scrollTop;
  }

  /** Population, loyalty and military rank: the three numbers Ministry of War keeps under the avatar. */
  private civic(data: PlayerOverview) {
    const box = el('div', { className: 'profile-section' });
    box.appendChild(el('h4', { className: 'panel-group', text: t('Dân chúng và quân hàm') }));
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
    meter(t('Dân số'), `${formatNumber(people.used)} / ${formatNumber(people.cap)}`, people.used / Math.max(1, people.cap),
      t('Lính và mỗi cấp công trình đều cần dân. Nhà Dân: {0}/{1}, nâng cấp để có thêm chỗ.', people.houses, people.maxHouses),
      people.used >= people.cap ? 'bad' : people.used >= people.cap * 0.9 ? 'warn' : '');
    const loyalty = data.loyalty;
    meter(t('Độ trung thành'), `${Math.floor(loyalty.value)} / 100`, loyalty.value / 100,
      t('Sản lượng tài nguyên {0}%. Dưới {1} sản lượng giảm, tới {2} thì dừng. Xây dựng và nghiên cứu làm tăng; mất lính, nghiên cứu quân sự, tuyển quá đông làm giảm; mỗi ngày giảm {3}.', Math.round(loyalty.production * 100), loyalty.fullAt, loyalty.zeroAt, loyalty.decayPerDay),
      loyalty.value < loyalty.zeroAt + (loyalty.fullAt - loyalty.zeroAt) / 2 ? 'bad' : loyalty.value < loyalty.fullAt ? 'warn' : '');
    const donate = el('button', { className: 'small-btn primary', text: loyalty.donate.waitSeconds > 0 ? t('Đã quyên góp hôm nay') : t('Quyên góp {0} vàng · +{1} trung thành', formatNumber(loyalty.donate.gold), loyalty.donate.points) }) as HTMLButtonElement;
    donate.disabled = loyalty.donate.waitSeconds > 0 || loyalty.value >= 100;
    donate.addEventListener('click', async () => {
      donate.disabled = true;
      try {
        await playerApi.donateLoyalty();
        showToast(t('Dân chúng cảm kích món quà của bạn'), 'success');
      } catch (error) {
        showToast(error instanceof ApiRequestError ? error.message : t('Không thể quyên góp'), 'error');
      }
      await this.refresh();
    });
    box.appendChild(donate);
    const title = data.title;
    const span = title.next ? title.next.at - title.from : 1;
    meter(t('Quân hàm'), title.name, title.next ? (title.carnage - title.from) / span : 1,
      title.next ? t('{0} / {1} điểm sát thương để lên {2}. Có điểm khi diệt quân của người chơi khác hoặc ở vùng tranh chấp.', formatNumber(title.carnage), formatNumber(title.next.at), title.next.name) : t('{0} điểm sát thương. Đã đạt quân hàm cao nhất.', formatNumber(title.carnage)));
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
    void revealPanel(this.element, () => this.refresh());
  }

  hide() {
    this.element.classList.remove('visible');
  }
}
