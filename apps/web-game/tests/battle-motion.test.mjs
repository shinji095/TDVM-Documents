import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('../src/game/battle/battle-motion.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ES2020 } }).outputText;
const { attackMotion, battlePose, locomotionPhase } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

test('gait follows distance equally at 30, 60 and 120 fps', () => {
  const phases = [30, 60, 120].map(fps => {
    let phase = 0;
    for (let n = 0; n < fps; n++) phase = locomotionPhase(phase, 1.7 / fps, 1000 / fps);
    return phase;
  });
  for (const phase of phases) assert.ok(Math.abs(phase - .7) < 1e-10);
});

test('stopping plants the next foot and stays planted', () => {
  for (const start of [.1, .42, .6, .93]) {
    let phase = start;
    for (let n = 0; n < 30; n++) phase = locomotionPhase(phase, 0, 16.67, true);
    assert.ok(Math.abs(phase * 2 - Math.round(phase * 2)) < .002);
    assert.equal(locomotionPhase(phase, 0, 16.67, true), phase);
  }
});

test('a catch-up frame cannot skip most of the gait cycle', () => {
  assert.ok(locomotionPhase(0, 2, 32) <= .1);
  assert.equal(locomotionPhase(.4, 1, 0), .4);
  assert.equal(locomotionPhase(.4, -1, 16), .4);
});

const timing = { phase: .3, gait: 1, age: -1, contact: 190, recoil: 265,
  reset: 440, end: 550, frames: 4, sparse: false, heavy: false, reduced: false, combat: true };

test('windup never displays contact before the scheduled hit', () => {
  assert.equal(battlePose({ ...timing, age: 0 }), 8);
  assert.equal(battlePose({ ...timing, age: 189.9 }), 8);
  assert.equal(battlePose({ ...timing, age: 190 }), 9);
  assert.equal(battlePose({ ...timing, age: 265 }), 10);
  assert.equal(battlePose({ ...timing, age: 440 }), 11);
  assert.equal(battlePose({ ...timing, age: 550, gait: 0 }), 0);
});

test('strike has anticipation, a short contact hold, and settles to rest', () => {
  assert.equal(attackMotion(0, 190, 550), 0);
  assert.ok(attackMotion(70, 190, 550) < 0);
  assert.equal(attackMotion(190, 190, 550), 1);
  assert.equal(attackMotion(220, 190, 550), 1);
  assert.ok(attackMotion(400, 190, 550) < 1);
  assert.equal(attackMotion(550, 190, 550), 0);
});

test('reduced motion keeps walking still while preserving attack feedback', () => {
  assert.equal(battlePose({ ...timing, reduced: true }), 0);
  assert.equal(battlePose({ ...timing, reduced: true, age: 190 }), 7);
});
