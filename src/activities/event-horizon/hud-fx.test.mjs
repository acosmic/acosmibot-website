import test from 'node:test';
import assert from 'node:assert/strict';
import { comboTier, crossedMark, heatState, scoreGain, dashState, rollingCells, toastTone, FLARE_MIN } from './hud-fx.mjs';
import { formatStatus, effectList, FINAL_SECONDS, EXPIRING_SECONDS } from './course-hud.mjs';

test('combo tiers and milestones', () => {
  assert.deepEqual([0, 1, 9, 10, 24, 25, 50, 100].map(comboTier), ['', 'live', 'live', 'hot', 'hot', 'blaze', 'nova', 'mythic']);
  assert.equal(crossedMark(9, 10), 10);
  assert.equal(crossedMark(10, 11), 0);
  assert.equal(crossedMark(8, 30), 25, 'the highest mark passed wins');
  assert.equal(crossedMark(30, 0), 0);
});

test('heat states', () => {
  assert.deepEqual([0, 49, 50, 64, 65, 79, 80, 100].map(heatState), ['cool', 'cool', 'warm', 'warm', 'hot', 'hot', 'critical', 'critical']);
});

test('score gains flare only from a meaningful jump', () => {
  assert.equal(scoreGain(100, 100 + FLARE_MIN - 1), 0);
  assert.equal(scoreGain(100, 100 + FLARE_MIN), FLARE_MIN);
  assert.equal(scoreGain(500, 0), 0);
});

test('Phase Shift button state comes from run state alone', () => {
  assert.equal(dashState({ phase: .3 }, true, false), 'active');
  assert.equal(dashState({ phase: 0, charge: .3 }, false, false), 'active', 'a Breaker Shot charging up to fire');
  assert.equal(dashState({ phase: 0 }, true, true), 'pulse');
  assert.equal(dashState({ phase: 0 }, true, false), 'ready');
  assert.equal(dashState({ phase: 0 }, false, false), 'charging');
  // A raised Ice Shield keeps the button active; it shows first among the effects, draining.
  assert.equal(dashState({ phase: 0, ward: 2 }, false, false), 'active');
  const ward = effectList({ ward: 3, rules: { ward: 4 }, course: { ship: 2 }, timers: {}, shield: 0, mods: {} })[0];
  assert.equal(ward.key, 'ward'); assert.equal(ward.fraction, .75); assert.match(ward.label, /^Ice Shield up: blocks one hit, 3 seconds left$/);
  const bursting = effectList({ ward: 3, rules: { ward: 4, burst: .12 }, course: { ship: 2 }, timers: {}, shield: 0, mods: {} })[0];
  assert.equal(bursting.label, 'Ice Shield up: blocks one hit, then bursts, 3 seconds left');
});

test('only digits at the thousands place and above roll', () => {
  assert.deepEqual(rollingCells('12,345', '12,346'), []);
  assert.deepEqual(rollingCells('12,345', '13,345'), [1]);
  assert.deepEqual(rollingCells('19,999', '20,999').sort(), [0, 1]);
  assert.equal(rollingCells('9,999', '10,000'), null);
});

test('toast tones', () => {
  assert.equal(toastTone({ type: 'bounty' }), 'gold');
  assert.equal(toastTone({ type: 'gate-pass', effect: 'glass' }), 'warn');
  assert.equal(toastTone({ type: 'gate-pass', effect: 'magnet' }), 'cyan');
  assert.equal(toastTone({ type: 'something-new' }), 'info');
  assert.equal(toastTone(null), 'info');
});

test('sprint final seconds and expiring power-ups are flagged', () => {
  assert.equal(FINAL_SECONDS, 10);
  assert.equal(EXPIRING_SECONDS, 3);
  const sprint = t => formatStatus({ time: t, course: { format: 'sprint', anomalies: [] }, alive: true });
  assert.equal(sprint(100).final, false);
  assert.equal(sprint(175).final, true);
});
