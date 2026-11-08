/** Focus belongs to the visible dialog until it closes, then returns to its opener. */
export function bindDialog(overlay: HTMLElement, box: HTMLElement, title: HTMLElement, onClose: () => void): () => void {
  const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  title.id ||= `dialog-${crypto.randomUUID()}`;
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-labelledby', title.id);
  box.tabIndex = -1;
  const focusable = () => [...box.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href], [tabindex="0"]')].filter(node => node.getClientRects().length);
  const onKey = (event: KeyboardEvent) => {
    if (!overlay.isConnected) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); onClose(); }
    if (event.key !== 'Tab') return;
    const controls = focusable();
    const first = controls[0] ?? box;
    const last = controls[controls.length - 1] ?? box;
    if (event.shiftKey && (document.activeElement === first || !box.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && (document.activeElement === last || !box.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
  };
  document.addEventListener('keydown', onKey, true);
  queueMicrotask(() => { if (overlay.isConnected) (focusable()[0] ?? box).focus(); });
  return () => { document.removeEventListener('keydown', onKey, true); if (previous?.isConnected) previous.focus(); };
}
