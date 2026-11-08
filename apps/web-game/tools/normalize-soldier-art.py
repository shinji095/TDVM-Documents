"""Normalize reviewed ImageGen portrait atlases; Pillow required. Does not alter map sprites."""
from pathlib import Path
from PIL import Image
import hashlib
import json
import sys

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'public/assets'
SOURCES = ROOT / 'tools/art-sources/soldiers'
CIVS = ['rome', 'egypt', 'persia', 'zhongguo']
LINES = ['foot', 'pike', 'archer', 'cavalry']
records = []

def write_tile(atlas, columns, rows, index, civ, art, source):
    width, height = atlas.size
    column, row = index % columns, index // columns
    bounds = (round(column * width / columns) + 2, round(row * height / rows) + 2,
              round((column + 1) * width / columns) - 2, round((row + 1) * height / rows) - 2)
    image = atlas.crop(bounds).convert('RGB').resize((320, 320), Image.Resampling.LANCZOS)
    file = ASSETS / f'civilizations/{civ}/units/portraits/{art}-realistic.webp'
    file.parent.mkdir(parents=True, exist_ok=True)
    image.save(file, quality=92, method=6)
    records.append({'civilization': civ, 'art': art, 'file': str(file.relative_to(ASSETS)),
                    'size': [320, 320], 'opaque': True, 'role': 'UI soldier portrait',
                    'source': f'tools/art-sources/soldiers/{source}', 'crop': list(bounds),
                    'sha256': hashlib.sha256(file.read_bytes()).hexdigest()})

if '--fixtures-only' not in sys.argv:
    for civ in CIVS:
        atlas = Image.open(SOURCES / f'{civ}.png')
        assert atlas.width == atlas.height, f'Review grid boundaries: {civ}'
        for row, line in enumerate(LINES):
            for tier in range(1, 5):
                write_tile(atlas, 4, 4, row * 4 + tier - 1, civ, f'{line}-t{tier}', f'{civ}.png')
    special = Image.open(SOURCES / 'special.png')
    for index, (civ, art) in enumerate([('rome', 'special-1'), ('persia', 'special-1'), ('persia', 'special-2'), ('zhongguo', 'special-1'), ('zhongguo', 'special-2')]):
        write_tile(special, 3, 2, index, civ, art, 'special.png')
    extras = Image.open(SOURCES / 'special-extra.png')
    for index, (civ, art) in enumerate([('rome', 'special-2'), ('egypt', 'special-1'), ('egypt', 'special-2')]):
        write_tile(extras, 2, 2, index, civ, art, 'special-extra.png')
    manifest = {'family': 'Aurelia realistic soldiers', 'generator': 'built-in image_gen',
                'reference': 'tools/art-sources/heroes/approved-roman-preview.png',
                'usage': 'Opaque portraits for training, research, troop assignment and art review. Map sprites are separate.',
                'normalization': 'Inspected regular atlas grids; 2px seam inset; 320x320 WebP',
                'assets': records}
    (ASSETS / 'soldier-art-manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
    assert len(records) == 72
    print(f'Normalized {len(records)} soldier portraits.')

# A backend-free review uses the configured unit catalog, not invented unit identities or stats.
config = json.loads((ROOT.parents[1] / 'docs/GAME_CONFIG.seed.json').read_text())
fixtures = {}
for civ in CIVS:
    fixtures[civ.upper()] = []
    for unit in config['army']['units']:
        if unit.get('civilization', civ.upper()) != civ.upper():
            continue
        fixtures[civ.upper()].append({
            'code': unit['code'], 'name': unit['name'], 'line': unit['line'], 'tier': unit['tier'], 'art': unit['art'],
            'stats': {key: unit[key] for key in ['hp', 'attack', 'defense']}, 'cost': unit['training_cost'],
            'durationPerUnit': unit['training_duration_seconds_per_unit'], 'population': unit.get('population', 1),
            'buildingDamage': unit.get('building_damage'), 'requirements': [], 'canTrain': True,
        })
(ROOT / 'src/review/soldier-fixtures.json').write_text(json.dumps(fixtures, ensure_ascii=False, indent=2) + '\n')
print('Updated review catalog from GAME_CONFIG.seed.json.')
