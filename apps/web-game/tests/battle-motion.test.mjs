import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('../src/game/battle/battle-motion.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ES2020 } }).outputText;
const { actionColumn, axialView, fieldBearing, turningHeading, attackMotion, battlePose, locomotionPhase } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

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

test('a reversal passes through a vertical bearing at the same time at 30, 60 and 120 Hz', () => {
  for (const fps of [30, 60, 120]) {
    let heading = 0;
    for (let i = 0; i < fps / 5; i++) {
      heading = turningHeading(heading, -30 / fps, 0, 1000 / fps, 200, false);
      if (i + 1 === fps / 10) assert.ok(Math.abs(heading - Math.PI / 2) < 1e-8);
    }
    assert.ok(Math.abs(heading - Math.PI) < 1e-8);
    assert.equal(turningHeading(heading, 0, 0, 16, 200, false), heading);
  }
});

test('diagonal facing is stable and turns across the angle boundary take the short path', () => {
  const angle = Math.acos(.65);
  assert.equal(axialView(angle, true), true);
  assert.equal(axialView(angle, false), false);
  const nearWest = Math.PI - .04;
  assert.ok(Math.abs(turningHeading(nearWest, -1, -.04, 16, 200, false) - nearWest) < .09);
});

test('troops and commanders use all stride poses and land the strike at contact', () => {
  for (const axial of [false, true]) {
    const frames = axial ? 4 : 8;
    const stride = Array.from({ length: frames }, (_, i) => actionColumn({ ...timing, phase: i / frames }, axial));
    assert.equal(new Set(stride).size, frames);
    assert.equal(actionColumn({ ...timing, phase: 1 }, axial), stride[0]);
    assert.equal(actionColumn({ ...timing, age: timing.contact - .1 }, axial), axial ? 5 : 11);
    assert.equal(actionColumn({ ...timing, age: timing.contact }, axial), axial ? 6 : 12);
    assert.equal(actionColumn({ ...timing, gait: 0, age: timing.end }, axial), 0);
    assert.equal(actionColumn({ ...timing, reduced: true }, axial), 0);
  }
});

test('directional frames stay stable across a noisy boundary and wrap at north-east', () => {
  const rad = d => d * Math.PI/180;
  let row = 0;
  for (const angle of [22, 24, 21, 25]) {
    row = fieldBearing(rad(angle), row);
    assert.equal(row, 0);
  }
  assert.equal(fieldBearing(rad(31), row), 1);
  assert.equal(fieldBearing(rad(-29), 0), 7);
  assert.equal(fieldBearing(rad(357), 0), 0);
});
