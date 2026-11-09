# City scenery, relocation and expanded World

## Delivered behavior

City has an original natural terrain plate per civilization, shared by all authored eras. Ground, tracks and boundary vegetation are integrated into that scene instead of the former repeated detail speckle/straight white diamond roads. Buildings still use the native 2:1 projection, their original footprints and anchor data. Region uses the same biome family plus separate tree/rock/scrub sprites, natural empty resource nodes and a real elephant sprite. Its map is a private countryside, with readable close-view entry, zoom, pan, local minimap and a fit-all control. Region mine plots, private monster IDs, production and ownership remain unchanged.

Select a completed City building and choose **Di chuyển công trình**. Pick a destination with the mouse or arrow keys and Enter; Escape/Hủy retains the current position. The ghost shows occupancy validity and the status line announces coordinates. Saving disables repeated submissions/cancel, while navigation out of City releases placement input. `POST /buildings/:id/move` authenticates ownership and serializes placement writes per city, checks bounds/footprints/current occupancy and rejects private Region mines or unfinished construction. Completed buildings may move while another building is being constructed. No resources, levels, production or queue capacity are charged for relocation.

## World revision 2

- Grid: 3200×1648 (8× each axis; 64× area).
- Target population: approximately 1000 players. A deterministic packing check places 250 cities per civilization together with at least 12 tiles between every pair; this is a space/capacity check, not a 1000-client concurrency benchmark.
- Existing city positions, temples, outposts, trade origins and World march endpoints convert by ×8. Existing IDs, City/Region-local coordinates and already scheduled arrivals/return times/charges remain unchanged.
- New cities enforce a minimum 12-tile distance from existing cities and avoid public targets/structures. Already assigned cities are read without taking the global new-city allocation lock.
- 2075 public NPC targets: 1368 camps and 707 lairs. Existing 59 targets keep their codes/IDs. Additional locations are deterministic by province, with independent NPC IDs/cooldowns; high-level lairs remain in contested provinces, with 10–50 available in each civilization.
- March time uses actual new World distances. Per-tile food is divided by 8 so long-range recommendations remain within hero carry limits. Merchant hop ranges scale ×8, with per-tile speed/profit compensated to keep trading routes connected and existing route economics usable.

`tools/expand-world.py` rebuilds data from the retained v1 baselines in `tools/world-source`. `docs/WORLD_V2_REPORT.json` records placement capacity and NPC counts. Migration `20261109010000_expand_world` stages scaled coordinates through a negative domain to avoid transient immediate-unique-index collisions. It never rewrites private Region spots or building grids. Saved browser World bookmarks are upgraded once to the new scale.

## Read budget

NPC queries accept viewport bounds and fetch at most 300 target rows; metadata includes global/matched counts and truncation. Cities are loaded by viewport with at most 200 rows, and raid cooldowns are fetched in a batch instead of one query per visible city. The detail renderer uses the current map dimensions for camera, ground, picking and viewport queries. City/World share a one-second, in-flight-coalesced active-config cache across the main game services; large NPC definitions are not refetched separately for every simultaneous HUD request. Failed cache reads are evicted immediately. External config edits become visible after the short TTL.

## Verification

- `npm --prefix apps/game-api test`: relocation safety, bounds/overlap, private isolation, viewport filtering/caps, existing combat/trade/progression rules, and coalescing 1000 simultaneous config reads.
- `npm --prefix apps/game-api run build` and `npm --prefix apps/web-game run build`.
- `npm --prefix apps/web-game run asset:audit`: native art and new scenery image sizes/hashes/references.
- `node tools/verify-city-move-live.mjs` from web-game: dedicated throwaway account, real relocation via keyboard, cancel/no-op, persistent reload, level/Region spot preservation and bounded World queries. Credentials remain in ignored `.art-cache` and are never logged.
- `node tools/verify-building-art.mjs`: four civilizations in City/Region/World, construction thumbnails and mobile.
- `node tools/verify-separated-contexts.mjs`: explicit context navigation and World exclusion of private Region targets.

Original generated imagery, prompts and normalization are recorded under `tools/art-sources/scenery` and in `scenery-art-manifest.json`. World land geography/region-ID image stays the same; the logical coordinate grid expands and the baseline data remains reproducible.

### Final local verification (2026-11-09)

Backend: 185 tests passed, one opt-in database test skipped. API and web production builds passed. Final browser runs passed for four civilizations across City/Region/World and mobile, plus real-account building relocation, cancel, reload persistence, unchanged levels/private Region spots and bounded World NPC reads. Asset audit: 690 shipping entries, 621 generated images. `git diff --check` passed. No 1000-client concurrent load test was run. Screenshots are in `docs/ui-preview/{city-scenery-v2,region-scenery-v2,world-expanded-v2,city-relocation-v2}.png`.
