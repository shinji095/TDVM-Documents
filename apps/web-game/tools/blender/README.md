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
| `render_portraits.py` | Close-ups for the army panel: `units/portraits/`, transparent, lit low-key. |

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
Siege engines (scorpion, trebuchet) are not modelled yet.

## Adding a civilization

1. Copy an existing civ module to `civs/<civ>.py`; change the `Palette`, `ERAS`, Town Halls and `dress`.
2. Add its base URL to `KIT_URLS` in `src/game/art/civ-art-kit.ts`.
3. Run `blender -b --python tools/blender/render.py -- --civ <civ>` and add the files to
   `public/assets/manifest.json`.

## Conventions

- 1 world unit is 1 tile and the footprint centre is the origin. `+X` faces lower right,
  `-Y` faces lower left, so tall masses go toward the back corner (`-X`, `+Y`).
- Avoid coplanar faces: Cycles renders coincident surfaces as black patches.
- `TILE_WIDTH_GAME` in `rig.py` must match `TILE_WIDTH` in `generateTextures.ts`.
