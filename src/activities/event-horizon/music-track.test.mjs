// The recorded music track: which mix each screen gets, the loop region, and the player in
// audio.mjs driven through a fake AudioContext (start after a gesture, repeat on the loop
// point, quiet and muffled in menus, silent when muted, the bed as fallback).
import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACK, TRACK_GAIN, TRACK_MIX, musicScene, loopWindow } from './music-track.mjs';
import { createAudio } from './audio.mjs';

test('only a flight plays the track in full; every menu gets the quiet mix', () => {
  for (const mode of ['preparing', 'ready', 'playing']) assert.equal(musicScene({ mode }), 'flight', mode);
  for (const mode of ['intro', 'paused', 'dead', 'watching', undefined]) assert.equal(musicScene({ mode }), 'menu', String(mode));
  assert.equal(musicScene({ mode: 'watching', watching: true, watchedStatus: 'playing' }), 'flight');
  assert.equal(musicScene({ mode: 'watching', watching: true, watchedStatus: 'paused' }), 'menu');
  assert.equal(musicScene({ mode: 'watching', watching: true, watchedStatus: 'connecting' }), 'menu');
  assert.ok(TRACK_MIX.menu.gain < TRACK_MIX.flight.gain * .5, 'menus are clearly quieter');
  assert.ok(TRACK_MIX.menu.gain > 0, 'but the song never stops');
  assert.ok(TRACK_MIX.menu.cutoff < 2000 && TRACK_MIX.flight.cutoff > 15000);
  assert.match(TRACK.url, /^\/activities\/event-horizon\/assets\/.+\.(mp3|m4a)$/);
});

test('the loop region is clamped to the file', () => {
  assert.deepEqual(loopWindow(180, {}), { start: 0, end: 180, fade: .05 });
  assert.deepEqual(loopWindow(180, { loopStart: 22, loopEnd: 176.5, fade: .05 }), { start: 22, end: 176.5, fade: .05 });
  assert.deepEqual(loopWindow(180, { loopStart: 22, loopEnd: 400 }), { start: 22, end: 180, fade: .05 });
  assert.deepEqual(loopWindow(180, { loopStart: 179.5, loopEnd: 180 }), { start: 0, end: 180, fade: .05 });
  assert.equal(loopWindow(180, { loopStart: -3 }).start, 0);
  assert.equal(loopWindow(10, { fade: 60 }).fade, 2.5, 'a crossfade never exceeds a quarter of the loop');
  assert.equal(loopWindow(NaN, {}).end, 0);
  assert.equal(loopWindow(180, { loopEnd: 180, fade: 0 }).fade, 0, 'a file cut to loop repeats with a straight cut');
  assert.deepEqual(loopWindow(180.03, TRACK), { start: 0, end: 180, fade: 0 });
});

class Param {
  constructor(value = 0) { this.value = value; this.targets = []; this.events = []; }
  setValueAtTime(v, t) { this.events.push(['set', v, t]); }
  linearRampToValueAtTime(v, t) { this.events.push(['ramp', v, t]); }
  exponentialRampToValueAtTime() {}
  setTargetAtTime(v, t, c) { assert.ok(c > 0); this.targets.push(v); }
  cancelScheduledValues() {}
}
class Node {
  constructor(kind) { this.kind = kind; for (const p of ['gain', 'frequency', 'detune', 'Q', 'threshold', 'ratio', 'attack', 'release']) this[p] = new Param(1); }
  connect(target) { this.to = target; return target; }
  start(when, offset) { this.started = [when, offset]; }
  stop(when) { this.stopped = when; }
}
function fakeWindow({ state = 'running', duration = 100 } = {}) {
  const made = { sources: [], gains: [], filters: [], oscillators: 0, decoded: 0 };
  class Context {
    constructor() { this.currentTime = 1; this.sampleRate = 8000; this.state = state; this.destination = new Node('out'); made.ctx = this; }
    createGain() { const n = new Node('gain'); made.gains.push(n); return n; }
    createOscillator() { made.oscillators++; return new Node('osc'); }
    createBufferSource() { const n = new Node('source'); made.sources.push(n); return n; }
    createBiquadFilter() { const n = new Node('filter'); made.filters.push(n); return n; }
    createDynamicsCompressor() { return new Node('limiter'); }
    createBuffer(channels, length) { const data = new Float32Array(length); return { getChannelData: () => data }; }
    decodeAudioData() { made.decoded++; return Promise.resolve({ duration, track: true }); }
    resume() { this.state = 'running'; return Promise.resolve(); }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
  }
  return { window: { AudioContext: Context }, made };
}
const okFetch = () => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) });
const trackSources = made => made.sources.filter(s => s.buffer?.track);
const frame = (audio, scene, music = scene === 'flight') => audio.update({ music, scene, active: scene === 'flight', intensity: .5, boost: false });

