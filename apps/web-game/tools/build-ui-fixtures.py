"""Build non-account review data from the checked-in game configuration."""
from pathlib import Path
import json

ROOT = Path(__file__).resolve().parents[1]
c = json.loads((ROOT.parents[1] / 'docs/GAME_CONFIG.seed.json').read_text())
buildings = [{
    'code': b['code'], 'footprint': c['buildings']['footprints'].get(b['code'], {'width': 1, 'height': 1}),
    'unlockAge': b.get('unlock_age', 'DARK'), 'cost': b['base_cost'], 'duration': b['base_duration_seconds'],
    'requirements': [], 'count': 0, 'limit': 1, 'canBuild': b.get('buildable', True), 'instant': b['code'] in ['WALL', 'GATE', 'WATCH_TOWER'], 'category': b['category'],
} for b in c['buildings']['definitions']]
technologies = [{
    'code': x['code'], 'name': x['name'], 'building': x['building'], 'description': x.get('description', ''),
    'level': 3, 'maxLevel': 20, 'bonusPerLevel': x.get('effect', {}).get('per_level', 0), 'art': x.get('art'),
    'cost': x.get('base_cost', {}), 'duration': x.get('base_duration_seconds', 60), 'requirements': [], 'canResearch': True,
} for x in c['research']['technologies']]
quests = [{
    'questCode': q['code'], 'name': q['name'], 'description': q['description'], 'type': q['type'],
    'status': ['COMPLETED', 'ACTIVE', 'CLAIMED'][i % 3],
    'progress': [{'type': o['type'], 'current': 1 if i % 3 != 1 else 0, 'target': o.get('target', o.get('quantity', 1)), 'completed': i % 3 != 1} for o in q['objectives']],
    'rewards': q['rewards'], 'completedAt': None, 'claimedAt': None,
} for i, q in enumerate(c['quests']['definitions'][:8])]
npcs = [{
    'id': n['code'], 'code': n['code'], 'name': n['name'], 'level': n['level'], 'age': n.get('age', 'EMPIRE'),
    'kind': n.get('kind', 'CAMP'), 'glory': n.get('glory', 50), 'drops': [], 'region': n.get('region'),
    'x': n.get('x'), 'y': n.get('y'), 'distance': 4, 'secondsOneWay': 180, 'recommended': n.get('recommended'),
    'composition': n['composition'], 'rewards': n['rewards'], 'cooldownRemainingSeconds': 0, 'createdAt': '2026-01-01T00:00:00Z',
} for n in c['npc_enemies']['definitions'] if not n.get('template_code') or n.get('region') in ['mauretania','gallia','britannia','dalmatia']]
items = [{**x, 'quantity': 3, 'seconds': x.get('seconds', 900)} for x in c['items']['definitions'] if x['kind'] in ['CHEST', 'SPEEDUP']]
ages = [{'code': a['code'], 'name': a['name'], 'glory': a['glory'], 'unlocks': a.get('unlocks', [])} for a in c['progression']['ages']]
plots = json.loads((ROOT.parent / 'game-api/src/modules/army/world-plots.json').read_text())['provinces']
zones = []
for zone in c['world']['zones']['definitions']:
    points = plots[zone['code']]['plots']
    mx, my = sum(p[0] for p in points) / len(points), sum(p[1] for p in points) / len(points)
    x, y = plots[zone['code']].get('center') or min(points, key=lambda p: (p[0]-mx)**2 + (p[1]-my)**2)
    zones.append({**zone, 'x': x, 'y': y})
sieges = []
for city in c['sieges']['cities']:
    place = next(p for p in c['trade']['places'] if p['code'] == city['code'])
    size = c['sieges']['sizes'][city['size']]
    sieges.append({**city, 'name': place['name'], 'x': place['x'], 'y': place['y'],
                   'label': size['label'], 'garrison': size['garrison'], 'centerHp': size['center_hp'],
                   'treasuryPerHour': size['treasury_gold_per_hour']})
homes = {}
for civ in ['ROME','EGYPT','PERSIA','ZHONGGUO']:
    points = [p for v in plots.values() if v['owner']==civ for p in v['plots']]
    x,y = points[len(points)//2]; homes[civ] = {'x':x,'y':y}
data = {'worldHomes': homes, 'worldNpcTotal':len(c['npc_enemies']['definitions']), 'buildings': buildings, 'technologies': technologies, 'quests': quests, 'npcs': npcs, 'items': items, 'ages': ages,
        'zones': zones, 'sieges': sieges, 'tradePlaces': c['trade']['places']}
(ROOT / 'src/review/interface-fixtures.json').write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n')
print('Built local review fixtures; no accounts or game data modified.')
