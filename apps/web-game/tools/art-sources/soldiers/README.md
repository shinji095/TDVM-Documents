# Realistic soldier portraits

Rendering target: the approved Aurelia hero preview (`../heroes/approved-roman-preview.png`). Built-in `image_gen` generated the source atlases; exact prompts are recorded in `generation-prompts.json`. The family uses lifelike skin, worn metal, woven linen, bronze/ivory/crimson colors, warm sunset lighting and blurred civilization-specific military architecture.

The four 4×4 atlases order the rows as infantry, pikemen, ranged and cavalry, and columns as regular, elite, guard and imperial. They were visually checked for the correct weapons, mounts and increasing armor. `special.png` supplies Roman armored cavalry, Persian war elephant, Persian cavalier, Chinese repeating crossbowman and Mangudai. `special-extra.png` supplies Roman gladiator, Egyptian chariot and Anubis guard. Unused background-only tiles are never shipped as unit art.

The current `units.json` catalogs now contain all 72 configured soldiers and point directly to normalized WebP portraits. Three missing special units were added during migration. Original reference names and stats were preserved; the three additions identify their game-config stats source.

Run `python3 tools/normalize-soldier-art.py` with Pillow installed to rebuild 320×320 WebP portraits, checksums and review fixtures. The normalizer removes a 2px inset at the inspected atlas seams. Runtime files are `public/assets/civilizations/<civ>/units/portraits/<art>-realistic.webp`; their complete paths and source crops are recorded in `public/assets/soldier-art-manifest.json`.

`portraitUrl()` centrally routes soldier art to this family for army training, hero troop assignment and research; siege engines and agent portraits use the corresponding realistic interface family. `applyPortrait()` uses the same images in the old art-review gallery. These are UI portraits with opaque scenery, not animated or isometric map sprites.

The live army panel uses the hero window's bronze rim, dark teal surfaces and Vietnamese typography. Tier numerals and tier metal colors remain code-driven. Its two-column layout becomes a single column on smaller screens. Gameplay stats, costs, names, research gates, training actions and map sprites retain their original data and behavior.

Open `/soldier-review.html` for the actual ArmyPanel rendered with sample data copied from the configured unit catalog. Switch civilization, troop type and ready/locked/training/empty ownership states. Training is disabled in this clearly marked sample page. Run the browser checks in `tools/verify-soldiers.playwright.js` to validate image loading, all troop types, focus preservation and layout across desktop and mobile.
