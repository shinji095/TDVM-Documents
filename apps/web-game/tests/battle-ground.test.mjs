import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'vite';

const vite = await createServer({ appType: 'custom', server: { middlewareMode: true, hmr: { server: createHttpServer() }, watch: null } });
after(() => vite.close());
const { CZ_HIGHLANDS_SIZE, DEFAULT_RULES } = await vite.ssrLoadModule('@tdvm/battle-engine');
const { SiegeDepth } = await vite.ssrLoadModule('/src/game/battle/siege-depth.ts');
const { siegeSurface } = await vite.ssrLoadModule('/src/game/battle/battle-ground.ts');
const { soleOf, FRAME_WIDTH, FRAME_HEIGHT } = await vite.ssrLoadModule('/src/game/battle/battle-frames.ts');
const { plantedStep } = await vite.ssrLoadModule('/src/game/battle/battle-motion.ts');
const rules = { ...DEFAULT_RULES, ...CZ_HIGHLANDS_SIZE, terrain: 'cz-highlands' };
const seeStone = (depth, x, y, foot) => depth.occludes(x * 4, y * 4, foot * 4);

test('the same tower hides a passing soldier behind it and reveals one standing in front', () => {
  const depth = new SiegeDepth(rules);
  for (const [x, foot] of [[438, 267], [751, 267], [427, 405], [763, 405]]) {
    assert.equal(seeStone(depth, x, foot - 28, foot - 12), true);
    assert.equal(seeStone(depth, x, foot - 28, foot + 5), false);
    assert.equal(seeStone(depth, x, foot - 85, foot - 12), false);
  }
  assert.equal(seeStone(depth, 575, 264, 278), true);
  assert.equal(seeStone(depth, 575, 264, 349), false);
  assert.equal(seeStone(depth, 526, 336, 324), false); // grass in front of the left courtyard wall
  assert.equal(seeStone(depth, 598, 329, 330), true);  // the projecting near corner
  depth.enabled = false;
  assert.equal(seeStone(depth, 438, 236, 249), false);
});

test('each flank has open treads, a foreground cheek and a clear former stair site inside the court', () => {
  const depth = new SiegeDepth(rules);
  for (const [middle, near, old] of [[234, 243, 301], [953, 944, 886]]) {
    assert.equal(seeStone(depth, middle, 321.5, 321.5), false);
    assert.equal(seeStone(depth, near, 326, 321.5), true);
    assert.equal(seeStone(depth, near, 326, 351), false);
    assert.equal(seeStone(depth, old, 330, 314), false);
  }
  assert.equal(seeStone(depth, 719, 104, 110), false); // outer north opening
});

test('rubble removes only the collapsed landmark and switches only its painted light region', () => {
  const depth = new SiegeDepth(rules);
  depth.setRuins([1]);
  assert.equal(seeStone(depth, 438, 236, 249), false);
  assert.equal(seeStone(depth, 751, 236, 249), true);
  assert.equal(depth.hasRubbleAt(.365, .354), true);
  assert.equal(depth.hasRubbleAt(.626, .354), false);
  depth.setRuins([]);
  assert.equal(seeStone(depth, 438, 236, 249), true);
  const scaled = new SiegeDepth({ width: 2400, height: 2160 });
  assert.equal(scaled.occludes(438 * 2, 236 * 3, 249 * 3), true);
});

test('the four stairways affect only their clear width and meet the yard at the painted elevation', () => {
  for (const [x, y, dx, dy] of [[204, 339, 60, -35], [983, 339, -60, -35], [595, 164, 0, 35], [601, 502, -1, -56]]) {
    const sample = t => siegeSurface((x + t * dx) * 4, (y + t * dy) * 4, rules);
    assert.ok(sample(.45).stone > .99);
    assert.ok(sample(.45).uphillX * dx + sample(.45).uphillY * dy > 0);
    for (const t of [-.02, 0, 1, 1.02]) assert.ok(Math.abs(sample(t).rise) < .001);
    for (let n = 0; n <= 100; n++) assert.ok(Math.abs(sample(n / 100).rise) < 2.2);
  }
  assert.equal(siegeSurface(370 * 4, 302 * 4, rules).stone, 0);
  for (const old of [301, 886]) assert.equal(siegeSurface(old * 4, 312 * 4, rules).stone, 0);
  assert.equal(siegeSurface(301 * 4, 312 * 4, { ...rules, terrain: 'plains' }).stone, 0);
});

test('per-pose registration reads the two boots and ignores ink from a neighbouring atlas cell', () => {
  const pixels = new Uint8ClampedArray(FRAME_WIDTH * FRAME_HEIGHT * 4);
  for (let y = 55; y <= 112; y++) {
    for (const left of [46, 78]) for (let x = left; x < left + 7; x++) pixels[(y * FRAME_WIDTH + x) * 4 + 3] = 255;
  }
  for (let x = 50; x < 58; x++) pixels[(122 * FRAME_WIDTH + x) * 4 + 3] = 255;
  const sole = soleOf(pixels, FRAME_WIDTH, 0, 0);
  assert.equal(sole.pivotY, 113);
  assert.deepEqual(sole.contacts.map(contact => contact.x), [49, 81]);
});

test('the supporting boot stays on the touchdown point, then releases before landing and on a turn', () => {
  const landed = plantedStep(50, 200, .01, 1);
  const held = plantedStep(55, 202, .12, 1, landed);
  assert.deepEqual([55 + held.dx, 202 + held.dy], [50, 200]);
  const releasing = plantedStep(60, 204, .48, 1, held);
  assert.ok(Math.abs(releasing.dx) < 1 && Math.abs(releasing.dy) < 1);
  const next = plantedStep(62, 205, .51, 1, releasing);
  assert.deepEqual([next.dx, next.dy], [0, 0]);
  const turned = plantedStep(57, 205, .53, -1, next);
  assert.deepEqual([turned.dx, turned.dy], [0, 0]);
});
