import { iconUrl } from '../game/art/asset-urls';
/** Realistic bronze-and-teal icons shared by the HUD and management panels. */

export type IconName =
  | 'resource-gold'
  | 'resource-wood'
  | 'resource-stone'
  | 'resource-food'
  | 'action-build'
  | 'action-army'
  | 'action-world'
  | 'action-map'
  | 'action-items'
  | 'action-heroes'
  | 'action-guild'
  | 'action-menu'
  | 'action-trade'
  | 'action-religion'
  | 'action-quest'
  | 'action-research'
  | 'action-logout'
  | 'action-language';

const FILES: Record<IconName, string> = {
  'resource-gold': 'hud_gold',
  'resource-wood': 'hud_wood',
  'resource-stone': 'hud_stone',
  'resource-food': 'hud_food',
  'action-build': 'hud_build',
  'action-army': 'hud_army',
  'action-world': 'hud_world',
  'action-map': 'hud_map',
  'action-items': 'hud_items',
  'action-heroes': 'hud_heroes',
  'action-guild': 'hud_guild',
  'action-menu': 'hud_menu',
  'action-trade': 'hud_trade',
  'action-religion': 'hud_religion',
  'action-quest': 'hud_quest',
  'action-research': 'hud_research',
  'action-logout': 'hud_logout',
  'action-language': 'hud_world',
};

/** Markup for the given icon, sized by its `.icon` wrapper. */
export function iconMarkup(name: IconName): string {
  return `<img src="${iconUrl(FILES[name])}" alt="" draggable="false">`;
}
