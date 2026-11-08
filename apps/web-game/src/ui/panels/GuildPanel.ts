import { panelHeader, panelError, panelLoading, revealPanel } from '../components/panel';
import { el, formatDuration, formatNumber } from '../dom';
import { guildApi, type GuildOverview, type MyGuild } from '../../services/api/guild-api';
import { ApiRequestError } from '../../services/api/api-client';
import { showToast } from '../components/Toast';
import { eventBus } from '../../app/event-bus';
import { locale, t } from '../../i18n';

export interface GuildPanelOptions {
  onClose: () => void;
  onChanged: () => void;
}

export class GuildPanel {
  readonly element: HTMLElement;
  private options: GuildPanelOptions;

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
    const previous = this.element.scrollTop;
    // A refresh must not wipe what's being typed.
    const active = document.activeElement;
    if (active instanceof HTMLInputElement && this.element.contains(active) && active.value) return;
    this.element.innerHTML = '';
    const header = panelHeader(data.guild ? data.guild.name : t('Bang Hội'), () => this.options.onClose(), 'action-guild');
    this.element.appendChild(header);
    const body = el('div', { className: 'side-panel-body' });
    if (data.guild) this.renderGuild(body, data.guild, data);
    else this.renderNoGuild(body, data);
    this.element.appendChild(body);
    this.element.scrollTop = previous;
  }

  private renderNoGuild(body: HTMLElement, data: GuildOverview) {
    body.appendChild(el('p', { className: 'unit-subtitle', text: t('Bang hội giành các vùng tranh chấp trên bản đồ cho nước mình. Chỉ người cùng nước mới vào được một bang.') }));
    body.appendChild(el('h4', { className: 'item-group-title', text: t('Lập bang mới') }));
    const form = el('div', { className: 'guild-form' });
    const name = el('input', { attrs: { type: 'text', placeholder: t('Tên bang (3-24 ký tự)'), maxlength: '24' } }) as HTMLInputElement;
    const create = el('button', { className: 'small-btn primary', text: t('Lập bang · {0} vàng', formatNumber(data.rules.createGold)) }) as HTMLButtonElement;
    create.addEventListener('click', () => void this.act(create, () => guildApi.create(name.value), () => { name.value = ''; }));
    form.append(name, create);
    body.appendChild(form);

    body.appendChild(el('h4', { className: 'item-group-title', text: t('Các bang cùng nước') }));
    if (data.guilds.length === 0) body.appendChild(el('div', { className: 'empty-state', text: t('Nước bạn chưa có bang nào.') }));
    for (const guild of data.guilds) {
      const row = el('div', { className: 'list-item' });
      const info = el('div', { className: 'list-item-info' });
      info.appendChild(el('h4', { text: guild.name }));
      info.appendChild(el('p', { text: t('Cấp {0} · {1}/{2} thành viên', guild.level, guild.members, guild.capacity) }));
      row.appendChild(info);
      const action = el('div', { className: 'list-item-action' });
      const join = el('button', { className: 'small-btn primary', text: t('Gia nhập') }) as HTMLButtonElement;
      join.disabled = guild.members >= guild.capacity;
      join.addEventListener('click', () => void this.act(join, () => guildApi.join(guild.id)));
      action.appendChild(join);
      row.appendChild(action);
      body.appendChild(row);
    }
  }

  private renderGuild(body: HTMLElement, guild: MyGuild, data: GuildOverview) {
    const leader = guild.myRole === 'LEADER';
    body.appendChild(el('p', { text: t('Cấp {0}/{1} · {2}/{3} thành viên · {4} vinh quang', guild.level, guild.maxLevel, guild.members.length, guild.capacity, formatNumber(guild.glory)) }));
    body.appendChild(el('p', { text: t('Ngân khố: {0} vàng', formatNumber(guild.treasury)) }));

    const donate = el('div', { className: 'guild-form' });
    const amount = el('input', { attrs: { type: 'number', min: '1', placeholder: t('Số vàng') } }) as HTMLInputElement;
    const give = el('button', { className: 'small-btn primary', text: t('Góp vàng') }) as HTMLButtonElement;
    give.addEventListener('click', () => {
      const gold = Math.floor(Number(amount.value));
      if (gold <= 0) return showToast(t('Hãy nhập số vàng'), 'error');
      void this.act(give, () => guildApi.donate(gold), () => { amount.value = ''; });
    });
    donate.append(amount, give);
    body.appendChild(donate);

    if (leader && guild.level < guild.maxLevel) {
      const up = el('button', { className: 'small-btn', text: t('Nâng cấp bang · {0} vàng ngân khố', formatNumber(guild.upgradeCost)) }) as HTMLButtonElement;
      up.disabled = guild.treasury < guild.upgradeCost;
      up.addEventListener('click', () => void this.act(up, () => guildApi.upgrade()));
      body.appendChild(up);
    }

    body.appendChild(el('h4', { className: 'item-group-title', text: t('Vùng tranh chấp') }));
    if (guild.wars.length) {
      for (const war of guild.wars) body.appendChild(el('p', { text: t('{0} {1}: bắt đầu sau {2}. Gửi quân từ bản đồ.', war.kind === 'SIEGE' ? t('Đang vây thành') : t('Đang đánh'), war.name, formatDuration(war.startsInSeconds)) }));
    }
    body.appendChild(el('p', {
      className: 'unit-subtitle',
      text: guild.zones.length
        ? t('Đang giữ: {0}', guild.zones.map((zone) => zone.name).join(', '))
        : leader
          ? t('Chưa giữ vùng nào. Mở Bản đồ, bấm một vùng tranh chấp giáp nước bạn để tuyên chiến ({0} vàng ngân khố, cần {1} thành viên).', formatNumber(data.rules.declareGold), data.rules.minMembers)
          : t('Chưa giữ vùng nào. Bang chủ tuyên chiến từ bản đồ.'),
    }));

    body.appendChild(el('h4', { className: 'item-group-title', text: t('Thành trì đã chiếm') }));
    body.appendChild(el('p', {
      className: 'unit-subtitle',
      text: guild.cities.length
        ? guild.cities.map((city) => `${city.name}${city.size === 'CAPITAL' ? t(' (Kinh đô)') : ''}`).join(', ')
        : t('Chưa chiếm thành nào. Bấm một thành nổi tiếng trên Bản đồ để xem phòng thủ và tuyên chiến công thành; cần máy công thành từ Xưởng Công Thành.'),
    }));

    body.appendChild(el('h4', { className: 'item-group-title', text: t('Thành viên') }));
    for (const member of guild.members) {
      const row = el('div', { className: 'list-item' });
      const info = el('div', { className: 'list-item-info' });
      info.appendChild(el('h4', { text: `${member.username}${member.role === 'LEADER' ? t(' · Bang chủ') : ''}` }));
      info.appendChild(el('p', { text: t('Cấp {0} · {1} vinh quang · góp {2} vàng', member.level, formatNumber(member.glory), formatNumber(member.contribution)) }));
      row.appendChild(info);
      if (leader && member.role !== 'LEADER') {
        const action = el('div', { className: 'list-item-action' });
        action.appendChild(this.confirmButton(t('Mời ra'), () => guildApi.kick(member.playerId)));
        row.appendChild(action);
      }
      body.appendChild(row);
    }

    body.appendChild(el('h4', { className: 'item-group-title', text: t('Sự kiện') }));
    for (const event of guild.events) body.appendChild(el('p', { className: 'unit-subtitle', text: `${new Date(event.createdAt).toLocaleString(locale())}: ${event.text}` }));

    const last = guild.members.length === 1;
    body.appendChild(this.confirmButton(last ? t('Giải tán bang') : t('Rời bang'), () => guildApi.leave()));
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
