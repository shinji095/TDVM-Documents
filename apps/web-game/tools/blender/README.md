# Blender environment and building art

The active Blender pipeline authors the isometric city kits, construction sprites and world map.
Realistic heroes, soldiers, siege portraits, people and icons now use the atlas pipeline described
in `docs/ASSET_PIPELINE.md`. Their superseded portrait renderer entry points were removed.

| Tool | Output |
|---|---|
| `render.py` | Four civilization kits and four eras, decoration and construction assets |
| `render_world_map.py` | World terrain, region-ID image and map data |
| `world/world_data.py` | Original world geography and named regions |
| `art_kit/rig.py` | Camera, warm lighting and rendering setup |
| `art_kit/materials.py`, `civs/*.py` | Procedural building materials and geometry |

Run building renders from `apps/web-game`:

```bash
blender -b --python tools/blender/render.py -- --civ rome --era empire
```

Use `/art-review.html` to check city kits and rank portraits. Runtime sprite anchors and bounds
are recorded in `public/assets/civilizations/<civ>/rendered/kit.json`. Do not replace the region-ID
image or building bounds with painted illustrations: they determine picking and depth sorting.

`render_units.py` and its modeling helpers remain an optional DCC source for future 3D/map work,
not the shipping portrait pipeline. Render experiments to a separate output directory; the
shipping `units.json` catalog is maintained by `tools/clean-legacy-art.py` and points to WebP portraits.
Some MakeHuman/MPFB helpers are shared with procedural figures and are retained as authoring code.
The gitignored `vendor/` folder is a local authoring dependency, not shipped game content.
