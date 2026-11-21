import type { BattleRules, Squad } from './types';

export const CZ_HIGHLANDS_SIZE = { width: 4800, height: 2880 } as const;

/** Painted landmark bases and compositing bounds, in thousandths of the map. */
export const CZ_HIGHLANDS_LANDMARKS = [
  { keep: true, x: 500, y: 478, left: 415, top: 308, right: 578, bottom: 495,
    hit: { left: 433, top: 315, right: 563, bottom: 487 } },
  { keep: false, x: 365, y: 371, left: 315, top: 273, right: 415, bottom: 382,
    hit: { left: 338, top: 277, right: 390, bottom: 375 } },
  { keep: false, x: 626, y: 371, left: 580, top: 273, right: 680, bottom: 382,
    hit: { left: 601, top: 277, right: 653, bottom: 375 } },
  { keep: false, x: 357, y: 565, left: 310, top: 459, right: 412, bottom: 583,
    hit: { left: 329, top: 463, right: 382, bottom: 571 } },
  { keep: false, x: 638, y: 565, left: 582, top: 459, right: 691, bottom: 583,
    hit: { left: 609, top: 463, right: 664, bottom: 571 } },
] as const;

export function isCzSiegeTerrain(terrain: BattleRules['terrain']) {
  return terrain === 'cz-siege' || terrain === 'cz-highlands';
}

/** Ground ellipse under the masonry, distinct from the upper stories used for picking. */
export function czBuildingFootprint(rules: BattleRules, squad: Squad) {
  if (!rules.siegeFootprints || rules.terrain !== 'cz-highlands' || (squad.structure !== 'CENTER' && squad.structure !== 'TOWER')) return;
  const keep = squad.structure === 'CENTER';
  return { x: squad.x, y: squad.y - rules.height * (keep ? .014 : .008),
    rx: rules.width * (keep ? .058 : .0215), ry: rules.height * (keep ? .023 : .012) };
}

/** Positions in the painted CZ battlefield, measured in thousandths of its dimensions. */
export function czSiegeLayout(rules: BattleRules, towerCount: number) {
  const point = (x: number, y: number) => ({
    x: Math.round(rules.width * x / 1000),
    y: Math.round(rules.height * y / 1000),
  });
  const highlands = rules.terrain === 'cz-highlands';
  const pads = highlands ? CZ_HIGHLANDS_LANDMARKS.filter(region => !region.keep).map(({ x, y }) => [x, y])
    : [[370, 350], [630, 626], [630, 350], [370, 626], [500, 344], [500, 641]];
  return {
    keep: point(highlands ? CZ_HIGHLANDS_LANDMARKS[0].x : 500, highlands ? CZ_HIGHLANDS_LANDMARKS[0].y : 490),
    gates: highlands ? [] : [178, 297].map((x, index) => ({
      ...point(x, 489), span: Math.round(rules.height * .043),
      name: index === 0 ? 'Cổng vòng ngoài' : 'Cổng vòng trong',
    })),
    towers: Array.from({ length: towerCount }, (_, index) => {
      const [x, y] = pads[index] ?? [500 + Math.round(93 * Math.cos(index)), 500 + Math.round(136 * Math.sin(index))];
      return point(x, y);
    }),
  };
}
