"""Slice the reviewed character atlases and the approved frame, without repainting them.

Requires Pillow. Run from any directory; source files are kept beside this tool.
"""
from pathlib import Path
from PIL import Image
import hashlib
import json

ROOT = Path(__file__).resolve().parents[1]
SOURCES = ROOT / 'tools/art-sources/heroes'
ASSETS = ROOT / 'public/assets'
# Inspected row boundaries: generated sheets do not all put the seam at exactly 50%.
ROWS = {'rome': 594, 'egypt': 627, 'persia': 594, 'zhongguo': 627}
records = []
for civ, seam in ROWS.items():
    source = SOURCES / f'{civ}.png'
    atlas = Image.open(source).convert('RGB')
    width, height = atlas.size
    assert (width, height) == (1254, 1254), f'Review boundaries again for {source}'
    output = ASSETS / 'civilizations' / civ / 'units/portraits'
    output.mkdir(parents=True, exist_ok=True)
    for index in range(6):
        column, row = index % 3, index // 3
        bounds = (column * 418 + 1, (0 if row == 0 else seam) + 1,
                  (column + 1) * 418 - 1, (seam if row == 0 else height) - 1)
        portrait = atlas.crop(bounds).resize((416, 624), Image.Resampling.LANCZOS)
        full = output / f'hero-{index + 1}-realistic-full.webp'
        portrait.save(full, quality=92, method=6)
        bust = output / f'hero-{index + 1}-realistic.webp'
        portrait.crop((104, 4, 312, 212)).resize((160, 160), Image.Resampling.LANCZOS).save(bust, quality=90, method=6)
        for file, size, role in [(full, [416, 624], 'standing'), (bust, [160, 160], 'roster')]:
            records.append({'file': str(file.relative_to(ASSETS)), 'size': size, 'role': role,
                            'civilization': civ, 'hero': index + 1, 'opaque': True,
                            'source': f'tools/art-sources/heroes/{civ}.png', 'crop': list(bounds),
                            'sha256': hashlib.sha256(file.read_bytes()).hexdigest()})

# A nine-slice made solely from the ornamental outer rim of the approved preview.
reference = Image.open(SOURCES / 'approved-roman-preview.png').convert('RGB')
frame = Image.new('RGB', (96, 96), '#24150e')
sw, sh = reference.size
edges_x, edges_y = [(0, 32), (sw // 2 - 16, sw // 2 + 16), (sw - 32, sw)], [(0, 32), (sh // 2 - 16, sh // 2 + 16), (sh - 32, sh)]
for y, (top, bottom) in enumerate(edges_y):
    for x, (left, right) in enumerate(edges_x):
        if (x, y) != (1, 1):
            frame.paste(reference.crop((left, top, right, bottom)), (x * 32, y * 32))
(ASSETS / 'ui').mkdir(exist_ok=True)
frame.save(ASSETS / 'ui/hero-bronze-frame.webp', quality=95, method=6)
manifest = {'family': 'Aurelia realistic ancient heroes', 'generator': 'built-in image_gen',
            'reference': 'tools/art-sources/heroes/approved-roman-preview.png',
            'usage': 'DOM portraits, opaque scene backgrounds; no sprite animation',
            'normalization': 'Reviewed atlas seams; 416x624 standing and 160x160 face crop; WebP',
            'assets': records}
(ASSETS / 'hero-art-manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
print(f'Normalized {len(records)} portraits and one ornamental frame.')
