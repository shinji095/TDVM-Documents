import { CZ_HIGHLANDS_SIZE, CZ_HIGHLANDS_STAIRS, czStairPoint, type EncounterTerrain, type SquadSetup } from '@tdvm/battle-engine';

type PointSize = { width: number; height: number };
type Point = { x: number; y: number };
export type FieldDrill = { label: string; soldier: number; route: Point[] };

function soldier(mounted: boolean, x: number, y: number): SquadSetup {
  const troopType = mounted ? 'CAVALRY' : 'PIKE';
  return { code: troopType, troopType, quantity: 1, hp: mounted ? 155 : 130, attack: mounted ? 42 : 38,
    defense: mounted ? 10 : 8, name: mounted ? 'Kỵ binh' : 'Giáo binh', x: Math.round(x), y: Math.round(y) };
}

function company(mounted: boolean, x: number, y: number, sign: number) {
  return Array.from({ length: 20 }, (_, i) => soldier(mounted,
    x + Math.floor(i / 5) * 38 * sign, y + (i % 5 - 2) * 38));
}

const gateNames = { west: 'Cửa tây', east: 'Cửa đông', north: 'Cửa bắc', south: 'Cửa nam' };
const scale = (p: Point) => ({ x: Math.round(p.x * 4), y: Math.round(p.y * 4) });
const passages = CZ_HIGHLANDS_STAIRS.map((stair, soldier) => {
  const foot = scale(czStairPoint(stair, .04)), landing = scale(czStairPoint(stair, .96));
  return { label: gateNames[stair.side], soldier, route: [foot, landing, foot] };
});
const circuit = Array.from({ length: 25 }, (_, i) => {
  const t = i * Math.PI / 12;
  return { x: Math.round(980 + 230*Math.sin(t)), y: Math.round(650 + 125*Math.sin(2*t)) };
});
// Reverse the last leg and stop so the 180-degree turn is visible.
circuit.push(circuit[circuit.length-2]);

export const meleeFields = {
  'rider-standard': {
    name: 'Đội giáo thủ', encounter: 'kamixin-road', fieldSize: { width: 1600, height: 960 },
    rally: { x: 1060, y: 460, radius: 140, required: 4, holdTicks: 70 },
    attacker: Array.from({ length: 8 }, (_, i) => soldier(true, 505 - Math.floor(i / 4) * 88, 363 + (i % 4) * 62)),
    defender: [soldier(false, 855, 431), soldier(false, 845, 475), soldier(false, 835, 519),
      soldier(false, 1130, 389), soldier(false, 1163, 429), soldier(false, 1192, 475)],
  },
  'melee-gate': { encounter: 'cz-highlands', fieldSize: CZ_HIGHLANDS_SIZE, name: 'Kỵ binh',
    attacker: company(false, 1150, 1205, 1), defender: company(true, 806, 1392, -1) },
  'melee-open': { terrain: 'plains', fieldSize: { width: 2400, height: 1400 }, name: 'Kỵ binh',
    attacker: company(false, 1150, 705, 1), defender: company(true, 806, 892, -1) },
  'rider-gates': { encounter: 'cz-highlands', fieldSize: CZ_HIGHLANDS_SIZE, name: 'Giáo binh giữ vị trí',
    attacker: passages.map(p => soldier(true, p.route[0].x, p.route[0].y)),
    defender: [soldier(false, 2240, 1640)], drills: passages },
  'rider-turns': { terrain: 'plains', fieldSize: { width: 2200, height: 1300 }, name: 'Giáo binh giữ vị trí',
    attacker: [soldier(true, 980, 650)], defender: [soldier(false, 1470, 650)],
    drills: [{ label: 'Chạy hình số 8', soldier: 0, route: circuit }] },
} satisfies Record<string, { encounter?: EncounterTerrain; terrain?: 'plains'; fieldSize: PointSize; name: string;
  attacker: SquadSetup[]; defender: SquadSetup[]; drills?: FieldDrill[]; rally?: import('@tdvm/battle-engine').BattleRules['rally'] }>;
