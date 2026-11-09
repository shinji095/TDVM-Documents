import type { BuildingEra } from '../../game/art/building-style';
import { isoProject, isoUnproject, isoViewport, ISO_TILE, type IsoView } from '../../game/map/isometric-world';
import type { WorldPoint } from '../../game/map/world-coordinates';
import type { KitSprite } from '../../game/art/civ-art-kit';
import { t } from '../../i18n';
import './world-detail-map.css';

export type DetailKind = 'city' | 'temple' | 'mine' | 'deposit' | 'camp' | 'lair' | 'outpost' | 'trade' | 'zone' | 'hero' | 'merchant' | 'missionary' | 'army';
export type Relation = 'own' | 'country' | 'other' | 'neutral';
export interface DetailEntity extends WorldPoint {
  id: string; name: string; kind: DetailKind; civilization?: string | null; level?: number;
  era?: BuildingEra; buildingCode?: string; actor?: string; relation?: Relation; selected?: boolean; muted?: boolean;
  move?: { from: WorldPoint; to: WorldPoint; startsAt: number; endsAt: number };
  onSelect: () => void;
}
export interface DetailField extends WorldPoint { radius: number; spirit: number; owner: string; relation: Relation }
export interface DetailData {
  route?: { from: WorldPoint; to: WorldPoint };
  size?: {width:number;height:number}; terrainUrl?: string; era?: BuildingEra; entities: DetailEntity[]; fields: DetailField[]; civilization: string;
  labels: boolean; influence: boolean; political: boolean; territory: 'all' | 'mine' | 'country';
  tile: (x: number, y: number) => { land: boolean; owner: string };
}
interface Kit { eras: Record<string, { buildings: Record<string, KitSprite> }>; decorations: Record<string, KitSprite> }
interface Decoration {x:number;y:number;civ:string;name:string;size:number}
interface Sprite { image: HTMLImageElement; meta: KitSprite }
const BASE = '/assets/world/detail/';
const CIVS = new Set(['ROME','EGYPT','PERSIA','ZHONGGUO']);
const loadedImages = new Map<string, Promise<HTMLImageElement | null>>();
const loadedKits = new Map<string, Promise<Kit | null>>();
const relationColor: Record<Relation,string> = { own:'#40c879', country:'#5799db', other:'#df813e', neutral:'#d8c394' };
const hash = (x: number,y: number,s=0) => { let n = Math.imul(x + 173, 374761393) ^ Math.imul(y + 317, 668265263) ^ s; n = Math.imul(n ^ (n >>> 13),1274126177); return (n ^ (n >>> 16)) >>> 0; };
const clamp = (n:number,a:number,b:number) => Math.max(a,Math.min(b,n));
function image(url:string) {
  let result=loadedImages.get(url);
  if (!result) { result=new Promise<HTMLImageElement|null>(resolve=> { const i=new Image(); i.onload=()=>resolve(i); i.onerror=()=>resolve(null); i.src=url; }); loadedImages.set(url,result); }
  return result;
}
function rounded(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,r=3) { ctx.beginPath(); ctx.roundRect(x,y,w,h,r); }

/** A local, isometric view of the SAME world grid. It never changes object coordinates or permissions. */
export class WorldDetailMap {
  readonly element=document.createElement('div');
  private ground=document.createElement('canvas');
  private objects=document.createElement('canvas');
  private hits=document.createElement('div');
  private buttons=new Map<string,HTMLButtonElement>();
  private sprites=new Map<string,Sprite>();
  private pending=new Set<string>();
  private actors=new Map<string,HTMLImageElement>();
  private nature=new Map<string,HTMLImageElement>();
  private grass:HTMLImageElement|null=null;
  private data:DetailData|null=null;
  private view:IsoView={center:{x:200,y:103},scale:1,width:800,height:600};
  private groundDirty=true;
  private frame=0;
  private lastFrame=0;
  private disposed=false;
  private terrainPlate: HTMLImageElement | null = null;
  private terrainUrl: string | undefined;
  private hovered:string|null=null;
  private decorations:Decoration[]=[];
  private motion=window.matchMedia('(prefers-reduced-motion: reduce)');

