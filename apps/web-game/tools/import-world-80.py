"""Import the approved 80-region drawing into the game's editable ownership/land layers.
Run with Pillow, numpy and scipy. Keeps stable IDs for existing holdings and NPCs.
The drawing is the geometry reference; labels and ownership are rendered by the game.
"""
import json, hashlib
from pathlib import Path
import numpy as np
from scipy import ndimage as nd
from PIL import Image, ImageDraw, ImageFont
ROOT=Path(__file__).resolve().parents[3]
WEB=ROOT/'apps/web-game'; API=ROOT/'apps/game-api'
SOURCE=WEB/'tools/world-source/v3'; OLD=WEB/'tools/world-source/v2'; OUT=WEB/'public/assets/world'
CROP=(24,40,1470,926); SIZE=(2400,1470); GRID=(3200,1960)
COLORS={'ROME':(181,55,35),'EGYPT':(57,126,167),'PERSIA':(209,151,41),'ZHONGGUO':(98,105,103),'CONTESTED':(82,120,42)}
GROUPS={'R':'La Mã','E':'Ai Cập','P':'Ba Tư','C':'Trung Hoa','A':'Bắc Á và hành lang Trung Á','B':'Trung Đông','D':'Tây Bắc Phi'}
rows=json.loads((SOURCE/'catalog.json').read_text())
def save(p,data):p.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n')
im=np.array(Image.open(ROOT/'docs/map-design/world-80-regions.png').convert('RGB'))
white=(im.min(2)>155)&(im[:,:,1]>185)&((im.max(2).astype(int)-im.min(2))<90)
components,n=nd.label(~nd.binary_dilation(white,iterations=3));sizes=np.bincount(components.ravel());ids=np.zeros(im.shape[:2],np.uint8);used=set()
for i,r in enumerate(rows,1):
 x,y=r['seed'];near=components[y-16:y+17,x-20:x+21];freq=np.bincount(near.ravel(),minlength=len(sizes));freq[0]=0;freq[sizes>150000]=0;k=int(freq.argmax())
 assert k not in used and sizes[k]>1000,(r['id'],k,sizes[k]);used.add(k)
 ids[nd.binary_fill_holes(components==k)]=i
# White labels are holes; white boundaries are assigned to their nearest region.
land=nd.binary_fill_holes(nd.binary_closing(ids>0,iterations=6));dist,inds=nd.distance_transform_edt(ids==0,return_indices=True)
ids=np.where(land|(dist<=5),ids[tuple(inds)],0).astype('uint8')
ids=np.array(Image.fromarray(ids).crop(CROP));H,W=ids.shape
Image.fromarray(np.repeat(ids[:,:,None],3,2)).save(OUT/'regions.png')
tiles=np.array(Image.fromarray(ids).resize(GRID,Image.Resampling.NEAREST));interior=nd.distance_transform_edt(tiles>0)
regions=[];provinces=[];cities=[];plots={};anchors={};lookup={}
for i,r in enumerate(rows,1):
 m=ids==i;labels,count=nd.label(m);area=np.bincount(labels.ravel());area[0]=0
 assert count>0 and area.max()>1000
 # Label anchors must be in the actual polygon, away from its edge.
 d=nd.distance_transform_edt(m);sx,sy=r['seed'];sx-=CROP[0];sy-=CROP[1]
 yy,xx=np.indices(m.shape);valid=m&(d>8);score=np.where(valid,(xx-sx)**2+(yy-sy)**2,np.inf);ay,ax=np.unravel_index(score.argmin(),score.shape)
 x,y=int((ax+.5)/W*GRID[0]),int((ay+.5)/H*GRID[1]);anchors[r['id']]=(x,y)
 base={'code':i,'name':r['name'],'province':r['province'],'owner':r['owner'],'mapId':r['id'],'group':r['group']};regions.append(base)
 provinces.append({'id':r['province'],'name':r['name'],'owner':r['owner'],'group':GROUPS[r['group']],'mapId':r['id'],'x':(x+.5)/GRID[0],'y':(y+.5)/GRID[1]})
 # Dense deterministic lattice supplies starts, outposts, camp placements and adjacency.
 safe=np.array(Image.fromarray((d>2).astype('uint8')).resize(GRID,Image.Resampling.NEAREST));ys,xs=np.where((tiles[::4,::4]==i)&(safe[::4,::4]>0));points=[[int(px*4),int(py*4)] for py,px in zip(ys,xs)]
 if [x,y] not in points:points.append([x,y])
 plots[r['province']]={'owner':r['owner'],'plots':points,'center':[x,y],'mapId':r['id']}
 if r['owner']!='CONTESTED':cities.append({'name':r['name'],'owner':r['owner'],'capital':r['capital'],'x':(x+.5)/GRID[0],'y':(y+.5)/GRID[1],'code':r['cityCode'],'mapId':r['id']})
 lookup[r['id']]=r
