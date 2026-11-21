import { czSiegeLayout, isCzSiegeTerrain, type BattleRules, type SquadSetup } from '@tdvm/battle-engine';
import { siegeCity } from '../progression/progression.rules';

/** How zone wars and sieges are fought live. Off unless the game config turns it on. */
export function liveSettings(config: any): {
  enabled: boolean; max_seconds: number; tower_crew: number; orders_per_second: number; save_every_seconds: number;
} {
  return { enabled: false, max_seconds: 600, tower_crew: 20, orders_per_second: 20, save_every_seconds: 5, ...config?.combat?.live };
}

/** The city wall's layout, from `sieges.wall`: how many stretches, and where across the field. */
export function wallSettings(config: any): { segments: number; x_percent: number; defense: number } {
  return { segments: 5, x_percent: 70, defense: 40, ...config?.sieges?.wall };
}

/** How a player's own city walls, gate and watch towers stand on the field, from `buildings.defense.field`. */
export function cityDefenseSettings(config: any): {
  segments: number; x_percent: number; defense: number; wall_hp_per_piece: number; gate_hp_per_gate: number;
  tower_hp: number; tower_attack: number; tower_crew: number; max_towers: number;
} {
  return {
    segments: 5, x_percent: 70, defense: 40, wall_hp_per_piece: 300, gate_hp_per_gate: 2000,
    tower_hp: 800, tower_attack: 600, tower_crew: 20, max_towers: 6,
    ...config?.buildings?.defense?.field,
  };
}

/**
 * A wall across the whole height of the field at `percent` of its width, cut into `segments`
 * stretches with the gate in the middle. Without a gate the middle is wall like the rest.
 */
function wallLine(rules: BattleRules, segments: number, percent: number, wallHp: number, gateHp: number, defense: number): SquadSetup[] {
  const count = Math.max(1, Math.floor(segments));
  const middle = Math.floor(count / 2);
  const span = Math.floor(rules.height / (2 * count));
  let stretch = 0;
  return Array.from({ length: count }, (_, index) => {
    const gate = index === middle && gateHp > 0;
    return {
      code: gate ? 'GATE' : 'WALL', troopType: gate ? 'GATE' : 'WALL', structure: gate ? 'GATE' : 'WALL',
      name: gate ? 'Cổng thành' : `Tường ${++stretch}`,
      quantity: 1, hp: Math.max(1, Math.round(gate ? gateHp : wallHp)), attack: 0, defense,
      x: Math.floor((rules.width * percent) / 100), y: span * (2 * index + 1), span,
    } as SquadSetup;
  });
}

/** Towers in a line behind the wall, each a crew sharing the tower's health and its volley. */
function towerLine(rules: BattleRules, count: number, hp: number, volley: number, crew: number): SquadSetup[] {
  return Array.from({ length: count }, (_, index) => ({
    code: 'TOWER', troopType: 'TOWER', structure: 'TOWER', name: `Tháp canh ${index + 1}`,
    quantity: crew, hp: Math.max(1, Math.round(hp / crew)),
    attack: Math.max(1, Math.round(volley / crew)), defense: 40,
    x: rules.width - Math.floor(rules.width * 22 / 100), y: Math.floor((rules.height * (index + 1)) / (count + 1)),
  }));
}

/**
 * A besieged city as the battle knows it. A wall runs the whole height of the field, cut into
 * stretches with the gate in the middle, weaker than the rest; nobody passes until one falls. Behind
 * it the towers stand in a line ahead of the centre, each a crew sharing the tower's health; the
 * centre is one block that only siege engines can bring down in any reasonable time.
 */
export function siegeStructures(config: any, code: string, rules: BattleRules): SquadSetup[] {
  const city = siegeCity(config, code);
  if (!city) return [];
  const tower = config.sieges.tower;
  // A volley of the tower's attack, on the same footing as an archer squad's.
  const count = rules.terrain === 'cz-highlands' ? 4 : city.towers;
  const share = count ? city.towers / count : 1;
  const towers = towerLine(rules, count, tower.hp * share, tower.attack * tower.volleys * share, liveSettings(config).tower_crew);
  const centre: SquadSetup = {
    code: 'CENTER', troopType: 'CENTER', structure: 'CENTER', name: `Trung tâm ${city.name}`,
    quantity: 1, hp: city.center_hp, attack: 0, defense: 60,
    x: rules.width - Math.floor(rules.width * 6 / 100), y: Math.floor(rules.height / 2),
  };
  const layout = wallSettings(config);
  if (isCzSiegeTerrain(rules.terrain)) {
    const fort = czSiegeLayout(rules, towers.length);
    const gates = city.wall_hp ? fort.gates.map((gate, index): SquadSetup => ({
      ...gate,
      code: 'GATE', troopType: 'GATE', structure: 'GATE', quantity: 1, attack: 0,
      hp: index === 0 ? city.wall_hp : city.gate_hp || city.wall_hp,
      defense: layout.defense,
    })) : [];
    return [...gates, ...towers.map((tower, index) => ({ ...tower, ...fort.towers[index] })), { ...centre, ...fort.keep }];
  }
  const walls = city.wall_hp ? wallLine(rules, layout.segments, layout.x_percent, city.wall_hp, city.gate_hp ?? city.wall_hp, layout.defense) : [];
  return [...walls, ...towers, centre];
}

/**
 * A player's city under a raid, as its own buildings make it. Every Wall piece adds to the
 * stretches of the wall, every Gate to the gate, and the Watch Towers stand behind as up to
 * `max_towers` towers sharing their strength. No Wall built, no wall on the field: the gate alone
 * stands nowhere. There is no centre: a raid is won by beating the soldiers at home.
 */
export function cityDefenses(config: any, buildings: { buildingCode: string }[], rules: BattleRules): SquadSetup[] {
  const field = cityDefenseSettings(config);
  const count = (code: string) => buildings.filter((building) => building.buildingCode === code).length;
  const pieces = count('WALL');
  const gates = count('GATE');
  const watchTowers = count('WATCH_TOWER');
  const segments = Math.max(1, Math.floor(field.segments));
  const walls = pieces > 0
    ? wallLine(rules, segments, field.x_percent, (pieces * field.wall_hp_per_piece) / segments, gates * field.gate_hp_per_gate, field.defense)
    : [];
  const shown = Math.min(watchTowers, Math.max(1, field.max_towers));
  const share = shown > 0 ? watchTowers / shown : 0;
  const towers = shown > 0 ? towerLine(rules, shown, field.tower_hp * share, field.tower_attack * share, field.tower_crew) : [];
  return [...walls, ...towers];
}
