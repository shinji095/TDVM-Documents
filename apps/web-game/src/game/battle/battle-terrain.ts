import { battleAssetUrl } from './battle-asset-url';
import { CZ_HIGHLANDS_STAIRS, CZ_TERRAIN_PLATE, czStairPoint, terrainAreas, type BattleRules } from '@tdvm/battle-engine';

const TERRAIN = {
  'kamixin-road': { file: 'roman/kamixin-road.webp', shade: '#17211110', ground: ['#50552f', '#82844b', '#505736'] },
  plains: { file: 'roman/field.webp', shade: '#111b1722', ground: ['#24402e', '#2f4a2c', '#40382a'] },
  valley: { file: 'roman/frontier-valley.webp', shade: '#202b1410', ground: ['#555c32', '#737247', '#494c30'] },
  coast: { file: 'roman/coastal-frontier.webp', shade: '#30231314', ground: ['#5f6337', '#9d7941', '#3b6360'] },
  desert: { file: 'egypt/field.webp', shade: '#39271028', ground: ['#695038', '#9a7850', '#745438'] },
  highlands: { file: 'persia/field.webp', shade: '#231a2026', ground: ['#4b3734', '#795444', '#524139'] },
  river: { file: 'zhongguo/field.webp', shade: '#13271c29', ground: ['#233f39', '#43543a', '#434b30'] },
  siege: { file: 'roman/siege-field.webp', shade: '#17171524', ground: ['#332c24', '#655644', '#4a4032'] },
  'terraced-siege': { file: 'roman/lutetia-terraces.webp', shade: '#35251517', ground: ['#64563a', '#907a49', '#726349'] },
  'cz-siege': { file: 'roman/cz-siege.webp', shade: '#3928170c', ground: ['#6c5c35', '#8d7745', '#676443'] },
  'cz-highlands': { file: 'roman/cz-highlands.webp', shade: '#3928170c', ground: ['#6c5c35', '#8d7745', '#676443'] },
  camp: { file: 'npc/camp.webp', shade: '#1f271222', ground: ['#444934', '#65654a', '#443a2e'] },
  hunt: { file: 'npc/hunt.webp', shade: '#172c2022', ground: ['#364e32', '#596843', '#3e4c34'] },
  boss: { file: 'npc/boss.webp', shade: '#26202818', ground: ['#38393d', '#56514b', '#302c31'] },
  'boss-river': { file: 'npc/boss-river.webp', shade: '#29201608', ground: ['#645230', '#97834b', '#5b4d30'] },
} as const;

export type BattleTerrain = keyof typeof TERRAIN;

export function loadBattleTerrain(terrain: BattleTerrain) {
  const { file, shade, ground } = TERRAIN[terrain];
  const image = new Image();
  image.src = battleAssetUrl(`/assets/battle/${file}`);
  return { image, shade, ground };
}


