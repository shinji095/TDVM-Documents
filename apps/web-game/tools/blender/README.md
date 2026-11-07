# Blender Art Kit

Renders each civilization's pre-rendered sprites and city environment from
procedural geometry and shaders. Nothing is hand-painted or extracted, so every
asset can be regenerated, and one change to the rig relights the whole kit.

```bash
npm run art:render -- --civ rome
# Iterate on one piece; kit.json is merged, not replaced:
blender -b --python tools/blender/render.py -- --civ rome --only town-hall,deco-olive --samples 32
blender -b --python tools/blender/render.py -- --civ rome --eras castle --only environment
```

Output goes to `public/assets/civilizations/<civ>/rendered/`. `kit.json` records each
sprite's anchor, solid bounds and chimney positions, and the game reads it at runtime
through `src/game/art/civ-art-kit.ts`. Review the result without a backend at
`http://localhost:5173/art-review.html`.

## Layout

| Path | Role |
|---|---|
| `art_kit/rig.py` | 2:1 camera, sun and sky, output settings. Shared by every civ. |
| `art_kit/materials.py` | Procedural shaders, driven by a `Palette`. |
| `art_kit/geometry.py` | Mesh primitives with world-scale UVs. |
| `art_kit/architecture.py` | Walls, roofs, arches, columns, towers. |
| `art_kit/props.py` | Barrels, stalls, trees, carts and other set dressing. |
| `art_kit/figures.py` | Soldier bodies, armour, weapons, mounts and vehicles. |
| `civs/shared.py` | Building layouts and the city environment, shared by every civ. |
| `civs/<civ>.py` | Palette, era styles, four landmark Town Halls, set dressing, forest. |
| `render.py` | CLI: renders a civ and writes `kit.json`. |
| `render_world_map.py`, `world/world_data.py` | World map terrain, region ids and data in `public/assets/world/`. |
| `../export_land_mask.py` | Which world tiles are land, for the server's territory rules. Rerun after the world map changes. |
| `render_portraits.py` | Close-ups for the army panel: `units/portraits/`, transparent, lit low-key. Owns the shared look: studio environment for reflections, AgX, 2x supersampling and the sharpening grade (`shoot`). |
| `render_icons.py` | Object icons in `public/assets/icons/`: items, technologies, trade goods, hero kit and skills, and the `hud_*` resource and button icons the HUD uses through `src/ui/icons.ts`. |
| `render_siege.py` | Siege engine portraits for the army panel. |
| `render_people.py` | Bust portraits of merchants and missionaries (`units/portraits/{merchant,missionary}-*.png`). Its older hero busts render only when named with `--only`. |
| `render_heroes.py` | Heroes as whole MakeHuman figures in armour, posed with spear and sword against an evening sky: `units/portraits/hero-<n>-full.png` (640x1000, the hero window and tavern) and `hero-<n>.png` (the bust, for lists). |
| `art_kit/hero_body.py`, `art_kit/hero_gear.py` | The posed MakeHuman body, and armour and clothes cut from its own surface. |
| `art_kit/mpfb_heads.py` | Real faces for those portraits, built with MakeHuman; see below. |

## Eras

`render.py` renders every building and the environment once per era into
`rendered/<era>/`. A building's walls, roof, openings and trim follow the era's `EraStyle`,
so a composition picks up the right construction automatically; a civ's `BUILDINGS` table
maps each era to a builder for when the layout should change too. Only the current era is
downloaded in game.

## Soldiers

`npm run art:units` renders every civ's soldiers into `civilizations/<civ>/units/` with a
`units.json`: foot, pike, archer and cavalry in four tiers, plus two tier-5 specials.
`art_kit/figures.py` builds bodies, armour, weapons and mounts; `civs/units.py` says what each
civ and tier wears; `civs/unit_stats.py` holds the Ministry of War wiki reference numbers.
Siege engines are rendered by `render_siege.py`.

## People portraits and MakeHuman faces

`render_people.py` renders six heroes, two merchants and two missionaries per civ. Their
faces are MakeHuman heads (`art_kit/mpfb_heads.py`): each person gets their own face, drawn
from their civ's ancestry, age, skin, eye colour and beard style, seeded by their name so a
re-render gives the same face. Beards are real hair (particle strands).

The MakeHuman add-on (MPFB 2, GPLv3) and its CC0 system assets are tools only and live in
the gitignored `tools/blender/vendor/`, in an isolated Blender profile that leaves your own
Blender settings alone. To set it up on a new machine:

1. Download `add-on-mpfb-v2.0.18.zip` (extensions.blender.org) and
   `makehuman_system_assets_cc0.zip` (files.makehumancommunity.org) into `vendor/downloads/`.
2. Install the add-on into the isolated profile:

   ```bash
   BLENDER_USER_RESOURCES=$PWD/vendor/blender_user blender -b --factory-startup \
     --command extension install-file -r user_default -e vendor/downloads/mpfb/add-on-mpfb-v2.0.18.zip
   ```

3. Unzip the asset pack into `vendor/blender_user/extensions/.user/user_default/mpfb/data/`.
4. Render with the profile:

   ```bash
   BLENDER_USER_RESOURCES=$PWD/tools/blender/vendor/blender_user \
     blender -b --python tools/blender/render_people.py -- --civ rome
   ```

Without the profile, or with `--sculpted`, the portraits fall back to the sculpted faces.

### Heroes

`render_heroes.py` needs the same profile. Each hero is a whole MakeHuman body on the
standard rig, posed (weight on one leg, spear in the right fist, left hand on the sword) and
baked to a plain mesh. Cuirass, tunic, greaves, helmet and headcloths are that body's own
faces pushed out along their normals, smoothed and cut (`hero_gear.shell`), so they always
fit; skirts, capes, belts and caps are built as tubes round the measured body; boots are the
foot's convex hull. Each civ's outfit is a function in `render_heroes.py` (`OUTFITS`), and the
first three heroes of a civ dress as commanders.

```bash
BLENDER_USER_RESOURCES=$PWD/tools/blender/vendor/blender_user \
  blender -b --python tools/blender/render_heroes.py -- --civ rome --only hero-1 --samples 24 --out /tmp/heroes --full-only
```

About a minute a hero at 48 samples on Apple silicon.

## Adding a civilization

1. Copy an existing civ module to `civs/<civ>.py`; change the `Palette`, `ERAS`, Town Halls and `dress`.
2. Add its base URL to `KIT_URLS` in `src/game/art/civ-art-kit.ts`.
3. Run `blender -b --python tools/blender/render.py -- --civ <civ>`, then the unit, portrait
   and people renderers, and add the files to `public/assets/manifest.json`.

## Conventions

- 1 world unit is 1 tile and the footprint centre is the origin. `+X` faces lower right,
  `-Y` faces lower left, so tall masses go toward the back corner (`-X`, `+Y`).
- Avoid coplanar faces: Cycles renders coincident surfaces as black patches.
- `TILE_WIDTH_GAME` in `art_kit/rig.py` must match `TILE_WIDTH` in `src/game/textures/generateTextures.ts`.
