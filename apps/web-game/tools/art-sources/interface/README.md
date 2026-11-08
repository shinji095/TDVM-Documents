# Aurelia interface artwork

The eight original source atlases/backdrop were generated with the built-in `image_gen` tool using the approved Roman hero preview as a material and lighting reference. `generation.json` records every exact prompt and the ordered tile names.

`tools/normalize-interface-art.py` produces 102 shipping assets: 73 icons, 16 merchant/missionary portraits, eight siege machines, four civilization illustrations and one login backdrop. The inspected grids use a 2px inset to remove seams. Output dimensions, source crops, replaced files and SHA-256 checksums are in `public/assets/interface-art-manifest.json`.

All source images remain outside `public/`. Runtime UI text and controls are authored in HTML/CSS, separate from the paintings. The global asset manifest lists every shipping file. Superseded files were removed only after a valid replacement existed and the browser checks loaded it.

See `docs/UI_REDESIGN.md` for screen coverage, implementation and verification; `docs/ART_CLEANUP_REPORT.json` lists the removed files and saved bytes.
