# Asset Pipeline

## Source of truth

Vendor assets live under `apps/web-game/public/assets/vendor/` and are never overwritten. Processed outputs live under `apps/web-game/public/assets/processed/`.

Every pack must be recorded in:

- `public/assets/manifest.json`
- `public/assets/licenses/credits.md`

## Phaser integration

1. Preserve the original archive/sheet.
2. Inspect dimensions and background color.
3. Clean transparency only in a processed copy.
4. Create a frame catalog under `src/game/data/`.
5. Load the sheet in `PreloadScene`.
6. Render by catalog key in `IsoMap`.
7. Keep procedural fallback until visual QA passes.

## Pre-rendered civilization kits

Civilization art is generated, not imported: see `tools/blender/README.md`.
`IsoMap` looks up art in this order: rendered kit, Town Pack, procedural.

## Current packs

### Screaming Brain Studios — Isometric Town Pack

- Source: https://screamingbrainstudios.itch.io/iso-town-pack
- License: CC0/Public Domain (see the archive's `License.txt`).
- Original: `public/assets/vendor/screaming-brain/town-pack/`.
- Processed: `public/assets/vendor/screaming-brain/processed/`.
- Current catalog: `src/game/data/town-pack-catalog.ts`.
- Review sheets: `public/assets/vendor/screaming-brain/contact-sheets/`.

## Contact sheet review

The building sheets use an 18-column x 8-row layout with 64x96 frames. The
contact sheets preserve that order; frame indexes are zero-based from left to
right, then top to bottom. Mapping is `frame = row * 18 + column`.

Review the contact sheets before changing `PROVISIONAL` entries to `APPROVED`.

## Quality gate

- No missing files or 404 asset requests.
- No unwanted chroma-key background.
- Frame dimensions match the catalog.
- Anchor/depth are tested in a real browser.
- Any third-party license is preserved and reviewed before release.
