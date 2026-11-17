# Realistic hero family

The approved Roman preview establishes realistic skin, worn bronze, ivory linen, warm sunset lighting, a three-quarter standing pose and a dark teal / carved bronze interface. The four source atlases were generated with the built-in `image_gen` tool using that preview as the art reference. Exact prompts are in `generation-prompts.json`.

Each civilization has six distinct standing illustrations: commander, general, officer, veteran, archer and cavalry officer. These are classical fantasy game designs rather than historical reconstructions. Background architecture and costume details identify Rome, Egypt, Persia and Zhongguo. Existing gameplay names, progression and character selection rules are preserved.

`tools/normalize-hero-art.py` (Pillow required) slices the inspected atlas boundaries into 416×624 standing portraits and 160×160 roster portraits. Generated atlas seams were inspected individually; Rome and Persia have their row break at y=594, Egypt and Zhongguo at y=627. The script also builds a 96×96 nine-slice from only the outer ornamental rim of the approved preview. Superseded PNGs have been removed after replacement and catalog verification; see docs/ART_CLEANUP_REPORT.json.

Runtime files: `public/assets/civilizations/<civ>/units/portraits/hero-<1..6>-realistic[-full].webp`. Historically these were used in inventory, roster, tavern and hero selection. No UI labels, character names or statistics are baked into those portraits. `public/assets/hero-art-manifest.json` records dimensions, source crops and checksums; `npm run asset:audit` validates the complete family.

Open `/hero-review.html` to review the actual HeroPanel without a backend. The clearly marked sample data disables data-changing actions. The game entry point uses the normal backend and the same panel and styles. `tools/verify-heroes.playwright.js` checks all 24 standing illustrations and roster portraits, civilization mapping, tabs, focus preservation, the equipment chooser and horizontal overflow at 1440, 1024, 900, 768, 390 and 320 pixels.

Source images and the approved reference are kept here for reproducibility; only normalized WebP files are served by the game.

## Mounted illustrations

The tavern and world rosters use six 416×416 WebP scenes per civilization at `public/assets/civilizations/<civ>/units/portraits/hero-<1..6>-mounted.webp`. The hero management panel uses the original bust and standing portraits. Built-in image generation used each civilization's original standing atlas as an identity, costume and style reference. The prompt requested six complete horses and riders in matching order, with muted local landscapes, realistic anatomy and no interface elements. Each 1536×1024 source had a 3×2 grid. ImageMagick cropped one pixel inside each 512×512 cell and resized to 416×416 before WebP compression.
