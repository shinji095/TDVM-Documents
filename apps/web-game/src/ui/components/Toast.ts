import { el, getUiRoot } from '../dom';
import { t } from '../../i18n';

let container: HTMLElement | null = null;

function ensureContainer(): HTMLElement {
  if (container && document.body.contains(container)) return container;
  container = el('div', { className: 'toast-container' });
  getUiRoot().appendChild(container);
  return container;
}

export function showToast(message: string, type: 'success' | 'error' | 'info' = 'info', durationMs = 3200) {
  const root = ensureContainer();
  const toast = el('div', { className: `toast ${type}`, attrs: { role: type === 'error' ? 'alert' : 'status' } });
  toast.appendChild(el('span', { text: message }));
  const dismiss = el('button', { className: 'toast-close', text: '✕', attrs: { 'aria-label': t('Đóng'), type: 'button' } });
  dismiss.addEventListener('click', () => toast.remove());
  toast.appendChild(dismiss);
  root.appendChild(toast);
  if (type !== 'error') setTimeout(() => {
    toast.remove();
  }, durationMs);
}
