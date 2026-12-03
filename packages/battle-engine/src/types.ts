import type { EncounterTerrain } from './terrain';

/** 0 is the side that marched in, 1 is the side that was there. */
export type Side = 0 | 1;
export const ATTACKER: Side = 0;
export const DEFENDER: Side = 1;

export type BattleResult = 'VICTORY' | 'DEFEAT' | 'DRAW';

/** How one troop type behaves on the field. Distances are field units, times are ticks. */
export interface TroopProfile {
  speed: number;
  range: number;
  attackInterval: number;
}

export interface BattleRules {
  terrain?: EncounterTerrain;
  /** Melee playtest with one soldier per squad, body clearance and a two-tick windup. */
  individualMelee?: true;
  rally?: { x: number; y: number; radius: number; required: number; holdTicks: number };
  /** New CZ battles use the painted base of a fort as its melee perimeter. */
  siegeFootprints?: true;
  ticksPerSecond: number;
  /** The battle ends here with the defender holding the field. */
  maxTicks: number;
  width: number;
  height: number;
  /** An idle squad goes for enemies that come this close. */
  aggroRadius: number;
  /** One strike deals this fraction of a full exchange, so a fight lasts long enough to command. */
  strikeDivisor: number;
  /** Squads of one side closer than this ease apart, so an army fights as a line and not a heap. */
  spacing: number;
  /** A shooter caught by an enemy this close fights at `closeQuartersPermille` of its strength. */
  closeQuartersRange: number;
  closeQuartersPermille: number;
  /** Per-strike luck in permille, inclusive. */
  randomMin: number;
  randomMax: number;
  /** How often a side left to the computer rethinks its orders. */
  aiInterval: number;
  profiles: Record<string, TroopProfile>;
  defaultProfile: TroopProfile;
  /** attacker troop type -> defender troop type -> multiplier in permille. Missing means 1000. */
  counters: Record<string, Record<string, number>>;
  /** How far from where a hero stands a skill may be centred. */
  castRange: number;
  /** A siege engine's blow on a tower or the centre is its building damage times heads over this. */
  structureDivisor?: number;
  /**
   * Half the thickness of a wall. Nobody stands closer than this to a wall's line while that stretch
   * stands, so a soldier can reach the wall itself but not a foe pressed against its far side.
   */
  wallThickness?: number;
  /** Soldiers without siege engines hit walls, the gate and the centre this many times weaker. */
  wallDivisor?: number;
}

/**
 * A hero's skill as the battle knows it, worked out from the game config before the battle so the
 * simulation never reads the config. Bonuses are permille of the squad's own stat; the heal is
 * permille of a squad's full strength, given back at once and never beyond it.
 */
export interface SkillSetup {
  code: string;
  name?: string;
  mp: number;
  cooldownTicks: number;
  durationTicks: number;
  radius: number;
  attackPermille: number;
  defensePermille: number;
  healPermille: number;
  selfOnly?: boolean;
  /** Only squads of this troop type are touched. */
  troop?: string;
}

/** One stack of identical soldiers, or a hero, as it enters the battle. Stats are final: bonuses already applied. */
export type Structure = 'TOWER' | 'CENTER' | 'WALL' | 'GATE';

interface EquipmentTriggers {
  aidPermille?: number;
  lastStandPermille?: number;
  manaThirdHit?: number;
}

export interface SquadSetup extends EquipmentTriggers {
  code: string;
  /** Optional display identity for armies with different civilizations on one side. */
  civilizationCode?: string;
  troopType: string;
  quantity: number;
  hp: number;
  attack: number;
  defense: number;
  /** Set for a hero: the Hero row's id. A hero is a squad of one. */
  heroId?: string;
  /** What to call it on screen. Never read by the simulation. */
  name?: string;
  /** A hero's mana and skills. Only read for a squad with a heroId. */
  mp?: number;
  maxMp?: number;
  skills?: SkillSetup[];
  /**
   * Whose army this is in a battle several players share (the march's id). Only commands carrying
   * the same owner move it. Unset for a battle one player fights alone, and for a garrison.
   */
  owner?: string;
  /**
   * A tower that shoots, the centre that the attacker wins by knocking down, or a stretch of wall or
   * the gate, which nobody passes until it falls. None of them moves.
   */
  structure?: Structure;
  /** For a wall or the gate: how far it reaches up and down from `y`. Walls run along `x`. */
  span?: number;
  /** What one of these soldiers does to a tower or the centre per strike, before the divisor. */
  buildingDamage?: number;
  /** Where to stand, instead of the usual line-up. */
  x?: number;
  y?: number;
}

export interface BattleSetup {
  seed: string;
  attacker: SquadSetup[];
  defender: SquadSetup[];
  rules: BattleRules;
}

