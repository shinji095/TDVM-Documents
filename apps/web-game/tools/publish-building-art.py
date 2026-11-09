#!/usr/bin/env python3
"""Publish a complete, audited building family; refuse missing/mixed renders before touching runtime files."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil

parser = argparse.ArgumentParser()
parser.add_argument('--root', required=True)
parser.add_argument('--report', required=True)
args = parser.parse_args()
source = Path(args.root).resolve()
assets = Path(__file__).resolve().parents[1] / 'public/assets'
report = json.loads(Path(args.report).read_text())
assert not report['errors'] and len(report['assets']) == 400, 'Complete 400-sprite audit required'
for entry in report['assets']:
    path = source / entry['file']
    assert hashlib.sha256(path.read_bytes()).hexdigest() == entry['sha256'], f'Changed after audit: {path}'
kits, publication = {}, []
for civ in ('rome', 'egypt', 'persia', 'zhongguo'):
    local = Path('civilizations') / civ / 'rendered/kit.json'
    fresh = json.loads((source / local).read_text())
    old = json.loads((assets / local).read_text())
    for era in old['eras']:
        for code, previous in old['eras'][era]['buildings'].items():
            current = fresh['eras'][era]['buildings'][code]
            for field in ('footprint', 'size', 'anchor', 'scale'):
                assert current[field] == previous[field], f'Gameplay geometry changed: {civ}/{era}/{code}/{field}'
        # Keep the authored availability matrix (CASTLE only ships in Empire).
        fresh['eras'][era]['buildings'] = {code: fresh['eras'][era]['buildings'][code] for code in old['eras'][era]['buildings']}
        fresh['eras'][era]['environment'] = old['eras'][era]['environment']
    fresh['decorations'] = old['decorations']
    kits[local] = fresh
    publication.extend(item for item in report['assets'] if item['civilization'] == civ and item['code'] in old['eras'][item['era']]['buildings'])
# All preflight validation completes before any runtime image is replaced.
for entry in publication:
    shutil.copy2(source / entry['file'], assets / entry['file'])
for local, kit in kits.items():
    (assets / local).write_text(json.dumps(kit, indent=2)+'\n')
report['renderedCandidates'] = len(report['assets'])
report['assets'] = publication
(assets / 'building-art-manifest.json').write_text(json.dumps(report, indent=2)+'\n')
shipping = sorted(str(p.relative_to(assets)) for p in assets.rglob('*') if p.is_file() and p.name not in ('manifest.json', '.DS_Store'))
(assets / 'manifest.json').write_text(json.dumps({'version': 2, 'assets': shipping}, indent=2)+'\n')
print(json.dumps({'published': len(report['assets']), 'civilizations': 4, 'eras': 4, 'style': report['style']}))
