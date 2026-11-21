import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({ appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null } });
after(() => vite.close());
const { createBattle, CZ_HIGHLANDS_SIZE, DEFAULT_RULES, stateHash, step, terrainBlocked, terrainCrossing, terrainPath } =
  await vite.ssrLoadModule('@tdvm/battle-engine');
const { MarchTrail, rankPosition } = await vite.ssrLoadModule('/src/game/battle/march-formation.ts');
const { orderTrail } = await vite.ssrLoadModule('/src/game/battle/battle-orders.ts');
const { LiveSession } = await vite.ssrLoadModule('/src/game/battle/live-session.ts');
const rules = { ...DEFAULT_RULES, ...CZ_HIGHLANDS_SIZE, terrain: 'cz-highlands', aggroRadius: 0 };
const soldier = (x, y, owner, troopType = 'FOOT') => ({ x, y, owner, troopType, code: troopType, quantity: 5, hp: 200, attack: 2, defense: 1 });

test('the rear rank follows the leader around a bend instead of cutting the corner', () => {
  const trail = new MarchTrail(1);
  for (let x = 0; x <= 70; x += 5) trail.update({ x, y: 40 }, undefined, 16);
  for (let y = 45; y <= 60; y += 5) trail.update({ x: 70, y }, undefined, 16);
  const rear = trail.station(40, true);
  assert.deepEqual(rear.point, { x: 50, y: 40 });
  assert.equal(rear.angle, 0);
});

test('each drawn footstep beside the west wall remains on walkable terrain', () => {
  const trail = new MarchTrail(1);
  let leader = { x: 280, y: 910 };
  trail.update(leader, undefined, 16);
  let rear = rankPosition(trail, leader, -65, 45, true, undefined, 12, rules);
  const approach = terrainPath(rules, leader, { x: 1950, y: 1300 });
  assert.ok(approach.length > 1);
  for (const point of approach) {
    const start = leader;
    const n = Math.ceil(Math.hypot(point.x - start.x, point.y - start.y) / 4);
    for (let i = 1; i <= n; i++) {
      leader = { x: start.x + (point.x - start.x) * i / n, y: start.y + (point.y - start.y) * i / n };
      trail.update(leader, undefined, 16);
      const next = rankPosition(trail, leader, -65, 45, true, rear, 10, rules);
      assert.ok(!terrainBlocked(rules, next.x, next.y));
      assert.ok(!terrainCrossing(rules, rear, next));
      rear = next;
    }
  }
  assert.ok(Math.hypot(rear.x - leader.x, rear.y - leader.y) < 100);
});

test('a displayed archer approach follows the opening and ends at weapon range', () => {
  const state = createBattle({ rules, seed: 'approach', attacker: [soldier(270, 970, 'mine', 'ARCHER')],
    defender: [soldier(2340, 1350, 'other')] });
  const [archer, target] = state.squads;
  archer.order = { type: 'ATTACK', targetId: target.id };
  const { points } = orderTrail(state, archer);
  assert.ok(points.length > 1);
  let last = archer;
  for (const p of points) { assert.ok(!terrainCrossing(rules, last, p)); last = p; }
  assert.ok(Math.abs(Math.hypot(last.x - target.x, last.y - target.y) - rules.profiles.ARCHER.range) < .01);
});

test('a delayed live packet is played tick by tick and orders go to the selected marches', async t => {
  let socket;
  class Socket extends EventTarget {
    static OPEN = 1;
    readyState = 1;
    sent = [];
    constructor() { super(); socket = this; }
    send(message) { this.sent.push(JSON.parse(message)); }
    deliver(message) { this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) })); }
    close() {}
  }
  const originalSocket = globalThis.WebSocket;
  globalThis.WebSocket = Socket;
  t.after(() => { globalThis.WebSocket = originalSocket; });
  const session = new LiveSession(() => 'ws://localhost/battle', 'test');
  const server = createBattle({ rules, seed: 'live-buffer', attacker: [soldier(280, 1430, 'one'), soldier(350, 1390, 'two')],
    defender: [soldier(4550, 1380, 'other')] });
  socket.deliver({ t: 'snapshot', battle: { state: server, mySide: 0, myOwners: ['one', 'two'] } });
  await session.whenReady();
  const order = { type: 'MOVE', squadIds: [0, 1, 2], x: 600, y: 1450, formation: true };
  session.order(order);
  assert.deepEqual(socket.sent.map(m => [m.order.owner, m.order.squadIds, m.order.formation]), [['one', [0], true], ['two', [1], true]]);
  let clock = 1000;
  t.mock.method(performance, 'now', () => clock);
  for (let i = 0; i < 3; i++) step(server, [], [0, 1]);
  const packet = { t: 'frame', upto: 3, commands: [], hash: stateHash(server) };
  socket.deliver(packet);
  socket.deliver(packet);
  session.update(clock);
  assert.equal(session.state.tick, 0);
  clock += 50;
  assert.ok(session.update(clock) < .2);
  assert.equal(session.state.tick, 1);
  clock += 50;
  assert.ok(session.update(clock) > .5);
  assert.equal(session.state.tick, 1);
  session.update(clock + 100);
  assert.equal(session.state.tick, 2);
  session.update(clock + 200);
  assert.equal(stateHash(session.state), packet.hash);
  assert.ok(!socket.sent.some(message => message.t === 'resync'));
  session.close();
});
