# Harmonized building art

## Visual target

Buildings should sit with the existing textured historical portraits, grassy terrain and bronze/parchment interface. Keep the orthographic 2:1 view and restrained warm palette. The chosen native-model preview is Rome's Empire fortress: readable terracotta roof, dressed stone, dark openings, red standards and softened sunlight. This direction was selected within the user's delegated request to harmonize the existing art family.

- Stone/wood/roof material texture must remain visible in lit faces; avoid clipped white walls.
- AgX highlight rolloff, exposure +0.35, warm-neutral sun strength 3.0 and restrained sky fill preserve surface detail.
- A wider 5° sun softens baked shadows. A radius-1, half-strength painterly pass calms smooth CG gradients without erasing masonry or tile rows.
- Rome retains limestone, arches, terracotta and standards. Later fortress keeps receive a tiled roof.
- Egypt retains sandstone, pylons, palms and obelisks; Persia retains domes and turquoise accents; Zhongguo retains layered roofs, red wood and lanterns.
- Each authored era keeps its existing geometry progression. CASTLE remains an Empire-only runtime piece.

## Technical locks

Existing original Blender models and procedural materials are the sources; no MoW sprites or screenshot pixels are used. Every shipped building keeps its footprint, 2x canvas, 0.5 scale and projected ground anchor. Bounds and smoke markers are measured again from the rendered model. Selection and building status remain live game overlays rather than painted controls.

City uses Phaser kit textures; Region/World use the same civilization kit metadata in the detail renderer; building panels use those same sprites. One family therefore serves all three contexts. A shared age mapping selects the same era in City and Region; World city entrances use their reported owner age, rather than always displaying an Empire fortress. The world land mask, territory-ID image, unit portraits, construction rules and city building coordinates are unchanged.

## Build and acceptance

1. Render all candidates into `.art-cache/buildings-v2` with `render.py --resume --output-root .art-cache/buildings-v2` and the explicit building-name list. The cache is ignored by Git and survives an interrupted session. Each completed piece records its source revision.
2. Run Blender with `tools/verify-building-sprites.py --root .art-cache/buildings-v2 --report .art-cache/buildings-v2/audit.json`. Check all 400 candidates for RGBA, nonempty/nonclipped silhouettes, exact bounds, canvas, footprint, scale and anchor.
3. Publish with `python3 tools/publish-building-art.py --root .art-cache/buildings-v2 --report .art-cache/buildings-v2/audit.json`. Preflight checks all files/hashes and gameplay geometry before replacing runtime files. The original availability matrix is retained, shipping 388 pieces.
4. `npm run asset:audit` checks published images and references. `node tools/verify-building-art.mjs` captures all four civilizations in City, Region and World plus mobile layout. Inspect at native game scale before delivery.

Runtime audit/provenance: `apps/web-game/public/assets/building-art-manifest.json`. Authoring entry points: `tools/blender/render.py`, `art_kit/rig.py`, `civs/rome.py`, and the original per-civilization materials/models.

## Verified release

400 staged candidates passed alpha, bounds, anchor and revision checks; 388 sprites were published according to the original era availability matrix. Asset reference/hash audit and the web production build passed. Browser checks passed for all four civilizations in City, Region, World, construction-menu thumbnails and a 390px mobile layout. Native-scale comparison: `docs/ui-preview/buildings-v2-family.png`; City integration: `docs/ui-preview/buildings-v2-city.png`.

The review also exposed stale texture-manager caching when recreating a Phaser game for the same civilization. Shared decoration/construction textures now reload into each game instance while reusing their metadata, avoiding missing-texture placeholders after a civilization switch.
