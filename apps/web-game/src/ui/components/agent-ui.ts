import { el, formatNumber } from '../dom';
import { artFrame, personArt } from '../art';
import type { AgentOffer } from '../../services/api/trade-api';
import { t } from '../../i18n';

export type AgentKind = 'merchant' | 'missionary';

/** Highest grade first, so the best guests are what you see. */
const GRADES = ['white', 'green', 'blue', 'purple'];
const grade = (rarity: string) => GRADES.indexOf(rarity.toLowerCase());

export interface OffersView {
  title: string;
  subtitle: string;
  kind: AgentKind;
  offers: AgentOffer[];
  full: boolean;
  /** One line of what the guest brings, besides the numbers. */
  note: (offer: AgentOffer) => string;
  stats: { label: string; value: (offer: AgentOffer) => number | string }[];
  hireLabel: (offer: AgentOffer) => string;
  onHire: (button: HTMLButtonElement, offer: AgentOffer) => void;
  empty: string;
}

/** A Tavern-style window: only the people waiting to be hired, best first. */
export function offersView(options: OffersView): HTMLElement {
  const view = el('div', { className: 'agent-hire' });
  const head = el('div', { className: 'agent-hire-head' });
  head.appendChild(el('h4', { className: 'panel-group', text: options.title }));
  head.appendChild(el('p', { className: 'unit-subtitle', text: options.subtitle }));
  view.appendChild(head);
  if (options.offers.length === 0) view.appendChild(el('div', { className: 'empty-state', text: options.empty }));
  const grid = el('div', { className: 'agent-offers' });
  for (const offer of [...options.offers].sort((a, b) => grade(b.rarity) - grade(a.rarity))) {
    const rarity = offer.rarity.toLowerCase();
    const card = el('div', { className: `agent-offer rarity-${rarity}` });
    card.appendChild(artFrame(personArt(options.kind, offer.name, offer.gender), { size: 'large', portrait: true, rarity: offer.rarity }));
    const info = el('div', { className: 'agent-offer-info' });
    info.appendChild(el('h4', { className: `rarity-${rarity}`, text: offer.name }));
    info.appendChild(el('p', { className: 'unit-subtitle', text: `${t('Phẩm {0}', offer.rarityName)} · ${options.note(offer)}` }));
    const stats = el('div', { className: 'agent-offer-stats' });
    for (const stat of options.stats) {
      const cell = el('div');
      cell.append(el('span', { text: stat.label }), el('strong', { text: typeof stat.value(offer) === 'number' ? formatNumber(stat.value(offer) as number) : String(stat.value(offer)) }));
      stats.appendChild(cell);
    }
    info.appendChild(stats);
    const hire = el('button', { className: 'small-btn primary', text: options.full ? t('Hết chỗ') : options.hireLabel(offer) }) as HTMLButtonElement;
    hire.disabled = options.full;
    hire.addEventListener('click', () => options.onHire(hire, offer));
    info.appendChild(hire);
    card.appendChild(info);
    grid.appendChild(card);
  }
  view.appendChild(grid);
  return view;
}

export interface RosterEntry {
  id: string;
  name: string;
  rarity: string;
  subtitle: string;
  gender: 'MALE' | 'FEMALE';
  badge?: string;
}

/** The people you own, one per row; the chosen one's sheet sits beside it. */
export function rosterSplit(kind: AgentKind, entries: RosterEntry[], selected: string | null, onSelect: (id: string) => void, detail: HTMLElement): HTMLElement {
  const split = el('div', { className: 'agent-split' });
  const list = el('div', { className: 'agent-roster' });
  for (const entry of entries) {
    const row = el('button', { className: `agent-roster-row${entry.id === selected ? ' selected' : ''}`, attrs: { type: 'button', 'aria-pressed': String(entry.id === selected) } });
    row.appendChild(artFrame(personArt(kind, entry.name, entry.gender), { size: 'small', portrait: true, rarity: entry.rarity }));
    const text = el('span', { className: 'agent-roster-text' });
    text.appendChild(el('strong', { className: `rarity-${entry.rarity.toLowerCase()}`, text: entry.name }));
    text.appendChild(el('small', { text: entry.subtitle }));
    row.appendChild(text);
    if (entry.badge) row.appendChild(el('span', { className: 'hero-list-dot', attrs: { title: entry.badge } }));
    row.addEventListener('click', () => onSelect(entry.id));
    list.appendChild(row);
  }
  const pane = el('div', { className: 'agent-detail' });
  pane.appendChild(detail);
  split.append(list, pane);
  return split;
}
