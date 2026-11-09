# Asset pipeline

Two complementary pipelines feed the game: procedural Blender city/world sprites and the
approved realistic Aurelia interface family. Original source paintings and generation prompts
stay in `apps/web-game/tools/art-sources/`; only normalized runtime images ship under `public/assets/`.

| Runtime path | Content | Source |
|---|---|---|
| `civilizations/<civ>/rendered/` | Four eras of buildings, ground and decoration | `tools/blender/render.py` |
| `building-art-manifest.json` | Building dimensions, alpha/bounds checks, source revisions and hashes | Native Blender family audit |
| `construction/` | Sites and scaffolds with anchors | Blender building pipeline |
| `world/` | Terrain, region IDs and named map data | `tools/blender/render_world_map.py` |
| `civilizations/<civ>/units/portraits/*-realistic*.webp` | Heroes, soldiers, siege engines, merchants and missionaries | Three atlas normalizers |
| `civilizations/<civ>/units/units.json` | Unit names/reference stats and current portrait paths | Migrated configured unit catalog |
| `icons/*.webp` | Items, trade goods, skills, resources and navigation | `tools/normalize-interface-art.py` |
| `ui/` | Login backdrop, civilization scenes and ornamental frame | Approved image-generation sources |
| `*-art-manifest.json` | Crop records, dimensions, checksums and provenance | Normalizers |
| `manifest.json` | Complete shipping file list | Cleanup/migration tool |
| `licenses/credits.md` | Provenance notes | Maintained documentation |

## Rebuilding illustration assets

Install `tools/requirements-art.txt` in a Python environment, then run the three normalizers
from `apps/web-game` (or `npm run art:normalize`). Sources must remain at their recorded paths.

```bash
python3 tools/normalize-hero-art.py
python3 tools/normalize-soldier-art.py
python3 tools/normalize-interface-art.py
npm run asset:audit
```

Exact generation prompts and source atlases are retained for each family. Re-generating an atlas
requires re-inspecting boundaries, subjects and safe margins; do not assume the prompt created
an exact grid. Current normalizers record the inspected seams and crop a small inset.

`asset-urls.ts`, `unit-art.ts`, `ui/icons.ts` and `ui/art.ts` are the runtime consumers. Text,
statistics, rank badges, interaction states and accessible controls are never baked into images.

## Cleanup and verification

`npm run asset:clean` is a dry run. The explicit `--apply` mode verifies every replacement,
updates the unit catalogs, removes only named superseded files and refreshes the shipping
manifest. The completed migration ledger is `docs/ART_CLEANUP_REPORT.json`.

`npm run asset:audit` checks every shipping file, building-kit/catalog references, configured
unit coverage, all generated dimensions and SHA-256 checksums. The complete interface can be
reviewed at `/interface-review.html` using local sample data, with no account or backend calls.
`/art-review.html` checks building kits; hero and soldier review pages remain available.

Building geometry, world region IDs, anchors and picking data use their active original art.
They are not replaced by static UI illustrations. The fallback procedural city textures are
retained for missing-kit recovery.

The harmonized building release uses staged renders and a preflight publisher; see [BUILDING_ART_STYLE.md](BUILDING_ART_STYLE.md). Runtime consumers continue sharing the existing civilization kit paths.