export function drawTerrainFeatures(
  c: CanvasRenderingContext2D,
  rules: BattleRules,
  { scale, offsetX, offsetY, ratio }: { scale: number; offsetX: number; offsetY: number; ratio: number },
) {
  c.save();
  for (const area of terrainAreas(rules)) {
    if (area.outline) {
      if (area.kind === 'slope') continue;
      c.beginPath();
      for (const [i, p] of area.outline.entries()) {
        const x = offsetX + p.x * scale, y = offsetY + p.y * scale;
        if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.closePath();
      c.fillStyle = '#38362ac9';
      c.fill();
      continue;
    }
    const x = offsetX + area.left * scale, y = offsetY + area.top * scale;
    const w = (area.right - area.left) * scale, h = (area.bottom - area.top) * scale;
    if (area.kind === 'slope') {
      const grade = c.createLinearGradient(x, y, x + w, y);
      grade.addColorStop(0, '#e0ba7724');
      grade.addColorStop(1, '#34251472');
      c.fillStyle = grade;
      c.fillRect(x, y, w, h);
      c.strokeStyle = '#e8cb8a55';
      c.lineWidth = ratio;
      for (let row = 1; row < 5; row++) {
        const sy = y + h * row / 5;
        c.beginPath();
        c.moveTo(x + w * 0.08, sy);
        c.quadraticCurveTo(x + w * 0.5, sy - h * 0.15, x + w * 0.94, sy);
        c.stroke();
      }
    } else if (area.kind === 'rock') {
      c.fillStyle = '#38362ac9';
      c.fillRect(x, y, w, h);
    } else {
      const water = c.createLinearGradient(x, y, x + w, y);
      water.addColorStop(0, '#587d73');
      water.addColorStop(0.22, '#2f6267');
      water.addColorStop(0.72, '#244d58');
      water.addColorStop(1, '#709081');
      c.fillStyle = water;
      c.fillRect(x, y, w, h);
      c.strokeStyle = '#a1cdba58';
      c.lineWidth = ratio;
      for (let i = 1; i < 13; i++) {
        const sy = y + h * i / 13;
        c.beginPath();
        c.moveTo(x + w * (i % 2 ? 0.14 : 0.35), sy);
        c.quadraticCurveTo(x + w * 0.55, sy - h * 0.023, x + w * 0.84, sy + h * 0.015);
        c.stroke();
      }
    }
  }
  if (rules.terrain === 'cz-highlands') {
    const sx = scale * rules.width / CZ_TERRAIN_PLATE.width, sy = scale * rules.height / CZ_TERRAIN_PLATE.height;
    for (const stair of CZ_HIGHLANDS_STAIRS) {
      for (let i = 0; i < stair.treads; i++) {
        const t = i / stair.treads, next = (i + 1) / stair.treads;
        const from = czStairPoint(stair, t, -1);
        c.beginPath();
        c.moveTo(offsetX + from.x * sx, offsetY + from.y * sy);
        for (const p of [czStairPoint(stair, t, 1), czStairPoint(stair, next, 1), czStairPoint(stair, next, -1)]) {
          c.lineTo(offsetX + p.x * sx, offsetY + p.y * sy);
        }
        c.closePath();
        c.fillStyle = '#aa9068';
        c.fill();
        c.strokeStyle = '#685640';
        c.lineWidth = ratio;
        c.stroke();
      }
    }
  }
  const river = terrainAreas(rules).filter((area) => area.kind === 'water');
  if (river.length === 2) {
    const [upstream, downstream] = river;
    const x = offsetX + upstream.left * scale, y = offsetY + upstream.bottom * scale;
    const w = (upstream.right - upstream.left) * scale, h = (downstream.top - upstream.bottom) * scale;
    const shallows = c.createLinearGradient(x, y, x + w, y);
    shallows.addColorStop(0, '#a18e62a0');
    shallows.addColorStop(0.5, '#d4bd83ab');
    shallows.addColorStop(1, '#a18e62a0');
    c.fillStyle = shallows;
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#e0d6a2a0';
    c.lineWidth = ratio;
    c.strokeRect(x, y, w, h);
    for (let i = 0; i < 5; i++) {
      const pebbleX = x + w * (i + 1) / 6;
      const pebbleY = y + h * (i % 2 ? 0.62 : 0.42);
      c.fillStyle = '#746b4e80';
      c.beginPath();
      c.ellipse(pebbleX, pebbleY, 3 * ratio, 1.6 * ratio, -0.2, 0, Math.PI * 2);
      c.fill();
    }
  }
  c.restore();
}

/** Reinforce the sunward lip and shaded riser on the same surveyed treads used by navigation. */
export function shadeKamixinStairs(c: CanvasRenderingContext2D, rules: BattleRules,
  view: { scale: number; offsetX: number; offsetY: number }) {
  const sx = rules.width * view.scale / CZ_TERRAIN_PLATE.width;
  const sy = rules.height * view.scale / CZ_TERRAIN_PLATE.height;
  c.save();
  c.translate(view.offsetX, view.offsetY);
  c.scale(sx, sy);
  for (const stair of CZ_HIGHLANDS_STAIRS) {
    for (let tread = 1; tread <= stair.treads; tread++) {
      const t = tread / stair.treads;
      const a = czStairPoint(stair, t, -.92), b = czStairPoint(stair, t, .92);
      for (const [dy, color, width] of [[.72, '#32271955', 1], [0, '#ffe8b938', .7]] as const) {
        c.strokeStyle = color;
        c.lineWidth = width;
        c.beginPath(); c.moveTo(a.x, a.y + dy); c.lineTo(b.x, b.y + dy); c.stroke();
      }
    }
  }
  c.restore();
}
