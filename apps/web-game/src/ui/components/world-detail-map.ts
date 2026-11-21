import type { BuildingEra } from '../../game/art/building-style';
import { isoProject, isoUnproject, isoViewport, ISO_TILE, type IsoView } from '../../game/map/isometric-world';
import type { WorldPoint } from '../../game/map/world-coordinates';
import type { KitSprite } from '../../game/art/civ-art-kit';
import { t } from '../../i18n';
import {
  paintSettlementGround, paintWorldGround, readGroundTexture, settlementStreamBends, streamDistance, terrainNoise, terrainRelief,
  worldHash as hash, type GroundMaterial, type GroundPaintBuffers, type GroundTexture, type WorldTerrainTile,
} from './world-detail-ground';
import { guildInitial } from './guild-crest';
import './world-detail-map.css';

export type DetailKind = 'city' | 'temple' | 'mine' | 'deposit' | 'camp' | 'lair' | 'outpost' | 'trade' | 'zone' | 'hero' | 'merchant' | 'missionary' | 'army';
export type Relation = 'own' | 'country' | 'other' | 'neutral';
export interface DetailEntity extends WorldPoint {
  id: string; name: string; kind: DetailKind; civilization?: string | null; level?: number;
  era?: BuildingEra; buildingCode?: string; actor?: string; rarity?: string; guildName?: string | null; relation?: Relation; selected?: boolean; muted?: boolean;
  village?: boolean;
  move?: { from: WorldPoint; to: WorldPoint; startsAt: number; endsAt: number; hideAtArrival?: boolean };
  onSelect: () => void;
}
export interface DetailField extends WorldPoint { radius: number; spirit: number; owner: string; relation: Relation }
export interface DetailData {
  route?: { from: WorldPoint; to: WorldPoint };
  size?: {width:number;height:number}; terrainUrl?: string; era?: BuildingEra; entities: DetailEntity[]; fields: DetailField[]; civilization: string;
  labels: boolean; influence: boolean; political: boolean; territory: 'all' | 'mine' | 'country';
  tile: (x: number, y: number) => WorldTerrainTile;
}
interface Kit { eras: Record<string, { buildings: Record<string, KitSprite> }>; decorations: Record<string, KitSprite> }
interface Decoration {x:number;y:number;civ:string;name:string;size:number;plant?:true;relief?:true;flip?:boolean}
const reliefAssets = ['relief-foothills', 'relief-range', 'relief-spur', 'relief-massif'];
const plantHeight = {
  acacia: 48, bamboo: 49, birch: 67, fir: 78, reeds: 22, willow: 63,
  'date-palm': 65, 'old-pine': 53, olive: 49, oak: 61, cypress: 71, sage: 23,
} as const;
type Plant = keyof typeof plantHeight;
interface Sprite { image: HTMLImageElement | HTMLCanvasElement; meta: KitSprite; includesGroundShadow?: boolean }
interface SpriteRect { x: number; y: number; width: number; height: number }
interface LandmarkBounds { depth: number; rect: SpriteRect }
const BASE = '/assets/world/detail/';
const CIVS = new Set(['ROME','EGYPT','PERSIA','ZHONGGUO']);
const commanderByCivilization = new Map([
  ['ROME', 'commander-rome'],
  ['EGYPT', 'commander-egypt'],
  ['PERSIA', 'commander-persia'],
  ['ZHONGGUO', 'commander-zhongguo'],
]);
const loadedImages = new Map<string, Promise<HTMLImageElement | null>>();
const loadedGround = new Map<GroundMaterial, Promise<GroundTexture | null>>();
const loadedKits = new Map<string, Promise<Kit | null>>();
let loadedZoneFortress: Promise<Sprite | undefined> | undefined;
const relationColor: Record<Relation,string> = { own:'#40c879', country:'#5799db', other:'#df813e', neutral:'#d8c394' };
const politicalColors: Record<string, string> = { ROME: '#b74f44', EGYPT: '#368fbd', PERSIA: '#d8aa43', ZHONGGUO: '#429970', CONTESTED: '#88728e' };
const actorHeight: Record<string, number> = {
  commander: 39, 'commander-rome': 42, 'commander-egypt': 41, 'commander-persia': 53, 'commander-zhongguo': 42,
  merchant: 32, missionary: 26, barbarian: 29, boar: 18, wolf: 20, elephant: 48,
};
// Ground contacts measured in each sprite's normalized image space.
const actorGrounding: Partial<Record<string, { anchor: WorldPoint; spread: number; contacts: WorldPoint[] }>> = {
  commander: {
    anchor: { x: .58, y: .95 }, spread: .40,
    contacts: [{ x: .40, y: .93 }, { x: .53, y: .98 }, { x: .80, y: .96 }],
  },
  'commander-rome': {
    anchor: { x: .59, y: .95 }, spread: .40,
    contacts: [{ x: .40, y: .93 }, { x: .54, y: .97 }, { x: .83, y: .96 }],
  },
  'commander-egypt': {
    anchor: { x: .49, y: .91 }, spread: .46,
    contacts: [{ x: .17, y: .93 }, { x: .32, y: .83 }, { x: .62, y: .96 }, { x: .79, y: .95 }],
  },
  'commander-persia': {
    anchor: { x: .53, y: .94 }, spread: .39,
    contacts: [{ x: .35, y: .92 }, { x: .46, y: .97 }, { x: .71, y: .96 }],
  },
  'commander-zhongguo': {
    anchor: { x: .58, y: .96 }, spread: .40,
    contacts: [{ x: .37, y: .94 }, { x: .52, y: .97 }, { x: .83, y: .96 }],
  },
  merchant: {
    anchor: { x: .53, y: .88 }, spread: .46,
    contacts: [{ x: .13, y: .76 }, { x: .39, y: .86 }, { x: .64, y: .90 }, { x: .90, y: .98 }],
  },
  missionary: {
    anchor: { x: .51, y: .95 }, spread: .38,
    contacts: [{ x: .26, y: .92 }, { x: .76, y: .98 }],
  },
};
const idleOffsets = { hero: [-91, 36], merchant: [91, 42], missionary: [-41, 66] } as const;
const cityDefenses = [
  { x: -1, y: -1, pieces: ['WATCH_TOWER', 'WALL_ARM_X_PLUS', 'WALL_ARM_Y_PLUS'] },
  { x: -1, y: 0, pieces: ['WALL_ARM_Y_MINUS', 'WALL_POST', 'WALL_ARM_Y_PLUS'] },
  { x: 0, y: -1, pieces: ['WALL_ARM_X_MINUS', 'WALL_POST', 'WALL_ARM_X_PLUS'] },
  { x: 0, y: 0, pieces: ['TOWN_HALL'] },
  { x: -1, y: 1, pieces: ['WALL_ARM_Y_MINUS', 'WATCH_TOWER', 'WALL_ARM_X_PLUS'] },
  { x: 1, y: -1, pieces: ['WALL_ARM_X_MINUS', 'WATCH_TOWER', 'WALL_ARM_Y_PLUS'] },
  { x: 0, y: 1, pieces: ['WALL_ARM_X_MINUS', 'GATE_X', 'WALL_ARM_X_PLUS'] },
  { x: 1, y: 0, pieces: ['WALL_ARM_Y_MINUS', 'WALL_POST', 'WALL_ARM_Y_PLUS'] },
  { x: 1, y: 1, pieces: ['WALL_ARM_X_MINUS', 'WALL_ARM_Y_MINUS', 'WATCH_TOWER'] },
] as const;
const cityPieces = [...new Set(cityDefenses.flatMap(({ pieces }) => [...pieces]))];
const FORTIFIED_CITY_WIDTH = 252;
const WORLD_LANDMARK_SCALE = 1.12;
const buildingCodes: Partial<Record<DetailKind, string>> = {
  city: 'CASTLE', zone: 'CASTLE', temple: 'HOLY_PLACE', mine: 'SAWMILL', deposit: 'QUARRY',
  outpost: 'WATCH_TOWER', trade: 'TRADE_POST', lair: 'ARSENAL',
};
const buildingWidths: Partial<Record<DetailKind, number>> = { city: 210, zone: 175, temple: 118, deposit: 65 };
const clamp = (n:number,a:number,b:number) => Math.max(a,Math.min(b,n));
function image(url:string) {
  let result=loadedImages.get(url);
  if (!result) { result=new Promise<HTMLImageElement|null>(resolve=> { const i=new Image(); i.onload=()=>resolve(i); i.onerror=()=>resolve(null); i.src=url; }); loadedImages.set(url,result); }
  return result;
}
function rounded(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,r=3) { ctx.beginPath(); ctx.roundRect(x,y,w,h,r); }
function groundShadow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, opacity: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(rx, ry);
  ctx.globalAlpha *= opacity;
  const shade = ctx.createRadialGradient(0, 0, .1, 0, 0, 1);
  shade.addColorStop(0, '#182013');
  shade.addColorStop(1, '#18201300');
  ctx.fillStyle = shade;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

