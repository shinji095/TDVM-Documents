import { battleAssetUrl } from './battle-asset-url';
import { BattleGround, type GroundSample } from './battle-ground';
import { drawCastShadow, drawGroundedFrame, groundedFrame, FRAME_WIDTH, FRAME_HEIGHT, type GroundedFrame } from './battle-frames';
import type { SiegeDepth } from './siege-depth';
import { MarchTrail, rankPosition } from './march-formation';
import { ATTACKER, headCount, isActive, type BattleRules, type Side, type Squad } from '@tdvm/battle-engine';
import { actionColumn, axialView, fieldBearing, turningHeading, attackMotion, BATTLE_MOTION, hitMotion, locomotionPhase, battlePose, plantedStep, smoothStep } from './battle-motion';

const ASSETS = '/assets/battle';
const PIVOT_X = 64;
const RUN_FRAMES = 6;
const STRIKE_FRAME = RUN_FRAMES + 1;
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
type UnitArt = {
  row: number;
  size: number;
  family: 'regular' | 'extended' | 'special' | 'civilization' | 'hero' | 'sequence';
  stride: number;
  runFrames: number;
  contact: number;
  recoil: number;
  reset: number;
  end: number;
};

export function battleCivilization(code?: string): BattleArtCivilization {
  const value = code?.toLowerCase();
  return value === 'egypt' || value === 'persia' || value === 'zhongguo' ? value : 'roman';
}

function civilizationUnit(
  base: UnitArt,
  row: number,
  size: number = base.size,
  contact: number = base.contact,
  recoil: number = base.recoil,
): UnitArt {
  return { ...base, row, size, contact, recoil, family: 'civilization', runFrames: 2 };
}

const BASIC_CIVILIZATION_UNITS = {
  FOOT: civilizationUnit(UNITS.FOOT, 0),
  PIKE: civilizationUnit(UNITS.PIKE, 1),
  ARCHER: civilizationUnit(UNITS.ARCHER, 2),
  CAVALRY: civilizationUnit(UNITS.CAVALRY, 3),
};
export const BATTLE_HERO_IDENTITIES = {
  roman: { row: 0, color: '#bc5949', label: 'La Mã' },
  egypt: { row: 1, color: '#45b5bf', label: 'Ai Cập' },
  persia: { row: 2, color: '#b889d1', label: 'Ba Tư' },
  zhongguo: { row: 3, color: '#7bbd90', label: 'Trung Hoa' },
} as const;
const HERO_UNITS = Object.fromEntries(Object.entries(BATTLE_HERO_IDENTITIES).map(([civilization, identity]) => [
  civilization, { ...UNITS.CAVALRY, row: identity.row, size: 1.55, family: 'hero',
    contact: 190, recoil: 265, reset: 440, end: 550 },
])) as Record<BattleArtCivilization, UnitArt>;
const INFANTRY_UNITS = Object.fromEntries(Object.entries(BATTLE_HERO_IDENTITIES).map(([civilization, identity]) => [
  civilization, { ...UNITS.FOOT, row: identity.row, family: 'sequence', runFrames: 4,
    contact: 155, recoil: 230, reset: 375, end: 475 },
])) as Record<BattleArtCivilization, UnitArt>;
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
  { ...civilizationUnit(UNITS.CAVALRY, 0, 1.55, 190, 285), reset: 390, end: 540 },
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

type SquadArt = { unit: UnitArt; atlas: HTMLImageElement };
type Point = { x: number; y: number };
type Palette = { fill: string; edge: string; text: string };
type View = { scale: number; ratio: number; offsetX: number; offsetY: number };
type Badge = { x: number; y: number; width: number; height: number; squadId: number };
type Soldier = Point & {
  squadId: number;
  art: SquadArt;
  side: Side;
  phase: number;
  support?: ReturnType<typeof plantedStep>;
  idle: number;
  surface: GroundSample;
  pose: GroundedFrame;
  slash: number;
  impact: number;
  facing: number;
  heading: number;
  bearing: number;
  axial: boolean;
  lift: number;
  lean: number;
  width: number;
  shiftX: number;
  shiftY: number;
  gait: number;
  standard?: BattleArtCivilization;
  detour?: Point;
  fall: number;
};
type Formation = {
  facing: number;
  trail: MarchTrail;
  soldiers: Soldier[];
  strike?: { contact?: number; born: number; facing: number; direction: Point };
  cast?: { born: number; facing: number };
  hits: Array<{ born: number; x: number; y: number }>;
};

