#!/usr/bin/env python3
"""Reproducible World v2: expand geography 8x, retain stable targets, distribute additional camps/lairs."""
import collections, copy, hashlib, json, math
from pathlib import Path
ROOT=Path(__file__).resolve().parents[3]
SOURCE=Path(__file__).resolve().parent/'world-source'
SCALE=8

def read(p): return json.loads(p.read_text())
def save(p,j): p.write_text(json.dumps(j,ensure_ascii=False,separators=(',',':'))+'\n')
def baseline(name,p):
 target=SOURCE/name
 if not target.exists(): save(target,read(p))
 return read(target)
def digest(x): return hashlib.sha256(str(x).encode()).hexdigest()
landpath=ROOT/'apps/game-api/src/modules/army/world-land.json'
plotpath=ROOT/'apps/game-api/src/modules/army/world-plots.json'
metapath=ROOT/'apps/web-game/public/assets/world/world.json'
land=baseline('land-v1.json',landpath);plots=baseline('plots-v1.json',plotpath);meta=baseline('atlas-v1.json',metapath)
assert land['width']==400,'Baseline must be original World v1'
expanded={'width':land['width']*SCALE,'height':land['height']*SCALE,'rows':[]}
for row in land['rows']:
 expanded['rows'].extend([''.join(c*SCALE for c in row)]*SCALE)
save(landpath,expanded)
large=copy.deepcopy(plots)
for code,p in large['provinces'].items():
 p['plots']=[[x*SCALE+dx,y*SCALE+dy] for x,y in plots['provinces'][code]['plots'] for dx,dy in [(0,0)]+[(a,b) for a in range(1,SCALE,2) for b in range(1,SCALE,2)]]
save(plotpath,large)
meta['grid']={'width':expanded['width'],'height':expanded['height']};meta['revision']=2;meta['population']={'targetPlayers':1000,'minCitySpacing':12}
save(metapath,meta)
summary=[]
for variant in ['seed','fasttest']:
 path=ROOT/f'docs/GAME_CONFIG.{variant}.json';config=read(path)
 target=SOURCE/f'positions-v1-{variant}.json'
 if not target.exists():
  assert config['world']['grid']['width']==400
  save(target,{'npcs':config['npc_enemies']['definitions'],'trade':config['trade']['places'],'sieges':config['sieges']['cities'], 'march':config['world']['march'], 'trade_rules':{k:v for k,v in config['trade'].items() if k not in ['places','goods','names','surnames','given_names','rarities']}})
 base=read(target)
 config['world']['march']['food_per_unit_tile']=base.get('march',{}).get('food_per_unit_tile',config['world']['march']['food_per_unit_tile'])/SCALE
 for k in ['base_hop_tiles','hop_tiles_per_10_levels']:
  config['trade'][k]=base.get('trade_rules',{}).get(k,config['trade'][k])*SCALE
 for k in ['seconds_per_tile','profit_per_tile']:
  config['trade'][k]=base.get('trade_rules',{}).get(k,config['trade'][k])/SCALE
 config['world']['grid']=meta['grid'];config['world']['population']={'target_players':1000,'min_city_spacing':12,'revision':2,'logical_scale':SCALE}
 for key,name in [('trade','trade'),('sieges','sieges')]:
  config[key]['places' if key=='trade' else 'cities']=copy.deepcopy(base[name])
  for p in config[key]['places' if key=='trade' else 'cities']:
   if isinstance(p.get('x'),int): p['x']*=SCALE;p['y']*=SCALE
 current={n['code']:n for n in config['npc_enemies']['definitions'] if not n.get('template_code')}
 definitions=[{**copy.deepcopy(current.get(n['code'],n)),'x':n['x'],'y':n['y']} for n in base['npcs']]
 for n in definitions:n['x']*=SCALE;n['y']*=SCALE
 reserved={(n['x'],n['y']) for n in definitions}
 reserved.update((p['x'],p['y']) for p in config['trade']['places'])
 reserved.update((p['x'],p['y']) for p in config['sieges']['cities'] if 'x'in p)
 camps=[n for n in definitions if n.get('kind')!='LAIR'];lairs=[n for n in definitions if n.get('kind')=='LAIR']
 for pi,(code,p) in enumerate(sorted(large['provinces'].items())):
  candidates=sorted(p['plots'],key=lambda xy:digest((code,xy)))
  chosen=[]
  for x,y in candidates:
   if (x%SCALE==0 and y%SCALE==0) or (x,y) in reserved or any(math.hypot(x-a,y-b)<6 for a,b in chosen):continue
   chosen.append((x,y));reserved.add((x,y))
   pool=([n for n in lairs if (n['level']>50)==(p['owner']=='CONTESTED')]) if len(chosen)%3==0 else camps
   template=pool[(pi*7+len(chosen)*11)%len(pool)]
   n=copy.deepcopy(template);n.update(code=f'WORLD_{code.upper()}_{len(chosen):02d}_{template["code"]}',x=x,y=y,region=code,template_code=template['code'])
   definitions.append(n)
   if len(chosen)==36:break
 config['npc_enemies']['definitions']=definitions
 path.write_text(json.dumps(config,ensure_ascii=False,indent=2)+'\n')
 summary.append({'variant':variant,'npcs':len(definitions),'camps':sum(n.get('kind')!='LAIR' for n in definitions),'lairs':sum(n.get('kind')=='LAIR' for n in definitions)})
# Deterministic packing check: capacity is measured with the same spacing rule as city placement.
capacity={}
for owner in ['ROME','EGYPT','PERSIA','ZHONGGUO']:
 cells={};accepted=[];points=[xy for p in large['provinces'].values() if p['owner']==owner for xy in p['plots']]
 for x,y in sorted(points,key=digest):
  if (x,y) in reserved:continue
  cx,cy=x//12,y//12
  if any(math.hypot(x-a,y-b)<12 for dx in [-1,0,1] for dy in [-1,0,1] for a,b in cells.get((cx+dx,cy+dy),[])):continue
  accepted.append((x,y));cells.setdefault((cx,cy),[]).append((x,y))
 capacity[owner]=len(accepted)
assert min(capacity.values())>=250,capacity
global_cells={};placement=[]
for owner in ['ROME','EGYPT','PERSIA','ZHONGGUO']:
 points=sorted([xy for p in large['provinces'].values() if p['owner']==owner for xy in p['plots']],key=digest)
 count=0
 for x,y in points:
  if (x,y) in reserved:continue
  cx,cy=x//12,y//12
  if any(math.hypot(x-a,y-b)<12 for dx in [-1,0,1] for dy in [-1,0,1] for a,b in global_cells.get((cx+dx,cy+dy),[])):continue
  global_cells.setdefault((cx,cy),[]).append((x,y));placement.append((x,y));count+=1
  if count==250:break
 assert count==250,(owner,count)
assert len(placement)==1000
report={'grid':meta['grid'],'targetPlayers':1000,'verifiedGlobalPlacements':len(placement),'minCitySpacing':12,'capacityByCivilization':capacity,'npc':summary}
(ROOT/'docs/WORLD_V2_REPORT.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps(report))
