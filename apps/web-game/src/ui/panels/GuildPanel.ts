import { panelHeader, panelError, panelLoading, revealPanel } from '../components/panel';
import { el, formatDuration, formatNumber } from '../dom';
import { guildApi, type GuildOverview, type MyGuild } from '../../services/api/guild-api';
import { ApiRequestError } from '../../services/api/api-client';
import { showToast } from '../components/Toast';
import { eventBus } from '../../app/event-bus';
import { locale, t } from '../../i18n';
import { guildInitial } from '../components/guild-crest';

export interface GuildPanelOptions {
  onClose: () => void;
  onChanged: () => void;
}

export class GuildPanel {
  readonly element: HTMLElement;
  private options: GuildPanelOptions;
  private body: HTMLElement | null = null;
  private tab: 'overview' | 'members' | 'territory' | 'log' = 'overview';

  constructor(options: GuildPanelOptions) {
    this.options = options;
    this.element = el('div', { className: 'side-panel guild-panel', attrs: { 'data-panel': 'guild' } });
  }

  async refresh() {
    panelLoading(this.element);
    try {
      this.render(await guildApi.overview());
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : t('Không thể tải bang hội'), 'error');
      panelError(this.element, error instanceof ApiRequestError ? error.message : t('Không thể tải bang hội'), () => void this.refresh());
    }
  }

  private render(data: GuildOverview) {
    const previous = this.body?.scrollTop ?? 0;
    // A refresh must not wipe what's being typed.
    const active = document.activeElement;
    if (active instanceof HTMLInputElement && this.element.contains(active) && active.value) return;
    this.element.innerHTML = '';
    this.element.appendChild(panelHeader(data.guild ? data.guild.name : t('Bang Hội'), () => this.options.onClose(), 'action-guild'));
    const body = el('div', { className: 'side-panel-body guild-body' });
    this.body = body;
    if (data.guild) this.renderGuild(body, data.guild, data);
    else this.renderNoGuild(body, data);
    this.element.appendChild(body);
    body.scrollTop = previous;
  }

  // -- no guild yet: found one, or join one ---------------------------------

  private renderNoGuild(body: HTMLElement, data: GuildOverview) {
    const intro = el('section', { className: 'guild-intro' });
    intro.appendChild(this.crest('★', 'large'));
    const text = el('div');
    text.appendChild(el('h4', { text: t('Bang hội') }));
    text.appendChild(el('p', { text: t('Bang hội giành các vùng tranh chấp trên bản đồ cho nước mình. Chỉ người cùng nước mới vào được một bang.') }));
    intro.appendChild(text);
    body.appendChild(intro);

    const split = el('div', { className: 'guild-split' });

    const found = el('section', { className: 'guild-card' });
    found.appendChild(el('h4', { className: 'guild-card-title', text: t('Lập bang mới') }));
    const name = el('input', { attrs: { type: 'text', placeholder: t('Tên bang (3-24 ký tự)'), maxlength: '24', 'aria-label': t('Tên bang') } }) as HTMLInputElement;
    const create = el('button', { className: 'small-btn primary', text: t('Lập bang · {0} vàng', formatNumber(data.rules.createGold)) }) as HTMLButtonElement;
    create.addEventListener('click', () => void this.act(create, () => guildApi.create(name.value), () => { name.value = ''; }));
    found.append(name, create);
    found.appendChild(el('p', { className: 'unit-subtitle', text: t('Bang cần {0} thành viên để tuyên chiến giành vùng.', data.rules.minMembers) }));
    split.appendChild(found);

    const directory = el('section', { className: 'guild-card' });
    directory.appendChild(el('h4', { className: 'guild-card-title', text: t('Các bang cùng nước · {0}', data.guilds.length) }));
    if (data.guilds.length === 0) directory.appendChild(el('div', { className: 'empty-state', text: t('Nước bạn chưa có bang nào. Hãy là người đầu tiên lập bang.') }));
    const list = el('div', { className: 'guild-directory' });
    for (const guild of [...data.guilds].sort((a, b) => b.level - a.level || b.members - a.members)) {
      const row = el('div', { className: 'guild-directory-row' });
      row.appendChild(this.crest(guildInitial(guild.name)));
      const info = el('div', { className: 'guild-directory-info' });
      const title = el('strong', { text: guild.name });
      title.appendChild(el('span', { className: 'guild-chip', text: t('Cấp {0}', guild.level) }));
      info.appendChild(title);
      info.appendChild(this.meter(guild.members, guild.capacity, t('{0}/{1} thành viên', guild.members, guild.capacity)));
      row.appendChild(info);
      const join = el('button', { className: 'small-btn primary', text: guild.members >= guild.capacity ? t('Đầy') : t('Gia nhập') }) as HTMLButtonElement;
      join.disabled = guild.members >= guild.capacity;
      join.addEventListener('click', () => void this.act(join, () => guildApi.join(guild.id)));
      row.appendChild(join);
      list.appendChild(row);
    }
    directory.appendChild(list);
    split.appendChild(directory);
    body.appendChild(split);
  }

  // -- your guild --------------------------------------------------------------

  private renderGuild(body: HTMLElement, guild: MyGuild, data: GuildOverview) {
    const leader = guild.myRole === 'LEADER';

    const banner = el('section', { className: 'guild-banner' });
    banner.appendChild(this.crest(guildInitial(guild.name), 'large'));
    const heading = el('div', { className: 'guild-banner-text' });
    heading.appendChild(el('h4', { text: guild.name }));
    const sub = el('p');
    sub.appendChild(el('span', { className: 'guild-chip', text: t('Cấp {0}/{1}', guild.level, guild.maxLevel) }));
    sub.appendChild(el('span', { className: `guild-chip ${leader ? 'leader' : ''}`, text: leader ? t('Bang chủ') : t('Thành viên') }));
    heading.appendChild(sub);
    banner.appendChild(heading);
    const stats = el('div', { className: 'guild-stats' });
    for (const [label, value] of [
      [t('Thành viên'), `${guild.members.length}/${guild.capacity}`],
      [t('Vinh quang'), formatNumber(guild.glory)],
      [t('Ngân khố'), formatNumber(guild.treasury)],
      [t('Lãnh thổ'), String(guild.zones.length + guild.cities.length)],
    ]) {
      const tile = el('div', { className: 'guild-stat' });
      tile.append(el('span', { text: label }), el('strong', { text: value }));
      stats.appendChild(tile);
    }
    banner.appendChild(stats);
    body.appendChild(banner);

    const tabs = el('div', { className: 'guild-tabs', attrs: { role: 'tablist' } });
    const wars = guild.wars.length;
    for (const [key, label] of [['overview', t('Tổng quan')], ['members', t('Thành viên')], ['territory', t('Lãnh thổ')], ['log', t('Nhật ký')]] as const) {
      const tab = el('button', { className: `guild-tab${this.tab === key ? ' active' : ''}`, text: label, attrs: { role: 'tab', 'aria-selected': String(this.tab === key), type: 'button' } });
      if (key === 'territory' && wars > 0) tab.appendChild(el('span', { className: 'hud-badge', text: String(wars) }));
      tab.addEventListener('click', () => {
        this.tab = key;
        this.render(data);
      });
      tabs.appendChild(tab);
    }
    body.appendChild(tabs);

    const page = el('div', { className: 'guild-page', attrs: { role: 'tabpanel' } });
    if (this.tab === 'overview') this.overviewTab(page, guild, leader);
    else if (this.tab === 'members') this.membersTab(page, guild, leader);
    else if (this.tab === 'territory') this.territoryTab(page, guild, data, leader);
    else this.logTab(page, guild);
    body.appendChild(page);

    const footer = el('div', { className: 'guild-footer' });
    footer.appendChild(this.confirmButton(guild.members.length === 1 ? t('Giải tán bang') : t('Rời bang'), () => guildApi.leave()));
    body.appendChild(footer);
  }

  private overviewTab(page: HTMLElement, guild: MyGuild, leader: boolean) {
    const grid = el('div', { className: 'guild-split' });

    const treasury = el('section', { className: 'guild-card' });
    treasury.appendChild(el('h4', { className: 'guild-card-title', text: t('Ngân khố') }));
    treasury.appendChild(el('p', { className: 'guild-figure', text: t('{0} vàng', formatNumber(guild.treasury)) }));
    const donate = el('div', { className: 'guild-form' });
    const amount = el('input', { attrs: { type: 'number', min: '1', placeholder: t('Số vàng'), 'aria-label': t('Số vàng góp') } }) as HTMLInputElement;
    const give = el('button', { className: 'small-btn primary', text: t('Góp vàng') }) as HTMLButtonElement;
    give.addEventListener('click', () => {
      const gold = Math.floor(Number(amount.value));
      if (gold <= 0) return showToast(t('Hãy nhập số vàng'), 'error');
      void this.act(give, () => guildApi.donate(gold), () => { amount.value = ''; });
    });
    donate.append(amount, give);
    treasury.appendChild(donate);
    page.appendChild(grid);
    grid.appendChild(treasury);

    const level = el('section', { className: 'guild-card' });
    level.appendChild(el('h4', { className: 'guild-card-title', text: t('Cấp bang') }));
    level.appendChild(el('p', { className: 'guild-figure', text: t('Cấp {0}/{1}', guild.level, guild.maxLevel) }));
    if (guild.level < guild.maxLevel) {
      level.appendChild(this.meter(guild.treasury, guild.upgradeCost, t('{0}/{1} vàng để nâng cấp', formatNumber(Math.min(guild.treasury, guild.upgradeCost)), formatNumber(guild.upgradeCost))));
      if (leader) {
        const up = el('button', { className: 'small-btn', text: t('Nâng cấp bang · {0} vàng ngân khố', formatNumber(guild.upgradeCost)) }) as HTMLButtonElement;
        up.disabled = guild.treasury < guild.upgradeCost;
        up.addEventListener('click', () => void this.act(up, () => guildApi.upgrade()));
        level.appendChild(up);
      } else level.appendChild(el('p', { className: 'unit-subtitle', text: t('Bang chủ nâng cấp bang bằng ngân khố. Góp vàng để giúp bang lên cấp.') }));
    } else level.appendChild(el('p', { className: 'unit-subtitle', text: t('Bang đã đạt cấp tối đa.') }));
    grid.appendChild(level);

    const war = el('section', { className: 'guild-card wide' });
    war.appendChild(el('h4', { className: 'guild-card-title', text: t('Chiến sự sắp tới') }));
    if (guild.wars.length === 0) war.appendChild(el('p', { className: 'unit-subtitle', text: t('Không có trận nào. Mở Bản đồ để tuyên chiến vùng tranh chấp hoặc công thành.') }));
    for (const entry of guild.wars) war.appendChild(this.warRow(entry));
    page.appendChild(war);
  }

  private membersTab(page: HTMLElement, guild: MyGuild, leader: boolean) {
    const top = Math.max(1, ...guild.members.map((member) => member.contribution));
    const members = [...guild.members].sort((a, b) => Number(b.role === 'LEADER') - Number(a.role === 'LEADER') || b.contribution - a.contribution);
    const table = el('div', { className: 'guild-table', attrs: { role: 'table' } });
    const head = el('div', { className: 'guild-row head', attrs: { role: 'row' } });
    for (const label of ['#', t('Thành viên'), t('Cấp'), t('Vinh quang'), t('Đóng góp'), '']) head.appendChild(el('span', { text: label }));
    table.appendChild(head);
    members.forEach((member, index) => {
      const row = el('div', { className: 'guild-row', attrs: { role: 'row' } });
      row.appendChild(el('span', { className: 'guild-rank', text: String(index + 1) }));
      const name = el('span', { className: 'guild-member-name' });
      name.appendChild(el('strong', { text: member.username }));
      if (member.role === 'LEADER') name.appendChild(el('span', { className: 'guild-chip leader', text: t('Bang chủ') }));
      row.appendChild(name);
      row.appendChild(el('span', { text: String(member.level) }));
      row.appendChild(el('span', { text: formatNumber(member.glory) }));
      const share = el('span', { className: 'guild-share' });
      share.appendChild(el('em', { text: formatNumber(member.contribution) }));
      share.appendChild(this.meter(member.contribution, top));
      row.appendChild(share);
      const action = el('span', { className: 'guild-row-action' });
      if (leader && member.role !== 'LEADER') action.appendChild(this.confirmButton(t('Mời ra'), () => guildApi.kick(member.playerId)));
      row.appendChild(action);
      table.appendChild(row);
    });
    page.appendChild(table);
  }

  private territoryTab(page: HTMLElement, guild: MyGuild, data: GuildOverview, leader: boolean) {
    if (guild.wars.length) {
      const war = el('section', { className: 'guild-card' });
      war.appendChild(el('h4', { className: 'guild-card-title', text: t('Chiến sự · {0}', guild.wars.length) }));
      for (const entry of guild.wars) war.appendChild(this.warRow(entry));
      page.appendChild(war);
    }
    const zones = el('section', { className: 'guild-card' });
    zones.appendChild(el('h4', { className: 'guild-card-title', text: t('Vùng tranh chấp đang giữ · {0}', guild.zones.length) }));
    if (guild.zones.length === 0) {
      zones.appendChild(el('p', { className: 'unit-subtitle', text: leader
        ? t('Chưa giữ vùng nào. Mở Bản đồ, bấm một vùng tranh chấp giáp nước bạn để tuyên chiến ({0} vàng ngân khố, cần {1} thành viên).', formatNumber(data.rules.declareGold), data.rules.minMembers)
        : t('Chưa giữ vùng nào. Bang chủ tuyên chiến từ bản đồ.') }));
    } else zones.appendChild(this.tiles(guild.zones.map((zone) => ({ name: zone.name, tag: t('Vùng') }))));
    page.appendChild(zones);

    const cities = el('section', { className: 'guild-card' });
    cities.appendChild(el('h4', { className: 'guild-card-title', text: t('Thành trì đã chiếm · {0}', guild.cities.length) }));
    if (guild.cities.length === 0) cities.appendChild(el('p', { className: 'unit-subtitle', text: t('Chưa chiếm thành nào. Bấm một thành nổi tiếng trên Bản đồ để xem phòng thủ và tuyên chiến công thành; cần máy công thành từ Xưởng Công Thành.') }));
    else cities.appendChild(this.tiles(guild.cities.map((city) => ({ name: city.name, tag: city.size === 'CAPITAL' ? t('Kinh đô') : t('Thành') }))));
    page.appendChild(cities);
  }

  private logTab(page: HTMLElement, guild: MyGuild) {
    if (guild.events.length === 0) return void page.appendChild(el('div', { className: 'empty-state', text: t('Chưa có sự kiện nào.') }));
    const line = el('ol', { className: 'guild-timeline' });
    for (const event of guild.events) {
      const item = el('li');
      item.appendChild(el('time', { text: new Date(event.createdAt).toLocaleString(locale()) }));
      item.appendChild(el('span', { text: event.text }));
      line.appendChild(item);
    }
    page.appendChild(line);
  }

  // -- small parts -------------------------------------------------------------

  private warRow(war: MyGuild['wars'][number]) {
    const row = el('div', { className: `guild-war ${war.kind === 'SIEGE' ? 'siege' : ''}` });
    row.appendChild(el('span', { className: 'guild-chip', text: war.kind === 'SIEGE' ? t('Vây thành') : t('Giành vùng') }));
    row.appendChild(el('strong', { text: war.name }));
    row.appendChild(el('span', { className: 'guild-war-time', text: t('Bắt đầu sau {0}', formatDuration(war.startsInSeconds)) }));
    return row;
  }

  private tiles(items: { name: string; tag: string }[]) {
    const grid = el('div', { className: 'guild-tiles' });
    for (const item of items) {
      const tile = el('div', { className: 'guild-tile' });
      tile.append(el('strong', { text: item.name }), el('span', { text: item.tag }));
      grid.appendChild(tile);
    }
    return grid;
  }

  private crest(letter: string, size: 'small' | 'large' = 'small') {
    return el('span', { className: `guild-crest ${size}`, text: letter, attrs: { 'aria-hidden': 'true' } });
  }

  private meter(value: number, max: number, label?: string) {
    const box = el('span', { className: 'guild-meter' });
    const bar = el('span', { className: 'guild-meter-bar' });
    const fill = el('span');
    fill.style.width = `${Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100))}%`;
    bar.appendChild(fill);
    box.appendChild(bar);
    if (label) box.appendChild(el('small', { text: label }));
    return box;
  }

  /** For what can't be undone: the first click only asks. */
  private confirmButton(label: string, action: () => Promise<unknown>) {
    const button = el('button', { className: 'small-btn', text: label }) as HTMLButtonElement;
    let armed = false;
    button.addEventListener('click', () => {
      if (!armed) {
        armed = true;
        button.textContent = t('Bấm lần nữa để xác nhận');
        return;
      }
      void this.act(button, action);
    });
    return button;
  }

  private async act(control: HTMLButtonElement, action: () => Promise<unknown>, done?: () => void) {
    control.disabled = true;
    try {
      await action();
      done?.();
      eventBus.emit('progress:refresh', undefined);
      this.options.onChanged();
    } catch (error) {
      showToast(error instanceof ApiRequestError ? error.message : t('Không thể thực hiện'), 'error');
      control.disabled = false;
    }
    await this.refresh();
  }

  show() {
    void revealPanel(this.element, () => this.refresh());
  }

  hide() {
    this.element.classList.remove('visible');
  }
}
