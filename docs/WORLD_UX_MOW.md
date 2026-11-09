# World map UX — MoW reference pass

Reference: the MoW screenshot supplied in this conversation (map-first scene, compact roster, direct selection), and the community [MoW controls guide](https://mow.fandom.com/wiki/Tips_and_Tricks) describing drag, wheel zoom and WASD/arrow navigation. These are historical/community references, not a claim that every MoW edition has the same interface.

The implementation keeps this game's wood/brass palette, native artwork and server permissions. Private Region mines remain unchanged.

## Main flow

1. Enter World at home on first visit. Later visits in the same browser tab remember the camera for that home coordinate/civilization and World revision.
2. Drag background or an object to pan; a movement threshold distinguishes clicks from dragging. WASD/arrows work when the map is focused; Home returns to the city. Wheel and +/- keep the detail scene stable. The explicit World overview button opens the atlas.
3. **Tìm mục tiêu** opens local search. Choose camps/lairs and maximum level, then search within a circular 80-tile radius of the camera center. Results sort from that center; travel time starts at the player's city. At most 25 results render; server truncation is explained.
4. Select a result or map object. Target information is first in the sidebar. A dashed route uses exact home/target endpoints on the same isometric grid. The summary displays server distance/base travel time; the army form recalculates food/time for selected heroes.
5. Deselect to clear the route, or choose heroes/units and issue the existing march order. Searching/selecting never sends troops.

## Layout and feedback

- Desktop minimap starts expanded; territory legend starts collapsed. The selected target gets a minimap marker.
- Primary tools: detail/overview, home, target search and zoom. Territory/mode/coordinate controls and War Room live in a secondary disclosure; the redundant overview button was removed.
- Zoom reflects detail scene scale (100% at standard view) instead of atlas scale (1400%). Camera coordinates and desktop control hints overlay the scene without intercepting input.
- Mobile uses a wrapping toolbar and scrollable map/intelligence workspace, with a map at least 320px high and updated map controls at least 44px.
- Search distinguishes initial, busy, empty, invalid and recoverable failure states. Filters survive failures. Request versions discard superseded/destroyed results.
- Camera memory is optional, tab-local and validates coordinates/range. It stores no target selection or army order.

## Verification

- `node tools/verify-world-ux.mjs`: desktop/mobile, bounded results, route select/deselect, WASD/Home, stable zoom, invalid level/coordinates, simulated failure/retry preserving filters, camera memory, object dragging without selecting and no horizontal overflow.
- `node tools/verify-world-ux-live.mjs`: dedicated account, real API bounds, selected target within radius, exact route endpoints and distance matching server data. Credentials stay in ignored local storage and are never printed.
- `node tools/verify-world-detail.mjs`: existing projection geometry, home entry, overview/detail and agent checks.
- Web production build and `git diff --check`.

Screenshots: `docs/ui-preview/world-ux-{desktop,mobile,live}.png`.

The subsequent screenshot-driven HUD and terrain pass is documented in [WORLD_COMMAND_LAYOUT.md](WORLD_COMMAND_LAYOUT.md), which supersedes the sidebar/toolbar arrangement described above.
