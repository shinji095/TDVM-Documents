import { ATTACKER, headCount, isActive, type Side, type Squad } from '@tdvm/battle-engine';

const ASSETS = '/assets/battle';
const FRAME_WIDTH = 144;
const FRAME_HEIGHT = 124;
const PIVOT_X = 64;
const PIVOT_Y = 116;
const RUN_FRAMES = 6;
const STRIKE_FRAME = RUN_FRAMES + 1;
const POSE_BLEND_MS = 90;
const TURN_MS = 155;
const UNITS = {
  FOOT: { row: 0, size: 1, family: 'regular', stride: 43, runFrames: 6, contact: 95, recoil: 165, reset: 270, end: 390 },
  ARCHER: { row: 1, size: 1, family: 'regular', stride: 43, runFrames: 6, contact: 245, recoil: 245, reset: 365, end: 515 },
  PIKE: { row: 0, size: 1, family: 'extended', stride: 42, runFrames: 4, contact: 150, recoil: 225, reset: 335, end: 440 },
  CAVALRY: { row: 1, size: 1.28, family: 'extended', stride: 76, runFrames: 4, contact: 130, recoil: 215, reset: 320, end: 430 },
  GLADIATOR: { row: 0, size: 1.08, family: 'special', stride: 43, runFrames: 2, contact: 105, recoil: 170, reset: 255, end: 375 },
  ARMORED_KNIGHT: { row: 1, size: 1.36, family: 'special', stride: 78, runFrames: 2, contact: 130, recoil: 210, reset: 310, end: 430 },
  GIANT_CROSSBOW: { row: 2, size: 1.28, family: 'special', stride: 55, runFrames: 2, contact: 190, recoil: 290, reset: 390, end: 495 },
  TREBUCHET: { row: 3, size: 1.43, family: 'special', stride: 65, runFrames: 2, contact: 245, recoil: 365, reset: 470, end: 600 },
} as const;
export type BattleArtCivilization = 'roman' | 'egypt' | 'persia' | 'zhongguo';
type OtherCivilization = Exclude<BattleArtCivilization, 'roman'>;

export function battleCivilization(code?: string): BattleArtCivilization {
  const value = code?.toLowerCase();
  return value === 'egypt' || value === 'persia' || value === 'zhongguo' ? value : 'roman';
}

function civilizationUnit(
  base: (typeof UNITS)[keyof typeof UNITS],
  row: number,
  size: number = base.size,
  contact: number = base.contact,
  recoil: number = base.recoil,
) {
  return { ...base, row, size, contact, recoil, family: 'civilization', runFrames: 2 } as const;
}