  constructor() {
    this.element.className='world-detail-map';
    this.element.setAttribute('role','group'); this.element.setAttribute('aria-label',t('Địa hình thế giới chi tiết'));
    this.ground.setAttribute('aria-hidden','true'); this.objects.setAttribute('aria-hidden','true');
    this.hits.className='world-detail-hits';
    this.element.append(this.ground,this.objects,this.hits);
    void image(`${BASE}grass.jpg`).then(i=> { if(this.disposed)return;this.grass=i;this.groundDirty=true;this.requestDraw(); });
    for(const name of ['grove-oak','grove-palms','grove-pine','rocks','scrub','elephant'])void image(`/assets/scenery/${name}.webp`).then(i=>{if(this.disposed)return;if(i){if(name==='elephant')this.actors.set(name,i);else this.nature.set(name,i);}this.requestDraw();});
    for(const actor of ['boar','wolf','barbarian','commander','merchant','missionary']) void image(`${BASE}${actor}.webp`).then(i=>{if(this.disposed)return;if(i)this.actors.set(actor,i);this.requestDraw();});
  }
  tick() { this.requestDraw(); }
  get center() { return {...this.view.center}; }
  get viewport() { return isoViewport(this.view); }
  get bounds() {
    const p=this.viewport; return { x:Math.floor(Math.min(...p.map(p=>p.x)))-2,y:Math.floor(Math.min(...p.map(p=>p.y)))-2,
      width:Math.ceil(Math.max(...p.map(p=>p.x))-Math.min(...p.map(p=>p.x)))+4,height:Math.ceil(Math.max(...p.map(p=>p.y))-Math.min(...p.map(p=>p.y)))+4,polygon:p };
  }
  screenPoint(point:WorldPoint) { return isoUnproject(point,this.view); }
  drag(dx:number,dy:number) {
    const a=isoUnproject({x:0,y:0},this.view), b=isoUnproject({x:dx,y:dy},this.view);
    return {x:clamp(this.view.center.x-(b.x-a.x),0,(this.data?.size?.width??400)-1),y:clamp(this.view.center.y-(b.y-a.y),0,(this.data?.size?.height??206)-1)};
  }
  setView(center:WorldPoint,scale:number,width:number,height:number) {
    if(this.disposed)return;
    if(this.view.center.x!==center.x||this.view.center.y!==center.y||this.view.scale!==scale||this.view.width!==width||this.view.height!==height)this.groundDirty=true;
    this.view={center:{...center},scale:clamp(scale,.15,1.8),width:Math.max(1,width),height:Math.max(1,height)};
    this.element.dataset.center=`${center.x.toFixed(2)}:${center.y.toFixed(2)}`;
    this.requestDraw();
  }
  setData(data:DetailData) {
    this.data=data;
    if(data.terrainUrl!==this.terrainUrl){this.terrainUrl=data.terrainUrl;this.terrainPlate=null;const url=data.terrainUrl;if(url)void image(url).then(i=>{if(!this.disposed&&this.terrainUrl===url){this.terrainPlate=i;this.groundDirty=true;this.requestDraw();}});}
    this.groundDirty=true;this.requestDraw();
  }
  private requestDraw() {if(!this.frame&&!this.disposed)this.frame=requestAnimationFrame(time=>this.draw(time));}
  private kit(civ:string) {
    civ=CIVS.has(civ)?civ:'ROME';
    let task=loadedKits.get(civ);
    if(!task){ task=fetch(`/assets/civilizations/${civ.toLowerCase()}/rendered/kit.json`).then(r=>r.ok?r.json():null).catch(()=>null);loadedKits.set(civ,task!); }
    return task!;
  }
  private sprite(civ:string,code:string,decoration=false,era:BuildingEra='empire'):Sprite|undefined {
    civ=CIVS.has(civ)?civ:'ROME';const key=`${civ}:${decoration?'deco:':`${era}:`}${code}`;
    if(this.sprites.has(key))return this.sprites.get(key);
    if(this.pending.has(key))return;
    this.pending.add(key);
    void this.kit(civ).then(async kit=> {
      if(!kit||this.disposed)return;
      const meta=decoration?kit.decorations[code]:kit.eras[era]?.buildings[code] ?? kit.eras.empire.buildings[code];
      if(!meta)return;
      const i=await image(`/assets/civilizations/${civ.toLowerCase()}/rendered/${meta.file}`);
      if(this.disposed)return;
      if(i)this.sprites.set(key,{image:i,meta});
      this.requestDraw();
    });
  }
  private context(canvas:HTMLCanvasElement) {
    const ratio=Math.min(devicePixelRatio||1,1.5),{width,height}=this.view;
    const w=Math.round(width*ratio),h=Math.round(height*ratio);
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    const ctx=canvas.getContext('2d')!;ctx.setTransform(ratio,0,0,ratio,0,0);ctx.imageSmoothingEnabled=true;return ctx;
  }
  private diamond(ctx:CanvasRenderingContext2D,x:number,y:number,expand=0) {
    const p=isoProject({x,y},this.view),hw=ISO_TILE.width/2*this.view.scale+expand,hh=ISO_TILE.height/2*this.view.scale+expand;
    ctx.beginPath();ctx.moveTo(p.x,p.y-hh);ctx.lineTo(p.x+hw,p.y);ctx.lineTo(p.x,p.y+hh);ctx.lineTo(p.x-hw,p.y);ctx.closePath();return {p,hw,hh};
  }
  private holding(x:number,y:number):DetailField|null {
    let best:DetailField|null=null,score=-1;
    for(const field of this.data?.fields??[]) {
      const d=Math.abs(field.x-x)+Math.abs(field.y-y);
      if(d>field.radius)continue;
      const value=(field.spirit+1)*(field.radius+1-d)/(field.radius+1);
      if(value>score){score=value;best=field;}
    }
    return best;
  }
  private landscape(x: number, y: number, owner: string) {
    const moisture = (Math.sin(x * .043 + Math.cos(y * .027)) + Math.cos(y * .051 - x * .012)) / 2;
    const ridge = (Math.sin(x * .081 + y * .034) + Math.cos(y * .067 - x * .023)) / 2;
    const polar = y / (this.data?.size?.height ?? 1648);
    const snow = polar < .07 || polar > .91;
    const dry = owner === 'EGYPT' || owner === 'PERSIA';
    const mountain = ridge > .56;
    const forest = !dry && !snow && moisture > .15;
    const hue = snow ? 94 : mountain ? (dry ? 39 : 51) : dry ? 38 + moisture * 5 : 77 + moisture * 18;
    const saturation = snow ? 8 : mountain ? (dry ? 29 : 13) : dry ? 40 : 30 + moisture * 7;
    const light = snow ? 82 : mountain ? 48 + ridge * 8 : dry ? 58 + moisture * 5 : 39 + moisture * 5;
    return { color: `hsl(${hue} ${saturation}% ${light}%)`, mountain, forest, snow, dry };
  }

