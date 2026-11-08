# Project Civilization art provenance

## City and world artwork

City building kits, terrain, decorations, construction sprites and world map artwork are
original project artwork authored by the procedural Blender pipeline. No sprites or textures
were extracted from a commercial game. Community game references informed unit/age structure
and reference statistics, rather than supplying shipped image or text assets.

## Aurelia realistic interface family

Hero, soldier and interface illustrations were generated with the built-in image generation
tool using the user-approved Aurelia preview as a visual/material reference. Source paintings,
exact prompts and deterministic normalization scripts are retained in `tools/art-sources/`.
The ornamental frame is sliced from the generated approved preview, not from the user's
commercial-game screenshot. Normalized images have source/crop/checksum records in the three
art manifests. UI text, numbers, badges and controls are rendered by the application.

Superseded MakeHuman-based portrait PNGs are no longer shipped. Optional MakeHuman/MPFB source
helpers remain only in authoring tools; their local vendor models/add-on are not bundled in
the game. Historical source attribution: MakeHuman system assets CC0 1.0
(https://static.makehumancommunity.org/), MPFB add-on GPLv3.

## Typography

The campaign world terrain is a built-in image-generation edit of the project's original
terrain painting. Its source and exact prompt are in `tools/art-sources/world`; normalization
conforms land/water materials to the existing world geometry. Shipping provenance and hashes
are in `world-art-manifest.json`. All labels, borders and game markers remain application code.

The interface requests Alegreya SC and Be Vietnam Pro through Google Fonts. Font binaries
are not copied into the repository. Existing civilization/map source data and source-art
provenance remain documented in `docs/ART_BIBLE.md` and `docs/ASSET_PIPELINE.md`.
