// Darkn1de staging against the v13 engine: the seeded arrival time, boss-rush
// rounds, and a hole clock that never jumps between rounds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRun, describeCourse, step } from './sim.mjs';
import { bossTimeline, holeTimeOffset, darkn1deView, bossCaption, createDarkCues, SIGHTINGS, ARRIVAL } from './darkn1de-fx.mjs';
import { dailyFlags } from './flight-setup.mjs';
import { warp } from './dev-tools.mjs';

// Keep the pilot alive and score-neutral while time passes (as darkn1de.test does).
function hold(s, until, input = {}) { while (s.alive && s.clock < until) { s.radius = .85; s.velocity = 0; s.heat = 0; s.phase = 1; step(s, input); } return s; }

test('the timeline follows the seeded arrival, and omens scale to it', () => {
  const seed = 1, course = describeCourse(seed, 0);
  assert.ok(course.bossAt && course.bossAt !== ARRIVAL, 'seed 1 has a non-default boss time');
  const s = createRun(seed, 0), tl = bossTimeline(s);
  assert.equal(tl.arrival, course.bossAt); assert.equal(tl.breach, null); assert.equal(tl.round, 0);
  assert.deepEqual(tl.sightings, SIGHTINGS.map(t => t * course.bossAt / ARRIVAL));
  assert.ok(tl.sightings.at(-1) < course.bossAt);
  // At the arrival the engine starts stage 1 and the timeline reports its breach time.
  hold(s, course.bossAt + .05);
  assert.equal(s.darkStage, 1);
  const active = bossTimeline(s);
  assert.equal(active.arrival, s.darkArrivedAt); assert.equal(active.breach, s.breachAt);
  assert.equal(darkn1deView(s).active, true);
  // Seed 1 is an inverted-controls day, so Darkn1de flips the controls back to normal.
  assert.ok(s.course.anomalies.includes('inverted'));
  assert.equal(bossCaption(s)[1], 'HOLD TO CLIMB');
  const plain = createRun(2, 0);
  assert.ok(!plain.course.anomalies.includes('inverted'));
  hold(plain, plain.course.bossAt + .05);
  assert.equal(bossCaption(plain)[1], 'RELEASE TO CLIMB');
});

test('boss rush: round one at 0:20, a caption with the round, and he returns', () => {
  const flags = dailyFlags(6), s = createRun(5, flags);
  assert.equal(s.course.format, 'bossrush');
  assert.equal(bossTimeline(s).arrival, 20); assert.deepEqual(bossTimeline(s).sightings, []);
  const flown = warp(s, 95).state;
  assert.ok(flown.alive); assert.equal(flown.bossRound, 1); assert.equal(flown.darkStage, 3);
  const next = bossTimeline(flown);
  assert.equal(next.round, 1); assert.ok(next.arrival > flown.clock, 'next round is scheduled ahead');
  const back = hold(structuredClone(flown), next.arrival + .05);
  assert.equal(back.darkStage, 1);
  assert.equal(bossCaption(back)[0], 'DARKN1DE · ROUND 2');
});

test('the hole clock is continuous across a defeat and the next round', () => {
  const s = warp(createRun(5, dailyFlags(6)), 95).state;
  let previous = null, worst = 0;
  const probe = structuredClone(s), end = bossTimeline(s).arrival + 6;
  while (probe.alive && probe.clock < end) {
    probe.radius = .85; probe.velocity = 0; probe.heat = 0; probe.phase = 1; step(probe, {});
    const holeTime = probe.clock - darkn1deView(probe).holeTime;
    if (previous !== null) worst = Math.max(worst, Math.abs(holeTime - previous));
    previous = holeTime;
  }
  assert.ok(worst < .2, `hole time jumped by ${worst}`);
  assert.equal(probe.darkStage, 1, 'the probe reached round two');
});

test('holeTimeOffset handles a missing arrival or breach', () => {
  assert.equal(holeTimeOffset(100, null, null), 0);
  assert.ok(Number.isFinite(holeTimeOffset(300, 240, null)));
  assert.ok(holeTimeOffset(300, 240, 285) > 0);
});

test('cues fire once per round, including the boss-rush return', () => {
  const s = warp(createRun(5, dailyFlags(6)), 95).state, cues = createDarkCues(), heard = [];
  const probe = structuredClone(s), end = bossTimeline(s).arrival + 3;
  while (probe.alive && probe.clock < end) {
    probe.radius = .85; probe.velocity = 0; probe.heat = 0; probe.phase = 1; step(probe, {});
    for (const [cue] of cues(probe)) heard.push(cue);
  }
  assert.ok(heard.length > 0, 'the return is announced');
  assert.equal(new Set(heard).size, heard.length, `no cue repeats: ${heard.join(',')}`);
});