function drawCityFlag(ctx: CanvasRenderingContext2D, x: number, top: number, ground: number, scale: number, color: string, guildName?: string | null) {
  ctx.save();
  ctx.translate(x, top);
  ctx.scale(scale, scale);
  ctx.strokeStyle = '#cbb172';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, (ground - top) / scale);
  ctx.stroke();
  ctx.fillStyle = '#eed49a';
  ctx.beginPath();
  ctx.arc(0, 0, 2.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(1, 5);
  ctx.bezierCurveTo(12, 2, 22, 8, 35, 4);
  ctx.lineTo(32, 18);
  ctx.lineTo(35, 30);
  ctx.bezierCurveTo(22, 34, 12, 28, 1, 31);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#3a2a1d9e';
  ctx.stroke();
  ctx.save();
  ctx.clip();
  const folds = ctx.createLinearGradient(1, 0, 35, 0);
  folds.addColorStop(0, '#22140d55');
  folds.addColorStop(.39, '#ffe7b826');
  folds.addColorStop(.75, '#32204635');
  folds.addColorStop(1, '#ffe7b81a');
  ctx.fillStyle = folds;
  ctx.fillRect(1, 3, 34, 30);
  ctx.restore();

  const initial = guildName ? guildInitial(guildName) : '';
  if (initial) {
    const bronze = ctx.createLinearGradient(0, 8, 0, 28);
    bronze.addColorStop(0, '#f4d68c');
    bronze.addColorStop(1, '#c39b56');
    ctx.beginPath();
    ctx.moveTo(10, 8);
    ctx.lineTo(26, 8);
    ctx.lineTo(26, 20);
    ctx.lineTo(18, 28);
    ctx.lineTo(10, 20);
    ctx.closePath();
    ctx.fillStyle = bronze;
    ctx.fill();
    ctx.strokeStyle = '#2a1906';
    ctx.stroke();
    ctx.fillStyle = '#2a1906';
    ctx.font = '800 12px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initial, 18, 16.5, 13);
  }
  ctx.restore();
}

