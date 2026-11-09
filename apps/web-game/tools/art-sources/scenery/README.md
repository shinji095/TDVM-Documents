# Natural countryside scenery

Original terrain plates generated with the built-in image tool for the City/Region scenery request on 2026-11-09. No Ministry of War pixels or third-party game assets were used. Original PNGs are retained here; runtime WebPs are in `public/assets/scenery`. Normalize with cwebp quality 88, resize to 2048×1024. City projects the plate at 2400×1200 game units; Region anchors it to its own grid as a cosmetic backdrop. Buildings and interactable mines/monsters remain separate real game objects.

Prompt family: production background for an ancient historical isometric city RTS; strict orthographic 30-degree elevation, 2:1 wide plate, no horizon, UI, lettering, grids, buildings or people. Central 55% is an unobstructed clearing of finely textured earth/grass with meandering dirt tracks. Groves, rocks and streams near far outer edges. Upper-right warm sunlight, soft shadows, realistic hand-painted materials, quiet earthy midtones; avoid low-poly plastic forms and repetitive speckle.

Biome suffixes:
- Rome: Mediterranean olive/sage grass, worn earth, limestone, olive/cypress groves and a narrow boundary river.
- Egypt: Nile-edge fine warm sand, pale limestone, dry grass, palms/acacia and a slim boundary irrigation channel.
- Persia: plateau ochre earth, grey-green scrub, cypress groves and a slim boundary irrigation stream.
- Zhongguo: East Asian olive-green meadow, dry-earth tracks, pine/bamboo groves and a slim winding boundary stream.

Source-to-runtime dimensions and checksums: `public/assets/scenery-art-manifest.json`. Baked scenic vegetation is cosmetic; City placement still uses its owned building footprints and server collision checks. Region resource types, yields and private ownership are unchanged.

The six-subject natural prop sheet contains a Mediterranean tree grove, palms, East Asian pines/bamboo, limestone rocks, scrub/reeds and a wild elephant. The second edit preserves all subjects and cell order while removing pale matte/haze between leaves and around silhouettes; runtime cutouts use that edited source. Native PNG alpha is retained through deterministic connected-component bounds and cwebp crops (`normalize-natural-props.py`); no generated UI or labels are shipped.
