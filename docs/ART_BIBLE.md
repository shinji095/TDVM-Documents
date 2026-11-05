# Project Civilization Art Bible

## Direction

Project Civilization is an original 2D isometric ancient-civilization strategy game inspired by the presentation language of classic browser MMORTS games. It must not copy proprietary sprites, logos, screenshots, or extracted assets from Terra Militaris or Ministry of War.

The target is a warm, textured, readable city scene: hand-painted/illustrated silhouettes, restrained outlines, soft baked shadows, parchment/wood/bronze UI, and clear civilization identity.

## Camera and Map

- Isometric ratio: 2:1 diamond tiles.
- Logical map: 10x10 grid.
- Tile size: 128x64 in game units. Rendered sprites are authored at 2x (256x128 per tile).
- Camera: centered city, scrollable, zoom 0.7-1.8.
- Buildings are anchored at the south/footprint corner and depth-sort by footprint south edge.
- Grid lines are hidden by default and shown only for hover/placement.

## Lighting

- Key light: warm sun from screen right, so lower-right (+X) walls are lit.
- Cast shadow: falls up-left, soft, baked into each sprite's alpha.
- Lower-left (-Y) walls catch a grazing rake plus cool sky fill.
- `tools/blender/art_kit/rig.py` is the source of truth for all of the above.

## Civilization Identity

| Civilization | Palette | Shape language |
|---|---|---|
| Rome | terracotta, limestone, brass | columns, arches, tiled roofs |
| Egypt | sandstone, lapis, turquoise | pylons, obelisks, stepped forms |
| Persia | ochre, turquoise, copper | domes, arches, patterned trim |
| Zhongguo | cinnabar, jade, warm wood | layered roofs, curved eaves, lantern accents |

## Asset Specification

Every production building sprite must include:

- transparent background
- documented footprint
- south anchor
- 2x resolution source where possible
- idle and selected treatment
- shadow either baked consistently or supplied as a separate layer
- source/license record

Current production reference pack:

- Screaming Brain Studios Isometric Town Pack.
- Source: `https://screamingbrainstudios.itch.io/iso-town-pack`.
- License: CC0/Public Domain; see `apps/web-game/public/assets/vendor/screaming-brain/town-pack/License.txt`.
- Original sheets remain untouched; processed transparent sheets live under `public/assets/vendor/screaming-brain/processed/`.
- Frame mappings live in `apps/web-game/src/game/data/town-pack-catalog.ts`.

Recommended production canvas:

- 1x1 building: 192x224
- 2x2 building: 288x288
- landmark: 384x384

## Rome Art Kit

Rome is the first production-style art kit and the baseline for the other
civilizations. It is pre-rendered in Blender (`tools/blender/`). Review at `/art-review.html`.

Visual language:

- limestone walls with warm terracotta roofs
- Roman columns, arches, tiled awnings, and bronze trim
- olive/cypress decoration and pale stone roads
- red-and-gold standards, striped market awnings, square crenellated towers
- buildings are anchored at their footprint centre, recorded per sprite in `kit.json`

## Ages

Each civilization's art is authored per Age. The Age system is drawn from Ministry of War
(glory thresholds per its community wiki), as design reference only; all art is original.

| Age | Reference glory | Reference building levels | Construction |
|---|---|---|---|
| Dark | 600 | 5-8 | Wattle and daub, thatch, stockades, timber watchtowers, earth roads |
| Feudal | 2,500 | 9-12 | Half-timber on rubble footings, wood shingles, low stone walls, gravel roads |
| Castle | 10,000 | 13-16 | Dressed stone, terracotta, crenellations, stone curtain walls, cobbled roads |
| Empire | 40,000 | 17-20 | Marble, columns, pediments, gilding, statues, flagstone avenues |

The city's art follows the player's Age; see `docs/PROGRESSION_RULES.md`. The Savage Age has no
art of its own and uses the Dark kit.

## Soldiers

Every civilization has four lines in four tiers (Regular, Elite, Guard, Imperial) plus two
tier-5 specials, following Ministry of War's unit structure:

| Tier | Reads as |
|---|---|
| Regular | Cloth, a simple weapon, no real armour |
| Elite | Leather or mail, a basic helmet, a proper shield |
| Guard | Full metal armour, greaves, crest |
| Imperial | Gilded armour, cape, plume |

| Civ | Tier-5 specials | Line identity |
|---|---|---|
| Rome | Armored Knight, Gladiator | Lorica, galea, scutum, crossbow |
| Egypt | Chariot, Anubis Guard | Kilt, khepresh, hide shield, khopesh, bow |
| Persia | War Elephant, Muslim Cavalier | Scale, spangenhelm, round shield, camel cavalry |
| Zhongguo | Chu-Ko-Nu, Mangudai | Lamellar, dao, halberd, recurve bow |

Reference stats are in `tools/blender/civs/unit_stats.py`. They inform design; game balance
stays in the backend's `GAME_CONFIG`.

## UI

- Panels: parchment or dark wood with bronze border.
- Important action: warm gold.
- Destructive/error: brick red.
- Success: moss green.
- Use icons plus labels; do not rely on color alone.

## Acceptance Criteria

- No visible checkerboard during normal city view.
- Adjacent buildings do not overlap incorrectly.
- Each civilization is distinguishable in a screenshot without reading text.
- Terrain, buildings, decorations, and UI share one lighting/palette language.
- All assets are licensed and catalogued.

## Soldier cards

Army panel cards combine a low-key render from `tools/blender/render_portraits.py` with a frame the
UI draws per tier. The render stays transparent, so the card sets the mood.

| Tier | Metal | Background glow |
|---|---|---|
| I Thường | Iron | Grey |
| II Tinh Nhuệ | Bronze | Copper |
| III Cận Vệ | Steel | Blue |
| IV Hoàng Gia | Gold | Amber, with an outer glow |
| V Đặc Biệt | Blood red | Crimson, with a stronger outer glow |

Faces are one sculpted surface (`FACE_RINGS`, `FACE_BUMPS` in `art_kit/figures.py`), pressed in and out
by soft Gaussians so sockets and cheeks can go concave, with colour painted per vertex for lips, flush
and stubble. Don't build faces from fused primitives: they read as caricature. Check a change with
`render_portraits.py --close`, which frames the head.

Map sprites in `units/*.png` were not re-rendered with these models; only the review page uses them.

## World map

`tools/blender/render_world_map.py` paints `public/assets/world/` from `tools/blender/world/world_data.py`
in the manner of Ministry of War's own world map, not a realistic atlas: a whole-world parchment sheet
with pale lands, inked coasts and sepia relief, in a blue-green frame. Coastlines and art are our own;
nothing is traced from the game's image.

The layout follows that map: Rome holds Europe to the Urals, Egypt most of Africa, Persia Central Asia
and India, China the east, and Contested Zones cover north-west Africa, the Middle East and Siberia. The
Americas and Australia are empty. 56 named provinces are cut by k-means into 165 regions, whose names
("Bắc Germania") are generated. `regions.png` holds each region's number in its red channel; the UI
hit-tests it and draws colours and borders from it, so ownership can change without repainting.
