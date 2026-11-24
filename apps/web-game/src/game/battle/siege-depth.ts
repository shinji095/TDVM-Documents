import { CZ_HIGHLANDS_LANDMARKS, CZ_HIGHLANDS_STAIRS, CZ_TERRAIN_PLATE, czStairPoint, type BattleRules } from '@tdvm/battle-engine';

type XY = [number, number];
type Vertex = { x: number; y: number; depth: number };
type Face = { outline: Vertex[]; left: number; right: number; top: number; bottom: number; back: number; front: number; landmark: number };
type View = { scale: number; offsetX: number; offsetY: number };

// Coordinates are on a 1200 × 720 projection of the actual Kamixin painting.
// Walls are surveyed at the crown, with height down to the stone foot. The depths
// describe ground contact, not roof height. Breaks deliberately leave the stairs open.
const TILE = 72;
const STRIDE = 18;
const tileIndex = (x: number, y: number) => Math.floor(y / TILE) * STRIDE + Math.floor(x / TILE);
const tiles = new Map<number, Set<Face>>();

function face(points: XY[], depths: number | number[], landmark = -1) {
  const outline = points.map(([x, y], i) => ({ x, y, depth: typeof depths === 'number' ? depths : depths[i] }));
  const xs = points.map(([x]) => x), ys = points.map(([, y]) => y), ds = outline.map(v => v.depth);
  const f = { outline, left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys),
    back: Math.min(...ds), front: Math.max(...ds), landmark };
  for (let row = Math.floor(f.top / TILE); row <= Math.floor(f.bottom / TILE); row++) {
    for (let col = Math.floor(f.left / TILE); col <= Math.floor(f.right / TILE); col++) {
      const key = row * STRIDE + col;
      if (!tiles.has(key)) tiles.set(key, new Set());
      tiles.get(key)!.add(f);
    }
  }
}

// A short crown and its two faces form a closed section even where it turns vertically on screen.
function wall(nodes: XY[], height: number, halfWidth: number) {
  const sections = nodes.map(([x, y], i) => {
    const before = nodes[Math.max(0, i - 1)], after = nodes[Math.min(nodes.length - 1, i + 1)];
    const dx = after[0] - before[0], dy = after[1] - before[1], span = Math.hypot(dx, dy) || 1;
    const nx = -dy / span * halfWidth, ny = dx / span * halfWidth * .55;
    return [[x + nx, y + ny], [x - nx, y - ny]] as [XY, XY];
  });
  const side = (a: XY, b: XY) => {
    const aBase = a[1] + height, bBase = b[1] + height;
    face([a, b, [b[0], bBase], [a[0], aBase]], [aBase, bBase, bBase, aBase]);
  };
  for (let i = 1; i < sections.length; i++) {
    const [a, b] = sections[i - 1], [c, d] = sections[i];
    const crown = [a, c, d, b];
    face(crown, crown.map(p => p[1] + height));
    // Only the side facing the camera contributes stone beneath the crown.
    const front = a[1] + c[1] >= b[1] + d[1];
    side(front ? a : b, front ? c : d);
    if (i === 1) side(a, b);
    if (i === sections.length - 1) side(c, d);
  }
  // Broad square posts close the ends of the wall rather than the passage.
  for (const i of [0, nodes.length - 1]) {
    const [x, y] = nodes[i], w = halfWidth + 1.8;
    face([[x-w,y-3],[x+w,y-3],[x+w,y+height],[x-w,y+height]], y+height);
  }
}

// Outer ring, north-west, north-east, south-east, south-west.
wall([[129,323],[132,275],[146,228],[161,201],[183,179],[214,156],[264,137],[319,117],[377,102],[445,95],[525,94],[610,93],[666,90]], 23, 4.7);
wall([[780,93],[825,106],[876,121],[931,139],[976,158],[1006,180],[1029,209],[1044,232],[1051,243]], 21, 4.7);
wall([[1056,296],[1061,340],[1057,378],[1042,416],[1014,456],[979,480],[937,503],[876,522],[811,541],[719,554],[641,560],[585,559],[535,558],[505,551]], 25, 4.8);
wall([[132,391],[142,417],[164,449],[197,482],[242,509],[291,531],[342,544],[382,547]], 24, 4.8);
// Retaining wall and parapet around the raised court.
wall([[274,276],[280,252],[291,235],[310,217],[330,204],[364,189],[400,175],[464,164],[511,164],[549,160]], 23, 4.2);
wall([[643,160],[679,162],[727,165],[765,173],[801,181],[847,199],[865,210],[888,236],[905,259],[914,276]], 23, 4.2);
wall([[913,306],[916,330],[910,356],[901,378],[888,393],[861,411],[814,431],[770,443],[735,446],[695,447],[651,444]], 27, 4.5);
wall([[551,444],[518,447],[473,446],[430,445],[391,436],[355,425],[325,412],[303,396],[284,380],[274,356],[270,326],[274,306]], 28, 4.5);
// Low curbs above the treads. Below the near curb, the flank stair has a
// triangular retaining face down to the exterior road, even at its level landing.
for (const stair of CZ_HIGHLANDS_STAIRS) {
  for (const side of [-1, 1]) {
    const toe = czStairPoint(stair, 0, side), head = czStairPoint(stair, 1, side);
    const crown: XY[] = [[toe.x, toe.y - stair.railHeight], [head.x, head.y - stair.railHeight]];
    if (stair.apronX) crown.push([head.x + stair.apronX, head.y - stair.railHeight]);
    wall(crown, stair.railHeight, stair.apronX ? 1.6 : 2.1);
    if (side === 1 && stair.apronX) {
      const end = head.x + stair.apronX;
      face([[toe.x, toe.y], [head.x, head.y], [end, head.y], [end, toe.y]], toe.y);
    }
  }
}

