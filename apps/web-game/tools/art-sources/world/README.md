# Campaign world atlas

`terrain-generated.png` was painted with the built-in image generation tool. The original
parchment terrain was the visual/layout reference; `generation.json` stores the exact prompt.

Run `tools/normalize-world-art.py` with the art requirements installed. It outputs
`public/assets/world/terrain-realistic.webp` at 2400 × 1240, conforming the painted land and
water to the existing region picking mask and outer-continent polygons. The original
`regions.png` and `world.json` remain unchanged; their checksums are recorded in
`public/assets/world-art-manifest.json`. The old terrain remains as the source reference
for this reproducible edit.

The browser draws ownership washes, borders, labels, city markers and march routes on top.
Keep those interactive layers out of the bitmap. At small overview sizes, dense camp and
city-name layers appear only after zooming in to avoid overlapping labels.
