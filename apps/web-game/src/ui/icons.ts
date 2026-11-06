/**
 * Hand-authored inline SVG icon set for the HUD.
 *
 * These icons are original line-art illustrations created for Project
 * Civilization — not extracted from any third-party pack, and not
 * derived from Terra Militaris / Ministry of War. They follow the
 * "restrained outlines, soft baked shadow, parchment/bronze" language
 * defined in docs/ART_BIBLE.md so there is zero licensing risk for
 * commercial use.
 *
 * Each icon is a 24x24 viewBox woodcut-style pictogram: a dark bronze
 * outline (#2b1c10) with a single warm fill color, matching the
 * resource/building palette already defined in game.types.ts.
 */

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
  | 'action-logout';

const STROKE = '#2b1c10';

const ICONS: Record<IconName, string> = {
  // Three stacked coins, embossed with a sun motif — matches GOLD.
  'resource-gold': `
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="12" cy="17" rx="8" ry="3.4" fill="#caa23a" stroke="${STROKE}" stroke-width="1.2"/>
      <ellipse cx="12" cy="13.6" rx="8" ry="3.4" fill="#e3c04a" stroke="${STROKE}" stroke-width="1.2"/>
      <ellipse cx="12" cy="10.2" rx="8" ry="3.4" fill="#ffd84d" stroke="${STROKE}" stroke-width="1.2"/>
      <circle cx="12" cy="10.2" r="3.1" fill="none" stroke="${STROKE}" stroke-width="1" opacity="0.6"/>
      <path d="M12 7.6l0.7 1.4h1.5l-1.2 1 0.5 1.5-1.5-0.9-1.5 0.9 0.5-1.5-1.2-1h1.5z" fill="${STROKE}" opacity="0.55"/>
    </svg>`,

  // End-grain log stack with growth rings — matches WOOD.
  'resource-wood': `
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="7.6" cy="15.5" r="4.6" fill="#a9703c" stroke="${STROKE}" stroke-width="1.2"/>
      <circle cx="7.6" cy="15.5" r="2.5" fill="none" stroke="#6e4423" stroke-width="1"/>
      <circle cx="7.6" cy="15.5" r="0.9" fill="#6e4423"/>
      <circle cx="15.4" cy="9.6" r="4.6" fill="#c08a4e" stroke="${STROKE}" stroke-width="1.2"/>
      <circle cx="15.4" cy="9.6" r="2.5" fill="none" stroke="#8b5a2b" stroke-width="1"/>
      <circle cx="15.4" cy="9.6" r="0.9" fill="#8b5a2b"/>
    </svg>`,

  // Rounded boulder with crack facets — matches STONE.
  'resource-stone': `
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M4.5 16.5c-0.8-2.6 0.4-5.4 2.6-7 2.1-1.6 3.3-3.8 5.8-3.9 2.6-0.1 4.6 1.6 5.8 3.7 1.2 2.1 1.6 4.8 0.2 6.9-1.5 2.2-4.4 3.1-7.2 3.1-2.6 0-6.2-0.4-7.2-2.8z"
        fill="#b7b2a4" stroke="${STROKE}" stroke-width="1.2"/>
      <path d="M8.3 9.6l2.4 3.2-1.1 4.6M15.6 8.2l-1.9 4.4 2.6 4" stroke="#8d8878" stroke-width="1" fill="none" opacity="0.7"/>
    </svg>`,

  // Bound wheat sheaf — matches FOOD.
  'resource-food': `
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M12 21c-2.4-3.8-2.6-8.1-1.6-12.2M12 21c2.4-3.8 2.6-8.1 1.6-12.2"
        stroke="#8c9a3f" stroke-width="1.3" fill="none" stroke-linecap="round"/>
      <g fill="#cdd872" stroke="${STROKE}" stroke-width="0.9">
        <ellipse cx="10.4" cy="6.4" rx="1.1" ry="2.1" transform="rotate(-20 10.4 6.4)"/>
        <ellipse cx="13.6" cy="6.4" rx="1.1" ry="2.1" transform="rotate(20 13.6 6.4)"/>
        <ellipse cx="9" cy="9.6" rx="1.1" ry="2.1" transform="rotate(-28 9 9.6)"/>
        <ellipse cx="15" cy="9.6" rx="1.1" ry="2.1" transform="rotate(28 15 9.6)"/>
        <ellipse cx="12" cy="4.6" rx="1.1" ry="2.2"/>
      </g>
      <path d="M8.6 15.4h6.8l-0.9 2.1h-5z" fill="#c0894a" stroke="${STROKE}" stroke-width="1"/>
    </svg>`,

  // Mason's hammer, head tilted — Build action.
  'action-build': `
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="10.3" y="10.6" width="2" height="9.6" rx="0.8" fill="#9c6a35" stroke="${STROKE}" stroke-width="1" transform="rotate(42 11.3 15.4)"/>
      <path d="M6.2 5.3l5.1 5.1 2.9-2.9-1.1-1.1 1.9-1.9-2.9-2.9-1.9 1.9-1.1-1.1z"
        fill="#c7cbd4" stroke="${STROKE}" stroke-width="1.2"/>
      <path d="M8.9 3.2l4 4" stroke="#8d93a0" stroke-width="0.8" opacity="0.7"/>
    </svg>`,

  // Crossed swords — Army action.
  'action-army': `
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <g stroke="${STROKE}" stroke-width="1" stroke-linecap="round">
        <path d="M4.5 19.5l9.5-9.5" fill="none" stroke-width="1.4"/>
        <path d="M14 10l2.2-2.2 2 .5-.5-2 2.2-2.2" fill="none" stroke-width="1.4"/>
        <path d="M19.5 19.5L10 10" fill="none" stroke-width="1.4"/>
        <path d="M10 10L7.8 7.8l-2-.5.5-2L4.1 3.1" fill="none" stroke-width="1.4"/>
      </g>
      <g fill="#c0392b" stroke="${STROKE}" stroke-width="0.8">
        <rect x="3.6" y="18.3" width="2.4" height="2.4" rx="0.4" transform="rotate(45 4.8 19.5)"/>
        <rect x="18" y="18.3" width="2.4" height="2.4" rx="0.4" transform="rotate(45 19.2 19.5)"/>
      </g>
    </svg>`,

  // Parchment map with a compass rose — World action.
  'action-world': `
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="3.5" y="4.5" width="17" height="15" rx="1.3" fill="#e9d9ad" stroke="${STROKE}" stroke-width="1.2"/>
      <path d="M6 4.5v15M18 4.5v15" stroke="#c7a96a" stroke-width="0.8" opacity="0.7"/>
      <circle cx="12" cy="12" r="3.4" fill="none" stroke="#a87b3d" stroke-width="1"/>
      <path d="M12 8.6l1.1 2.9 2.9 1.1-2.9 1.1-1.1 2.9-1.1-2.9-2.9-1.1 2.9-1.1z" fill="#b2874b" stroke="${STROKE}" stroke-width="0.8"/>
    </svg>`,

  // Rolled scroll with wax seal ribbon — Quest action.
  // A scroll and a quill: the workshop's plans.
  'action-items': `
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M4 10.5h16V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" fill="#a8743a" stroke="${STROKE}" stroke-width="1.2"/>
      <path d="M4 10.5C4 7 6.5 4.5 12 4.5s8 2.5 8 6z" fill="#c08d4c" stroke="${STROKE}" stroke-width="1.2"/>
      <rect x="10.2" y="9" width="3.6" height="4.5" rx="0.6" fill="#e6c65c" stroke="${STROKE}" stroke-width="1"/>
    </svg>`,
  // A crested helmet.
  'action-heroes': `
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M6 13.5C6 9 8.6 6.5 12 6.5s6 2.5 6 7V19h-3.6v-4.2h-4.8V19H6z" fill="#c9a24a" stroke="${STROKE}" stroke-width="1.2" stroke-linejoin="round"/>
      <path d="M7 6.5C8.4 3.6 12 3 15.5 3.6c-1 .9-1.4 2-1.5 3.3" fill="#b5392f" stroke="${STROKE}" stroke-width="1" stroke-linejoin="round"/>
      <path d="M12 6.8v8" stroke="${STROKE}" stroke-width="1"/>
    </svg>`,
  // A guild banner on its pole.
  'action-guild': `
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M6 3v18" stroke="${STROKE}" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M6.8 4.5h11.7v9.5l-5.8-2.4-5.9 2.4z" fill="#a8362e" stroke="${STROKE}" stroke-width="1.2" stroke-linejoin="round"/>
      <circle cx="12.6" cy="8.2" r="1.7" fill="#e6c65c" stroke="${STROKE}" stroke-width="0.8"/>
    </svg>`,
  // A loaded cart.
  'action-trade': `
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M3 9.5h15l-1.2 6.5H5z" fill="#a8743a" stroke="${STROKE}" stroke-width="1.2" stroke-linejoin="round"/>
      <path d="M6.5 9.5c0-3 2.2-4.8 5.2-4.8s5 1.8 5 4.8" fill="#e6c65c" stroke="${STROKE}" stroke-width="1.1"/>
      <path d="M18 11l3-2.5" stroke="${STROKE}" stroke-width="1.4" stroke-linecap="round"/>
      <circle cx="8" cy="18.3" r="2" fill="#6b4a2b" stroke="${STROKE}" stroke-width="1.1"/>
      <circle cx="14.5" cy="18.3" r="2" fill="#6b4a2b" stroke="${STROKE}" stroke-width="1.1"/>
    </svg>`,
  // A shrine with a flame.
  'action-religion': `
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M12 2.5c2 2.4 3 3.9 3 5.5a3 3 0 0 1-6 0c0-1.6 1-3.1 3-5.5z" fill="#e8913c" stroke="${STROKE}" stroke-width="1.1"/>
      <path d="M5 21v-8.5l7-2.5 7 2.5V21z" fill="#d9c9a0" stroke="${STROKE}" stroke-width="1.2" stroke-linejoin="round"/>
      <path d="M10 21v-5a2 2 0 0 1 4 0v5" fill="#6b4a2b" stroke="${STROKE}" stroke-width="1"/>
    </svg>`,
  // A scroll of orders with three lines.
  'action-menu': `
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="4" y="4" width="7" height="7" rx="1.4" fill="#c08d4c" stroke="${STROKE}" stroke-width="1.2"/>
      <rect x="13" y="4" width="7" height="7" rx="1.4" fill="#e6c65c" stroke="${STROKE}" stroke-width="1.2"/>
      <rect x="4" y="13" width="7" height="7" rx="1.4" fill="#e6c65c" stroke="${STROKE}" stroke-width="1.2"/>
      <rect x="13" y="13" width="7" height="7" rx="1.4" fill="#c08d4c" stroke="${STROKE}" stroke-width="1.2"/>
    </svg>`,
  'action-map': `
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="12" cy="12" r="8.5" fill="#7fb0b8" stroke="${STROKE}" stroke-width="1.2"/>
      <path d="M7 7.5c2 .3 3.2-.4 4.5.8 1 1-.5 2.2-1.6 2.6-1.4.5-1 2.2-2.2 2.4-1.2.2-2.6-1.8-2.9-3.3M15 6.5c-.8 1.2.4 1.8 1.4 2 1.1.2 1.6 1.2 3 1M14 13.5c1-.6 2.4-.4 3 .5.7 1-.3 3-1.6 3.8-1 .5-1.4-1-1.4-2.2 0-.9-.8-1.4 0-2.1z" fill="#a8b06a" stroke="${STROKE}" stroke-width="0.8"/>
    </svg>`,
  'action-research': `
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="4.5" y="7" width="12" height="12" rx="1.2" fill="#efe2bb" stroke="${STROKE}" stroke-width="1.2"/>
      <path d="M7 11h7M7 14h5" stroke="#9c7a44" stroke-width="1" stroke-linecap="round"/>
      <path d="M19.5 3.5c-3.2.6-5.6 3-6.7 6.8l-.6 2.2 2.1-.7c3.6-1.2 5.3-4.4 5.2-8.3z" fill="#c9a24a" stroke="${STROKE}" stroke-width="1"/>
    </svg>`,
  'action-quest': `
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="5.5" y="5" width="13" height="14" rx="1.5" fill="#efe2bb" stroke="${STROKE}" stroke-width="1.2"/>
      <path d="M8 9h8M8 12h8M8 15h5" stroke="#9c7a44" stroke-width="1" stroke-linecap="round"/>
      <circle cx="16.3" cy="16.3" r="2.1" fill="#b2402f" stroke="${STROKE}" stroke-width="0.9"/>
      <path d="M16.3 15.1v2.4M15.1 16.3h2.4" stroke="#f0d6a0" stroke-width="0.6"/>
    </svg>`,

  // Open gate with an exit arrow — Logout action.
  'action-logout': `
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="4.5" y="4" width="8" height="16" rx="1" fill="#8b6032" stroke="${STROKE}" stroke-width="1.2"/>
      <circle cx="9.6" cy="12" r="0.9" fill="${STROKE}"/>
      <path d="M12.5 12h7M16.5 8.5l3.3 3.5-3.3 3.5" stroke="#c0392b" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
};

/**
 * Returns inline SVG markup for the given icon name, sized via CSS
 * (width/height 100% of the containing `.icon` wrapper).
 */
export function iconMarkup(name: IconName): string {
  return ICONS[name].trim();
}
