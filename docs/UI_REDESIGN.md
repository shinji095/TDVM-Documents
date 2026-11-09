# Aurelia interface redesign

The game now shares the approved realistic hero art direction across login/registration,
civilization choice, city HUD, management menus, building details, twelve management panels,
world-map controls, battle reports and notifications. The admin interface uses the same
color and typography tokens.

## Artwork

The built-in image generation tool produced the new families. Sources and exact prompts are
in `apps/web-game/tools/art-sources/{heroes,soldiers,interface}`. Shipping assets comprise
48 hero images, 72 soldiers and 102 interface images, plus the shared ornamental frame.
Generation atlases never ship in `public/`.

The interface family includes 73 object/skill/HUD icons, 16 agent portraits, eight siege
portraits, four civilization scenes and the login backdrop. Existing building kits, world
terrain, region IDs, picking coordinates and construction sprites remain active.

## Code organization

- `src/ui/styles/game.css` is the single player-interface stylesheet entry point.
- `tokens.css` centralizes palette, typography, spacing and material aliases.
- `main.css` keeps layout; `theme.css` supplies shared chrome; `screens.css`, `heroes.css`
  and `soldiers.css` own specialized screens. Hero/army base rules were moved out of unrelated files.
- 248 superseded CSS declarations were removed without moving cascade order.
- Eleven panels share header, close, loading, retry and initial-focus helpers in `components/panel.ts`.
- `components/dialog.ts` manages modal focus and Escape/Tab handling. Menus and panels restore focus.
- Civilization choice uses native buttons and explicit confirmation. Login preserves email when switching forms.
- Error toasts are dismissible and remain visible. Panel failures preserve existing content and offer retry.
- `game/art/asset-urls.ts` centralizes shared illustration/icon paths; portrait routing is shared by all consumers.

## Cleanup

`tools/clean-legacy-art.py --apply` removed 293 superseded files totaling 101.27 MiB:
old hero/soldier/agent/siege PNGs, old icon PNGs, redundant raw soldier images, and seven
obsolete portrait-renderer files. The exact ledger is `docs/ART_CLEANUP_REPORT.json`.
The four unit catalogs now cover all 72 configured soldiers and reference current portraits.
`public/assets/manifest.json` lists 667 shipping entries. Source paintings and active map/building assets are retained.

## Verification

`tools/verify-interface.playwright.js` renders the actual game classes with in-memory sample APIs,
covering twelve panels at widths 1440, 1024, 768, 390 and 320, entry screens, world map,
battle-dialog keyboard behavior and ready/empty/error states. The preview sends zero backend
requests and creates no account or saved credentials. This verifies presentation and local
interaction; live account, training and purchase flows use the existing backend.

`tools/verify-heroes.playwright.js` and `tools/verify-soldiers.playwright.js` check every portrait
and rank, shared consumers, equipment selection and responsive behavior. `npm run asset:audit`
checks shipping paths, all civilization kits, generated dimensions/checksums and configured-unit coverage.

The accessibility scan found zero WCAG A/AA violations across seventeen views, including
all management panels, login, civilization choice, world map and battle report. To repeat
`tools/check-interface-accessibility.playwright.js`, supply axe-core at its documented
temporary path (`/private/tmp/civ-axe/axe.min.js`).

Screenshots are in `docs/ui-preview`. Open `/interface-review.html` for the complete sample interface,
or `/` to use the real game with an existing account. No backend schemas or gameplay rules changed.

## World atlas and recruitment follow-up

The world terrain now uses `world/terrain-realistic.webp`, generated with the built-in image
editor and normalized to 2400 × 1240 against the unchanged region picking geometry. Source,
exact prompt and processing notes are in `tools/art-sources/world`; `world-art-manifest.json`
records dimensions, checksum and the original geometry hashes. The shipping manifest now has
669 entries and the generated-image audit covers 223 images.

The atlas has a separate toolbar and intelligence rail, collapsible map key, explicit zoom/fit
buttons, arrow-key panning and keyboard zoom. Mobile opens around the player's city. Dense
camp/name layers wait until the map has enough display area, avoiding crowded overview labels.

Opening recruitment from a training building now embeds that building's upgrade card inside a
collapsed disclosure in the army panel. It no longer floats over recruits. The army header stays
outside its scrolling body; quantities and scroll position survive refreshes. Very narrow cards
stack vertically and large owned-unit counts remain inside their portrait.

`tools/verify-world-recruitment.playwright.js` checks seven recruitment viewport configurations,
including phone landscape and 320 × 568, real building selection, expanded upgrade cards,
uncovered training buttons after scrolling, fixed headers and closing behavior. It also checks
six atlas configurations, region picking, sidebar separation and mouse/keyboard zoom. These
checks run against the local in-memory preview, with no account creation or game mutations.

## Political ownership and Ministry of War reference

The atlas now defaults to a political ownership view, with a separate terrain mode. Saturated
civilization fills, layered national borders and neutral hatching make occupation visible at
world scale. Current zone owners drive colors and unique-province counts; ownership refreshes
replace one legend. Nine map layers and a searchable place finder expose the existing zone,
siege, temple, outpost, trade, NPC and saved-coordinate interactions. Source findings, version
limits and supported-feature mapping are in `docs/MINISTRY_OF_WAR_MAP_RESEARCH.md`.

## Ministry shell

The Hall scene and the management menu are gone; each feature now has one name and one main way in. It supersedes the Hall/City/Region/World switcher in `WORLD_COMMAND_LAYOUT.md`.

- Three places sit next to the minimap: City, Region, World.
- Four ministries on the dock open tabbed panels: Interior (Buildings, Research, Age), Military (Troops, Heroes), War (Camps & Lairs, War Room), Foreign affairs (Guild, Merchants, Religion). A building opens its ministry's tab.
- `components/kingdom-rail.ts` is the left column in every scene: next objective, running and idle queues, roster. World mounts its live roster there.
- Panels open where the player is; only the War Room moves to the World map. Escape closes a panel in every scene.
- The Hall's content moved: metrics to Profile, queues and roster to the rail, offices to the ministries. Language and logout are on Profile; the bag is in the top bar.
- Badges mark heroes and missionaries with unspent points; an incoming march raises an alert in the top bar.
