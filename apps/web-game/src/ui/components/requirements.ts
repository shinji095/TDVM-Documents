import { el } from '../dom';
import type { Requirement } from '../../services/api/progression-api';

/** Checklist of conditions, so a locked action always says exactly what is missing. */
export function requirementList(requirements: Requirement[], onlyUnmet = false): HTMLElement {
  const list = el('ul', { className: 'requirement-list' });
  for (const requirement of requirements) {
    if (onlyUnmet && requirement.met) continue;
    const item = el('li', { className: requirement.met ? 'met' : 'unmet' });
    item.appendChild(el('span', { className: 'mark', text: requirement.met ? '✓' : '✕' }));
    item.appendChild(el('span', { text: requirement.label }));
    if (!requirement.met) {
      item.appendChild(el('span', { className: 'progress', text: ` (${requirement.current}/${requirement.required})` }));
    }
    list.appendChild(item);
  }
  return list;
}