function overlapsLandmark(rect: SpriteRect, depth: number, landmarks: readonly LandmarkBounds[]) {
  // The painter draws scenery behind a landmark first, so only foreground scenery can cover it.
  return landmarks.some(({ depth: landmarkDepth, rect: landmark }) => depth > landmarkDepth
    && rect.x < landmark.x + landmark.width && rect.x + rect.width > landmark.x
    && rect.y < landmark.y + landmark.height && rect.y + rect.height > landmark.y);
}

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
  private groundBuffers: GroundPaintBuffers = {
    terrain: document.createElement('canvas'),
    mask: document.createElement('canvas'),
    detail: document.createElement('canvas'),
  };
  private groundTextures = new Map<GroundMaterial, GroundTexture>();
  private requestedGroundTextures = false;
  private rarityColors = new Map<string, string>();
  private data:DetailData|null=null;
  private view:IsoView={center:{x:200,y:103},scale:1,width:800,height:600};
  private groundDirty=true;
  private terrainMotionTimer = 0;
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
    const palette = getComputedStyle(document.documentElement);
    for (const grade of ['white', 'green', 'blue', 'purple']) {
      this.rarityColors.set(grade, palette.getPropertyValue(`--rarity-${grade}`).trim());
    }
    for(const name of ['grove-oak','grove-palms','grove-pine','rocks','scrub','elephant','ridge','dunes','fields'])void image(`/assets/scenery/${name}.webp`).then(i=>{if(this.disposed)return;if(i){if(name==='elephant')this.actors.set(name,i);else this.nature.set(name,i);}this.requestDraw();});
    const actors = ['boar', 'wolf', 'barbarian', 'commander', 'merchant', 'missionary', ...commanderByCivilization.values()];
    for (const actor of actors) {
      void image(`${BASE}${actor === 'commander' ? 'commander-mounted' : actor}.webp`).then(sprite => {
        if (this.disposed) return;
        if (sprite) this.actors.set(actor, sprite);
        this.requestDraw();
      });
    }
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
    const cameraMoved = this.view.center.x !== center.x || this.view.center.y !== center.y || this.view.scale !== scale;
    if (cameraMoved || this.view.width !== width || this.view.height !== height) this.groundDirty = true;
    if (cameraMoved && this.data && !this.data.terrainUrl) {
      window.clearTimeout(this.terrainMotionTimer);
      this.terrainMotionTimer = window.setTimeout(() => {
        this.terrainMotionTimer = 0;
        this.groundDirty = true;
        this.requestDraw();
      }, 135);
    }
    this.view={center:{...center},scale:clamp(scale,.15,1.8),width:Math.max(1,width),height:Math.max(1,height)};
    this.element.dataset.center=`${center.x.toFixed(2)}:${center.y.toFixed(2)}`;
    this.requestDraw();
  }
  setData(data:DetailData) {
    this.data=data;
    if (!data.terrainUrl && !this.requestedGroundTextures) {
      this.requestedGroundTextures = true;
      const scenery = [...Object.keys(plantHeight).map(plant => `vegetation-${plant}`), ...reliefAssets];
      for (const asset of scenery) {
        void image(`/assets/scenery/${asset}.webp`).then(source => {
          if (source && !this.disposed) {
            this.nature.set(asset, source);
            this.requestDraw();
          }
        });
      }
      for (const material of ['meadow', 'sand', 'stone'] as const) {
        let loading = loadedGround.get(material);
        if (!loading) {
          const file = material === 'meadow' ? 'ground-city-grass' : `ground-${material}`;
          loading = image(`${BASE}${file}.webp`).then(source => source ? readGroundTexture(source, material) : null);
          loadedGround.set(material, loading);
        }
        void loading.then(texture => {
          if (this.disposed || !texture) return;
          this.groundTextures.set(material, texture);
          this.groundDirty = true;
          this.requestDraw();
        });
      }
    }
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
    const maxRatio = canvas === this.ground && !this.data?.terrainUrl ? 2 : 1.5;
    const ratio=Math.min(devicePixelRatio||1,maxRatio),{width,height}=this.view;
    const w=Math.round(width*ratio),h=Math.round(height*ratio);
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    const ctx=canvas.getContext('2d')!;ctx.setTransform(ratio,0,0,ratio,0,0);ctx.imageSmoothingEnabled=true;return ctx;
  }
  private diamond(ctx:CanvasRenderingContext2D,x:number,y:number) {
    const p=isoProject({x,y},this.view),hw=ISO_TILE.width/2*this.view.scale,hh=ISO_TILE.height/2*this.view.scale;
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
  private landscape(x: number, y: number, {owner, biome}: WorldTerrainTile) {
    const relief = terrainRelief(x, y);
    const grove = terrainNoise(x + y * .24, y, .27, 1255);
    const cover = grove * .76 + (1 - relief) * .24;
    const polar = y / (this.data?.size?.height ?? 1648);
    const snow = polar < .07 || polar > .91;
    const climate = biome ?? (owner === 'EGYPT' || owner === 'PERSIA' ? 'steppe' : 'plains');
    const dry = climate === 'desert' || climate === 'steppe';
    const forest = !dry && cover > (biome === 'forest' ? .42 : .58);
    return { relief, forest, snow, dry, cover, polar, climate };
  }

  private reliefDecoration(x: number, y: number, tile: WorldTerrainTile, distance: number): Decoration | undefined {
    const upland = tile.biome === 'highlands';
    if (tile.biome === 'desert' || tile.biome === 'riverland' || distance < .083) return;
    const n = hash(x, y, 1479);
    if (n % (upland ? 5 : 13) !== 0) return;
    const elevation = terrainRelief(x, y);
    // Select the spine of the slope along its cross section. Gaps leave room for wooded foothills.
    if (elevation < (upland ? .49 : .64) || elevation < terrainRelief(x + 1, y - 1)
      || elevation < terrainRelief(x - 1, y + 1)) return;
    const data = this.data!;
    const radius = upland ? 2 : 1;
    if (!data.tile(x - radius, y).land || !data.tile(x + radius, y).land
      || !data.tile(x, y - radius).land || !data.tile(x, y + radius).land) return;
    const kind = hash(x, y, 8411) % 3;
    const name = !upland ? 'relief-foothills' : kind === 0 ? 'relief-range' : kind === 1 ? 'relief-spur' : 'relief-massif';
    const width = upland ? 236 + n % 137 : 198 + n % 100;
    return { x, y, civ: 'ROME', name, relief: true, size: width * this.view.scale };
  }

  private worldDecoration(
    x: number, y: number, tile: WorldTerrainTile, bends: ReturnType<typeof settlementStreamBends>,
  ): Decoration | undefined {
    const n = hash(x, y);
    const { relief, forest, snow, dry, cover, polar, climate } = this.landscape(x, y, tile);
    const east = x > (this.data?.size?.width ?? 3296) * .63;
    const cool = polar < .135 || polar > .77;
    const point = {
      x: x + (hash(x, y, 113) % 100 / 100 - .5) * .84,
      y: y + (hash(x, y, 907) % 100 / 100 - .5) * .84,
    };
    const distance = dry ? Infinity : streamDistance(point.x, point.y, bends);
    const riverWidth = climate === 'riverland' ? .034 : .021;
    if (distance < riverWidth) return;
    const scale = this.view.scale;
    const prop = (name: string, size: number): Decoration => ({ ...point, civ: 'ROME', name, size: size * scale });
    const plant = (species: Plant): Decoration => ({
      ...point, civ: 'ROME', name: species, plant: true, flip: Boolean(hash(x, y, 237) & 1),
      size: plantHeight[species] * (.75 + hash(x, y, 1201) % 58 / 100) * scale,
    });
    const variant = hash(x, y, 659) % 10;

    if (distance < riverWidth + .040 && !snow && n % 5 < (climate === 'riverland' ? 3 : 1)) {
      if (variant < 5) return plant('reeds');
      if (polar > .35 && !cool && !east) return plant('date-palm');
      return plant(east && variant > 7 ? 'bamboo' : 'willow');
    }
    if (relief > .64 && climate === 'highlands' && n % 18 === 0) return prop('rock', 53 + n % 52);
    if (climate === 'desert') {
      if (n % 13 === 0) return prop('dunes', 92 + n % 64);
      if (n % 41 === 0) return plant(variant < 5 ? 'acacia' : 'sage');
      return;
    }
    if (dry) {
      if (n % 16 !== 0) return;
      return variant < 8 ? plant(variant < 5 ? 'sage' : 'acacia') : prop('rock', 31 + n % 24);
    }
    if (n % (forest ? 14 : 24) >= (forest ? (cover > .66 ? 5 : 3) : 2)) return;
    if (snow) return variant < 5 ? plant('fir') : prop('rock', 38 + n % 34);
    if (variant === 0) return plant('sage');
    if (climate === 'highlands' || cool) return plant(variant < 7 ? 'fir' : 'birch');
    if (east) return plant(variant < 6 ? 'old-pine' : 'bamboo');
    if (polar > .49) return plant(variant < 7 ? 'acacia' : 'date-palm');
    if (polar < .21 && climate === 'forest') return plant(variant < 6 ? 'oak' : 'birch');
    return plant(variant < 5 ? 'olive' : variant < 8 ? 'oak' : 'cypress');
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
    const settlements = data.entities.filter(entity =>
      !entity.move && (entity.kind === 'city' || entity.kind === 'zone' || entity.village)
      && entity.x >= bounds.x - 4 && entity.x <= bounds.x + bounds.width + 4
      && entity.y >= bounds.y - 4 && entity.y <= bounds.y + bounds.height + 4);
    const streamBends = settlementStreamBends(settlements);
    paintWorldGround(ctx, this.groundBuffers, this.view, data.tile, data.size?.height ?? 206,
      this.groundTextures, settlements, streamBends, this.terrainMotionTimer !== 0);
    const reliefMargin = 205 * scale;
    for (let y = Math.max(0, bounds.y); y < Math.min(data.size?.height ?? 206, bounds.y + bounds.height); y++) {
      for (let x = Math.max(0, bounds.x); x < Math.min(data.size?.width ?? 400, bounds.x + bounds.width); x++) {
        const { p, hw, hh } = this.diamond(ctx, x, y);
        if (p.x + hw < -reliefMargin || p.x - hw > width + reliefMargin
          || p.y + hh < -reliefMargin || p.y - hh > height + reliefMargin) continue;
        const tile = data.tile(x, y);
        if (!tile.land) continue;
        const relief = this.reliefDecoration(x, y, tile, streamDistance(x, y, streamBends));
        const clearRelief = relief && !settlements.some(site => Math.hypot(site.x - x, site.y - y) < 3.1);
        if (clearRelief) this.decorations.push(relief);
        if (p.x + hw < 0 || p.x - hw > width || p.y + hh < 0 || p.y - hh > height) continue;
        if (data.political) {
          ctx.fillStyle = politicalColors[tile.owner] ?? '#788374';
          ctx.globalAlpha = .09;
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        const field = data.influence ? this.holding(x, y) : null;
        const showField = field && (data.territory === 'all' || data.territory === 'mine' && field.relation === 'own' || data.territory === 'country' && (field.relation === 'own' || field.relation === 'country'));
        if (showField) {
          ctx.globalAlpha = .11;
          ctx.fillStyle = relationColor[field.relation];
          ctx.fill();
          ctx.globalAlpha = 1;
          // The overlay still follows the server's tile-by-tile territory rules.
          const vertices = [{x:p.x,y:p.y-hh},{x:p.x+hw,y:p.y},{x:p.x,y:p.y+hh},{x:p.x-hw,y:p.y}];
          const neighbors = [[x,y-1],[x+1,y],[x,y+1],[x-1,y]] as const;
          ctx.strokeStyle = relationColor[field.relation];
          ctx.globalAlpha = .72;
          ctx.lineWidth = 1.5;
          for (let edge = 0; edge < 4; edge++) {
            if (this.holding(...neighbors[edge])?.owner === field.owner) continue;
            ctx.beginPath();
            ctx.moveTo(vertices[edge].x, vertices[edge].y);
            ctx.lineTo(vertices[(edge+1)%4].x, vertices[(edge+1)%4].y);
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }
        const decoration = clearRelief ? undefined : this.worldDecoration(x, y, tile, streamBends);
        if (decoration && !data.entities.some(e => !e.move && Math.hypot(e.x-decoration.x,e.y-decoration.y) < (e.kind === 'city' ? 1.55 : 1.1))) {
          this.decorations.push(decoration);
        }
      }
    }
    this.element.dataset.terrain = 'biomes-v2';
    this.element.dataset.influence = String(data.influence);
    this.groundDirty=false;
  }
  private spriteRect({ meta }: Sprite, point: WorldPoint, targetWidth: number): SpriteRect {
    const b=meta.bounds??{left:0,top:0,right:meta.size.width,bottom:meta.size.height};
    const w=b.right-b.left,h=b.bottom-b.top,r=targetWidth/w;
    return {x:point.x-(meta.anchor.x-b.left)*r,y:point.y-(meta.anchor.y-b.top)*r,width:w*r,height:h*r};
  }
  private drawSprite(ctx: CanvasRenderingContext2D, sprite: Sprite, point: WorldPoint, targetWidth: number,
    rect = this.spriteRect(sprite, point, targetWidth)) {
    const { image, meta } = sprite;
    const b = meta.bounds ?? { left: 0, top: 0, right: meta.size.width, bottom: meta.size.height };
    if (sprite.includesGroundShadow) {
      const ratio = rect.width / (b.right - b.left);
      ctx.drawImage(image, rect.x - b.left * ratio, rect.y - b.top * ratio,
        meta.size.width * ratio, meta.size.height * ratio);
    } else {
      ctx.drawImage(image, b.left, b.top, b.right - b.left, b.bottom - b.top, rect.x, rect.y, rect.width, rect.height);
    }
    return rect;
  }
  /** Assemble the civilization's town hall and defenses once per age. */
  private fortifiedCity(civ: string, era: BuildingEra = 'empire'): Sprite | undefined {
    const key = `fortified-city:${civ}:${era}`;
    const cached = this.sprites.get(key);
    if (cached) return cached;
    const pieces = new Map(cityPieces.map(code => [code, this.sprite(civ, code, false, era)]));
    if ([...pieces.values()].some(sprite => !sprite)) return;

    const hall = pieces.get('TOWN_HALL')!;
    const tileWidth = ISO_TILE.width / hall.meta.scale;
    const tileHeight = ISO_TILE.height / hall.meta.scale;
    const layers = cityDefenses.flatMap(({ x, y, pieces: codes }) => codes.map(code => {
      const sprite = pieces.get(code)!;
      const { meta } = sprite;
      const bounds = meta.bounds ?? { left: 0, top: 0, right: meta.size.width, bottom: meta.size.height };
      return {
        sprite,
        bounds,
        x: (x - y) * tileWidth / 2 + bounds.left - meta.anchor.x,
        y: (x + y) * tileHeight / 2 + bounds.top - meta.anchor.y,
        width: bounds.right - bounds.left,
        height: bounds.bottom - bounds.top,
      };
    }));
    const left = Math.floor(Math.min(...layers.map(layer => layer.x)));
    const top = Math.floor(Math.min(...layers.map(layer => layer.y)));
    const width = Math.ceil(Math.max(...layers.map(layer => layer.x + layer.width))) - left;
    const height = Math.ceil(Math.max(...layers.map(layer => layer.y + layer.height))) - top;
    const city = document.createElement('canvas');
    city.width = width;
    city.height = height;
    const ctx = city.getContext('2d')!;
    for (const layer of layers) {
      ctx.drawImage(layer.sprite.image, layer.bounds.left, layer.bounds.top, layer.width, layer.height,
        layer.x - left, layer.y - top, layer.width, layer.height);
    }
    const fortified = {
      image: city,
      meta: { ...hall.meta, size: { width, height }, anchor: { x: -left, y: -top }, bounds: null },
    };
    this.sprites.set(key, fortified);
    return fortified;
  }
  private buildingDisplay(entity: DetailEntity, data: DetailData, landmarkScale: number) {
    const code = entity.buildingCode ?? buildingCodes[entity.kind] ?? 'TAVERN';
    const civ = entity.civilization ?? data.civilization;
    const era = entity.era ?? data.era;
    const fortress = entity.kind === 'city' && code === 'TOWN_HALL' ? this.fortifiedCity(civ, era) : undefined;
    const sprite = fortress ?? (entity.kind === 'zone' ? this.zoneFortress() : undefined) ?? this.sprite(civ, code, false, era);
    const width = (fortress ? FORTIFIED_CITY_WIDTH : buildingWidths[entity.kind] ?? 100) * this.view.scale * landmarkScale;
    return { sprite, width, fortified: Boolean(fortress) };
  }
  private zoneFortress() {
    const key = 'cz-fortress';
    const cached = this.sprites.get(key);
    if (cached || this.pending.has(key)) return cached;

    this.pending.add(key);
    loadedZoneFortress ??= fetch(`${BASE}${key}.json`).then(async response => {
      if (!response.ok) return;
      const meta: KitSprite = await response.json();
      const source = await image(`${BASE}${meta.file}`);
      if (source) return { image: source, meta, includesGroundShadow: true };
    }).catch(() => undefined);
    void loadedZoneFortress.then(sprite => {
      if (!sprite || this.disposed) return;
      this.sprites.set(key, sprite);
      this.requestDraw();
    });
  }
  private paintSettlement(ctx: CanvasRenderingContext2D, entity: DetailEntity, point: WorldPoint, data: DetailData) {
    const { sprite, width, fortified } = this.buildingDisplay(entity, data, WORLD_LANDMARK_SCALE);
    if (!sprite || (entity.buildingCode === 'TOWN_HALL' && !fortified)) return;
    const rect = this.spriteRect(sprite, point, width);
    const tile = data.tile(entity.x, entity.y);
    if (!tile.land) return rect;
    const { dry, snow } = this.landscape(entity.x, entity.y, tile);
    const bounds = sprite.meta.bounds;
    const spriteWidth = bounds ? bounds.right - bounds.left : sprite.meta.size.width;
    const scale = width / spriteWidth / sprite.meta.scale;

    // Clip the decorative apron at coasts so it cannot cover neighboring sea tiles.
    const land = new Path2D();
    const hw = ISO_TILE.width / 2 * this.view.scale;
    const hh = ISO_TILE.height / 2 * this.view.scale;
    let coast = false;
    for (let y = entity.y - 3; y <= entity.y + 3; y++) {
      for (let x = entity.x - 3; x <= entity.x + 3; x++) {
        if (!data.tile(x, y).land) { coast = true; continue; }
        const p = isoProject({ x, y }, this.view);
        land.moveTo(p.x, p.y - hh);
        land.lineTo(p.x + hw, p.y);
        land.lineTo(p.x, p.y + hh);
        land.lineTo(p.x - hw, p.y);
        land.closePath();
      }
    }
    ctx.save();
    if (coast) ctx.clip(land);
    paintSettlementGround(ctx, point, scale, snow ? 'snow' : dry ? 'dry' : 'meadow', fortified);
    ctx.restore();
    return rect;
  }
  private drawDecoration(ctx: CanvasRenderingContext2D, decoration: Decoration, point: WorldPoint,
    landmarks: readonly LandmarkBounds[]) {
    const { name, civ, size, plant, relief, flip } = decoration;
    const key = plant ? `vegetation-${name}` : relief || name === 'ridge' || name === 'dunes' ? name
      : name === 'rock' ? 'rocks' : name === 'shrub' ? 'scrub'
      : civ === 'EGYPT' ? 'grove-palms' : civ === 'ZHONGGUO' ? 'grove-pine' : 'grove-oak';
    const natural = this.nature.get(key);
    if (!natural) {
      if (plant || relief) return;
      const sprite = this.sprite(civ, name, true);
      if (!sprite) return;
      const rect = this.spriteRect(sprite, point, size);
      if (!overlapsLandmark(rect, point.y, landmarks)) this.drawSprite(ctx, sprite, point, size, rect);
      return;
    }

    const width = plant ? size * natural.width / natural.height : size;
    const height = plant ? size : size * natural.height / natural.width;
    const rect = { x: point.x - width / 2, y: point.y - height * (relief ? .79 : 1), width, height };
    if (overlapsLandmark(rect, point.y, landmarks)) return;
    if (plant) {
      const scale = this.view.scale;
      groundShadow(ctx, point.x, point.y, Math.max(width * .25, 4 * scale), Math.max(width * .09, 2 * scale), .27);
    }
    if (flip) {
      ctx.save();
      ctx.translate(point.x * 2, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(natural, rect.x, rect.y, width, height);
    if (flip) ctx.restore();
  }
  private actorName(entity: DetailEntity, civilization: string) {
    if (entity.actor && entity.actor !== 'commander') return entity.actor;
    if (entity.kind === 'merchant' || entity.kind === 'missionary') return entity.kind;
    if (entity.kind === 'army' || entity.kind === 'hero' || entity.actor === 'commander') {
      const armyCivilization = entity.civilization ?? (entity.relation === 'own' ? civilization : '');
      const actor = commanderByCivilization.get(armyCivilization.toUpperCase());
      return actor && this.actors.has(actor) ? actor : 'commander';
    }
    return 'barbarian';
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
    const guild = entity.guildName ? ` · ${t('Bang hội')}: ${entity.guildName}` : '';
    button.setAttribute('aria-label',`${entity.name}${entity.level?` · Lv.${entity.level}`:''} · ${Math.round(entity.x)}:${Math.round(entity.y)}${guild}`);
    button.title=button.getAttribute('aria-label')!;
    const width = Math.max(44, rect.width), height = Math.max(44, rect.height);
    button.style.left = `${rect.x + (rect.width - width) / 2}px`;
    button.style.top = `${rect.y + (rect.height - height) / 2}px`;
    button.style.width = `${width}px`;
    button.style.height = `${height}px`;
  }
  private draw(now:number) {
    this.frame=0;if(this.disposed||!this.data||this.element.hidden)return;
    if(now-this.lastFrame<33){this.requestDraw();return;}this.lastFrame=now;
    if(this.groundDirty)this.paintGround();
    const ctx=this.context(this.objects),{width,height,scale}=this.view,data=this.data;
    ctx.clearRect(0,0,width,height);
    const time=Date.now(),visible=new Set<string>();
    const entities = data.entities.filter(({ move }) => !(move?.hideAtArrival && time >= move.endsAt));
    const all: Array<{decoration?: Decoration; entity?: DetailEntity; point: WorldPoint}> =
      this.decorations.map(decoration => ({ decoration, point: isoProject(decoration, this.view) }));
    const idle = new Map<string, number>();
    for (const entity of entities) {
      const point = isoProject(this.point(entity, time), this.view);
      const offset = idleOffsets[entity.kind as keyof typeof idleOffsets];
      if (offset && !entity.move) {
        const key = `${entity.x}:${entity.y}:${entity.kind}`;
        const index = idle.get(key) ?? 0;
        idle.set(key, index + 1);
        point.x += (offset[0] + (index % 3) * Math.sign(offset[0]) * 51) * scale;
        point.y += (offset[1] + Math.floor(index / 3) * 37 + index % 3 * 9) * scale;
      }
      all.push({ entity, point });
    }
    all.sort((a, b) => a.point.y - b.point.y);
    const labels: Array<{ x: number; y: number; width: number; height: number }> = [];
    const landmarks: LandmarkBounds[] = [];
    if (!data.terrainUrl) {
      const margin = 300 * scale;
      for (const { entity, point } of all) {
        if (entity?.kind !== 'city' && entity?.kind !== 'zone' && !entity?.village) continue;
        if (point.x < -margin || point.x > width + margin || point.y < -margin || point.y > height + margin) continue;
        if (entity.village) {
          const fields = this.nature.get('fields');
          if (fields && data.tile(entity.x, entity.y + 1).land) {
            const field = isoProject({ x: entity.x + .12, y: entity.y + .82 }, this.view);
            const w = 95 * scale, h = w * fields.height / fields.width;
            ctx.drawImage(fields, field.x - w / 2, field.y - h / 2, w, h);
          }
          continue;
        }
        const rect = this.paintSettlement(ctx, entity, point, data);
        if (rect) landmarks.push({ depth: point.y, rect });
      }
    }
    // Preview uses the same endpoints/projection as the actual march.
    this.element.dataset.route = data.route ? `${data.route.from.x}:${data.route.from.y}->${data.route.to.x}:${data.route.to.y}` : '';
    if (data.route) {
      const a = isoProject(data.route.from, this.view), b = isoProject(data.route.to, this.view);
      ctx.save(); ctx.strokeStyle = '#ffe09a'; ctx.lineWidth = 2.5; ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(b.x, b.y, 13, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
    // Orders are paths in the same projected world grid.
    for(const entity of entities)if(entity.move){const a=isoProject(entity.move.from,this.view),b=isoProject(entity.move.to,this.view);ctx.strokeStyle=entity.relation==='other'?'#e8976dbb':'#f1dc8ba8';ctx.lineWidth=1.4;ctx.setLineDash([5,6]);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();ctx.setLineDash([]);}
    const horizontalMargin = Math.max(240, 160 * scale);
    const topMargin = Math.max(40, 85 * scale);
    const bottomMargin = Math.max(260, 230 * scale);
    for(const item of all){
      const p=item.point;if(p.x < -horizontalMargin || p.x > width + horizontalMargin || p.y < -topMargin || p.y > height + bottomMargin)continue;
      if (item.decoration) {
        this.drawDecoration(ctx, item.decoration, p, landmarks);
        continue;
      }
      const entity=item.entity!,actor=['camp','hero','army','merchant','missionary'].includes(entity.kind);
      const relation=entity.relation??'neutral',color=relationColor[relation];
      const selected=entity.selected||entity.id===this.hovered;
      const actorName = this.actorName(entity, data.civilization);
      const silhouette = actor ? this.actors.get(actorName) : undefined;
      const h = (actorHeight[actorName] ?? 29) * scale;
      const w = silhouette ? h * silhouette.width / silhouette.height : h;
      const landmarkScale = !data.terrainUrl && (entity.kind === 'city' || entity.kind === 'zone') ? WORLD_LANDMARK_SCALE : 1;
      if (selected) {
        ctx.strokeStyle = '#ffe4a5';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + 2, actor ? Math.max(10, w * .62) : 80 * scale * landmarkScale, actor ? Math.max(4, w * .24) : 32 * scale * landmarkScale, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = entity.muted ? .55 : 1;
      let rect = {x:p.x-25*scale,y:p.y-50*scale,width:50*scale,height:55*scale};
      if (actor) {
        rect = { x: p.x - w / 2, y: p.y - h, width: w, height: h };
        if (silhouette) {
          const move = entity.move;
          const westbound = move && move.to.x - move.from.x < move.to.y - move.from.y;
          const flipped = westbound && (actorName.startsWith('commander') || actorName === 'merchant');
          const grounding = actorGrounding[actorName];
          if (grounding) {
            rect.x = p.x - (flipped ? 1 - grounding.anchor.x : grounding.anchor.x) * w;
            rect.y = p.y - grounding.anchor.y * h;
            groundShadow(ctx, p.x - h * .09, p.y - h * .045, w * grounding.spread, h * .11, .28);
            for (const contact of grounding.contacts) {
              const x = rect.x + (flipped ? 1 - contact.x : contact.x) * w;
              const y = rect.y + contact.y * h;
              groundShadow(ctx, x - h * .015, y, h * .065, h * .035, .60);
            }
          } else {
            groundShadow(ctx, p.x, p.y, Math.max(4, w * .48), Math.max(2, w * .17), .53);
          }

          ctx.save();
          ctx.translate(rect.x + (flipped ? w : 0), rect.y);
          if (flipped) ctx.scale(-1, 1);
          ctx.drawImage(silhouette, 0, 0, w, h);
          ctx.restore();
        }
      }
      else if(entity.kind==='deposit'&&this.nature.size){
        const key=entity.buildingCode==='SAWMILL'?(data.civilization==='EGYPT'?'grove-palms':data.civilization==='ZHONGGUO'?'grove-pine':'grove-oak'):entity.buildingCode==='FARM'?'scrub':'rocks';
        const i=this.nature.get(key);if(i){const w=(entity.buildingCode==='SAWMILL'?100:75)*scale,h=w*i.height/i.width;rect={x:p.x-w/2,y:p.y-h,width:w,height:h};ctx.drawImage(i,rect.x,rect.y,w,h);}
      }
      else {
        const { sprite, width } = this.buildingDisplay(entity, data, landmarkScale);
        if (sprite) {
          let houseRect: typeof rect | undefined;
          if (entity.village) {
            const house = this.sprite(entity.civilization ?? data.civilization, 'CIVILIAN_HOUSE', false, entity.era ?? 'feudal');
            if (house) {
              const housePoint = { x: p.x + 56 * scale, y: p.y - 8 * scale };
              houseRect = this.drawSprite(ctx, house, housePoint, 58 * scale);
            }
          }
          rect = this.drawSprite(ctx, sprite, p, width);
          if (houseRect) {
            const top = Math.min(rect.y, houseRect.y);
            const right = Math.max(rect.x + rect.width, houseRect.x + houseRect.width);
            rect = { ...rect, y: top, width: right - rect.x, height: Math.max(rect.y + rect.height, houseRect.y + houseRect.height) - top };
          }
        }
        else {ctx.fillStyle='#a69366';ctx.fillRect(p.x-17*scale,p.y-26*scale,34*scale,28*scale);}
        if (entity.kind === 'city') {
          if (data.terrainUrl) {
            ctx.strokeStyle = '#dbc479';
            ctx.lineWidth = 2 * scale;
            ctx.beginPath();
            ctx.moveTo(rect.x - 8 * scale, p.y);
            ctx.lineTo(rect.x - 8 * scale, rect.y + 10 * scale);
            ctx.stroke();
            ctx.fillStyle = color;
            ctx.fillRect(rect.x - 8 * scale, rect.y + 10 * scale, 18 * scale, 26 * scale);
          } else {
            drawCityFlag(ctx, rect.x - 10 * scale, rect.y - 6 * scale, p.y, scale, color, entity.guildName);
          }
        }
      }
      ctx.globalAlpha=1;
      if(data.labels||selected){
        const label=`${entity.level?`Lv.${entity.level} `:''}${entity.name}`;
        const font=Math.max(10,Math.min(13,12*scale));ctx.font=`600 ${font}px 'Be Vietnam Pro',sans-serif`;
        const tw=Math.min(240,ctx.measureText(label).width)+12,lh=font+9,lx=clamp(p.x-tw/2,2,width-tw-2),ly=rect.y-lh-5;
        if (selected || !actor || !labels.some(box => lx < box.x + box.width && lx + tw > box.x && ly < box.y + box.height && ly + lh > box.y)) {
          rounded(ctx,lx,ly,tw,lh);ctx.fillStyle='#15211ce0';ctx.fill();ctx.strokeStyle=selected?'#ffe4a5':'#c8c6a54d';ctx.lineWidth=1;ctx.stroke();
          ctx.fillStyle = this.rarityColors.get(entity.rarity?.toLowerCase() ?? '') || (entity.kind === 'camp' || entity.kind === 'lair' ? '#efe7cf' : color);
          ctx.textAlign = 'center';
          ctx.fillText(label, lx + tw / 2, ly + font + 2, tw - 8);
          labels.push({ x: lx, y: ly, width: tw, height: lh });
          if (!actor) {
            const x = Math.min(rect.x, lx);
            rect = { x, y: ly, width: Math.max(rect.x + rect.width, lx + tw) - x, height: rect.height + lh + 5 };
          }
        }
      }
      if(rect.y+rect.height>=0&&rect.y<height&&rect.x+rect.width>=0&&rect.x<width)this.button(entity,rect,visible);
    }
    for(const [id,button] of this.buttons)if(!visible.has(id)){button.remove();this.buttons.delete(id);}
    this.element.dataset.objects=String(visible.size);
    if(!this.motion.matches&&entities.some(e=>e.move&&e.move.endsAt>time))this.requestDraw();
  }
  destroy(){this.disposed=true;if(this.frame)cancelAnimationFrame(this.frame);window.clearTimeout(this.terrainMotionTimer);this.buttons.clear();this.element.remove();}
}