const BASIC_CIVILIZATION_UNITS = {
  FOOT: civilizationUnit(UNITS.FOOT, 0),
  PIKE: civilizationUnit(UNITS.PIKE, 1),
  ARCHER: civilizationUnit(UNITS.ARCHER, 2),
  CAVALRY: civilizationUnit(UNITS.CAVALRY, 3),
};
const HERO_UNITS = [civilizationUnit(UNITS.CAVALRY, 0, 1.55), civilizationUnit(UNITS.CAVALRY, 1, 1.55)] as const;
const HERO_RANK = [[0, 0]] as const;
const ANIMALS = [
  civilizationUnit(UNITS.FOOT, 0, 0.86),
  civilizationUnit(UNITS.FOOT, 1, 0.9),
  civilizationUnit(UNITS.FOOT, 2, 1.55),
] as const;
const BANDITS = [
  civilizationUnit(UNITS.FOOT, 0),
  civilizationUnit(UNITS.ARCHER, 1),
  civilizationUnit(UNITS.CAVALRY, 2),
] as const;
const NPC_LEADERS = [
  civilizationUnit(UNITS.CAVALRY, 0, 1.55),
  civilizationUnit(UNITS.FOOT, 1, 1.3),
  civilizationUnit(UNITS.FOOT, 2, 1.3),
] as const;
const NPC_BOSSES = new Set(['BULLDROME', 'KING_OF_WOLVES', 'ELEPHANT_KING', 'ELDERLY_POLITICIAN', 'TRIBAL_CHIEF']);
const CIVILIZATION_SPECIALS = {
  egypt: {
    CHARIOT: civilizationUnit(UNITS.CAVALRY, 4, 1.58),
    ANUBIS_GUARD: civilizationUnit(UNITS.PIKE, 5, 1.12),
  },
  persia: {
    WAR_ELEPHANT: civilizationUnit(UNITS.CAVALRY, 4, 1.85),
    MUSLIM_CAVALIER: civilizationUnit(UNITS.ARMORED_KNIGHT, 5),
  },
  zhongguo: {
    CHU_KO_NU: civilizationUnit(UNITS.ARCHER, 4, 1.10),
    MANGUDAI: civilizationUnit(UNITS.CAVALRY, 5, 1.28, 210, 300),
  },
};
const SPECIAL_CIVILIZATIONS: Readonly<Record<string, BattleArtCivilization>> = {
  CHARIOT: 'egypt', ANUBIS_GUARD: 'egypt',
  WAR_ELEPHANT: 'persia', MUSLIM_CAVALIER: 'persia',
  CHU_KO_NU: 'zhongguo', MANGUDAI: 'zhongguo',
  GLADIATOR: 'roman', ARMORED_KNIGHT: 'roman',
};

export function squadArtCivilization(code: string, fallback: BattleArtCivilization): BattleArtCivilization {
  return Object.prototype.hasOwnProperty.call(SPECIAL_CIVILIZATIONS, code) ? SPECIAL_CIVILIZATIONS[code] : fallback;
}

export function battleSquadCivilization(squad: Squad, fallback: BattleArtCivilization) {
  return squadArtCivilization(squad.code, squad.civilizationCode ? battleCivilization(squad.civilizationCode) : fallback);
}

function monsterSprite(code: string) {
  if (code === 'BULLDROME' || code.includes('BOAR')) return { file: 'animals', row: 0 };
  if (code === 'KING_OF_WOLVES' || code.includes('WOLF')) return { file: 'animals', row: code === 'KING_OF_WOLVES' ? 2 : 1 };
  if (code.includes('ELEPHANT')) return { file: 'leaders', row: 0 };
  if (code === 'ELDERLY_POLITICIAN') return { file: 'leaders', row: 1 };
  if (code === 'TRIBAL_CHIEF') return { file: 'leaders', row: 2 };
  return { file: 'bandits', row: 0 };
}

export function monsterBattlePortrait(code: string) {
  const { file, row } = monsterSprite(code);
  return `/assets/battle/npc/portraits/${file}-${row}.webp`;
}
const FALL_MS = 520;
const RANKS = [
  [0, 0], [-40, -22], [-40, 22], [22, -27],
  [22, 27], [-77, 0], [-67, -43], [-67, 43],
] as const;
const MOUNTED_RANKS = [[0, 0], [-70, -39], [-70, 39], [-133, -8], [-126, 49]] as const;
const SIEGE_RANKS = [[0, 0], [-94, -54], [-94, 54]] as const;
// Shared logical frames: idle, six possible gait poses, strike, then four combat stages.
const EXTENDED_COLUMNS = [0, 1, 2, 3, 4, 0, 0, 6, 5, 6, 7, 0];
const SPECIAL_COLUMNS = [0, 1, 2, 0, 0, 0, 0, 3, 0, 3, 3, 0];
const RANK_METALS = [
  { numeral: 'I', color: '#c3c7cb' },
  { numeral: 'II', color: '#eab57a' },
  { numeral: 'III', color: '#dcecf8' },
  { numeral: 'IV', color: '#fff0b0' },
  { numeral: 'V', color: '#ffc27a' },
] as const;
const FRIENDLY_GROUND = '#64da65';
const ENEMY_GROUND = '#f65d50';
const IMPERIAL_GLOW = '#f0ba3a';

