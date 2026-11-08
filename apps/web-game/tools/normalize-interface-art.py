"""Slice reviewed UI atlases. Pillow required. Source paintings stay outside public assets."""
from pathlib import Path
from PIL import Image
import hashlib
import json

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'public/assets'
SOURCES = ROOT / 'tools/art-sources/interface'
spec = json.loads((SOURCES / 'generation.json').read_text())
CIVS = ['rome', 'egypt', 'persia', 'zhongguo']
records = []

def save(image, relative, source, bounds=None, size=None, replaces=None):
    image = image.convert('RGB')
    if size:
        image = image.resize(size, Image.Resampling.LANCZOS)
    target = ASSETS / relative
    target.parent.mkdir(parents=True, exist_ok=True)
    image.save(target, quality=92 if 'background' not in relative else 88, method=6)
    records.append({'file': relative, 'size': list(image.size), 'opaque': True,
                    'source': f'tools/art-sources/interface/{source}', 'crop': bounds,
                    'replaces': replaces, 'sha256': hashlib.sha256(target.read_bytes()).hexdigest()})

def tile(source, columns, rows, index, relative, size, replaces=None):
    atlas = Image.open(SOURCES / source)
    x, y = index % columns, index // columns
    bounds = [round(x * atlas.width / columns) + 2, round(y * atlas.height / rows) + 2,
              round((x + 1) * atlas.width / columns) - 2, round((y + 1) * atlas.height / rows) - 2]
    save(atlas.crop(bounds), relative, source, bounds, size, replaces)

for group in spec['iconGroups']:
    for index, name in enumerate(group['names']):
        tile(f"{group['key']}.png", 4, 5, index, f'icons/{name}.webp', (192, 192), f'icons/{name}.png')
for row, civ in enumerate(CIVS):
    for col, name in enumerate(['merchant-1', 'merchant-2', 'missionary-1', 'missionary-2']):
        tile('people.png', 4, 4, row * 4 + col, f'civilizations/{civ}/units/portraits/{name}-realistic.webp', (320, 320), f'civilizations/{civ}/units/portraits/{name}.png')
    for index in [1, 2]:
        tile('siege.png', 4, 2, (index - 1) * 4 + row, f'civilizations/{civ}/units/portraits/siege-{index}-realistic.webp', (384, 384), f'civilizations/{civ}/units/portraits/siege-{index}.png')
    tile('civilizations.png', 2, 2, row, f'ui/civilization-{civ}.webp', (512, 512))
save(Image.open(SOURCES / 'auth-background.png'), 'ui/auth-background.webp', 'auth-background.png', size=(1600, 900))
assert len(records) == 102
(ASSETS / 'interface-art-manifest.json').write_text(json.dumps({'family': 'Aurelia interface art', 'generator': 'built-in image_gen', 'assets': records}, ensure_ascii=False, indent=2) + '\n')
print(f'Normalized {len(records)} interface assets: 73 icons, 16 people, 8 siege machines, 4 civilization scenes and a login background.')
