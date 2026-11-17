# World revision 3 — 80 regions

The approved redraw is `world-80-regions.png`. Counts: R/E/P/C = 7 each; A = 19,
B = 17, D = 16. The importer extracts the enclosed white-border shapes rather
than using an illustration as a non-interactive background. Region IDs and city
names live in `apps/web-game/tools/world-source/v3/catalog.json`.

## Review

- Open `http://localhost:5173/world-review.html` for all 80 proposed names.
- `THANH_TRI_REVIEW.md` contains the complete list, naming caveats and sources.
- `world-in-game.jpg` shows the running game using the migrated local database.
  Some green contested territories have changed color because their existing
  ownership was preserved. `world-review.jpg` shows the original neutral groups.
- Use `localhost`, matching the local API's configured CORS origin.

## Detailed world view

The live World screen has an overview toggle and a place directory. The directory
indexes all 80 province codes, visible city and camp records, and the server's
trading places and goods. The [Snail Games interview](https://www.gamedeveloper.com/game-platforms/interview-snail-games-usa-s-miller-on-upcoming-mmorts-em-ministry-of-war-em-)
describes the MoW distinction between village markets and famous cities.

Terrain follows a visual interpretation of the approved province geography.
Terrain colors blend across province edges and stay anchored to map coordinates.
Original isometric cutouts for ridges, dunes and crop fields were created with
built-in image generation and trimmed and resized to 420px wide for the game.
The cultivated fields mark trading villages visually. Prices, trading points,
land masks, and region placement come from the existing game data.

## Rebuild geography

From the repository root, install `apps/web-game/tools/requirements-world.txt`
in a Python virtual environment, then run:

```sh
python apps/web-game/tools/import-world-80.py
python apps/web-game/tools/verify-world-80.py
python apps/web-game/tools/build-ui-fixtures.py
```

The generator updates the region mask, neutral terrain, overview image, world
metadata, playable land, placement points, shared-border adjacency graph,
both game configurations and the review JSON. Existing camp codes are preserved;
regions that previously had no camps receive eight each. The v2 world and
location inputs are preserved under `tools/world-source/v2` for migration.

## Existing local database

Stop the API while changing world coordinates. From `apps/game-api`:

```sh
node --env-file=.env scripts/migrate-world-80.mjs
node --env-file=.env scripts/migrate-world-80.mjs --apply
node --env-file=.env scripts/sync-world-80.mjs --apply
npm run build
node dist/main.js
```

The first command is a dry run. The migration applies only to revision 2,
preserves old gameplay identifiers and saves migration-related fields in
`.art-cache/world-v3` before a transaction. Revision 3 is detected on repeat runs.
After regenerating an existing v3 world, the sync script updates configs and
NPC definitions and reconciles routes whose camp/trade destination moved.
Private city/region coordinates, resources and timers are not migrated.

## Validation completed

- 80 connected region shapes, symmetric adjacency, all 52 contested regions reachable.
- 28 national city anchors, all camps and trading places on valid land; all 80
  regions have camps; normal and fast-test positions agree.
- Placement capacity checked for 250 players per civilization, 1,000 total,
  respecting the current minimum spacing.
- Existing local player cities, temples and outposts checked against the final map.
- 98 tests passed across `world.viewport.spec.ts` and `progression.rules.spec.ts`.
- Both applications build; world overview and review search/selection verified in
  browser; local test account successfully opened the migrated game world.
