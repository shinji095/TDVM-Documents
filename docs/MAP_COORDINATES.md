# Scenes, coordinates and marches

## Four contexts

| Context | Responsibility |
| --- | --- |
| Hall | Player/city overview, queues, heroes, missionaries, merchants, offices and navigation |
| City | City-local construction, research, training and entry into the private Region |
| Region | Owner-only countryside, resource mines and small monsters, local expeditions |
| World | Shared atlas/detail view, cities, temples, outposts, trade, public NPC objectives, territory and wars |

RegionScreen and WorldMapScreen are separate instances. Switching scenes destroys the previous map and its listeners. Zoom/pan cannot switch context. The four scene buttons stay available inside each map header; Region offers “Vào thành” and “Ra thế giới”, and selecting your city on World offers both City and Region entrances. Hall also links these destinations.

## Three coordinate systems

- City: local building grid, used only for city construction and city minimap.
- Region: private grid (configured 24 × 24), scoped to a city. The central city block is an entrance; deposits and monsters stand on persistent owner-local coordinates.
- World: shared 3200 × 1648 grid (World revision 2; see [expansion details](WORLD_CITY_REGION_V2.md)). A city occupies one World location; private Region points do not reserve or render World tiles.

The isometric renderer projects coordinates into 128 × 64 diamonds; `isoProject`/`isoUnproject` are inverses. Rendering does not affect distances. Region and World minimaps use their respective dimensions and camera polygons.

## Persistence and migration

`RegionSpot` is unique by `(cityId,key)` and `(cityId,x,y)`. Two owners may use the same local coordinates, but their IDs and interactions are isolated. First allocation copies configured local positions; later reads keep persisted positions. New keys are allocated under an owner-specific transaction lock. No World scans or global land allocation are used for Region spots.

Migration `20261108030000_separate_region` converts existing positions from the active Region layout once, retaining spot IDs, ownership, mines and construction queues. It removes Region/World cross-table occupancy triggers and the global Region tile index. Existing World cities, temples and outposts remain unchanged.

## Marches

`March.coordinateSpace` distinguishes `WORLD`, `REGION`, and `REGION_LEGACY`.

- World orders use actual World endpoints and the nearest eligible launch point. Existing World distance, time, food and ownership checks remain in force.
- New Region orders launch at the nearest edge tile of the central city block. The target is the owner's persisted local monster tile. Euclidean endpoint distance controls round-trip food; `region.march` controls time, inheriting unspecified food/carry rules from `world.march`. Hero speed, food discounts and capacity use the same calculation in preview and server.
- Migration marks old Region orders `REGION_LEGACY`, keeping their historical endpoints, charged food, arrival and return times. They finish normally and never render as World armies. New orders use local coordinates.

`/world/marches` remains the shared transport endpoint for compatibility; every new order response includes its coordinate space. World filters Region orders out of its map. Region draws only new local orders. Hall routes location links for Region expeditions to Region, rather than interpreting their endpoints as World positions.

## API and permissions

`GET /region` resolves the authenticated player's city only. It includes `coordinateSpace: REGION`, World `home` (entrance location only), local city block, local deposits/mobs, private permissions, local travel parameters and hero discount rules. The historical `world` and `worldSpotId` point fields remain compatibility aliases; `world` now equals owner-local x/y and must never be projected onto World.

Mine creation sends local x/y plus the persisted spot ID. The server requires ownership, matching key/type and exact local coordinates before spending resources. Monster dispatch likewise validates the supplied spot against the owner's target key. Region templates remain excluded from World NPC listings/detail. Public city information exposes no private Region spots.

World no longer fetches `/region`, offers private spots in its finder/minimap, or lists them in its war room. Private roster location links enter Region explicitly.

## Verification

- `npm --prefix apps/web-game run build`
- `npm --prefix apps/game-api run build`
- `npm --prefix apps/game-api test`
- `RUN_REGION_DB=1 npx vitest run src/modules/region/region.database.spec.ts` in game-api checks owner-scoped uniqueness and stable coordinates in a rolled-back transaction.
- `node tools/verify-separated-contexts.mjs` in web-game checks four-context navigation, local Region targets/distance, World isolation, mobile layout and Hall. `verify-unified-map.mjs` is its compatibility entry point.
- `node tools/verify-world-detail.mjs` checks World projection, detail/atlas toggles, object selection, roster and mobile layout.
- `REGION_ACCOUNT_FILE=/path/to/throwaway-account.txt node tools/verify-live-map.mjs` in web-game sends a real test march and checks local endpoints, coordinate space, exact preview time/food and persisted spot IDs after reload. Credentials are not logged.

## Art

World and Region reuse the same cosmetic terrain/actor renderer and per-civilization building kits; they do not share map data or coordinates. Generated meadow and actor assets are documented in `apps/web-game/tools/art-sources/world-detail/README.md`.
