import { el } from '../dom';
import { iconMarkup, type IconName } from '../icons';
import { t } from '../../i18n';

/** All management panels share the same heading, emblem and accessible close action. */
export function panelHeader(title: string, onClose: () => void, icon: IconName): HTMLElement {
  const header = el('div', { className: 'side-panel-header' });
  header.appendChild(el('span', { className: 'panel-emblem icon', html: iconMarkup(icon), attrs: { 'aria-hidden': 'true' } }));
  header.appendChild(el('h3', { text: title }));
  const close = el('button', { className: 'side-panel-close', text: '✕', attrs: { type: 'button', 'aria-label': t('Đóng') } });
  close.addEventListener('click', onClose);
  header.appendChild(close);
  return header;
}

/** Preserve loaded content while making a failed refresh recoverable in place. */
export function panelError(element: HTMLElement, message: string, retry: () => void) {
  element.querySelector('.panel-loading')?.remove();
  element.querySelector('.panel-error')?.remove();
  const error = el('div', { className: 'panel-error', attrs: { role: 'alert' } });
  error.appendChild(el('p', { text: message }));
  const button = el('button', { className: 'small-btn', text: t('Thử lại') });
  button.addEventListener('click', () => { error.remove(); retry(); });
  error.appendChild(button);
  element.appendChild(error);
}

export function panelLoading(element: HTMLElement) {
  if (!element.childElementCount) element.appendChild(el('div', { className: 'panel-loading', text: t('Đang tải...'), attrs: { role: 'status' } }));
}

export async function revealPanel(element: HTMLElement, refresh: () => Promise<void>) {
  const previous = document.activeElement;
  element.classList.add('visible');
  await refresh();
  if (element.classList.contains('visible') && document.activeElement === previous) {
    element.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  }
}