export function isImperialTroop(code: string) {
  return code.endsWith('_IMPERIAL');
}

function rankOf(code: string) {
  if (code === 'GLADIATOR' || code === 'ARMORED_KNIGHT' ||
      Object.values(CIVILIZATION_SPECIALS).some((units) => Object.prototype.hasOwnProperty.call(units, code))) return 4;
  if (code === 'TREBUCHET' || isImperialTroop(code)) return 3;
  if (code === 'GIANT_CROSSBOW' || code.endsWith('_GUARD')) return 2;
  return code.endsWith('_ELITE') ? 1 : 0;
}

export function battleTroopRank(code: string) {
  const index = rankOf(code);
  return { index, ...RANK_METALS[index] };
}

type UnitArt = (typeof UNITS)[keyof typeof UNITS] | ReturnType<typeof civilizationUnit>;
type SquadArt = { unit: UnitArt; atlas: HTMLImageElement };
type Point = { x: number; y: number };
type Palette = { fill: string; edge: string; text: string };
type View = { scale: number; ratio: number; offsetX: number; offsetY: number };
type Badge = { x: number; y: number; width: number; height: number; squadId: number };
type Soldier = Point & {
  squadId: number;
  art: SquadArt;
  side: Side;
  frame: number;
  facing: number;
  lift: number;
  lean: number;
  previousFrame: number;
  poseMix: number;
  fall: number;
};
type Pose = 'idle' | 'run' | 'strike';
type Formation = {
  facing: number;
  heading: number;
  center: Point | null;
  distance: number;
  pose: Pose;
  poseSince: number;
  soldiers: Soldier[];
  strike?: { born: number; facing: number };
  cast?: { born: number; facing: number };
};

function ease(progress: number) {
  const t = Math.min(1, Math.max(0, progress));
  return t * t * (3 - 2 * t);
}

function loadImage(file: string) {
  const image = new Image();
  image.src = ASSETS + '/' + file;
  return image;
}

function ready(image: HTMLImageElement) {
  return image.complete && image.naturalWidth > 0;
}

