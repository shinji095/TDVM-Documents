# World detail assets

Original assets generated with the built-in image generator on 2026-11-08 for this project.
The Ministry of War screenshot is a layout/gameplay reference; no pixels were copied from it.

- `grass-source.png`: seamless Mediterranean meadow texture, top-down, olive/sage/ochre, no objects or grid. Runtime: `public/assets/world/detail/grass.jpg` (1024px, JPEG quality 84).
- `actors-source.png`: six orthographic RTS cutouts (boar, wolf, barbarian, commander, merchant with pack mule, missionary). Image generator produced transparency; an edit removed backdrop/haze. `normalize-world-detail.py` reads PNG alpha to find the largest subject per cell, then uses cwebp for deterministic crop/compression. Runtime sprites preserve authored alpha.
- Building and environment sprites reuse the project's per-civilization rendered kits and their documented anchors/bounds.

The generated source sheet is not shipped in public assets. Runtime sprites are cosmetic representations; selection, ownership, coordinates, movement and combat remain driven by server data.

The detail map now samples continuous color and texture in world coordinates with the existing land mask. The grass JPEG is retained as a source for the earlier renderer. Built-in image generation produced the transparent `commander-mounted.webp` illustration as a complete horse and commander in an elevated three-quarter view. ImageMagick trimmed the surrounding transparent area and resized the sprite to 320 pixels high before WebP compression.

Civilization-specific march sprites are stored as `commander-{egypt,persia,rome,zhongguo}.webp` in the same directory. Built-in image generation used the original mounted commander as a style and camera reference and produced matching transparent illustrations of an Egyptian chariot, a Persian war elephant, Roman cavalry in bronze armor and a red crest, and Zhongguo cavalry in lamellar armor with a guandao. The prompts specified a complete right-facing subject in a 30-degree elevated view, with every foot or wheel visible and no ground or baked shadow. ImageMagick trimmed and resized each sprite within 480×320 before WebP compression. The map mirrors the art and ground contact points with the direction of travel.

The three `ground-{meadow,sand,stone}.webp` materials are original generated textures for dry Mediterranean grass, sandy loam, and limestone scree. The prompts specified an overhead surface under diffuse light, with no objects or borders. The 512×512 WebP images are sampled in world coordinates and tinted by terrain, elevation, and sun direction in the renderer.

The `public/assets/scenery/vegetation-*.webp` sprites come from two original generated transparent sheets. The first contains acacia, willow, fir, birch, bamboo and reeds. The second contains olive, oak, cypress, date palm, old pine and sage scrub. Both briefs used a 28-degree elevated three-quarter view, warm upper-right daylight and bare roots or stems. Source cells were cropped to their visible alpha bounds and resized within 320×320 pixels.

`ground-meadow-v2.webp` is a 768×768 original generated top-down texture with individually visible grass blades and clover under diffuse daylight. The four `public/assets/scenery/relief-*.webp` cutouts come from one original transparent sheet depicting foothills, a connected limestone range, a rocky spur and a broad massif under upper-right light. The runtime cutouts use the authored transparency at the foot of the slopes and are resized within 620×480 pixels.

The world meadow uses `ground-city-grass.webp`, a 660×510 crop of the open grassland in `public/assets/scenery/rome-city-v2.webp` at native resolution (`+675+265`). This is the environment referenced by the in-game Roman city kit. The world renderer uses the existing projection and preserves the source's color variation while blending it over world relief.
