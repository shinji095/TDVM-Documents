import { el, formatNumber } from '../dom';
import { RESOURCE_LABELS, UNIT_LABELS } from '../../types/game.types';
import type { InitiateBattleResponse } from '../../types/api.types';

export class BattleResultModal {
  readonly element: HTMLElement;

  constructor(result: InitiateBattleResponse, onClose: () => void) {
    this.element = el('div', { className: 'modal-overlay visible' });

    const box = el('div', { className: 'modal-box' });
    const title = result.title ?? (result.kind === 'DEFENSE'
      ? `Thành bị tấn công bởi ${result.npcEnemy.name}`
      : result.kind === 'PLUNDER'
        ? `Cướp phá ${result.npcEnemy.name} (Lv.${result.npcEnemy.level})`
        : `Kết quả trận chiến với ${result.npcEnemy.name} (Lv.${result.npcEnemy.level})`);
    box.appendChild(el('h2', { text: title }));

    const resultClass = result.result === 'VICTORY' ? 'victory' : result.result === 'DEFEAT' ? 'defeat' : 'draw';
    const resultLabel = result.result === 'VICTORY' ? 'CHIẾN THẮNG' : result.result === 'DEFEAT' ? 'THẤT BẠI' : 'HÒA';
    box.appendChild(el('div', { className: `battle-result-banner ${resultClass}`, text: resultLabel }));

    if (result.totalRounds > 0) box.appendChild(el('p', { text: `Số vòng chiến đấu: ${result.totalRounds}` }));

    const casualtyList = el('div', { className: 'casualty-list' });
    casualtyList.appendChild(el('div', { className: 'side-label', text: 'Quân của bạn mất' }));
    for (const c of result.casualties.attacker.filter((row) => row.lost > 0)) {
      casualtyList.appendChild(el('div', { text: `${UNIT_LABELS[c.unitCode] ?? c.unitCode}: -${c.lost}` }));
    }
    casualtyList.appendChild(el('div', { className: 'side-label', text: 'Quân địch mất' }));
    for (const c of result.casualties.defender.filter((row) => row.lost > 0)) {
      casualtyList.appendChild(el('div', { text: `${UNIT_LABELS[c.unitCode] ?? c.unitCode}: -${c.lost}` }));
    }
    box.appendChild(casualtyList);

    if (result.drops?.length) {
      const loot = el('div', { className: 'battle-drops' });
      loot.appendChild(el('div', { className: 'side-label', text: 'Vật phẩm rơi' }));
      for (const drop of result.drops) loot.appendChild(el('div', { text: `${drop.name} x${drop.quantity}` }));
      box.appendChild(loot);
    }

    const amounts = (values: Record<string, string>, sign: string) => {
      const row = el('div', { className: 'cost-row' });
      for (const [code, amount] of Object.entries(values)) {
        if (Number(amount) <= 0) continue;
        const label = RESOURCE_LABELS[code.toUpperCase() as keyof typeof RESOURCE_LABELS] ?? code.toUpperCase();
        row.appendChild(el('span', { className: 'cost-chip', text: `${label}: ${sign}${formatNumber(Number(amount))}` }));
      }
      return row;
    };
    if (result.reward) {
      box.appendChild(el('div', { className: 'side-label', text: result.kind === 'PLUNDER' ? 'Chiến lợi phẩm (nhận khi quân về)' : 'Phần thưởng' }));
      box.appendChild(amounts(result.reward, '+'));
    }
    if (result.stolen) {
      box.appendChild(el('div', { className: 'side-label', text: 'Tài nguyên bị cướp' }));
      box.appendChild(amounts(result.stolen, '-'));
    }
    if (result.glory) box.appendChild(el('p', { text: `Vinh quang: +${formatNumber(result.glory)}` }));

    const fought = (result.heroes ?? []).filter((hero) => hero.exp > 0);
    if (fought.length) {
      const heroes = el('div', { className: 'battle-drops' });
      heroes.appendChild(el('div', { className: 'side-label', text: 'Anh hùng' }));
      for (const hero of fought) {
        heroes.appendChild(el('div', { text: `${hero.name}: +${formatNumber(hero.exp)} kinh nghiệm${hero.leveledUp ? ` · lên cấp ${hero.level}!` : ''}` }));
      }
      box.appendChild(heroes);
    }

    const closeBtn = el('button', { className: 'btn', text: 'Đóng' });
    closeBtn.style.marginTop = '16px';
    closeBtn.addEventListener('click', () => {
      this.destroy();
      onClose();
    });
    box.appendChild(closeBtn);

    this.element.appendChild(box);
  }

  destroy() {
    this.element.remove();
  }
}
