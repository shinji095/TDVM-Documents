# Playtest Report — Rome Building Redesign (Vertical Slice v2)

## Scope

Redesign all 9 Rome buildings (7 existing + 2 new) by replacing hand-tuned
flat SVG paths with a parametric isometric-box generator, to fix flat/
cardboard-looking silhouettes and add the two buildings that previously
fell back to generic Town Pack art.

## What was wrong with the previous version

Every existing building SVG (`town-hall.svg`, `barracks.svg`, etc.) rendered
its two visible wall faces as **one single hexagonal path filled with one
gradient**. That means the left (lit) and right (shadow) faces of each
building had identical shading — no directional light split. This
contradicts `docs/ART_BIBLE.md`'s lighting spec ("key light upper-left/
front, cast shadow lower-right, roofs brighter than walls") and is the root
cause of the "flat, not commercial-grade" look.

`ARCHERY_RANGE` and `STABLE` had no Rome art at all — `rome-vertical-slice-catalog.ts`
only listed 7 buildings, so those two silently fell back to the generic CC0
Screaming Brain Studios Town Pack, breaking civilization-specific visual
identity for exactly the two military buildings most likely to be seen early
(barracks' siblings).

## What changed

New tool: `apps/web-game/tools/generate-rome-buildings.mjs` — a parametric
SVG generator (not hand-tuned paths) that:

1. Always emits **two separate wall quads** (left face lit `#e4c98f`, right
   face shadow `#9c7a4d`) plus a bright flat top cap — matching the existing
   Phaser procedural fallback in `generateTextures.ts` which already did
   this correctly for the non-Rome civilizations.
2. Adds horizontal masonry coursing lines on walls and scalloped tile rows
   on roofs for texture instead of flat fills.
3. Supports three roof styles (`hip`, `gable`, `lean-to`) so buildings read
   as architecturally distinct, not the same box with a different label.
4. Adds building-specific props: Doric-style columns + round-arch door +
   pediment triangle (Town Hall), crenellation + torches (Barracks), crop
   rows (Farm), water wheel + log pile (Sawmill), crane + stone blocks
   (Quarry), mine entrance + ore cart rails (Gold Mine), amphora row
   (Warehouse).
5. **Two new buildings, designed from scratch:**
   - `ARCHERY_RANGE`: an open-air yard (fence perimeter + equipment rack
     shed + two standing archery targets) — deliberately NOT another solid
     walled box, so it reads as "ranged training ground" distinct from
     Barracks without needing a text label.
   - `STABLE`: a gabled barn with a hayloft door, paddock fence, and water
     trough.
6. A built-in geometry validator flags any absolute SVG coordinate outside
   a reasonable canvas margin before writing files (catches a whole class
   of "building renders off-canvas" bugs before they reach the browser).

Catalog/wiring changes:
- `src/game/data/rome-vertical-slice-catalog.ts` — added `ARCHERY_RANGE` and
  `STABLE` entries.
- `src/game/scenes/PreloadScene.ts` — added `archery-range` and `stable` to
  the list of Rome SVGs preloaded.

## Verification performed

- `node tools/generate-rome-buildings.mjs`: generated 9/9 SVGs, all passed
  the geometry validator (no out-of-bounds absolute coordinates).
- `npx tsc --noEmit`: PASS.
- `npm run build`: PASS (same pre-existing Phaser chunk-size warning,
  unrelated to this change).
- Playwright, live browser against the already-running dev server
  (`localhost:5173`) + backend (`localhost:3000`):
  - Registered a fresh test account, explicitly selected **ROME**.
  - Confirmed all 9 `vertical-slice/*.svg` requests (including the 2 new
    ones) returned **HTTP 200** — proves Vite serves them and they are valid
    SVG the browser's XML parser accepts (a malformed SVG would fail to load
    as a Phaser texture and typically throw a console/page error).
  - Opened the Build panel and placed 8 of the 9 buildings on the live map
    (Town Hall is pre-placed by the backend seed).
  - **0 console errors, 0 failed network requests** for the entire flow.

## What I could NOT verify myself

My current model **cannot read image input** — I did not visually inspect
the rendered buildings. I confirmed the SVGs are well-formed, geometrically
in-bounds, and load without error, but I have not confirmed they look good,
proportionate, or correctly south-anchored by eye.

## How to review (for you, right now)

Both servers are already running:
- Frontend: `http://localhost:5173`
- Backend: `http://localhost:3000` (health: OK)

Steps:
1. Open `http://localhost:5173` in your browser (hard refresh if it was open
   before, e.g. Cmd+Shift+R, since Vite may have a stale module cache).
2. Register a new account (or log into an existing Rome one).
3. Select **Roman** civilization if prompted.
4. In the city, open **🏗️ Xây dựng** (Build) and place each building type
   once: Sawmill, Quarry, Farm, Gold Mine, Barracks, Archery Range, Stable,
   Warehouse (Town Hall already exists).
5. Look at: wall shading (left side should look lit, right side should look
   shadowed — if both sides look the same color, something regressed),
   roof tile texture, whether Archery Range reads as an open yard vs. a
   closed building, whether Stable's gabled roof + hay door read correctly,
   and whether any building looks clipped/off-canvas or floats above/below
   the tile grid.

Please describe back to me in words (or share a screenshot through a tool
that can read images) what looks wrong so I can iterate — e.g. "the barracks
roof looks too small", "the stable door is off-center", "colors too dark".

## Known limitations of this pass

- Only Rome was redesigned, per your choice. Egypt/Persia/Zhongguo still use
  the older procedural Phaser fallback (`generateTextures.ts`) — no SVG art
  of their own yet, just color-swapped silhouettes.
- Props (columns, crane, targets, etc.) are simple primitive shapes, not
  hand-illustrated details — this is a structural/lighting fix pass, not a
  final illustration pass.
- `review` status in `town-pack-catalog.ts` is unaffected; Rome no longer
  needs that fallback for any of the 9 buildings, but the fallback path
  itself remains in `IsoMap.ts` for other civilizations.
- The generator is deterministic and reproducible (`node tools/generate-rome-buildings.mjs`
  regenerates all 9 files from parameters) instead of hand-tuned coordinates,
  so future tweaks (e.g. "make the barracks wider") are a parameter change,
  not a redraw.