world={'width':SIZE[0],'height':SIZE[1],'grid':{'width':GRID[0],'height':GRID[1]},'regions':regions,'provinces':provinces,'cities':cities,'labels':[],'revision':3,'population':{'targetPlayers':1000,'minCitySpacing':12},'territoryCounts':{k:sum(r['group']==k for r in rows) for k in GROUPS}}
adjacency={r['province']:set() for r in rows}
for axis in [0,1]:
 a=ids[:-1,:] if axis==0 else ids[:,:-1];b=ids[1:,:] if axis==0 else ids[:,1:]
 for u,v in np.unique(np.stack([a.ravel(),b.ravel()],axis=1),axis=0):
  if u and v and u!=v:
   left=rows[int(u)-1]['province'];right=rows[int(v)-1]['province'];adjacency[left].add(right);adjacency[right].add(left)
save(OUT/'world.json',world);save(API/'src/modules/army/world-plots.json',{'grid':world['grid'],'adjacency':{k:sorted(v) for k,v in adjacency.items()},'provinces':plots});save(API/'src/modules/army/world-land.json',{'width':GRID[0],'height':GRID[1],'rows':[''.join(np.where(row>0,'1','0')) for row in tiles]})
# Native map renderer: parchment ocean, warm neutral land. Never bake labels/ownership into terrain.
rng=np.random.default_rng(80);noise=nd.gaussian_filter(rng.normal(0,1,(H,W)),5);noise=noise/max(noise.std(),.01)
base=np.where((ids>0)[:,:,None],np.array([175,152,105]),np.array([213,192,149])).astype(float)
terrain=np.clip(base+noise[:,:,None]*3,0,255).astype('uint8')
Image.fromarray(terrain).resize(SIZE,Image.Resampling.LANCZOS).save(OUT/'terrain-realistic.webp',quality=93)
# Separate base-ownership overview for the minimap and review document.
palette=np.array([(213,192,149)]+[COLORS[r['owner']] for r in rows],dtype=np.uint8);overview=palette[ids].copy()
border=(ids!=np.roll(ids,1,0))|(ids!=np.roll(ids,1,1));overview[border&(ids>0)]=(249,242,214)
Image.fromarray(overview).resize(SIZE,Image.Resampling.LANCZOS).save(OUT/'territories-overview.webp',quality=95)
# Old coordinate references map to the corresponding new named area, with exact per-location output.
alias={r['legacyProvince']:r['id'] for r in rows if r['legacyProvince']}
alias.update({'britannia':'R2','polonia':'R4','sarmatia':'R6','luong_ha':'P3','thanh_hai':'C3','van_nam':'C5','giao_chi':'C7','cao_ly':'C2','phu_tang':'C2','nam_duong':'A19'})
oldworld=json.loads((OLD/'world.json').read_text());oldids=np.array(Image.open(OLD/'regions.png'))[:,:,0];oldregions={r['code']:r for r in oldworld['regions']};oldanchors={p['id']:p for p in oldworld['provinces']}
# Coordinates are reused deterministically on reruns; collisions with forts are excluded.
occupied={tuple(p['center']) for p in plots.values()}
def region_at(x,y):
 ix=max(0,min(oldids.shape[1]-1,int(x/oldworld['grid']['width']*oldids.shape[1])));iy=max(0,min(oldids.shape[0]-1,int(y/oldworld['grid']['height']*oldids.shape[0])))
 code=int(oldids[iy,ix]);return oldregions.get(code,{}).get('province')
def move(x,y,province=None,key='',reserve=True):
 old=province if province in alias else region_at(x,y)
 if old not in alias:old=min(oldanchors,key=lambda p:(oldanchors[p]['x']-x/3200)**2+(oldanchors[p]['y']-y/1648)**2)
 rid=alias[old];new=lookup[rid];points=plots[new['province']]['plots'];ordered=sorted(points,key=lambda p:hashlib.sha256(f'{key}:{p}'.encode()).digest())
 p=next(p for p in ordered if tuple(p) not in occupied)
 if reserve:occupied.add(tuple(p))
 return p,new['province']
oldloc=json.loads((OLD/'locations.json').read_text());oldnpcs={n['code']:n for n in oldloc['npcs']};oldtrade={p['code']:p for p in oldloc['trade']};placements={}
for n in oldloc['npcs']:
 if 'x' in n and 'y' in n:placements[n['code']]=move(n['x'],n['y'],n.get('region'),n['code'])