/** Visual state only. Soldiers are drawn around the squad's interpolated position. */
export class BattleArt {
  private readonly romanAtlases: Partial<Record<'regular' | 'extended' | 'combat', HTMLImageElement>> = {};
  private readonly specialAtlas: HTMLImageElement;
  private heroAtlas: HTMLImageElement | null = null;
  private readonly npcAtlases = new Map<string, HTMLImageElement>();
  private readonly civilizationAtlases = new Map<OtherCivilization, HTMLImageElement>();
  private readonly shadows = [FRIENDLY_GROUND, ENEMY_GROUND].map((glow) => {
    const shadow = document.createElement('canvas');
    shadow.width = shadow.height = 64;
    const context = shadow.getContext('2d')!;
    const gradient = context.createRadialGradient(32, 32, 2, 32, 32, 31);
    gradient.addColorStop(0, glow + 'dc');
    gradient.addColorStop(0.48, glow + 'a6');
    gradient.addColorStop(1, glow + '00');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 64);
    return shadow;
  });
  private readonly motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly formations = new Map<number, Formation>();
  private fallen: Array<{ soldier: Soldier; born: number }> = [];
  private visible: Soldier[] = [];
  private badges: Badge[] = [];
  private lastFrame: number | null = null;

  constructor(private readonly civilizations: readonly [BattleArtCivilization, BattleArtCivilization], private readonly npc = false) {
    this.specialAtlas = loadImage('roman/soldiers-special-siege.webp');
  }

  private artFor(squad: Squad): SquadArt | undefined {
    const art = this.resolveArt(squad);
    return art && ready(art.atlas) ? art : undefined;
  }

  private resolveArt(squad: Squad): SquadArt | undefined {
    if (squad.structure) return undefined;
    const civilization = battleSquadCivilization(squad, this.civilizations[squad.side]);
    if (squad.heroId) {
      this.heroAtlas ??= loadImage('zhongguo/mounted-heroes.webp');
      return { unit: HERO_UNITS[squad.side], atlas: this.heroAtlas };
    }
    if (squad.troopType === 'MONSTER' || (this.npc && squad.side !== ATTACKER)) {
      const art = this.npcArt(squad);
      if (art) return art;
    }
    const lookup = (catalog: Readonly<Record<string, UnitArt>>, code: string) =>
      Object.prototype.hasOwnProperty.call(catalog, code) ? catalog[code] : undefined;
    let unit: UnitArt | undefined;
    let atlas: HTMLImageElement | undefined;
    if (civilization === 'roman' || squad.troopType === 'SIEGE') {
      unit = lookup(UNITS, squad.code) ?? lookup(UNITS, squad.troopType);
      if (unit?.family === 'special') atlas = this.specialAtlas;
      else if (unit?.family === 'regular') {
        atlas = this.romanAtlases.regular ??= loadImage('roman/soldiers-motion.webp');
        this.romanAtlases.combat ??= loadImage('roman/soldiers-combat.webp');
      } else if (unit?.family === 'extended') {
        atlas = this.romanAtlases.extended ??= loadImage('roman/soldiers-pike-cavalry.webp');
      }
    } else {
      unit = lookup(CIVILIZATION_SPECIALS[civilization], squad.code) ?? lookup(BASIC_CIVILIZATION_UNITS, squad.troopType);
      atlas = this.civilizationAtlases.get(civilization);
      if (unit && !atlas) {
        atlas = loadImage(`${civilization}/soldiers.webp`);
        this.civilizationAtlases.set(civilization, atlas);
      }
    }
    return unit && atlas ? { unit, atlas } : undefined;
  }

  /** A crop of the actual idle pose for the compact roster, with its alpha intact. */
  rosterPortrait(squad: Squad): HTMLCanvasElement | undefined {
    const art = this.resolveArt(squad);
    if (!art) return undefined;
    const canvas = document.createElement('canvas');
    const infantry = !squad.heroId && ['FOOT', 'PIKE', 'ARCHER'].includes(squad.troopType);
    const crop = infantry ? 86 : 108;
    canvas.width = canvas.height = crop;
    const context = canvas.getContext('2d');
    if (!context) return undefined;
    const draw = () => context.drawImage(art.atlas, PIVOT_X - crop / 2, art.unit.row * FRAME_HEIGHT + 4, crop, crop, 0, 0, crop, crop);
    if (ready(art.atlas)) draw();
    else art.atlas.addEventListener('load', draw, { once: true });
    return canvas;
  }

  private npcArt(squad: Squad): SquadArt | undefined {
    const { code, troopType } = squad;
    if (!['FOOT', 'PIKE', 'ARCHER', 'CAVALRY', 'MONSTER'].includes(troopType)) return undefined;
    const { file, row } = troopType === 'MONSTER' ? monsterSprite(code)
      : { file: 'bandits', row: troopType === 'ARCHER' ? 1 : troopType === 'CAVALRY' ? 2 : 0 };
    const catalog = file === 'animals' ? ANIMALS : file === 'leaders' ? NPC_LEADERS : BANDITS;
    const unit = code === 'BULLDROME' ? { ...catalog[row], size: 1.55 } : catalog[row];
    let atlas = this.npcAtlases.get(file);
    if (!atlas) {
      atlas = loadImage(`npc/${file}.webp`);
      this.npcAtlases.set(file, atlas);
    }
    return { unit, atlas };
  }

  supports(squad: Squad) {
    return this.artFor(squad) !== undefined;
  }

  private formation(squad: Squad) {
    let formation = this.formations.get(squad.id);
    if (!formation) {
      const facing = squad.side === ATTACKER ? 1 : -1;
      formation = { facing, heading: facing, center: null, distance: 0, pose: 'idle', poseSince: -Infinity, soldiers: [] };
      this.formations.set(squad.id, formation);
    }
    return formation;
  }

  strike(squad: Squad, target: Squad, now: number) {
    const sprite = this.artFor(squad);
    if (!sprite) return null;
    if (squad.heroId) return null;
    const art = sprite.unit;
    const formation = this.formation(squad);
    formation.strike = {
      born: now,
      facing: Math.sign(target.x - squad.x) || formation.facing,
    };
    if ((art.family === 'regular' && !this.combatReady) || this.motion.matches) return null;
    return art.contact;
  }

  cast(hero: Squad, x: number, now: number) {
    if (!this.supports(hero)) return;
    const formation = this.formation(hero);
    formation.cast = { born: now, facing: Math.sign(x - hero.x) || formation.facing };
  }

  update(squads: Squad[], previous: ReadonlyMap<number, Point>, now: number, alpha: number) {
    this.badges = [];
    const elapsed = this.lastFrame === null ? 0 : Math.max(0, now - this.lastFrame);
    this.lastFrame = now;
    const reduced = this.motion.matches;
    const visible: Soldier[] = [];
    for (const squad of squads) {
      const sprite = this.artFor(squad);
      if (!sprite) continue;
      const art = sprite.unit;
      const active = isActive(squad);
      const formation = this.formation(squad);
      const heads = active ? headCount(squad) : 0;
      const siege = squad.troopType === 'SIEGE';
      const mounted = squad.heroId || squad.troopType === 'CAVALRY' || squad.code === 'MUSLIM_CAVALIER';
      const ranks = squad.heroId || NPC_BOSSES.has(squad.code) ? HERO_RANK
        : siege || art.size >= 1.5 ? SIEGE_RANKS : mounted ? MOUNTED_RANKS : RANKS;
      const count = Math.min(heads, Math.ceil(ranks.length * heads / squad.initialQuantity));
      if (!squad.escaped && !reduced) {
        for (const soldier of formation.soldiers.slice(count)) this.fallen.push({ soldier, born: now });
      }
      const before = previous.get(squad.id) ?? squad;
      const dx = squad.x - before.x;
      const dy = squad.y - before.y;
      const hasCombat = art.family !== 'regular' || this.combatReady;
      const strike = formation.strike;
      const cast = formation.cast;
      const casting = cast && now - cast.born < 650;
      const strikeAge = strike ? Math.max(0, now - strike.born) : Infinity;
      const striking = strike && strikeAge < (reduced ? 230 : art.end);
      const moving = !striking && !casting && (dx !== 0 || dy !== 0);
      if (casting) formation.facing = cast.facing;
      else if (striking) formation.facing = strike.facing;
      else if (moving && dx !== 0) formation.facing = Math.sign(dx);
      const turn = Math.min(Math.abs(formation.facing - formation.heading), elapsed * 2 / TURN_MS);
      formation.heading = reduced ? formation.facing : formation.heading + Math.sign(formation.facing - formation.heading) * turn;
      const facing = Math.sign(formation.heading) || formation.facing;
      const centerX = before.x + dx * alpha;
      const centerY = before.y + dy * alpha;
      if (formation.center && moving) {
        // The gait follows ground covered and stops with the squad, even after a slow frame.
        const travelled = Math.hypot(centerX - formation.center.x, centerY - formation.center.y);
        formation.distance = (formation.distance + Math.min(travelled, art.stride * 0.5)) % art.stride;
      }
      formation.center = { x: centerX, y: centerY };
      const pose: Pose = striking || casting ? 'strike' : moving && !reduced ? 'run' : 'idle';
      const changed = pose !== formation.pose;
      if (changed) {
        formation.pose = pose;
        formation.poseSince = now;
      }
      const poseMix = reduced ? 1 : ease((now - formation.poseSince) / POSE_BLEND_MS);
      formation.soldiers = ranks.slice(0, count).map(([x, y], index) => {
        const phase = (formation.distance / art.stride + ((index * 7 + squad.id * 3) % 11) / 11) % 1;
        // The lead soldier lands on the cue. The remaining ranks react over the next few frames.
        const age = strikeAge - (index === 0 ? 0 : 12 + ((index * 23 + squad.id * 11) % 63));
        let frame = pose === 'run' ? 1 + Math.floor(phase * art.runFrames) : 0;
        if (casting) frame = STRIKE_FRAME;
        else if (striking) {
          if (reduced || !hasCombat) frame = STRIKE_FRAME;
          else if (age >= 0) {
            const stage = age < art.contact ? (squad.troopType === 'ARCHER' && age >= 105 ? 1 : 0)
              : age < art.recoil ? 1 : age < art.reset ? 2 : 3;
            frame = STRIKE_FRAME + 1 + stage;
          }
        }
        const last = formation.soldiers[index];
        const previousFrame = changed ? last?.frame ?? frame : last?.previousFrame ?? frame;
        const lift = pose === 'run' && !siege ? (mounted ? 3 : 1.2) * Math.sin(phase * Math.PI * 2) ** 2 * poseMix : 0;
        const lean = pose === 'run' && !siege ? (mounted ? 0.025 : 0.035) * poseMix : 0;
        return {
          squadId: squad.id, art: sprite, side: squad.side, facing, frame, previousFrame, poseMix, lift, lean, fall: 0,
          x: centerX + x * (squad.side === ATTACKER ? 1 : -1),
          y: centerY + y,
        };
      });
      visible.push(...formation.soldiers);
    }

    this.fallen = this.fallen.filter(({ born }) => !reduced && now - born < FALL_MS);
    for (const { soldier, born } of this.fallen) visible.push({ ...soldier, fall: Math.max(0.001, (now - born) / FALL_MS) });
    this.visible = visible.sort((a, b) => a.y - b.y);
  }

  private spriteScale(scale: number, ratio: number) {
    return Math.max(0.19 * ratio, Math.min(0.68 * ratio, scale * 0.94));
  }

  /** Pick visible bodies in paint order, with a small margin for narrow sprites. */
  squadAt(px: number, py: number, view: View) {
    for (const badge of this.badges) {
      if (Math.abs(px - badge.x) <= badge.width / 2 && py >= badge.y && py <= badge.y + badge.height) return badge.squadId;
    }
    const { scale, ratio, offsetX, offsetY } = view;
    const base = this.spriteScale(scale, ratio);
    for (let i = this.visible.length - 1; i >= 0; i--) {
      const soldier = this.visible[i];
      if (soldier.fall) continue;
      const unit = base * soldier.art.unit.size;
      const x = soldier.x * scale + offsetX;
      const y = soldier.y * scale + offsetY;
      if (Math.abs(px - x) <= (soldier.art.unit.size >= 1.28 ? 40 : 23) * unit + 2 * ratio
        && py >= y - (94 + soldier.lift) * unit && py <= y + 5 * ratio) return soldier.squadId;
    }
    return null;
  }

  drawSoldiers(context: CanvasRenderingContext2D, { scale, ratio, offsetX, offsetY }: View, mySide: Side) {
    const base = this.spriteScale(scale, ratio);
    for (const soldier of this.visible) {
      if (soldier.fall) continue;
      const unit = base * soldier.art.unit.size;
      const spread = (soldier.art.unit.size >= 1.28 ? 46 : 30) * unit;
      const x = soldier.x * scale + offsetX;
      const y = soldier.y * scale + offsetY;
      context.drawImage(this.shadows[soldier.side === mySide ? 0 : 1], x - spread, y - 10 * unit, spread * 2, 24 * unit);
    }
    for (const soldier of this.visible) {
      const unit = base * soldier.art.unit.size;
      const x = soldier.x * scale + offsetX;
      const y = soldier.y * scale + offsetY;
      context.save();
      context.translate(x, y);
      const opacity = 1 - soldier.fall ** 2;
      context.globalAlpha = opacity;
      context.fillStyle = '#10150c73';
      context.beginPath();
      context.ellipse(0, 0, (soldier.art.unit.size >= 1.28 ? 30 : 15) * unit, 3.2 * unit, 0, 0, Math.PI * 2);
      context.fill();
      context.translate(0, -soldier.lift * unit);
      context.scale(unit * soldier.facing, unit);
      context.rotate(soldier.lean);
      if (soldier.fall) context.rotate(-ease(soldier.fall * 2.1) * Math.PI * 0.47);
      if (soldier.poseMix < 1 && soldier.previousFrame !== soldier.frame) {
        context.globalAlpha = opacity * (1 - soldier.poseMix);
        this.drawFrame(context, soldier.art, soldier.previousFrame);
        context.globalAlpha = opacity * soldier.poseMix;
      }
      this.drawFrame(context, soldier.art, soldier.frame);
      context.restore();
    }
  }

  private get combatReady() {
    const image = this.romanAtlases.combat;
    return image !== undefined && ready(image);
  }

  private drawFrame(context: CanvasRenderingContext2D, { unit: art, atlas }: SquadArt, frame: number) {
    const combat = frame > STRIKE_FRAME;
    const image = art.family === 'regular' && combat ? this.romanAtlases.combat : atlas;
    if (!image) return;
    const column = art.family === 'special' || art.family === 'civilization' ? (SPECIAL_COLUMNS[frame] ?? 0)
      : art.family === 'extended' ? (EXTENDED_COLUMNS[frame] ?? 0)
      : combat ? frame - STRIKE_FRAME - 1 : frame;
    context.drawImage(image, column * FRAME_WIDTH, art.row * FRAME_HEIGHT,
      FRAME_WIDTH, FRAME_HEIGHT, -PIVOT_X, -PIVOT_Y, FRAME_WIDTH, FRAME_HEIGHT);
  }

  drawBanner(context: CanvasRenderingContext2D, x: number, y: number, radius: number, ratio: number, palette: Palette, squad: Squad, selected: boolean, count: string) {
    const metal = RANK_METALS[rankOf(squad.code)];
    const imperial = isImperialTroop(squad.code);
    const boss = NPC_BOSSES.has(squad.code);
    const label = boss ? squad.name ?? squad.code
      : squad.heroId || squad.troopType === 'MONSTER' ? count : `${metal.numeral} · ${count}`;
    const height = (squad.heroId ? 23 : 17) * ratio;
    context.save();
    context.font = `700 ${11 * ratio}px 'Be Vietnam Pro', system-ui, sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    const width = Math.max(37 * ratio, context.measureText(label).width + 23 * ratio);
    const badge: Badge = { x, y: y + radius * 0.6 + 8 * ratio, width, height, squadId: squad.id };
    const leftEdge = width / 2 + 3 * ratio;
    const rightEdge = context.canvas.width - leftEdge;
    badge.x = Math.max(leftEdge, Math.min(rightEdge, badge.x));
    for (const other of this.badges) {
      const overlapX = (width + other.width) / 2 + 3 * ratio - Math.abs(badge.x - other.x);
      if (overlapX > 0 && Math.abs(badge.y - other.y) < height + 2 * ratio) {
        const next = badge.x + (badge.x < other.x ? -1 : 1) * overlapX;
        if (next >= leftEdge && next <= rightEdge) badge.x = next;
        else badge.y = other.y + other.height + 2 * ratio;
      }
    }
    this.badges.push(badge);
    context.translate(badge.x, badge.y);
    context.fillStyle = '#111b19f0';
    context.strokeStyle = selected ? '#fff5df' : imperial ? IMPERIAL_GLOW : palette.edge;
    context.lineWidth = (selected ? 1.5 : 1) * ratio;
    context.beginPath();
    context.roundRect(-width / 2, 0, width, height, 3 * ratio);
    context.fill();
    if (imperial) {
      context.shadowColor = IMPERIAL_GLOW;
      context.shadowBlur = 8 * ratio;
    }
    context.stroke();
    context.shadowBlur = 0;

    // A shield for infantry or an arrow for archers, visible even at phone scale.
    const markX = -width / 2 + 9 * ratio;
    context.fillStyle = palette.edge;
    context.strokeStyle = palette.edge;
    context.beginPath();
    if (squad.troopType === 'FOOT') {
      context.moveTo(markX - 3.5 * ratio, 4 * ratio);
      context.lineTo(markX + 3.5 * ratio, 4 * ratio);
      context.lineTo(markX + 3 * ratio, 10 * ratio);
      context.lineTo(markX, 13 * ratio);
      context.lineTo(markX - 3 * ratio, 10 * ratio);
      context.fill();
    } else if (squad.troopType === 'PIKE') {
      context.moveTo(markX, 4 * ratio);
      context.lineTo(markX + 3 * ratio, 8 * ratio);
      context.lineTo(markX, 10 * ratio);
      context.lineTo(markX - 3 * ratio, 8 * ratio);
      context.fill();
      context.fillRect(markX - ratio / 2, 8 * ratio, ratio, 5 * ratio);
    } else if (squad.troopType === 'CAVALRY') {
      context.moveTo(markX - 3 * ratio, 13 * ratio);
      context.lineTo(markX - 2 * ratio, 7 * ratio);
      context.lineTo(markX + ratio, 4 * ratio);
      context.lineTo(markX + 4 * ratio, 8 * ratio);
      context.lineTo(markX + 3 * ratio, 10 * ratio);
      context.lineTo(markX, 9 * ratio);
      context.lineTo(markX + ratio, 13 * ratio);
      context.fill();
    } else if (squad.heroId || boss) {
      context.font = `700 ${13 * ratio}px system-ui, sans-serif`;
      context.fillText('★', markX, height / 2);
      context.font = `700 ${11 * ratio}px 'Be Vietnam Pro', system-ui, sans-serif`;
    } else if (squad.troopType === 'MONSTER') {
      context.arc(markX, 8 * ratio, 2.5 * ratio, 0, Math.PI * 2);
      context.fill();
    } else if (squad.troopType === 'SIEGE') {
      context.strokeRect(markX - 3.5 * ratio, 5 * ratio, 7 * ratio, 4 * ratio);
      context.fillRect(markX - 3.5 * ratio, 11 * ratio, 2 * ratio, 2 * ratio);
      context.fillRect(markX + 1.5 * ratio, 11 * ratio, 2 * ratio, 2 * ratio);
    } else {
      context.moveTo(markX - 3 * ratio, 12 * ratio);
      context.lineTo(markX + 3 * ratio, 5 * ratio);
      context.lineTo(markX - ratio, 5 * ratio);
      context.moveTo(markX + 3 * ratio, 5 * ratio);
      context.lineTo(markX + 3 * ratio, 9 * ratio);
      context.stroke();
    }
    context.fillStyle = metal.color;
    context.fillText(label, 5 * ratio, height / 2);
    context.fillStyle = palette.edge;
    const share = Math.min(1, squad.hpPool / (squad.initialQuantity * squad.unitHp));
    context.fillRect(-width / 2 + 3 * ratio, height - 2 * ratio, (width - 6 * ratio) * share, ratio);
    if (squad.heroId && squad.maxMp) {
      context.fillStyle = '#81b6ff';
      context.fillRect(-width / 2 + 3 * ratio, height - 4 * ratio,
        (width - 6 * ratio) * Math.min(1, (squad.mp ?? 0) / squad.maxMp), ratio);
    }
    context.restore();
  }
}
