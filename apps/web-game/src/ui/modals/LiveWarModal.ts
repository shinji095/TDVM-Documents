import { el, formatDuration } from '../dom';
import { t } from '../../i18n';
import { bindDialog } from '../components/dialog';
import type { LiveWar } from '../../services/api/live-api';

/**
 * A war the player has an army in is being fought now. Going onto the field puts their army under
 * their own command; staying away leaves it to the computer, which fights it all the same.
 */
export class LiveWarModal {
  readonly element = el('div', { className: 'modal-overlay visible' });
  private releaseFocus: () => void;
  private handle: number;
  private settled = false;

  constructor(war: LiveWar, private readonly onChoice: (choice: 'enter' | 'later') => void) {
    const box = el('div', { className: 'modal-box battle-choice' });
    const heading = el('h2', {
      text: war.kind === 'RAID'
        ? war.side === 'ATTACK' ? t('Trận cướp {0} đang diễn ra', war.placeName) : t('{0} đang tấn công thành của bạn', war.placeName)
        : war.kind === 'SIEGE' ? t('Công thành {0} đang diễn ra', war.placeName) : t('Chiến sự tại {0} đang diễn ra', war.placeName),
    });
    const countdown = el('strong', { className: 'battle-choice-countdown' });
    const line = el('p');
    line.append(
      war.side === 'ATTACK' ? t('Quân của bạn đang tấn công. ') : t('Quân của bạn đang phòng thủ. '),
      t('Trận còn '), countdown,
      war.kind === 'RAID' ? t('. Vào chiến trường để tự chỉ huy quân mình; nếu không, máy sẽ đánh thay.') : t('. Vào chiến trường để tự chỉ huy quân mình cùng đồng minh; nếu không, máy sẽ đánh thay.'),
    );
    const actions = el('div', { className: 'battle-choice-actions' });
    const enter = el('button', { className: 'btn', text: t('Vào chiến trường'), attrs: { type: 'button' } });
    const later = el('button', { className: 'small-btn', text: t('Để máy đánh'), attrs: { type: 'button' } });
    enter.addEventListener('click', () => this.settle('enter'));
    later.addEventListener('click', () => this.settle('later'));
    actions.append(enter, later);
    box.append(heading, line, actions);
    this.element.appendChild(box);
    this.releaseFocus = bindDialog(this.element, box, heading, () => this.settle('later'));
    const tick = () => {
      const seconds = Math.ceil((Date.parse(war.endsAt) - Date.now()) / 1000);
      countdown.textContent = formatDuration(Math.max(0, seconds));
      if (seconds <= 0) this.settle('later');
    };
    this.handle = window.setInterval(tick, 500);
    tick();
  }

  private settle(choice: 'enter' | 'later') {
    if (this.settled) return;
    this.settled = true;
    this.destroy();
    this.onChoice(choice);
  }

  destroy() {
    window.clearInterval(this.handle);
    this.element.remove();
    this.releaseFocus();
  }
}
