"""Check the gameplay contract of the approved map, not just its appearance."""
from pathlib import Path
import json,math
import numpy as np
from scipy import ndimage as nd
from PIL import Image
R=Path(__file__).resolve().parents[3];W=R/'apps/web-game/public/assets/world';A=R/'apps/game-api/src/modules/army'
world=json.loads((W/'world.json').read_text());plots=json.loads((A/'world-plots.json').read_text());land=json.loads((A/'world-land.json').read_text());mask=np.asarray(Image.open(W/'regions.png'))[:,:,0]
assert world['territoryCounts']==dict(R=7,E=7,P=7,C=7,A=19,B=17,D=16)
assert len(world['regions'])==len(world['provinces'])==80
assert set(np.unique(mask))==set(range(81))
regions={r['province']:r for r in world['regions']};codes={r['code']:r for r in world['regions']}
grid=world['grid']
def at(x,y):return codes.get(int(mask[min(mask.shape[0]-1,int(y/grid['height']*mask.shape[0])),min(mask.shape[1]-1,int(x/grid['width']*mask.shape[1]))]))
for r in world['regions']:
 assert nd.label(mask==r['code'])[1]==1,r
 p=plots['provinces'][r['province']];x,y=p['center'];assert at(x,y)['province']==r['province']
 assert land['rows'][y][x]=='1';assert p['plots']
 for other in plots['adjacency'][r['province']]:assert r['province'] in plots['adjacency'][other]
reached={r['province'] for r in world['regions'] if r['owner']!='CONTESTED'}
while True:
 new=reached|{other for p in reached for other in plots['adjacency'][p]}
 if new==reached:break
 reached=new
assert len(reached)==80,'Unreachable contested territory'
configs=[json.loads((R/f'docs/GAME_CONFIG.{v}.json').read_text()) for v in ['seed','fasttest']]
for c in configs:
 assert c['world']['grid']==grid
 assert len(c['sieges']['cities'])==28 and len(c['world']['zones']['definitions'])==52
 occupied=set();seeded=set()
 for n in c['npc_enemies']['definitions']:
  x,y=n['x'],n['y'];assert land['rows'][y][x]=='1',n['code'];assert at(x,y)['province']==n['region'],n['code'];seeded.add(n['region']);assert (x,y) not in occupied,n['code'];occupied.add((x,y))
 assert seeded==set(regions),'A region has no camps'
 for p in c['trade']['places']:
  x,y=p['x'],p['y'];assert land['rows'][y][x]=='1',p['code'];assert (x,y) not in occupied,p['code'];occupied.add((x,y))
 places={p['code']:p for p in c['trade']['places']}
 for s in c['sieges']['cities']:
  p=places[s['code']];r=at(p['x'],p['y']);assert r['owner']==s['civilization'] and r['mapId']==s['mapId']
 # 250 players in each nation, with globally valid minimum spacing.
 cells={}
 for owner in ['ROME','EGYPT','PERSIA','ZHONGGUO']:
  count=0
  for p in plots['provinces'].values():
   if p['owner']!=owner:continue
   for x,y in p['plots']:
    if (x,y) in occupied:continue
    cx,cy=x//12,y//12
    if any(math.hypot(x-a,y-b)<12 for dx in [-1,0,1] for dy in [-1,0,1] for a,b in cells.get((cx+dx,cy+dy),[])):continue
    cells.setdefault((cx,cy),[]).append((x,y));count+=1
    if count==250:break
   if count==250:break
  assert count==250,(owner,count)
assert [(n['code'],n['x'],n['y']) for n in configs[0]['npc_enemies']['definitions']]==[(n['code'],n['x'],n['y']) for n in configs[1]['npc_enemies']['definitions']]
print('PASS: 80 connected regions, 52 reachable contested forts, 28 correctly placed cities, all NPC/trade locations valid, seed/fasttest parity, capacity for 1,000 players.')
