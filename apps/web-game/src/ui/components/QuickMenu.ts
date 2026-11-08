import { el } from '../dom';
import { iconMarkup, type IconName } from '../icons';

export interface QuickMenuEntry {
  icon: IconName;
  label: string;
  /** Where this also lives in the city, so the menu teaches the way there. */
  hint?: string;
  danger?: boolean;
  onSelect: () => void;
}

export interface QuickMenuGroup {
  title: string;
  entries: QuickMenuEntry[];
}

/** A pop-up above the bottom bar with everything that doesn't need a button of its own. */
export class QuickMenu {
  readonly element: HTMLElement;
  private isOpen = false;
  private onToggle: (open: boolean) => void;
  private returnFocus: HTMLElement | null = null;

  private readonly onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && this.isOpen) { event.preventDefault(); this.close(); }
  };

  private readonly onOutside = (event: PointerEvent) => {
    const target = event.target as HTMLElement;
    if (!this.element.contains(target) && !target.closest('[data-quick-menu-toggle]')) this.close(false);
  };

  constructor(groups: QuickMenuGroup[], onToggle: (open: boolean) => void) {
    this.onToggle = onToggle;
    this.element = el('div', { className: 'quick-menu' });
    for (const group of groups) {
      this.element.appendChild(el('div', { className: 'quick-menu-title', text: group.title }));
      const grid = el('div', { className: 'quick-menu-grid' });
      for (const entry of group.entries) grid.appendChild(this.tile(entry));
      this.element.appendChild(grid);
    }
    document.addEventListener('keydown', this.onKey);
    document.addEventListener('pointerdown', this.onOutside, true);
  }

  private tile(entry: QuickMenuEntry) {
    const tile = el('button', { className: `quick-menu-tile${entry.danger ? ' danger' : ''}` });
    tile.appendChild(el('span', { className: 'icon', html: iconMarkup(entry.icon) }));
    const text = el('span', { className: 'quick-menu-text' });
    text.appendChild(el('span', { className: 'quick-menu-label', text: entry.label }));
    if (entry.hint) text.appendChild(el('span', { className: 'quick-menu-hint', text: entry.hint }));
    tile.appendChild(text);
    tile.addEventListener('click', () => {
      this.close();
      entry.onSelect();
    });
    return tile;
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  private open() {
    this.returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.isOpen = true;
    this.element.classList.add('visible');
    this.onToggle(true);
    this.element.querySelector<HTMLButtonElement>('button')?.focus();
  }

  close(restoreFocus = true) {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.element.classList.remove('visible');
    this.onToggle(false);
    if (restoreFocus && this.returnFocus?.isConnected) this.returnFocus.focus();
  }

  destroy() {
    document.removeEventListener('keydown', this.onKey);
    document.removeEventListener('pointerdown', this.onOutside, true);
    this.element.remove();
  }
}