test('the track starts from the top once audio runs, then repeats from the loop point', async t => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const { window, made } = fakeWindow({ state: 'suspended', duration: 100 });
  globalThis.window = window;
  try {
    const audio = createAudio();
    assert.equal(await audio.loadTrack({ url: '/x.mp3', loopStart: 20, loopEnd: 90, fade: .05 }, okFetch), true);
    assert.deepEqual(audio.trackState, { ready: true, playing: false, scene: 'menu', start: 20, end: 90, nextAt: 0 });
    frame(audio, 'menu');
    assert.equal(trackSources(made).length, 0, 'nothing plays before a gesture resumes the context');
    audio.unlock(); frame(audio, 'menu');
    const [first] = trackSources(made);
    assert.deepEqual(first.started, [1.05, 0], 'the intro plays from the top');
    assert.ok(Math.abs(audio.trackState.nextAt - 91.05) < 1e-9);
    frame(audio, 'menu'); assert.equal(trackSources(made).length, 1, 'one source per pass');
    // Well before the loop point nothing is scheduled; inside the look-ahead the repeat is.
    made.ctx.currentTime = 80; t.mock.timers.tick(500);
    assert.equal(trackSources(made).length, 1);
    made.ctx.currentTime = 89; t.mock.timers.tick(500);
    const second = trackSources(made)[1];
    assert.deepEqual(second.started, [91.05, 20], 'the repeat starts on the loop point, at the loop start');
    assert.ok(Math.abs(first.stopped - 91.15) < 1e-9, 'the old pass stops after the crossfade');
    assert.ok(Math.abs(audio.trackState.nextAt - 161.05) < 1e-9, 'later passes are one loop long');
    t.mock.timers.tick(500); assert.equal(trackSources(made).length, 2, 'a repeat is scheduled once');
    // A missed deadline (a stalled timer) restarts straight away instead of going silent.
    made.ctx.currentTime = 200; t.mock.timers.tick(500);
    assert.deepEqual(trackSources(made)[2].started, [200.02, 20]);
    // A straight cut: the old pass stops exactly where the new one starts.
    const cut = createAudio();
    await cut.loadTrack({ url: '/x.mp3', loopEnd: 90, fade: 0 }, okFetch); cut.unlock(); frame(cut, 'menu');
    const before = trackSources(made).length, startAt = 1.05;
    made.ctx.currentTime = startAt + 88; t.mock.timers.tick(500);
    const [older, newer] = trackSources(made).slice(before - 1);
    assert.deepEqual(newer.started, [startAt + 90, 0]); assert.equal(older.stopped, startAt + 90);
  } finally { delete globalThis.window; }
});

test('menus play the track quiet and muffled, a flight opens it up, mute silences it', async t => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const { window, made } = fakeWindow();
  globalThis.window = window;
  try {
    const audio = createAudio();
    await audio.loadTrack({ url: '/x.mp3' }, okFetch);
    frame(audio, 'menu');
    const filter = made.filters.find(f => f.to?.kind === 'gain' && f.frequency.value === TRACK_MIX.menu.cutoff), out = filter.to;
    assert.deepEqual(out.gain.targets, [TRACK_GAIN * TRACK_MIX.menu.gain], 'the lobby fades the song in at the quiet level');
    frame(audio, 'flight');
    assert.equal(out.gain.targets.at(-1), TRACK_GAIN * TRACK_MIX.flight.gain);
    assert.equal(filter.frequency.targets.at(-1), TRACK_MIX.flight.cutoff);
    frame(audio, 'flight'); assert.equal(out.gain.targets.length, 2, 'the mix only moves when the screen changes');
    frame(audio, 'menu');
    assert.equal(out.gain.targets.at(-1), TRACK_GAIN * TRACK_MIX.menu.gain, 'pause and results drop back');
    assert.equal(filter.frequency.targets.at(-1), TRACK_MIX.menu.cutoff);
    assert.equal(made.oscillators, 0, 'the synthesised bed stays off while the track plays');
    audio.setMuted(true); assert.equal(out.gain.targets.at(-1), 0);
    audio.setMuted(false); assert.equal(out.gain.targets.at(-1), TRACK_GAIN * TRACK_MIX.menu.gain);
    assert.equal(trackSources(made).length, 1, 'muting never restarts the song');
  } finally { delete globalThis.window; }
});

test('without a track file the synthesised bed plays as before', async t => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const { window, made } = fakeWindow();
  globalThis.window = window;
  try {
    const audio = createAudio();
    assert.equal(await audio.loadTrack({ url: '/x.mp3' }, () => Promise.resolve({ ok: false })), false);
    assert.equal(await audio.loadTrack({ url: '/x.mp3' }, () => Promise.reject(new Error('offline'))), false);
    assert.equal(await audio.loadTrack({}, okFetch), false);
    assert.equal(audio.trackState.ready, false);
    frame(audio, 'menu', false); assert.equal(made.oscillators, 0, 'the lobby stays silent, as before');
    frame(audio, 'flight'); assert.ok(made.oscillators > 0, 'the bed starts for a flight');
    assert.equal(trackSources(made).length, 0);
  } finally { delete globalThis.window; }
});

test('a hidden tab suspends audio and only a running song resumes it', async t => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const { window, made } = fakeWindow();
  globalThis.window = window;
  try {
    const audio = createAudio();
    audio.prepare(); made.ctx.state = 'suspended';
    audio.resume(); assert.equal(made.ctx.state, 'suspended', 'never resumes before anything played');
    made.ctx.state = 'running';
    await audio.loadTrack({ url: '/x.mp3' }, okFetch); frame(audio, 'menu');
    audio.suspend(); assert.equal(made.ctx.state, 'suspended');
    audio.resume(); assert.equal(made.ctx.state, 'running');
  } finally { delete globalThis.window; }
});
