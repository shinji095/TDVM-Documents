# World command layout

Implemented from the user-supplied MoW screenshot and explicit layout preference: the roster is on the **left** (even though the reference image places it on the right), with minimap/context navigation/actions along the bottom.

## Layout

- Resource/age strip at the top. The map extends across the full width between that strip and the bottom command dock.
- Collapsible left roster: heroes, missionaries, merchants and home-city tabs, location/status rows and management shortcuts. Existing management panels are reached through the normal scene navigation.
- Bottom dock: minimap, Hall/City/Region/World switcher, camera/search tools, missionary-overlay switch, army/quests/inventory/guild shortcuts and load/retry feedback.
- Target/search intelligence is a dismissible overlay on the right; no permanent right column consumes map width.
- Mobile: collapsible roster, compact bottom minimap and four context buttons; secondary commands open in a scrollable menu. The map stays visible above the dock. Minimap keyboard controls remain available through its map surface.

## Missionary territory

Public temple positions, radius, spirit and relation come from the religion overview. The existing Manhattan-distance/strength ownership calculation determines the winning visible field for each tile. Green identifies the player's field, blue another player of the same civilization and orange another civilization. Visible influence now has a stronger translucent fill and a boundary against neighboring owners; a textual key accompanies the colors. The overlay can be switched independently from terrain and political colors. Server-side build/defame/ownership validation remains authoritative.

## Terrain

World uses stable, low-frequency moisture and ridge fields plus civilization-region climate and map latitude to vary meadow, forest, dry ground, rock and polar ground. The base texture is blended continuously with those fields. Water uses a consistent palette rather than random tile shades. Tree/rock density and scale follow the landscape; interactive objects have clear surrounding space. This is visual scenery, not new movement costs or impassable obstacles. Actual coastlines continue to come from the World land mask. Private Region scenery and mine positions are unchanged.

## Verification

- `verify-world-command-layout.mjs`: desktop map width >95% of the overlay and map height >65%; left roster tabs; minimap/context navigation below the map; influence switch changes canvas pixels; intelligence opens/closes; four civilizations; mobile overflow and context navigation.
- `verify-world-ux.mjs`: target search, route previews, controls, validation/error recovery, camera persistence and drag/click separation.
- `verify-world-ux-live.mjs`: bounded search and route endpoints/distance against the real server.
- `verify-world-detail.mjs`: map projection, home entry, overview/detail and agent selection.
- Web production build and `git diff --check`.

Evidence: `docs/ui-preview/world-command-{rome,egypt,persia,zhongguo,mobile}.png`.

Final verification: production build passed; command-layout and existing World UX browser suites passed. Desktop evidence measured a 1424×604 map within a 1440×856 game overlay (full available width and 70.6% of overlay height), without horizontal overflow. Real-server target/route verification and the existing World detail suite also passed during this change. The final mobile view keeps home, search and missionary overlay immediately visible, with additional commands in a disclosure.