export type Order =
  | { type: 'IDLE' }
  | { type: 'HOLD' }
  | { type: 'MOVE'; x: number; y: number }
  | { type: 'ADVANCE'; x: number; y: number }
  | { type: 'ATTACK'; targetId: number }
  | { type: 'RETREAT' };

export interface Squad extends EquipmentTriggers {
  comboHits?: number;
  id: number;
  civilizationCode?: string;
  side: Side;
  code: string;
  troopType: string;
  name: string | null;
  heroId: string | null;
  windup?: { targetId: number; contactTick: number };
  initialQuantity: number;
  unitHp: number;
  attack: number;
  defense: number;
  /** Health of the whole stack. The head count is this divided by unitHp, rounded up. */
  hpPool: number;
  x: number;
  y: number;
  cooldown: number;
  order: Order;
  /** Left the field alive by retreating. */
  escaped: boolean;
  /** Skills in force on this squad. A recast of the same skill replaces its earlier effect. */
  buffs?: Buff[];
  owner?: string | null;
  structure?: Structure;
  span?: number;
  buildingDamage?: number;
  /** Heads of the enemy this squad has killed, by unit code. */
  killed?: Record<string, number>;
  /** A hero's mana and skills, with ticks until each may be cast again. */
  mp?: number;
  maxMp?: number;
  skills?: SkillState[];
}

export interface Buff {
  code: string;
  attackPermille: number;
  defensePermille: number;
  /** The first tick it no longer applies. */
  until: number;
}

export interface SkillState extends SkillSetup {
  cooldown: number;
}

/** Everything a battle is, as plain JSON, so it can be stored, sent and resumed. */
export interface BattleState {
  tick: number;
  rng: number;
  squads: Squad[];
  /** Consecutive ticks with enough attacking soldiers at the standard. */
  rallyTicks?: number;
  result: BattleResult | null;
  rules: BattleRules;
  /**
   * Owners in a shared battle whose player is commanding them now. The computer leaves their squads
   * alone even on a side it commands; everyone else's it fights for.
   */
  commanders?: string[];
}

/**
 * An order from a player. `squadIds` must all belong to `side`, and in a shared battle to `owner`;
 * anything else is dropped. JOIN and COMMAND come only from the server: an army arriving late, and
 * a player taking or giving up command of their own army.
 */
export type Command = { side: Side; squadIds: number[]; owner?: string } & (
  | { type: 'MOVE'; x: number; y: number; formation?: true }
  | { type: 'ADVANCE'; x: number; y: number; formation?: true }
  | { type: 'ATTACK'; targetId: number }
  | { type: 'HOLD' }
  | { type: 'STOP' }
  | { type: 'RETREAT' }
  /** `squadIds` holds the one hero casting; `skill` is the index in its skill list. */
  | { type: 'CAST'; skill: number; x: number; y: number }
  | { type: 'JOIN'; squads: SquadSetup[] }
  | { type: 'COMMAND'; manual: boolean }
);

/** A command and the tick it takes effect on. A battle is its setup plus a list of these. */
export interface TimedCommand {
  tick: number;
  command: Command;
}

/** What happened in a tick, for the client to draw. Never read back by the simulation. */
export type BattleEvent =
  | { type: 'WINDUP'; from: number; to: number }
  | { type: 'STRIKE'; from: number; to: number; damage: number; killed: number }
  | { type: 'DESTROYED'; squadId: number }
  | { type: 'ESCAPED'; squadId: number }
  | { type: 'CAST'; heroSquadId: number; skill: string; x: number; y: number; radius: number; affected: number[] }
  | { type: 'JOINED'; side: Side; owner: string | null; squadIds: number[] };

export interface UnitOutcome {
  code: string;
  initial: number;
  left: number;
  lost: number;
}

export interface HeroOutcome {
  heroId: string;
  hp: number;
  mp: number;
  down: boolean;
}

export interface SideOutcome {
  units: UnitOutcome[];
  /** Heroes whose own health ran out on the field. */
  heroesDown: string[];
  /** Every hero's health and mana as the battle left them. */
  heroes: HeroOutcome[];
}

/** One army's part in a shared battle. */
export interface OwnerOutcome {
  units: UnitOutcome[];
  /** Enemy heads it killed, by unit code. */
  killed: Record<string, number>;
  heroes: HeroOutcome[];
}

export interface BattleOutcome {
  /** From the attacker's point of view. */
  result: BattleResult;
  ticks: number;
  attacker: SideOutcome;
  defender: SideOutcome;
  /** Fingerprint of the final state; two honest runs of the same battle always agree on it. */
  hash: string;
}
