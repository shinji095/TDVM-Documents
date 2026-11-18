import { t } from '../../i18n';

/**
 * Camps and lairs count their levels on different scales (a Lv.15 camp of Empire troops outweighs
 * a Lv.50 lair of wild beasts), so the label says which one it is rather than a bare "Lv.".
 */
export function npcLevelLabel(npc: { kind: string; level: number }): string {
  if (npc.kind === 'REGION') return t('Quái cấp {0}', npc.level);
  return npc.kind === 'LAIR' ? t('Hang cấp {0}', npc.level) : t('Trại cấp {0}', npc.level);
}
