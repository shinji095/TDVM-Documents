import { el, formatDuration } from '../dom';
import { t } from '../../i18n';
import { bindDialog } from '../components/dialog';

/**
 * Shown when an army reaches its target: command the battle by hand, or let it fight on its own.
 * Doing nothing is a choice too; when the countdown ends the army fights without its player.
 */
export class BattleChoiceModal {
  readonly element = el('div', { className: 'modal-overlay visible' });
  private releaseFocus: () => void;
  private handle: number;
  private settled = false;

  constructor(campName: string, choiceUntil: number, private readonly onChoice: (choice: 'command' | 'auto' | 'timeout') => void) {
    const box = el('div', { className: 'modal-box battle-choice' });
    const heading = el('h2', { text: t('Quân đã đến {0}', campName) });
    const countdown = el('strong', { className: 'battle-choice-countdown' });
    const line = el('p');
    line.append(t('Bạn muốn tự chỉ huy trận này? Còn '), countdown, t(' để quyết định, sau đó quân sẽ tự đánh.'));
    const actions = el('div', { className: 'battle-choice-actions' });
    const command = el('button', { className: 'btn', text: t('Chỉ huy trận đánh'), attrs: { type: 'button' } });
    const auto = el('button', { className: 'small-btn', text: t('Để quân tự đánh'), attrs: { type: 'button' } });
    command.addEventListener('click', () => this.settle('command'));
    auto.addEventListener('click', () => this.settle('auto'));
    actions.append(command, auto);
    box.append(heading, line, actions);
    this.element.appendChild(box);
    this.releaseFocus = bindDialog(this.element, box, heading, () => this.settle('auto'));
    const tick = () => {
      const seconds = Math.ceil((choiceUntil - Date.now()) / 1000);
      countdown.textContent = formatDuration(Math.max(0, seconds));
      if (seconds <= 0) this.settle('timeout');
    };
    this.handle = window.setInterval(tick, 250);
    tick();
  }

  private settle(choice: 'command' | 'auto' | 'timeout') {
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
