import { el, getUiRoot } from '../dom';

let container: HTMLElement | null = null;

function ensureContainer(): HTMLElement {
  if (container && document.body.contains(container)) return container;
  container = el('div', { className: 'toast-container' });
  getUiRoot().appendChild(container);
  return container;
}

export function showToast(message: string, type: 'success' | 'error' | 'info' = 'info', durationMs = 3200) {
  const root = ensureContainer();
  const toast = el('div', { className: `toast ${type}`, text: message });
  root.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, durationMs);
}
