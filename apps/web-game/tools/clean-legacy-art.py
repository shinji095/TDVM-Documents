"""Audit exact superseded files; delete only with --apply after visual verification.

Every runtime replacement must exist first. Sources for approved paintings are retained.
"""
from pathlib import Path
from PIL import Image
import hashlib
import json
import sys

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'public/assets'
PROJECT = ROOT.parents[1]
CIVS = ['rome', 'egypt', 'persia', 'zhongguo']
config = json.loads((PROJECT / 'docs/GAME_CONFIG.seed.json').read_text())
deletions = {}
catalogs = {}

def superseded(old, replacement):
    new = ASSETS / replacement
    assert new.is_file(), f'Replacement missing: {replacement}'
    Image.open(new).verify()
    file = ASSETS / old
    if file.is_file():
        deletions[file] = {'file': str(file.relative_to(PROJECT)), 'replacement': replacement, 'bytes': file.stat().st_size}

for record in json.loads((ASSETS / 'interface-art-manifest.json').read_text())['assets']:
    if record.get('replaces'):
        superseded(record['replaces'], record['file'])
for civ in CIVS:
    for index in range(1, 7):
        for suffix in ['', '-full']:
            superseded(f'civilizations/{civ}/units/portraits/hero-{index}{suffix}.png', f'civilizations/{civ}/units/portraits/hero-{index}-realistic{suffix}.webp')
    catalog_file = ASSETS / f'civilizations/{civ}/units/units.json'
    old = {row['id']: row for row in json.loads(catalog_file.read_text())['units']}
    units = []
    for unit in config['army']['units']:
        if unit['line'] == 'siege' or unit.get('civilization', civ.upper()) != civ.upper():
            continue
        art = unit['art']
        replacement = f'civilizations/{civ}/units/portraits/{art}-realistic.webp'
        superseded(f'civilizations/{civ}/units/portraits/{art}.png', replacement)
        previous = old.get(art)
        if previous and not previous['file'].startswith('portraits/'):
            superseded(f"civilizations/{civ}/units/{previous['file']}", replacement)
        row = dict(previous) if previous else {
            'id': art, 'line': unit['line'], 'tier': unit['tier'], 'tierName': 'Special',
            'name': unit.get('wiki_name', unit['name']),
            'stats': {**{key: unit[key] for key in ['hp', 'attack', 'defense']}, 'range': None, 'speed': None},
            'statsSource': 'game-config',
        }
        row.update({'file': f'portraits/{art}-realistic.webp', 'size': {'width': 320, 'height': 320}, 'bounds': None})
        units.append(row)
    assert len(units) == 18
    catalogs[catalog_file] = {'civilization': civ, 'units': units}

# These portrait entry points were replaced by the three reproducible atlas normalizers.
obsolete_tools = ['render_heroes.py', 'render_people.py', 'render_portraits.py', 'render_icons.py', 'render_siege.py', 'art_kit/hero_body.py', 'art_kit/hero_gear.py']
for relative in obsolete_tools:
    file = ROOT / 'tools/blender' / relative
    if file.is_file():
        deletions[file] = {'file': str(file.relative_to(PROJECT)), 'replacement': 'tools/normalize-{hero,soldier,interface}-art.py', 'bytes': file.stat().st_size}

report = {'removedFiles': len(deletions), 'removedBytes': sum(row['bytes'] for row in deletions.values()), 'files': list(deletions.values())}
print(json.dumps({'mode': 'apply' if '--apply' in sys.argv else 'dry-run', 'files': report['removedFiles'], 'megabytes': round(report['removedBytes'] / 1048576, 2)}))
if '--apply' in sys.argv:
    for file, catalog in catalogs.items():
        file.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + '\n')
    for file in deletions:
        file.unlink()
    (PROJECT / 'docs/ART_CLEANUP_REPORT.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    assets = sorted(str(file.relative_to(ASSETS)) for file in ASSETS.rglob('*') if file.is_file() and file.name != 'manifest.json' and file.name != '.DS_Store')
    (ASSETS / 'manifest.json').write_text(json.dumps({'version': 2, 'assets': assets}, ensure_ascii=False, indent=2) + '\n')
