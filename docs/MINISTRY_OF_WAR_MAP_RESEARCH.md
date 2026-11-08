# Ministry of War: map reference and implemented changes

Reviewed on 8 November 2026. Public material describes different historical versions and is
not a complete authoritative specification. Reference images were studied, not copied into
the game's assets.

## Sources

- [Lary's Beginner's Guide, preserved in a 2013 community post](https://gameguidegameguide.blogspot.com/2013/09/ministry-of-war-beginners-guide.html):
  world/region navigation, searchable and filterable places, saved coordinates, territory
  visibility, guild-controlled contested zones. Its historical count of 54 contested zones
  does not establish their full geometry or the rules of every release.
- [Ministry of War Wiki: Worldmap Buildings](https://mow.fandom.com/wiki/Worldmap_Buildings):
  NPCs, lairs, collection points, villages, religious sites and campsites are distinct map objects;
  marching consumes food.
- [2013 publisher press release](https://www.flesheatingzipper.com/press-releases/2013/06/ministry-of-war-firearms-age-launches-new-server-arcadia/):
  commerce and temple-based cultural expansion complement warfare.

## Applied to this game

| Area | Updated behavior |
| --- | --- |
| National ownership | Default political mode: saturated red, blue, gold and green ownership; ivory/dark national borders. Neutral contested land is striped. Terrain remains available as a separate mode. |
| Current controller | Zone ownership from the server overrides the original geography. Province counts, fills, finder rows, holders and zone markers use that same state. Famous-city holders remain distinct from province owners. |
| Legend | Native country buttons focus and emphasize a civilization. Counts represent unique named provinces, not subdivisions of the picking mask. Refreshing ownership replaces one existing legend. |
| Layers | Cities, contested zones, camps/lairs, outposts, temples, temple influence, trade, marches and labels are separately selectable. Camps default off to keep political ownership legible; selecting one in the finder reveals its layer. |
| Place finder | Search names, filter type/current civilization, then locate and inspect an entry. Declared battles sort first, followed by distance from the player's city. Loaded player cities and saved coordinates are included. |
| Existing actions | Zone declaration/rally, siege, garrison/outpost management, trade and temple actions keep their existing server checks and endpoints. |
| Interaction | Pointer drag, zoom/fit buttons, arrow-key panning, keyboard zoom, responsive intelligence rail and native disclosure controls remain available. |

This implementation keeps the project's configured 18 contested zones and 17 siege cities.
It does not invent missing original-game province coordinates, teleport rules, tax rules,
guild relationships or historical siege schedules. Collection points and other unsupported
systems require real game data and backend behavior before becoming interactive controls.
Temple influence is a separate local layer; it does not silently change national ownership.

## Verification and sample data

`tools/verify-territories.playwright.js` checks political/terrain alpha, sea transparency,
border pixels, owner focus, layers, place/type/owner search, a simulated Rome-to-Egypt capture,
finder updates, single-legend replacement and five viewport configurations. The simulation
uses the already-loaded in-memory preview API. It creates no account and saves no game progress.

`tools/build-ui-fixtures.py` derives review provinces, siege cities and coordinates from the
checked-in configuration and world plots. Review holders/battle declarations are explicitly
sample state, not live server ownership.