function motionFor(squad: Squad) {
  if (squad.troopType === 'SIEGE') return BATTLE_MOTION.siege;
  if (squad.code.includes('ELEPHANT') || squad.code === 'CHARIOT') return BATTLE_MOTION.heavy;
  if (squad.heroId || squad.troopType === 'CAVALRY' || squad.code === 'MUSLIM_CAVALIER') return BATTLE_MOTION.rider;
  if (squad.troopType === 'MONSTER' && /WOLF|WOLVES|BOAR|BULLDROME/.test(squad.code)) return BATTLE_MOTION.beast;
  return BATTLE_MOTION.foot;
}

function rankLag(index: number, squadId: number) {
  return index === 0 ? 0 : 12 + ((index * 23 + squadId * 11) % 54);
}

function loadImage(file: string) {
  const image = new Image();
  image.src = battleAssetUrl(ASSETS + '/' + file);
  return image;
}

function ready(image: HTMLImageElement) {
  return image.complete && image.naturalWidth > 0;
}

function softStamp(center: string, middle: string, edge: string) {
  const stamp = document.createElement('canvas');
  stamp.width = stamp.height = 36;
  const c = stamp.getContext('2d')!;
  const shade = c.createRadialGradient(18, 18, 1, 18, 18, 17);
  shade.addColorStop(0, center);
  shade.addColorStop(.45, middle);
  shade.addColorStop(1, edge);
  c.fillStyle = shade;
  c.fillRect(0, 0, 36, 36);
  return stamp;
}

/** Visual state only. Soldiers are drawn around the squad's interpolated position. */
export class BattleArt {
  private readonly romanAtlases: Partial<Record<'regular' | 'extended' | 'combat', HTMLImageElement>> = {};
  private readonly specialAtlas: HTMLImageElement;
  private heroAtlas: HTMLImageElement | null = null;
  private turnAtlas?: HTMLImageElement;
  private readonly bearingSheets = new Map<string, HTMLImageElement>();
  private infantryAtlas: HTMLImageElement | null = null;
  private readonly npcAtlases = new Map<string, HTMLImageElement>();
  private readonly civilizationAtlases = new Map<OtherCivilization, HTMLImageElement>();
  private readonly shadowLayer = document.createElement('canvas');
  private readonly shadows = this.shadowLayer.getContext('2d')!;
  private readonly contactShadow = softStamp('#252319e8', '#302c218a', '#302c2100');
  private readonly dustStamp = softStamp('#bfa578', '#b19a72b3', '#b19a7200');
  private footprints: Array<{ x: number; y: number; born: number; size: number; drift: number; shade: number }> = [];
  private readonly motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly formations = new Map<number, Formation>();
  private fallen: Array<{ soldier: Soldier; born: number }> = [];
  private visible: Soldier[] = [];
  private badges: Badge[] = [];
  private lastFrame: number | null = null;

