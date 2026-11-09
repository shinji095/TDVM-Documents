# World detail assets

Original assets generated with the built-in image generator on 2026-11-08 for this project.
The Ministry of War screenshot is a layout/gameplay reference; no pixels were copied from it.

- `grass-source.png`: seamless Mediterranean meadow texture, top-down, olive/sage/ochre, no objects or grid. Runtime: `public/assets/world/detail/grass.jpg` (1024px, JPEG quality 84).
- `actors-source.png`: six orthographic RTS cutouts (boar, wolf, barbarian, commander, merchant with pack mule, missionary). Image generator produced transparency; an edit removed backdrop/haze. `normalize-world-detail.py` reads PNG alpha to find the largest subject per cell, then uses cwebp for deterministic crop/compression. Runtime sprites preserve authored alpha.
- Building and environment sprites reuse the project's per-civilization rendered kits and their documented anchors/bounds.

The generated source sheet is not shipped in public assets. Runtime sprites are cosmetic representations; selection, ownership, coordinates, movement and combat remain driven by server data.
