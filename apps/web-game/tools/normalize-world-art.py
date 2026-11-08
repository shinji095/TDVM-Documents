"""Normalize generated relief to the existing world picking mask; never regenerate region IDs."""
from pathlib import Path
import hashlib
import json
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
SOURCES = ROOT / 'tools/art-sources/world'
ASSETS = ROOT / 'public/assets'
sys.path.insert(0, str(ROOT / 'tools/blender'))
from world import world_data as geography

SIZE = (2400, 1240)
source = Image.open(SOURCES / 'terrain-generated.png').convert('RGB').resize(SIZE, Image.Resampling.LANCZOS)
pixels = np.asarray(source).copy()
# Generated coastlines may drift. Conform the art to the unchanged interactive land mask.
ids = Image.open(ASSETS / 'world/regions.png').getchannel('R')
land = ids.point(lambda value: 255 if value else 0).resize(SIZE, Image.Resampling.NEAREST)
draw = ImageDraw.Draw(land)
for polygon in geography.OUTER_LANDS:
    draw.polygon([((lon-geography.WEST)/(geography.EAST-geography.WEST)*SIZE[0],
                   (geography.NORTH-lat)/(geography.NORTH-geography.SOUTH)*SIZE[1]) for lon, lat in polygon], fill=255)
target = np.asarray(land) > 127
# This atlas uses warm land and teal water. Extend each material across small coastline shifts.
painted_land = (pixels[:, :, 0].astype(int) > pixels[:, :, 2].astype(int) + 6) | (pixels.min(axis=2) > 125)

def extend_material(valid, needed):
    colors = pixels.copy()
    valid = valid.copy()
    for _ in range(180):
        if not np.any(needed & ~valid):
            return colors
        grown = valid.copy()
        for dy, dx in [(0, 1), (0, -1), (1, 0), (-1, 0)]:
            neighbor = np.roll(valid, (dy, dx), axis=(0, 1))
            if dy: neighbor[0 if dy > 0 else -1, :] = False
            if dx: neighbor[:, 0 if dx > 0 else -1] = False
            take = ~grown & neighbor
            colors[take] = np.roll(colors, (dy, dx), axis=(0, 1))[take]
            grown |= take
        valid = grown
    raise RuntimeError('Generated coastline drift exceeds normalization budget')

land_colors = extend_material(painted_land, target)
sea_colors = extend_material(~painted_land, ~target)
normalized = Image.fromarray(np.where(target[:, :, None], land_colors, sea_colors).astype('uint8'))
# A narrow coastline highlight makes the exact playable silhouette readable at native zoom.
edge = land.filter(ImageFilter.MaxFilter(5))
from PIL import ImageChops
shore = ImageChops.subtract(edge, land).filter(ImageFilter.GaussianBlur(1))
normalized = Image.composite(Image.new('RGB', SIZE, '#799884'), normalized, shore.point(lambda a: round(a * .38)))
destination = ASSETS / 'world/terrain-realistic.webp'
normalized.save(destination, 'WEBP', quality=92, method=6)
record = {'family': 'Campaign world atlas', 'generator': 'built-in image_gen',
          'assets': [{'file': 'world/terrain-realistic.webp', 'size': list(SIZE),
                      'source': 'tools/art-sources/world/terrain-generated.png',
                      'sha256': hashlib.sha256(destination.read_bytes()).hexdigest()}],
          'invariants': {name: hashlib.sha256((ASSETS / 'world' / name).read_bytes()).hexdigest()
                         for name in ['regions.png', 'world.json']}}
(ASSETS / 'world-art-manifest.json').write_text(json.dumps(record, indent=2) + '\n')
shipping = json.loads((ASSETS / 'manifest.json').read_text())
shipping['assets'] = sorted(set(shipping['assets']) | {'world/terrain-realistic.webp', 'world-art-manifest.json'})
(ASSETS / 'manifest.json').write_text(json.dumps(shipping, indent=2) + '\n')
print('World terrain normalized; picking mask and world coordinates unchanged.')
