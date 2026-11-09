"""Run with Blender's Python: verify RGBA, bounds, anchors and source revisions before publishing."""
import argparse
import hashlib
import json
from pathlib import Path
import sys
import bpy
import numpy as np

args = argparse.ArgumentParser()
args.add_argument('--root', required=True)
args.add_argument('--report', required=True)
args.add_argument('--partial', action='store_true', help='Audit completed candidates while a staged batch is rendering')
options = args.parse_args(sys.argv[sys.argv.index('--') + 1:])
root = Path(options.root).resolve()
records, errors = [], []
for civ in ('rome', 'egypt', 'persia', 'zhongguo'):
    base = root / 'civilizations' / civ / 'rendered'
    kit = json.loads((base / 'kit.json').read_text())
    revision = kit.get('sourceRevision')
    if kit.get('renderStyle') != 'illustrated-materials-v2' or not revision:
        errors.append(f'{civ}: missing render style/revision')
    for era in ('dark', 'feudal', 'castle', 'empire'):
        if not options.partial and len(kit['eras'][era]['buildings']) != 25:
            errors.append(f'{civ}/{era}: expected 25 building pieces')
        for code, meta in kit['eras'][era]['buildings'].items():
            if options.partial and meta.get('sourceRevision') != revision: continue
            path = base / meta['file']
            key = str(path.relative_to(root))
            try:
                assert meta.get('sourceRevision') == revision, 'unfinished or mixed source revisions'
                image = bpy.data.images.load(str(path), check_existing=False)
                w, h = image.size
                assert image.channels == 4, 'RGBA required'
                assert [w, h] == [meta['size']['width'], meta['size']['height']], 'size mismatch'
                pixels = np.empty(w*h*4, dtype=np.float32)
                image.pixels.foreach_get(pixels)
                alpha = pixels.reshape(h, w, 4)[::-1, :, 3]
                solid = alpha > .8
                ys, xs = np.where(solid)
                assert len(xs), 'empty silhouette'
                assert float(alpha.min()) < .01 and float(alpha.max()) > .99, 'usable transparency required'
                assert not solid[0].any() and not solid[-1].any() and not solid[:, 0].any() and not solid[:, -1].any(), 'clipped solid pixels'
                bounds = {'left': int(xs.min()), 'top': int(ys.min()), 'right': int(xs.max())+1, 'bottom': int(ys.max())+1}
                assert bounds == meta['bounds'], 'bounds do not match rendered alpha'
                tiles = meta['footprint']['width']
                assert tiles == meta['footprint']['height'] and tiles in (1, 2), 'unsupported footprint'
                assert meta['anchor'] == {'x': w/2, 'y': h-40-tiles*64}, 'anchor changed'
                assert meta['scale'] == .5, '2x source scale changed'
                records.append({'file': key, 'civilization': civ, 'era': era, 'code': code, 'size': [w, h], 'bounds': bounds, 'anchor': meta['anchor'], 'footprint': meta['footprint'], 'scale': .5, 'sourceRevision': revision, 'sha256': hashlib.sha256(path.read_bytes()).hexdigest(), 'alpha': {'min': round(float(alpha.min()), 4), 'max': round(float(alpha.max()), 4), 'solidFraction': round(float(solid.mean()), 5)}})
                bpy.data.images.remove(image)
            except Exception as error:
                errors.append(f'{key}: {error}')
report = {'version': 1, 'style': 'illustrated-materials-v2', 'source': 'Original project Blender models, procedural materials and building lighting profile; no extracted game art.', 'engine': bpy.app.version_string, 'assets': records, 'errors': errors}
Path(options.report).write_text(json.dumps(report, indent=2)+'\n')
print(json.dumps({'checked': len(records), 'errors': errors, 'report': options.report}))
if errors or (not options.partial and len(records) != 400):
    raise SystemExit(1)
