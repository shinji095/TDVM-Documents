import { el, formatNumber } from '../dom';
import { RESOURCE_LABELS, UNIT_LABELS } from '../../types/game.types';
import type { NPCEnemySummary } from '../../types/api.types';
import { t } from '../../i18n';

const REWARD_ORDER = ['WOOD', 'STONE', 'FOOD', 'GOLD', 'EXP'];

/** What a camp holds, what to bring and what it pays. Used by the list and by the world map. */
export function appendCampInfo(parent: HTMLElement, npc: NPCEnemySummary) {
  const composition = Object.entries(npc.composition)
    .filter(([, qty]) => Number(qty) > 0)
    .map(([code, qty]) => `${UNIT_LABELS[code] ?? code}: ${formatNumber(Number(qty))}`)
    .join(' · ');
  parent.appendChild(el('p', { text: composition || t('Không có quân') }));

  if (npc.recommended) {
    const units = npc.recommended.units.map((code) => UNIT_LABELS[code] ?? code).join(', ');
    parent.appendChild(el('p', {
      className: 'unit-subtitle',
      text: t('Đề xuất: {0} lính bậc cao nhất của thời kỳ', formatNumber(npc.recommended.quantity)),
      attrs: { title: t('Chia đều: {0}', units) },
    }));
  }

  const rewards = el('div', { className: 'cost-row' });
  for (const code of REWARD_ORDER) {
    const amount = npc.rewards[code];
    if (!amount) continue;
    const label = RESOURCE_LABELS[code as keyof typeof RESOURCE_LABELS] ?? code;
    rewards.appendChild(el('span', { className: 'cost-chip', text: `${label}: ${formatNumber(Number(amount))}` }));
  }
  parent.appendChild(rewards);

  if (npc.drops.length) {
    const odds = npc.drops.map((drop) => `${drop.name} ${Math.round(drop.chance * 100)}%`).join(' · ');
    parent.appendChild(el('p', { className: 'unit-subtitle', text: t('Có thể rơi: {0}', odds) }));
  }
}
