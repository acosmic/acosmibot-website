// The v13 sounds are synthesised. A fake AudioContext checks that each sound named
// by course-events.mjs exists, makes noise, and never schedules an invalid ramp
// (an exponential ramp to 0 throws in browsers, and play() would swallow it).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAudio } from './audio.mjs';
import { COURSE_EVENTS, eventFeedback } from './course-events.mjs';
import { createRun, POWERUPS } from './sim.mjs';

const problems = [];
let sources = 0;
class Param {
  constructor(value = 0) { this.value = value; }
  setValueAtTime(v, t) { this.check('setValueAtTime', v, t); }
  linearRampToValueAtTime(v, t) { this.check('linearRamp', v, t); }
  exponentialRampToValueAtTime(v, t) { this.check('exponentialRamp', v, t); if (!(v > 0)) problems.push(`exponential ramp to ${v}`); }
  setTargetAtTime(v, t, c) { this.check('setTarget', v, t); if (!(c > 0)) problems.push(`time constant ${c}`); }
  cancelScheduledValues() {}
  check(kind, v, t) { if (!Number.isFinite(v) || !Number.isFinite(t) || t < 0) problems.push(`${kind}(${v}, ${t})`); }
}
class Node {
  constructor() { for (const p of ['gain', 'frequency', 'detune', 'Q', 'threshold', 'ratio', 'attack', 'release', 'playbackRate']) this[p] = new Param(1); }
  connect(target) { return target; }
  disconnect() {}
  start(t = 0) { if (!Number.isFinite(t)) problems.push(`start(${t})`); }
  stop(t = 0) { if (!Number.isFinite(t)) problems.push(`stop(${t})`); }
}
class FakeContext {
  constructor() { this.currentTime = 1; this.sampleRate = 8000; this.state = 'running'; this.destination = new Node(); }
  createGain() { return new Node(); }
  createOscillator() { sources++; return new Node(); }
  createBufferSource() { sources++; return new Node(); }
  createBiquadFilter() { return new Node(); }
  createDynamicsCompressor() { return new Node(); }
  createBuffer(channels, length) { const data = new Float32Array(length); return { getChannelData: () => data }; }
  resume() { return Promise.resolve(); }
  suspend() { return Promise.resolve(); }
}

test('every v13 sound exists, makes noise and schedules only valid ramps', () => {
  globalThis.window = { AudioContext: FakeContext };
  try {
    const audio = createAudio(), run = createRun(1234, 0);
    const calls = [['courseReveal'], ['revealTick', { index: 3 }], ...POWERUPS.map(kind => ['powerup', { kind }]),
      ['jetWarn', { side: 0 }], ['jetWarn', { side: 1 }], ['crystal', { combo: 40 }]];
    for (const type of COURSE_EVENTS) {
      const fb = eventFeedback({ type, effect: 'magnet', effects: ['magnet', 'glass', 'lens'], radii: [1, .8, .6], kind: 'magnet', id: run.bounties[0].id, side: 0, pass: 1, round: 1, bonus: 1, reward: 1, combo: 3, radius: .8, angle: 0 }, run);
      if (fb?.sound) calls.push(fb.sound);
    }
    calls.push(['gateCurse']);
    for (const [name, options] of calls) {
      const before = sources;
      audio.play(name, options);
      assert.ok(sources > before, `${name} made no sound (missing effect?)`);
    }
    assert.deepEqual(problems, []);
  } finally { delete globalThis.window; }
});