  private paintGround() {
    const ctx=this.context(this.ground),{width,height,scale}=this.view,data=this.data!;
    ctx.clearRect(0,0,width,height);ctx.fillStyle=data.terrainUrl?'#7c8154':'#1c443f';ctx.fillRect(0,0,width,height);
    const bounds=this.bounds;this.decorations=[];
    if(this.terrainPlate&&data.size){
      const center=isoProject({x:(data.size.width-1)/2,y:(data.size.height-1)/2},this.view);
      const w=(data.size.width+data.size.height)*64*scale*.9,h=w/2;
      // A mirrored scenery surround keeps ground continuous while panning to Region edges.
      for(let ty=-1;ty<=1;ty++)for(let tx=-1;tx<=1;tx++){
        const left=center.x-w/2+tx*w,top=center.y-h/2+ty*h;
        if(left>=width||top>=height||left+w<=0||top+h<=0)continue;
        const flipX=Math.abs(tx)%2===1,flipY=Math.abs(ty)%2===1;
        ctx.save();ctx.translate(left+(flipX?w:0),top+(flipY?h:0));ctx.scale(flipX?-1:1,flipY?-1:1);ctx.drawImage(this.terrainPlate,0,0,w,h);ctx.restore();
      }
      for(let y=0;y<data.size.height;y++)for(let x=0;x<data.size.width;x++) {
        if(Math.abs(x-(data.size.width-1)/2)<4 && Math.abs(y-(data.size.height-1)/2)<4)continue;
        if(data.entities.some(e=>Math.hypot(e.x-x,e.y-y)<1.5))continue;
        const n=hash(x,y),woods=data.entities.some(e=>e.buildingCode==='SAWMILL'&&Math.hypot(e.x-x,e.y-y)<4);
        if(n%(woods?7:31)!==0)continue;
        this.decorations.push({x,y,civ:data.civilization,name:n%5===0?'rock':n%3===0?'shrub':'oak',size:(woods?105:75)*scale});
      }
      this.groundDirty=false;return;
    }
    const origin=isoProject({x:0,y:0},this.view);
    const pattern=this.grass?ctx.createPattern(this.grass,'repeat'):null;
    pattern?.setTransform(new DOMMatrix().translate(origin.x,origin.y).scale(scale*.5));
    const busy=new Set(data.entities.map(e=>`${Math.round(e.x)}:${Math.round(e.y)}`));
    const tiles:Array<{x:number;y:number}>=[];
    for(let y=Math.max(-1,bounds.y);y<=Math.min(data.size?.height??206,bounds.y+bounds.height);y++)for(let x=Math.max(-1,bounds.x);x<=Math.min(data.size?.width??400,bounds.x+bounds.width);x++)tiles.push({x,y});
    tiles.sort((a,b)=>(a.x+a.y)-(b.x+b.y));
    for(const {x,y} of tiles) {
      const {p,hw,hh}=this.diamond(ctx,x,y,.65);
      if(p.x+hw<0||p.x-hw>width||p.y+hh<0||p.y-hh>height)continue;
      const tile=data.tile(x,y),n=hash(x,y);
      if(!tile.land) {
        ctx.fillStyle='hsl(183 37% 29%)';ctx.fill();
        ctx.save();ctx.clip();ctx.strokeStyle='#9ec2b31c';ctx.lineWidth=.8;ctx.beginPath();
        for(let i=0;i<3;i++){const yy=p.y+(i-1)*hh*.55;ctx.moveTo(p.x-hw*.6,yy);ctx.quadraticCurveTo(p.x,yy+3*scale,p.x+hw*.6,yy);}ctx.stroke();ctx.restore();continue;
      }
      ctx.save();ctx.clip();ctx.fillStyle='#7e8750';ctx.fillRect(p.x-hw,p.y-hh,hw*2,hh*2);
      if(pattern){ctx.fillStyle=pattern;ctx.fillRect(p.x-hw,p.y-hh,hw*2,hh*2);}
      const landscape = this.landscape(x, y, tile.owner);
      ctx.fillStyle = landscape.color; ctx.globalAlpha = landscape.snow ? .88 : .67;
      ctx.fillRect(p.x-hw,p.y-hh,hw*2,hh*2); ctx.globalAlpha = 1;
      if(data.political) {
        const colors:Record<string,string>={ROME:'#b74f44',EGYPT:'#368fbd',PERSIA:'#d8aa43',ZHONGGUO:'#429970',CONTESTED:'#88728e'};
        ctx.fillStyle=colors[tile.owner]??'#788374';ctx.globalAlpha=.07;ctx.fillRect(p.x-hw,p.y-hh,hw*2,hh*2);ctx.globalAlpha=1;
      }
      if(data.influence) {
        const field=this.holding(x,y);
        if(field&&(data.territory==='all'||data.territory==='mine'&&field.relation==='own'||data.territory==='country'&&(field.relation==='own'||field.relation==='country'))){ctx.globalAlpha=.40;ctx.fillStyle=relationColor[field.relation];ctx.fillRect(p.x-hw,p.y-hh,hw*2,hh*2);ctx.globalAlpha=1;}
      }
      ctx.restore();
      this.diamond(ctx,x,y);
      // Territorial edges follow the same Manhattan reach and strength contest as the server.
      if (data.influence) {
        const field = this.holding(x,y);
        if (field && (data.territory === 'all' || data.territory === 'mine' && field.relation === 'own' || data.territory === 'country' && ['own','country'].includes(field.relation))) {
          const vertices = [{x:p.x,y:p.y-hh},{x:p.x+hw,y:p.y},{x:p.x,y:p.y+hh},{x:p.x-hw,y:p.y}];
          const neighbors = [[x,y-1],[x+1,y],[x,y+1],[x-1,y]];
          ctx.strokeStyle = relationColor[field.relation]; ctx.lineWidth = 2;
          for (let edge=0;edge<4;edge++) if (this.holding(...neighbors[edge] as [number,number])?.owner !== field.owner) {
            ctx.beginPath(); ctx.moveTo(vertices[edge].x,vertices[edge].y); ctx.lineTo(vertices[(edge+1)%4].x,vertices[(edge+1)%4].y); ctx.stroke();
          }
        }
      }
      // Coastal edges come from the actual land mask, not invented terrain ownership.
      if(!data.tile(x-1,y).land||!data.tile(x,y-1).land||!data.tile(x+1,y).land||!data.tile(x,y+1).land){ctx.strokeStyle='#d5ca8b6b';ctx.lineWidth=2*scale;ctx.stroke();}
      const clear = !data.entities.some(e => !e.move && Math.hypot(e.x-x,e.y-y) < (e.kind === 'city' ? 2.4 : 1.1));
      if(!busy.has(`${x}:${y}`) && clear && (landscape.mountain || landscape.snow ? n%17===0 : landscape.forest ? n%9<2 : n%17<2)) {
        const count=1;
        for(let k=0;k<count;k++)this.decorations.push({x:x+(k-.5)*.25,y:y+(k%2)*.2,civ:data.civilization,name:landscape.mountain||landscape.snow?'rock':landscape.dry?(n%3===0?'oak':'shrub'):n%7===0?'rock':n%5===0?'cypress':n%3===0?'shrub':'oak',size:(landscape.mountain?100+n%65:landscape.forest?70+n%35:48+n%24)*scale});
      }
    }
    this.element.dataset.terrain = 'biomes-v1';
    this.element.dataset.influence = String(data.influence);
    this.groundDirty=false;
  }
  private drawSprite(ctx:CanvasRenderingContext2D,sprite:Sprite,point:WorldPoint,targetWidth:number) {
    const {image,meta}=sprite,b=meta.bounds??{left:0,top:0,right:meta.size.width,bottom:meta.size.height};
    const w=b.right-b.left,h=b.bottom-b.top,r=targetWidth/w;
    const rect={x:point.x-(meta.anchor.x-b.left)*r,y:point.y-(meta.anchor.y-b.top)*r,width:w*r,height:h*r};
    ctx.drawImage(image,b.left,b.top,w,h,rect.x,rect.y,rect.width,rect.height);return rect;
  }
  private actorName(entity:DetailEntity) {
    if(entity.actor)return entity.actor;
    if(entity.kind==='merchant')return 'merchant';if(entity.kind==='missionary')return 'missionary';
    if(entity.kind==='army'||entity.kind==='hero')return 'commander';return 'barbarian';
  }
  private point(entity:DetailEntity,now:number) {
    if(!entity.move)return {x:entity.x,y:entity.y};
    const m=entity.move,f=clamp((now-m.startsAt)/Math.max(1,m.endsAt-m.startsAt),0,1);
    return {x:m.from.x+(m.to.x-m.from.x)*f,y:m.from.y+(m.to.y-m.from.y)*f};
  }
  private button(entity:DetailEntity,rect:{x:number;y:number;width:number;height:number},visible:Set<string>) {
    visible.add(entity.id);let button=this.buttons.get(entity.id);
    if(!button){button=document.createElement('button');button.type='button';button.className='world-detail-object';button.dataset.entityId=entity.id;
      button.onpointerenter=()=>{this.hovered=entity.id;this.requestDraw();};button.onpointerleave=()=>{this.hovered=null;this.requestDraw();};
      button.onfocus=()=>{this.hovered=entity.id;this.requestDraw();};button.onblur=()=>{this.hovered=null;this.requestDraw();};
      this.buttons.set(entity.id,button);this.hits.appendChild(button);
    }
    button.onclick=entity.onSelect;
    button.setAttribute('aria-label',`${entity.name}${entity.level?` · Lv.${entity.level}`:''} · ${Math.round(entity.x)}:${Math.round(entity.y)}`);
    button.title=button.getAttribute('aria-label')!;
    button.style.left=`${rect.x}px`;button.style.top=`${rect.y}px`;button.style.width=`${Math.max(44,rect.width)}px`;button.style.height=`${Math.max(44,rect.height)}px`;
  }
  private draw(now:number) {
    this.frame=0;if(this.disposed||!this.data||this.element.hidden)return;
    if(now-this.lastFrame<33){this.requestDraw();return;}this.lastFrame=now;
    if(this.groundDirty)this.paintGround();
    const ctx=this.context(this.objects),{width,height,scale}=this.view,data=this.data;
    ctx.clearRect(0,0,width,height);
    const time=Date.now(),visible=new Set<string>();
    const all:Array<{depth:number;decoration?:Decoration;entity?:DetailEntity;point:WorldPoint}>=this.decorations.map(d=>({depth:d.x+d.y,decoration:d,point:isoProject(d,this.view)}));
    for(const entity of data.entities){const p=this.point(entity,time),screen=isoProject(p,this.view);
      if(!entity.move){if(entity.kind==='hero'){screen.x-=90*scale;screen.y+=44*scale;}else if(entity.kind==='merchant'){screen.x+=74*scale;screen.y+=52*scale;}else if(entity.kind==='missionary'){screen.x-=45*scale;screen.y+=65*scale;}}
      all.push({depth:p.x+p.y+(['hero','merchant','missionary'].includes(entity.kind)?.3:0),entity,point:screen});}

    all.sort((a,b)=>a.depth-b.depth);
    // Preview uses the same endpoints/projection as the actual march.
    this.element.dataset.route = data.route ? `${data.route.from.x}:${data.route.from.y}->${data.route.to.x}:${data.route.to.y}` : '';
    if (data.route) {
      const a = isoProject(data.route.from, this.view), b = isoProject(data.route.to, this.view);
      ctx.save(); ctx.strokeStyle = '#ffe09a'; ctx.lineWidth = 2.5; ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(b.x, b.y, 13, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
    // Orders are paths in the same projected world grid.
    for(const entity of data.entities)if(entity.move){const a=isoProject(entity.move.from,this.view),b=isoProject(entity.move.to,this.view);ctx.strokeStyle=entity.relation==='other'?'#e8976dbb':'#f1dc8ba8';ctx.lineWidth=1.4;ctx.setLineDash([5,6]);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();ctx.setLineDash([]);}
    for(const item of all){
      const p=item.point;if(p.x<-240||p.x>width+240||p.y<-40||p.y>height+260)continue;
      if(item.decoration){const d=item.decoration,key=d.name==='rock'?'rocks':d.name==='shrub'?'scrub':d.civ==='EGYPT'?'grove-palms':d.civ==='ZHONGGUO'?'grove-pine':'grove-oak';const natural=this.nature.get(key);if(natural)ctx.drawImage(natural,p.x-d.size/2,p.y-d.size*natural.height/natural.width,d.size,d.size*natural.height/natural.width);else{const sprite=this.sprite(d.civ,d.name,true);if(sprite)this.drawSprite(ctx,sprite,p,d.size);}continue;}
      const entity=item.entity!,actor=['camp','hero','army','merchant','missionary'].includes(entity.kind);
      const relation=entity.relation??'neutral',color=relationColor[relation];
      const selected=entity.selected||entity.id===this.hovered;
      if(selected){ctx.strokeStyle='#ffe4a5';ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(p.x,p.y+4,actor?28*scale:80*scale,actor?12*scale:32*scale,0,0,Math.PI*2);ctx.stroke();}
      if(actor){ctx.fillStyle='#16221c25';ctx.beginPath();ctx.ellipse(p.x+5*scale,p.y+4*scale,18*scale,7*scale,-.18,0,Math.PI*2);ctx.fill();}
      ctx.globalAlpha=entity.muted?.55:1;
      let rect={x:p.x-25*scale,y:p.y-50*scale,width:50*scale,height:55*scale};
      if(actor){const i=this.actors.get(this.actorName(entity));if(i){const h=(entity.actor==='elephant'?90:entity.kind==='merchant'?76:entity.actor==='boar'||entity.actor==='wolf'?48:68)*scale,w=h*i.width/i.height;const bob=entity.move&&!this.motion.matches?Math.sin(now/110)*1.7*scale:0;rect={x:p.x-w/2,y:p.y-h+bob,width:w,height:h};ctx.drawImage(i,rect.x,rect.y,w,h);}}
      else if(entity.kind==='deposit'&&this.nature.size){
        const key=entity.buildingCode==='SAWMILL'?(data.civilization==='EGYPT'?'grove-palms':data.civilization==='ZHONGGUO'?'grove-pine':'grove-oak'):entity.buildingCode==='FARM'?'scrub':'rocks';
        const i=this.nature.get(key);if(i){const w=(entity.buildingCode==='SAWMILL'?100:75)*scale,h=w*i.height/i.width;rect={x:p.x-w/2,y:p.y-h,width:w,height:h};ctx.drawImage(i,rect.x,rect.y,w,h);}
      }
      else {
        const code=entity.buildingCode??({city:'CASTLE',temple:'HOLY_PLACE',mine:'SAWMILL',deposit:'QUARRY',outpost:'WATCH_TOWER',trade:'TRADE_POST',zone:'CASTLE',lair:'ARSENAL'} as Partial<Record<DetailKind,string>>)[entity.kind]??'TAVERN';
        const sprite=this.sprite(entity.civilization??data.civilization,code,false,entity.era??data.era);
        if(sprite)rect=this.drawSprite(ctx,sprite,p,(entity.kind==='city'?210:entity.kind==='zone'?175:entity.kind==='temple'?118:entity.kind==='deposit'?65:100)*scale);
        else {ctx.fillStyle='#a69366';ctx.fillRect(p.x-17*scale,p.y-26*scale,34*scale,28*scale);}
        if(entity.kind==='city'){ctx.strokeStyle='#dbc479';ctx.lineWidth=2*scale;ctx.beginPath();ctx.moveTo(rect.x-8*scale,p.y);ctx.lineTo(rect.x-8*scale,rect.y+10*scale);ctx.stroke();ctx.fillStyle=color;ctx.fillRect(rect.x-8*scale,rect.y+10*scale,18*scale,26*scale);}
      }
      ctx.globalAlpha=1;
      if(data.labels||selected){
        const label=`${entity.level?`Lv.${entity.level} `:''}${entity.name}`;
        const font=Math.max(10,Math.min(13,12*scale));ctx.font=`600 ${font}px 'Be Vietnam Pro',sans-serif`;
        const tw=Math.min(240,ctx.measureText(label).width)+12,lh=font+9,lx=clamp(p.x-tw/2,2,width-tw-2),ly=rect.y-lh-5;
        rounded(ctx,lx,ly,tw,lh);ctx.fillStyle='#15211ce0';ctx.fill();ctx.strokeStyle=selected?'#ffe4a5':'#c8c6a54d';ctx.lineWidth=1;ctx.stroke();
        ctx.fillStyle=entity.kind==='camp'||entity.kind==='lair'?'#efe7cf':color;ctx.textAlign='center';ctx.fillText(label,lx+tw/2,ly+font+2,tw-8);
        rect={x:Math.min(rect.x,lx),y:ly,width:Math.max(rect.width,tw),height:rect.height+lh+5};
      }
      if(rect.y+rect.height>=0&&rect.y<height&&rect.x+rect.width>=0&&rect.x<width)this.button(entity,rect,visible);
    }
    for(const [id,button] of this.buttons)if(!visible.has(id)){button.remove();this.buttons.delete(id);}
    this.element.dataset.objects=String(visible.size);
    if(!this.motion.matches&&data.entities.some(e=>e.move&&e.move.endsAt>time))this.requestDraw();
  }
  destroy(){this.disposed=true;if(this.frame)cancelAnimationFrame(this.frame);this.buttons.clear();this.element.remove();}
}