function tower(cx: number, top: number, foot: number, id: number) {
  const d = (x: number) => foot - Math.abs(x) * .31;
  const crown: XY[] = [[-24,11],[-20,8],[-16,8],[-15,5],[-9,5],[-6,2],[-1,0],[4,2],[6,4],[12,4],[15,7],[20,7],[24,10],
    [24,17],[20,20],[22,foot-top-10],[25,foot-top-7],[22,foot-top-3],[5,foot-top],[0,foot-top+2],[-9,foot-top-1],[-25,foot-top-8],[-21,20],[-24,17]];
  face(crown.map(([x,y]) => [cx+x,top+y]), crown.map(([x]) => d(x)), id);
}
tower(438,199,267,1); tower(751,199,267,2); tower(427,333,405,3); tower(763,333,405,4);
// The basilica has a diamond-shaped courtyard. Each curtain occludes only up
// to its own base, so soldiers can pass the near corners on either side.
face([[524,276],[595,234],[598,236],[527,280],[527,301],[524,300]],
  [301,259,259,301,301,301],0);
face([[594,234],[598,232],[665,273],[665,298],[594,258]],
  [258,258,298,298,258],0);
face([[553,254],[563,240],[568,242],[596,253],[610,267],[610,290],[585,307],[554,289]],
  [286,286,287,297,292,292,307,289],0);
face([[524,274],[530,271],[597,311],[598,342],[593,342],[524,302]],
  [302,302,343,343,342,302],0);
face([[595,313],[661,272],[666,274],[666,300],[596,343]],
  [343,300,300,300,343],0);

function inFront(f: Face, foot: number): Vertex[] {
  if (foot >= f.front) return [];
  if (foot < f.back) return f.outline;
  const out: Vertex[] = [];
  let prev = f.outline[f.outline.length - 1];
  for (const next of f.outline) {
    if ((prev.depth > foot) !== (next.depth > foot)) {
      const t = (foot - prev.depth) / (next.depth - prev.depth);
      out.push({ x: prev.x + (next.x - prev.x) * t, y: prev.y + (next.y - prev.y) * t, depth: foot });
    }
    if (next.depth > foot) out.push(next);
    prev = next;
  }
  return out;
}

function inside(p: Vertex[], x: number, y: number) {
  let odd = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i], b = p[j];
    if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) odd = !odd;
  }
  return odd;
}

export class SiegeDepth {
  enabled = true;
  private readonly hidden = new Set<number>();
  private readonly worldPerX: number;
  private readonly worldPerY: number;

  constructor(rules: Pick<BattleRules, 'width' | 'height'>) {
    this.worldPerX = rules.width / CZ_TERRAIN_PLATE.width;
    this.worldPerY = rules.height / CZ_TERRAIN_PLATE.height;
  }

  /** Buildings become low rubble on the same frame as the background swaps. */
  ruinsMask = 0;

  setRuins(indices: Iterable<number>) {
    this.hidden.clear();
    this.ruinsMask = 0;
    for (const i of indices) {
      this.hidden.add(i);
      this.ruinsMask |= 1 << i;
    }
  }

  hasRubbleAt(u: number, v: number) {
    for (const index of this.hidden) {
      const r = CZ_HIGHLANDS_LANDMARKS[index];
      if (u >= r.left / 1000 && u <= r.right / 1000 && v >= r.top / 1000 && v <= r.bottom / 1000) return true;
    }
    return false;
  }

  private covers(f: Face, foot: number) { return foot < f.front && !this.hidden.has(f.landmark); }

  occludes(worldX: number, worldY: number, worldFootY: number) {
    if (!this.enabled) return false;
    const x = worldX / this.worldPerX, y = worldY / this.worldPerY, foot = worldFootY / this.worldPerY;
    for (const f of tiles.get(tileIndex(x, y)) ?? []) {
      if (this.covers(f, foot) && x >= f.left && x <= f.right && y >= f.top && y <= f.bottom && inside(inFront(f, foot),x,y)) return true;
    }
    return false;
  }

  /** Called inside the actor's own save/restore. Clips only overlapping foreground stone. */
  clip(c: CanvasRenderingContext2D, view: View, worldX: number, worldY: number, radius: number) {
    if (!this.enabled) return;
    const zoomX = view.scale * this.worldPerX, zoomY = view.scale * this.worldPerY;
    const foot = worldY / this.worldPerY, x = worldX / this.worldPerX;
    const left = x - radius / zoomX, right = x + radius / zoomX;
    const top = foot - radius / zoomY, bottom = foot + radius * .5 / zoomY;
    const seen = new Set<Face>();
    for (let row = Math.max(0,Math.floor(top / TILE)); row <= Math.min(10,Math.floor(bottom / TILE)); row++) {
      for (let col = Math.max(0,Math.floor(left / TILE)); col <= Math.min(16,Math.floor(right / TILE)); col++) {
        const entries = tiles.get(row * STRIDE + col);
        if (!entries) continue;
        for (const f of entries) {
          if (seen.has(f) || !this.covers(f, foot) || left > f.right || right < f.left || top > f.bottom || bottom < f.top) continue;
          seen.add(f);
          const outline = inFront(f, foot);
          if (outline.length < 3) continue;
          c.beginPath();
          c.rect(view.offsetX + left * zoomX - 2, view.offsetY + top * zoomY - 2, (right-left)*zoomX+4, (bottom-top)*zoomY+4);
          for (let i = 0; i < outline.length; i++) {
            const px = view.offsetX + outline[i].x * zoomX, py = view.offsetY + outline[i].y * zoomY;
            if (i === 0) c.moveTo(px,py); else c.lineTo(px,py);
          }
          c.closePath();
          c.clip('evenodd');
        }
      }
    }
  }
}
