#!/usr/bin/env python3
"""Inspect PNG alpha and crop each generated sprite to its nontransparent silhouette using cwebp.
No background removal or painting: transparency is authored by the image generator.
"""
import struct,zlib,subprocess,json,pathlib,sys
from collections import deque
source=pathlib.Path(sys.argv[1]);target=pathlib.Path(__file__).resolve().parents[1]/'public/assets/world/detail'
b=source.read_bytes();offset=8;encoded=b''
while offset<len(b):
 n=struct.unpack('>I',b[offset:offset+4])[0];kind=b[offset+4:offset+8];chunk=b[offset+8:offset+8+n];offset+=12+n
 if kind==b'IHDR': width,height,depth,color,_,_,interlace=struct.unpack('>IIBBBBB',chunk)
 if kind==b'IDAT': encoded+=chunk
assert depth==8 and color==6 and not interlace,(depth,color,interlace)
raw=zlib.decompress(encoded);stride=width*4;previous=bytearray(stride);rows=[];cursor=0
for y in range(height):
 f=raw[cursor];cursor+=1;row=bytearray(raw[cursor:cursor+stride]);cursor+=stride
 for x in range(stride):
  a=row[x-4] if x>=4 else 0;b=previous[x];c=previous[x-4] if x>=4 else 0
  if f==1: row[x]=(row[x]+a)&255
  elif f==2: row[x]=(row[x]+b)&255
  elif f==3: row[x]=(row[x]+((a+b)//2))&255
  elif f==4:
   p=a+b-c;pa,pb,pc=abs(p-a),abs(p-b),abs(p-c);predict=a if pa<=pb and pa<=pc else b if pb<=pc else c;row[x]=(row[x]+predict)&255
 rows.append(row);previous=row
names=['boar','wolf','barbarian','commander','merchant','missionary'];result={}
for index,name in enumerate(names):
 x0=(index%3)*width//3;x1=(index%3+1)*width//3;y0=(index//3)*height//2;y1=(index//3+1)*height//2
 # Find the principal alpha component, ignoring a neighbour's spear crossing a cell edge.
 opaque={(x,y) for y in range(y0,y1) for x in range(x0,x1) if rows[y][x*4+3]>96};pixels=[]
 while opaque:
  seed=opaque.pop();component=[seed];queue=deque([seed])
  while queue:
   x,y=queue.popleft()
   for point in [(x-1,y),(x+1,y),(x,y-1),(x,y+1)]:
    if point in opaque: opaque.remove(point);component.append(point);queue.append(point)
  if len(component)>len(pixels):pixels=component
 assert pixels,name
 left=max(x0,min(x for x,y in pixels)-4);top=max(y0,min(y for x,y in pixels)-4);right=min(x1,max(x for x,y in pixels)+5);bottom=min(y1,max(y for x,y in pixels)+5)
 # Crops maintain all authored alpha within the silhouette bounds.
 subprocess.run(['cwebp','-quiet','-q','92','-alpha_q','100','-crop',str(left),str(top),str(right-left),str(bottom-top),str(source),'-o',str(target/f'{name}.webp')],check=True)
 result[name]={'file':f'{name}.webp','sourceBounds':[left,top,right,bottom]}
(target/'actors.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'sheet':[width,height],'cornersAlpha':[rows[y][x*4+3] for x,y in [(0,0),(width-1,0),(0,height-1),(width-1,height-1)]],'actors':result}))
