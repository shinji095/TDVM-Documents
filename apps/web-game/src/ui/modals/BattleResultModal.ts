import { el, formatNumber } from '../dom';
import { RESOURCE_LABELS, UNIT_LABELS } from '../../types/game.types';
import type { InitiateBattleResponse } from '../../types/api.types';
import { t } from '../../i18n';
import { npcLevelLabel } from '../components/npc-label';
import { bindDialog } from '../components/dialog';

export class BattleResultModal {
  readonly element: HTMLElement;
  private releaseFocus: () => void = () => {};

  constructor(result: InitiateBattleResponse, onClose: () => void) {
    this.element = el('div', { className: 'modal-overlay visible' });

    const box = el('div', { className: 'modal-box battle-report' });
    const title = result.title ?? (result.kind === 'DEFENSE'
      ? t('Thành bị tấn công bởi {0}', result.npcEnemy.name)
      : result.kind === 'PLUNDER'
        ? t('Cướp phá {0} (Lv.{1})', result.npcEnemy.name, result.npcEnemy.level)
        : result.npcEnemy.kind
          ? t('Kết quả trận chiến với {0} ({1})', result.npcEnemy.name, npcLevelLabel({ kind: result.npcEnemy.kind, level: result.npcEnemy.level }))
          : t('Kết quả trận chiến với {0} (Lv.{1})', result.npcEnemy.name, result.npcEnemy.level));
    const heading = el('h2', { text: title });
    box.appendChild(heading);

    const resultClass = result.result === 'VICTORY' ? 'victory' : result.result === 'DEFEAT' ? 'defeat' : 'draw';
    const resultLabel = result.result === 'VICTORY' ? t('CHIẾN THẮNG') : result.result === 'DEFEAT' ? t('THẤT BẠI') : t('HÒA');
    box.appendChild(el('div', { className: `battle-result-banner ${resultClass}`, text: resultLabel }));

    if (result.totalRounds > 0) box.appendChild(el('p', { text: t('Số vòng chiến đấu: {0}', result.totalRounds) }));

    const casualtyList = el('div', { className: 'casualty-list' });
    casualtyList.appendChild(el('div', { className: 'side-label', text: t('Quân của bạn mất') }));
    for (const c of result.casualties.attacker.filter((row) => row.lost > 0)) {
      casualtyList.appendChild(el('div', { text: `${UNIT_LABELS[c.unitCode] ?? c.unitCode}: -${c.lost}` }));
    }
    casualtyList.appendChild(el('div', { className: 'side-label', text: t('Quân địch mất') }));
    for (const c of result.casualties.defender.filter((row) => row.lost > 0)) {
      casualtyList.appendChild(el('div', { text: `${UNIT_LABELS[c.unitCode] ?? c.unitCode}: -${c.lost}` }));
    }
    box.appendChild(casualtyList);

    if (result.drops?.length) {
      const loot = el('div', { className: 'battle-drops' });
      loot.appendChild(el('div', { className: 'side-label', text: t('Vật phẩm rơi') }));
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
      box.appendChild(el('div', { className: 'side-label', text: result.kind === 'PLUNDER' ? t('Chiến lợi phẩm (nhận khi quân về)') : t('Phần thưởng') }));
      box.appendChild(amounts(result.reward, '+'));
    }
    if (result.stolen) {
      box.appendChild(el('div', { className: 'side-label', text: t('Tài nguyên bị cướp') }));
      box.appendChild(amounts(result.stolen, '-'));
    }
    if (result.glory) box.appendChild(el('p', { text: t('Vinh quang: +{0}', formatNumber(result.glory)) }));

    const fought = (result.heroes ?? []).filter((hero) => hero.exp > 0);
    if (fought.length) {
      const heroes = el('div', { className: 'battle-drops' });
      heroes.appendChild(el('div', { className: 'side-label', text: t('Anh hùng') }));
      for (const hero of fought) {
        heroes.appendChild(el('div', { text: t('{0}: +{1} kinh nghiệm{2}', hero.name, formatNumber(hero.exp), hero.leveledUp ? t(' · lên cấp {0}!', hero.level) : '') }));
      }
      box.appendChild(heroes);
    }

    const closeBtn = el('button', { className: 'btn', text: t('Đóng') });
    closeBtn.style.marginTop = '16px';
    closeBtn.addEventListener('click', () => {
      this.destroy();
      onClose();
    });
    box.appendChild(closeBtn);

    this.element.appendChild(box);
    this.releaseFocus = bindDialog(this.element, box, heading, () => { this.destroy(); onClose(); });
  }

  destroy() {
    this.element.remove();
    this.releaseFocus();
  }
}