  constructor(
    private readonly civilizations: readonly [BattleArtCivilization, BattleArtCivilization],
    private readonly npc: boolean,
    private readonly compactScale: boolean,
    private readonly ground: BattleGround,
    private readonly depth?: SiegeDepth,
    private readonly mySide: Side = ATTACKER,
  ) {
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
      this.heroAtlas ??= loadImage('heroes/commanders-actions.webp');
      return { unit: HERO_UNITS[civilization], atlas: this.heroAtlas };
    }
    if (squad.troopType === 'MONSTER' || (this.npc && squad.side !== ATTACKER)) {
      const art = this.npcArt(squad);
      if (art) return art;
    }
    if (squad.troopType === 'FOOT' && !Object.prototype.hasOwnProperty.call(SPECIAL_CIVILIZATIONS, squad.code)) {
      this.infantryAtlas ??= loadImage('heroes/infantry-actions.webp');
      return { unit: INFANTRY_UNITS[civilization], atlas: this.infantryAtlas };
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
    const draw = () => {
      if (art.unit.family === 'hero' || art.unit.family === 'sequence') {
        const cellWidth = art.atlas.naturalWidth / 16, cellHeight = art.atlas.naturalHeight / 4;
        context.drawImage(art.atlas, 0, art.unit.row * cellHeight, cellWidth, cellHeight, 0, 0, crop, crop);
      } else context.drawImage(art.atlas, PIVOT_X - crop / 2, art.unit.row * FRAME_HEIGHT + 4, crop, crop, 0, 0, crop, crop);
    };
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
    const unit = code === 'BULLDROME' ? { ...catalog[row], size: 1.28 }
      : code === 'WILD_ELEPHANT' ? { ...catalog[row], size: 1.23 } : catalog[row];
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
      formation = { facing, trail: new MarchTrail(facing), soldiers: [], hits: [] };
      this.formations.set(squad.id, formation);
    }
    return formation;
  }

  strike(squad: Squad, target: Squad, now: number, contact?: number) {
    const sprite = this.artFor(squad);
    if (!sprite) return null;
    const art = sprite.unit;
    const formation = this.formation(squad);
    const dx = target.x - squad.x, dy = target.y - squad.y;
    const length = Math.hypot(dx, dy) || 1;
    formation.strike = {
      direction: { x: dx / length, y: dy / length }, born: now, contact,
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

  impact(squad: Squad, from: Squad, now: number) {
    if (!this.supports(squad) || this.motion.matches) return;
    const dx = squad.x - from.x;
    const dy = squad.y - from.y;
    const length = Math.hypot(dx, dy) || 1;
    const hits = this.formation(squad).hits;
    hits.push({ born: now, x: dx / length, y: dy / length });
    hits.sort((a, b) => a.born - b.born);
    if (hits.length > 24) hits.shift();
  }

  update(squads: Squad[], previous: ReadonlyMap<number, Point>, now: number, alpha: number, terrain?: BattleRules) {
    this.badges = [];
    const elapsed = this.lastFrame === null ? 0 : Math.min(45, Math.max(0, now - this.lastFrame));
    this.lastFrame = now;
    const reduced = this.motion.matches;
    const visible: Soldier[] = [];
    this.footprints = reduced ? [] : this.footprints.filter(p => now - p.born < 460);
    for (const squad of squads) {
      const sprite = this.artFor(squad);
      if (!sprite) continue;
      const art = sprite.unit;
      const motion = motionFor(squad);
      const heavy = motion === BATTLE_MOTION.heavy;
      const active = isActive(squad);
      const formation = this.formation(squad);
      const heads = active ? headCount(squad) : 0;
      const siege = squad.troopType === 'SIEGE';
      const ranged = squad.troopType === 'ARCHER' || squad.code === 'MANGUDAI' || siege;
      const mounted = squad.heroId || squad.troopType === 'CAVALRY' || squad.code === 'MUSLIM_CAVALIER';
      const ranks = squad.heroId || NPC_BOSSES.has(squad.code) ? HERO_RANK
        : siege || heavy ? SIEGE_RANKS : mounted ? MOUNTED_RANKS : RANKS;
      const count = Math.min(heads, Math.ceil(ranks.length * heads / squad.initialQuantity));
      if (!squad.escaped && !reduced) {
        const born = formation.hits.find(hit => hit.born >= now)?.born ?? now;
        for (const soldier of formation.soldiers.slice(count)) this.fallen.push({ soldier, born });
      }
      const before = previous.get(squad.id) ?? squad;
      const dx = squad.x - before.x;
      const dy = squad.y - before.y;
      const standard = squad.heroId ? battleSquadCivilization(squad, this.civilizations[squad.side]) : undefined;
      const hasCombat = art.family !== 'regular' || this.combatReady;
      const strike = formation.strike;
      const cast = formation.cast;
      const casting = cast && now - cast.born < (reduced ? 230 : 540);
      const strikeAge = strike ? Math.max(0, now - strike.born) : Infinity;
      const striking = strike && strikeAge < (reduced ? 230 : art.end + 66);
      const moving = dx !== 0 || dy !== 0;
      const civ = battleSquadCivilization(squad, this.civilizations[squad.side]);
      const hasTurns = (civ === 'roman' || civ === 'egypt') && (art.family === 'hero' || art.family === 'sequence');
      const bearingFile = civ === 'roman' && art.family === 'extended' &&
        (squad.troopType === 'PIKE' || squad.troopType === 'CAVALRY') ? squad.troopType.toLowerCase() + (squad.side === this.mySide ? '-ally' : '') : undefined;
      if (bearingFile && !this.bearingSheets.has(bearingFile))
        this.bearingSheets.set(bearingFile, loadImage(`roman/${bearingFile}-bearings.webp`));
      const sheet = bearingFile ? this.bearingSheets.get(bearingFile) : undefined;
      const directional = sheet && ready(sheet);
      if (hasTurns) this.turnAtlas ??= loadImage('heroes/directional-actions.webp');
      if (casting) formation.facing = cast.facing;
      else if (striking) formation.facing = strike.facing;
      else if (moving && Math.abs(dx) >= Math.max(1, Math.abs(dy) * .32)) formation.facing = Math.sign(dx);
      const centerX = before.x + dx * alpha;
      const centerY = before.y + dy * alpha;
      const stride = art.stride * motion.stride;
      const center = { x: centerX, y: centerY };
      const march = formation.trail.update(center, striking ? strike.direction : undefined, elapsed);
      formation.hits = formation.hits.filter(hit => now - hit.born < motion.recover);
      const hit = formation.hits.filter(hit => hit.born <= now).pop();
      const recoil = !reduced && hit ? hitMotion(now - hit.born, motion.recover) * motion.recoil : 0;
      const spacing = this.compactScale ? .96 : 1;
      const opponent = terrain?.individualMelee && !formation.soldiers.length
        ? squads.find(other => other.side !== squad.side && isActive(other)) : undefined;
      formation.soldiers = ranks.slice(0, count).map(([x, y], index) => {
        const last = march.reset ? undefined : formation.soldiers[index];
        const position = rankPosition(formation.trail, center, x * spacing, y * spacing, moving,
          last, elapsed * .085 + march.travel * 1.4, terrain);
        const surface = this.ground.sample(position.x, position.y);
        const travelled = last ? Math.hypot(position.x - last.x, position.y - last.y) : 0;
        const lookX = casting ? cast.facing : striking ? strike.direction.x : last ? position.x - last.x : dx;
        const lookY = casting ? 0 : striking ? strike.direction.y : last ? position.y - last.y : dy;
        const previousHeading = last?.heading ?? (opponent
          ? Math.atan2(opponent.y - position.y, opponent.x - position.x) : formation.facing > 0 ? 0 : Math.PI);
        const heading = turningHeading(previousHeading, lookX, lookY, elapsed, motion.turn, reduced);
        const lateral = Math.cos(heading);
        const facing = Math.abs(lateral) < .18 ? last?.facing ?? formation.facing : Math.sign(lateral);
        const pivot = reduced ? 0 : Math.min(1, Math.abs(heading - previousHeading) / Math.max(.001, elapsed * Math.PI / motion.turn));
        const stepping = travelled > .02 && !reduced;
        const gait = reduced ? 0 : (last?.gait ?? 0) + ((stepping ? 1 : 0) - (last?.gait ?? 0)) * (1 - Math.exp(-elapsed / (stepping ? 80 : 125)));
        const phase = reduced ? 0 : locomotionPhase(last?.phase ?? ((index * 7 + squad.id * 3) % 13) / 13,
          travelled * (1 + surface.stone * .24) / stride, elapsed, !stepping && !striking && !casting);
        const cycle = phase * Math.PI * 2;
        const lag = rankLag(index, squad.id);
        const age = casting ? now - cast.born - lag : strikeAge - lag;
        const contact = casting ? 205 : strike?.contact ?? art.contact;
        const recovery = casting ? 540 : art.end;
        const attacking = (casting || striking) && age >= 0 && age < recovery;
        const effort = attacking && !reduced ? attackMotion(age, contact, recovery) : 0;
        const sequence = directional || art.family === 'hero' || art.family === 'sequence';
        const timing = { phase, gait, age: attacking ? age : -1, contact,
          recoil: casting ? 280 : art.recoil, reset: casting ? 440 : art.reset, end: recovery,
          frames: art.runFrames, sparse: !sequence && (casting || art.runFrames === 2),
          heavy, reduced, combat: hasCombat };
        const idle = reduced || siege ? 0 : Math.sin(now / 610 + squad.id * 1.7 + index * .9)
          * (1 - gait) * (attacking ? 0 : 1);
        const slashAge = age - contact;
        const slash = !reduced && striking && !casting && !ranged && !heavy
          && index < 3 && slashAge >= 0 && slashAge < 155 ? 1 - slashAge / 155 : 0;
        const impactAge = hit ? now - hit.born - lag : Infinity;
        const impact = !reduced && index === 0 && impactAge >= 0 && impactAge < 145 ? 1 - impactAge / 145 : 0;
        const axial = Boolean(hasTurns && this.turnAtlas && ready(this.turnAtlas) && !casting && axialView(heading, last?.axial ?? false));
        const turnRow = (art.family === 'hero' ? 2 : 0) + (civ === 'roman' ? 1 : 0);
        const turnColumn = axial ? (Math.sin(heading) < 0 ? 8 : 0) + actionColumn(timing, true) : 0;
        const bearing = fieldBearing(heading, last?.bearing);
        const column = attacking ? (age < contact * .75 ? 4 : age < contact + 95 ? 5 : 6)
          : gait > .22 && !reduced ? Math.floor(phase * 4) % 4 : 6;
        const pose = directional ? groundedFrame(sheet, 7, 8, column, bearing, FRAME_WIDTH / 2, this.ground.grade)
          : axial ? groundedFrame(this.turnAtlas!, 16, 4, turnColumn, turnRow, FRAME_WIDTH / 2, this.ground.grade)
          : sequence ? groundedFrame(sprite.atlas, 16, 4, actionColumn(timing, false), art.row, FRAME_WIDTH / 2, this.ground.grade)
          : this.frameFor(sprite, battlePose(timing));
        // Every illustrated pose is registered to the same point beneath its feet.
        if (directional) pose.groundOrigin = 107;
        const support = stepping && !attacking && !siege && !heavy && gait > .22
          ? plantedStep(position.x, position.y, phase, facing, last?.support) : undefined;
        const planted = last && Math.floor(last.phase * 2) !== Math.floor(phase * 2);
        if (planted && stepping && !attacking && gait > .32 && index < 3 && surface.stone < .35 && this.footprints.length < 96) {
          this.footprints.push({ x: position.x, y: position.y, born: now,
            size: siege || mounted ? 1.3 : .8, drift: (position.x-last.x)/travelled, shade: surface.shade });
        }
        const climb = stepping && last
          ? ((position.x-last.x)*surface.uphillX + (position.y-last.y)*surface.uphillY)/travelled * surface.stone : 0;
        // The new sheets already contain weight transfer: keep their grounded
        // feet stable instead of bouncing the entire drawing a second time.
        const targetLift = axial ? motion.rise * gait * (.5 - .5 * Math.cos(cycle * 2)) : sequence ? 0 : attacking ? Math.max(0, effort) * motion.rise * .28 : motion.rise * (1 - Math.cos(cycle * 2)) * gait * .5;
        const targetLean = pivot * gait * (mounted ? .052 : .031) + climb * .034 * gait + (sequence ? 0 : attacking
          ? effort * (ranged ? .035 : mounted ? .055 : .075) : (1 + Math.sin(cycle) * .35) * motion.lean * gait);
        const follow = reduced ? 1 : 1 - Math.exp(-elapsed / 42);
        const lift = (last?.lift ?? targetLift) + (targetLift - (last?.lift ?? targetLift)) * follow;
        const lean = (last?.lean ?? targetLean) + (targetLean - (last?.lean ?? targetLean)) * follow;
        const attackDirection = striking && !casting ? strike.direction : { x: facing, y: 0 };
        const reach = effort * (ranged ? 2 : sequence ? motion.lunge * .55 : motion.lunge);
        const targetShiftX = attackDirection.x * reach + recoil * (hit?.x ?? 0)
          + (sequence ? 0 : facing * Math.sin(cycle) * motion.sway * gait);
        return {
          squadId: squad.id, art: sprite, side: squad.side, facing, heading, bearing, axial: axial || !!directional, phase, support: directional ? undefined : support, idle, surface, pose, slash, impact,
          lift, lean, gait, standard, fall: 0,
          width: directional || axial || reduced ? 1 : .88 + .12 * Math.abs(lateral),
          shiftX: (last?.shiftX ?? targetShiftX) + (targetShiftX - (last?.shiftX ?? targetShiftX)) * follow,
          shiftY: (recoil * (hit?.y ?? 0) + attackDirection.y * reach) * .65,
          ...position,
        };
      });
      visible.push(...formation.soldiers);
    }

    this.fallen = this.fallen.filter(({ born }) => !reduced && now - born < FALL_MS);
    for (const { soldier, born } of this.fallen) visible.push({ ...soldier, fall: Math.max(0.001, (now - born) / FALL_MS) });
    this.visible = visible.sort((a, b) => a.y - b.y);
  }

  private spriteScale(scale: number, ratio: number) {
    if (this.compactScale) return Math.max(.15 * ratio, Math.min(.64 * ratio, scale * .64));
    return Math.max(.21 * ratio, Math.min(.74 * ratio, scale * 1.05));
  }

  /** Positions above actual figures, expressed in world space for the lifetime of a shot. */
  missilePoints(squad: Squad, view: View, volley = false) {
    const soldiers = this.formations.get(squad.id)?.soldiers;
    if (!soldiers?.length) return [{ x: squad.x, y: squad.y, lag: 0 }];
    const count = volley && !this.motion.matches && squad.troopType === 'ARCHER' ? 3 : 1;
    const base = this.spriteScale(view.scale, view.ratio) / view.scale;
    return soldiers.slice(0, count).map((s, i) => {
      const unit = base * s.art.unit.size;
      return { x: s.x + s.shiftX * unit, y: s.y - s.surface.rise + (s.shiftY - s.lift - 51) * unit, lag: rankLag(i, squad.id) };
    });
  }

  /** Pick visible bodies in paint order, with a small margin for narrow sprites. */
  squadAt(px: number, py: number, view: View, accepts?: (id: number) => boolean) {
    for (const badge of this.badges) {
      if (accepts && !accepts(badge.squadId)) continue;
      if (Math.abs(px - badge.x) <= badge.width / 2 && py >= badge.y && py <= badge.y + badge.height) return badge.squadId;
    }
    const { scale, ratio, offsetX, offsetY } = view;
    const base = this.spriteScale(scale, ratio);
    let nearest: number | null = null;
    let distance = 6 * ratio;
    for (let i = this.visible.length - 1; i >= 0; i--) {
      const soldier = this.visible[i];
      if (soldier.fall || (accepts && !accepts(soldier.squadId))) continue;
      const unit = base * soldier.art.unit.size;
      const x = soldier.x * scale + offsetX + soldier.shiftX * unit;
      const y = (soldier.y - soldier.surface.rise) * scale + offsetY + soldier.shiftY * unit;
      const dx = Math.max(0, Math.abs(px - x) - (soldier.art.unit.size >= 1.28 ? 40 : 23) * unit - 2 * ratio);
      const dy = Math.max(0, y - (94 + soldier.lift) * unit - py, py - y - 5 * ratio);
      if (dx >= distance || dy >= distance) continue;
      const gap = Math.hypot(dx, dy);
      if (gap >= distance || this.depth?.occludes((px - offsetX) / scale, (py - offsetY) / scale, soldier.y)) continue;
      if (gap === 0) return soldier.squadId;
      nearest = soldier.squadId;
      distance = gap;
    }
    return nearest;
  }

  drawSoldiers(context: CanvasRenderingContext2D, view: View, mySide: Side, selected: ReadonlySet<number>, targets: ReadonlySet<number>) {
    const { scale, ratio, offsetX, offsetY } = view;
    const base = this.spriteScale(scale, ratio);
    const now = this.lastFrame ?? 0;
    for (const puff of this.footprints) {
      const age = (now - puff.born) / 460;
      const size = puff.size * base * (4 + 7 * age);
      const x = puff.x * scale + offsetX - puff.drift * age * size;
      const y = puff.y * scale + offsetY - age * size * .52;
      context.save();
      this.depth?.clip(context, view, puff.x, puff.y, Math.max(8 * ratio, size * 3));
      context.globalAlpha = (.32 - puff.shade * .09) * (1 - age) ** 2;
      context.drawImage(this.dustStamp, x - size, y - size * .42, size * 2, size * .84);
      context.restore();
    }

    const actors = [];
    let left = context.canvas.width, top = context.canvas.height, right = 0, bottom = 0;
    for (const soldier of this.visible) {
      const unit = base * soldier.art.unit.size;
      const reach = unit * 164;
      const x = soldier.x * scale + offsetX + soldier.shiftX * unit;
      const y = (soldier.y - soldier.surface.rise) * scale + offsetY + soldier.shiftY * unit;
      if (x + reach < 0 || x - reach > context.canvas.width || y + reach * .5 < 0 || y - reach > context.canvas.height) continue;
      const support = !soldier.fall && soldier.support;
      const dx = support ? support.dx * scale : 0;
      const dy = support ? support.dy * scale : 0;
      const limit = Math.min(1, 8 * unit / (Math.hypot(dx, dy) || 1));
      actors.push({ soldier, x, y, unit, reach, dx: dx * limit, dy: dy * limit });
      left = Math.min(left, x - unit * 88);
      right = Math.max(right, x + unit * 180);
      top = Math.min(top, y - unit * 44);
      bottom = Math.max(bottom, y + unit * 26);
    }

    if (!actors.length) return;
    const { width: canvasWidth, height: canvasHeight } = context.canvas;
    if (this.shadowLayer.width !== canvasWidth) this.shadowLayer.width = canvasWidth;
    if (this.shadowLayer.height !== canvasHeight) this.shadowLayer.height = canvasHeight;
    const shadows = this.shadows;
    left = Math.max(0, Math.floor(left));
    top = Math.max(0, Math.floor(top));
    const w = Math.min(canvasWidth, Math.ceil(right)) - left;
    const h = Math.min(canvasHeight, Math.ceil(bottom)) - top;
    shadows.clearRect(left, top, w, h);

    for (const { soldier, unit, reach } of actors) {
      if (soldier.fall || (!selected.has(soldier.squadId) && !targets.has(soldier.squadId))) continue;
      const radius = Math.max(5 * ratio, unit * 19);
      const x = soldier.x * scale + offsetX;
      const y = (soldier.y - soldier.surface.rise) * scale + offsetY;
      context.save();
      this.depth?.clip(context, view, soldier.x, soldier.y, reach);
      context.beginPath();
      context.ellipse(x, y, radius, radius * .43, 0, 0, Math.PI * 2);
      context.strokeStyle = '#32281dd4';
      context.lineWidth = 2.4 * ratio;
      context.stroke();
      context.strokeStyle = selected.has(soldier.squadId) ? '#f5edcf' : '#ff9479';
      context.lineWidth = 1.15 * ratio;
      context.stroke();
      context.restore();
    }

    // One sun casts one patch of shade, including where several silhouettes overlap.
    for (const { soldier, x, y, unit, reach, dx, dy } of actors) {
      const shade = soldier.surface.shade;
      const opacity = 1 - soldier.fall ** 2;
      shadows.save();
      this.depth?.clip(shadows, view, soldier.x, soldier.y, reach);
      shadows.globalAlpha = opacity * (1 - .54 * shade);
      drawCastShadow(shadows, soldier.pose, soldier.axial ? 1 : soldier.facing, x + dx, y + dy,
        unit * soldier.width * (1 - .52 * soldier.fall), unit * (1 + .25 * soldier.surface.stone));
      const footprint = unit * (soldier.art.unit.size >= 1.28 ? 28 : 12);
      shadows.globalAlpha = opacity * .41;
      shadows.drawImage(this.contactShadow, x + dx - footprint, y + dy - footprint * .23, footprint * 2, footprint * .51);
      shadows.globalAlpha = opacity * (.92 + .08 * shade);
      for (const contact of soldier.pose.contacts) {
        const cx = x + dx + (contact.x - soldier.pose.pivotX) * unit * (soldier.axial ? 1 : soldier.facing) * soldier.width;
        const radius = Math.max(unit * 3, contact.radius * unit * 1.45);
        shadows.drawImage(this.contactShadow, cx - radius, y + dy - radius * .34, radius * 2, radius * .71);
      }
      shadows.restore();
    }

    if (w > 0 && h > 0) {
      context.save();
      context.globalCompositeOperation = 'multiply';
      context.globalAlpha = .49;
      context.drawImage(this.shadowLayer, left, top, w, h, left, top, w, h);
      context.restore();
    }

    for (const { soldier, x, y, unit, reach, dx, dy } of actors) {
      const opacity = 1 - soldier.fall ** 2;
      const width = unit * (soldier.axial ? 1 : soldier.facing) * soldier.width;
      const bendX = dx / width;
      const bendY = dy / unit + (soldier.support && !soldier.fall ? soldier.lift : 0);
      context.save();
      this.depth?.clip(context, view, soldier.x, soldier.y, reach);
      context.translate(x, y - soldier.lift * unit);
      context.globalAlpha = opacity;
      context.scale(width, unit * (1 + soldier.idle * .006));
      context.rotate(soldier.lean);
      if (soldier.fall) context.rotate(-smoothStep(soldier.fall * 1.85) * Math.PI * .47);
      if (soldier.standard && !soldier.fall) this.drawStandard(context, soldier.standard, soldier, mySide);
      drawGroundedFrame(context, soldier.pose, false, bendX, bendY);
      const dim = soldier.surface.shade * .39;
      if (dim > .018) {
        context.globalAlpha = opacity * dim;
        drawGroundedFrame(context, soldier.pose, true, bendX, bendY);
        context.globalAlpha = opacity;
      }
      if (!soldier.fall && soldier.slash > 0) {
        const reach = soldier.art.unit.size >= 1.28 ? 52 : 28;
        context.globalAlpha = soldier.slash * .65;
        context.strokeStyle = '#ffe0a2';
        context.lineWidth = 2.6 * soldier.slash;
        context.beginPath();
        if (soldier.axial) {
          const forward = Math.sign(Math.sin(soldier.heading));
          context.moveTo(-reach * .6, -58);
          context.quadraticCurveTo(0, -58 + forward * 22, reach * .7, -54 + forward * 7);
        } else {
          context.moveTo(reach - 13, -70);
          context.quadraticCurveTo(reach + 20, -66, reach + 9, -43);
        }
        context.stroke();
      }
      if (!soldier.fall && soldier.impact > 0) {
        const spread = 5 + (1 - soldier.impact) * 13;
        context.globalAlpha = soldier.impact * .8;
        context.strokeStyle = '#ffdb8c';
        context.lineWidth = 1.5;
        context.beginPath();
        for (let i = 0; i < 4; i++) {
          const angle = i * Math.PI / 2 + .35;
          const dx = Math.cos(angle), dy = Math.sin(angle);
          context.moveTo(dx * spread * .55, -55 + dy * spread * .55);
          context.lineTo(dx * spread, -55 + dy * spread);
        }
        context.stroke();
      }
      context.restore();
    }
  }

  private get combatReady() {
    const image = this.romanAtlases.combat;
    return image !== undefined && ready(image);
  }

  private drawStandard(c: CanvasRenderingContext2D, civilization: BattleArtCivilization, soldier: Soldier, mySide: Side) {
    // A standard behind the saddle identifies a commander even when badges bunch up.
    const ripple = Math.sin(soldier.phase * Math.PI * 2) * soldier.gait * 3;
    c.save();
    c.translate(-17, -39);
    c.lineWidth = 2.5;
    c.strokeStyle = '#4b3320';
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(-3, -70);
    c.stroke();
    c.strokeStyle = '#e9c681';
    c.lineWidth = 1.3;
    c.stroke();
    c.fillStyle = BATTLE_HERO_IDENTITIES[civilization].color;
    c.beginPath();
    c.moveTo(-3, -67);
    c.quadraticCurveTo(-14, -63, -27, -65 + ripple);
    c.lineTo(civilization === 'persia' || civilization === 'egypt' ? -17 : -27, -55 + ripple);
    c.lineTo(-26, -46 + ripple);
    c.quadraticCurveTo(-14, -48, -2, -50);
    c.closePath();
    c.fill();
    c.strokeStyle = soldier.side === mySide ? '#ffe4a7' : '#922f29';
    c.lineWidth = 2;
    c.stroke();
    c.fillStyle = '#ffe7b4';
    c.beginPath();
    c.arc(-11, -58, 2.5, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  private frameFor({ unit: art, atlas }: SquadArt, frame: number) {
    const combat = frame > STRIKE_FRAME;
    const image = art.family === 'regular' && combat && this.combatReady ? this.romanAtlases.combat! : atlas;
    const column = art.family === 'special' || art.family === 'civilization' ? (SPECIAL_COLUMNS[frame] ?? 0)
      : art.family === 'extended' ? (EXTENDED_COLUMNS[frame] ?? 0)
      : combat ? frame - STRIKE_FRAME - 1 : frame;
    return groundedFrame(image, image.naturalWidth / FRAME_WIDTH, image.naturalHeight / FRAME_HEIGHT,
      column, art.row, PIVOT_X, this.ground.grade);
  }

  reserveBadge(squadId: number, x: number, y: number, width: number, height: number) {
    this.badges.push({ squadId, x, y, width, height });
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
    const preferredX = badge.x, preferredY = badge.y;
    const gap = 2 * ratio;
    // Try the closest spots on the same row first, then use the next row.
    // Check every previously placed label, including the names of objectives.
    const overlaps = () => this.badges.some(other =>
      Math.abs(badge.x - other.x) < (width + other.width) / 2 + gap
      && badge.y < other.y + other.height + gap && badge.y + height + gap > other.y);
    let placed = false;
    for (let row = 0; !placed && row <= this.badges.length; row++) {
      badge.y = preferredY + row * (height + gap);
      for (const file of [0, -1, 1]) {
        badge.x = Math.max(leftEdge, Math.min(rightEdge, preferredX + file * (width + gap)));
        if (!overlaps()) { placed = true; break; }
      }
    }
    if (Math.abs(badge.x - x) > width * .5 || badge.y - preferredY > gap) {
      context.strokeStyle = palette.edge + '9a';
      context.lineWidth = ratio;
      context.beginPath();
      context.moveTo(x, preferredY - 3 * ratio);
      context.lineTo(badge.x, badge.y);
      context.stroke();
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
    if (squad.heroId) {
      const civilization = battleSquadCivilization(squad, this.civilizations[squad.side]);
      context.fillStyle = BATTLE_HERO_IDENTITIES[civilization].color;
      context.fillRect(-width / 2 + ratio, 3 * ratio, 2 * ratio, height - 6 * ratio);
    }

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