tradepositions={p['code']:move(p['x'],p['y'],key=p['code'])[0] for p in oldloc['trade']}
for variant in ['seed','fasttest']:
 path=ROOT/f'docs/GAME_CONFIG.{variant}.json';config=json.loads(path.read_text())
 config['world']['grid']=world['grid'];config['world']['population'].update(revision=3)
 oldzones={z['code']:z for z in config['world']['zones']['definitions']}
 config['world']['zones']['definitions']=[{'code':r['province'],'name':r['name'],'mapId':r['id'],'difficulty':oldzones.get(r['province'],{}).get('difficulty',1+(int(r['id'][1:])-1)%3)} for r in rows if r['owner']=='CONTESTED']
 for n in config['npc_enemies']['definitions']:
  if n['code'] in placements:
   p,province=placements[n['code']];n.update(x=p[0],y=p[1],region=province)
 # New neutral subdivisions also need camps; retain all legacy NPC codes and balance.
 config['npc_enemies']['definitions']=[n for n in config['npc_enemies']['definitions'] if not n['code'].startswith('WORLD80_')]
 seeded={n.get('region') for n in config['npc_enemies']['definitions']}
 templates=[n for n in config['npc_enemies']['definitions'] if not n.get('template_code') and n.get('kind')!='LAIR']
 for r in rows:
  if r['province'] in seeded:continue
  for index in range(8):
   template=templates[index%len(templates)]
   code=f'WORLD80_{r["id"]}_{index+1:02d}'
   # Stable choices shared by seed/fasttest; reserve in both variants identically.
   candidates=plots[r['province']]['plots'];point=candidates[(index*137+53)%len(candidates)]
   while tuple(point) in occupied:point=candidates[(candidates.index(point)+1)%len(candidates)]
   # Per-variant loop must not move the generated point on the second config.
   cache=placements.get(code)
   if cache:point=cache[0]
   else:placements[code]=(point,r['province']);occupied.add(tuple(point))
   config['npc_enemies']['definitions'].append({**template,'code':code,'template_code':template['code'],'region':r['province'],'x':point[0],'y':point[1]})
 # Retain merchant destinations and IDs. Rename relocated legacy famous-city codes explicitly.
 places={p['code']:p for p in config['trade']['places']}
 for code,p in places.items():
  if code in tradepositions:p['x'],p['y']=tradepositions[code]
 template=next(p for p in places.values() if p['kind']=='CITY')
 for r in rows:
  if not r['cityCode']:continue
  p=places.setdefault(r['cityCode'],{**template,'code':r['cityCode']});x,y=anchors[r['id']];p.update(name=r['name'],x=x,y=y,kind='CITY',civilization=r['owner'],mapId=r['id'])
 config['trade']['places']=list(places.values())
 config['sieges']['cities']=[{'code':r['cityCode'],'civilization':r['owner'],'size':'CAPITAL' if r['capital'] else 'FAMOUS','mapId':r['id']} for r in rows if r['cityCode']]
 path.write_text(json.dumps(config,ensure_ascii=False,indent=2)+'\n')
# Migration metadata remains reviewable and does not mutate a database when generating assets.
save(SOURCE/'migration.json',{'revision':3,'oldGrid':oldworld['grid'],'newGrid':world['grid'],'provinceAliases':{old:lookup[rid]['province'] for old,rid in alias.items()},'anchors':{r['province']:anchors[r['id']] for r in rows},'npcPositions':{k:v[0] for k,v in placements.items()}})
review=[{**r,'x':anchors[r['id']][0],'y':anchors[r['id']][1],'groupName':GROUPS[r['group']]} for r in rows]
save(OUT/'city-review.json',review);save(ROOT/'docs/map-design/city-review.json',review)
manifest=json.loads((WEB/'public/assets/manifest.json').read_text());manifest['assets']=sorted(set(manifest['assets'])|{'world/territories-overview.webp','world/city-review.json'});(WEB/'public/assets/manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
save(WEB/'public/assets/world-art-manifest.json',{'family':'Approved 80-region atlas','revision':3,'source':'docs/map-design/world-80-regions.png','counts':world['territoryCounts'],'generator':'tools/import-world-80.py','assets':[{'file':'world/'+name,'sha256':hashlib.sha256((OUT/name).read_bytes()).hexdigest()} for name in ['regions.png','world.json','terrain-realistic.webp','territories-overview.webp']]})
print('Imported',len(regions),'regions;',len(cities),'national cities; 52 contested forts;',sum(len(p['plots']) for p in plots.values()),'placement points')
