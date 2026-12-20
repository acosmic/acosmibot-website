// The recorded music: the track list, which part each screen plays, and the two-voice
// player driven through a fake AudioContext (quiet menu loop, the build on the first
// countdown tick, the drop on GO, the flight loop, ducking on pause, shuffle, fallback).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { TRACKS, TRACK_CHOICES, SHUFFLE, TRACK_GAIN, DUCK, FADES, musicScene, pickTrack, launchOffset, trackById } from './music-track.mjs';
import { createMusicPlayer } from './music-player.mjs';
import { createAudio } from './audio.mjs';

test('each screen plays the right part of the song', () => {
  for (const mode of ['intro', 'preparing', 'ready', 'dead', 'watching', undefined]) assert.equal(musicScene({ mode }), 'menu', String(mode));
  assert.equal(musicScene({ mode: 'ready', counting: true }), 'countdown', 'the build belongs to the 3-2-1 only');
  assert.equal(musicScene({ mode: 'intro', counting: true }), 'menu');
  assert.equal(musicScene({ mode: 'playing' }), 'flight');
  assert.equal(musicScene({ mode: 'paused', flown: true }), 'paused');
  assert.equal(musicScene({ mode: 'paused', flown: false }), 'menu', 'a pause on the ready screen has no flight music to duck');
  assert.equal(musicScene({ mode: 'watching', watching: true, watchedStatus: 'playing' }), 'flight');
  assert.equal(musicScene({ mode: 'watching', watching: true, watchedStatus: 'paused' }), 'paused');
  for (const watchedStatus of ['ready', 'connecting', 'dead']) assert.equal(musicScene({ mode: 'watching', watching: true, watchedStatus }), 'menu');
});

test('every track has both files, whole-bar loops and a drop three seconds in', () => {
  assert.deepEqual(TRACK_CHOICES, [SHUFFLE, 'event-horizon', 'glass-tide', 'umbra', 'redline']);
  for (const track of TRACKS) {
    const bar = 240 / track.bpm;
    for (const part of [track.menu, track.launch]) {
      assert.match(part.url, /^\/activities\/event-horizon\/assets\/music-[a-z-]+\.mp3$/, 'a name the test gateway serves');
      assert.ok(existsSync(new URL(`../../../public${part.url}`, import.meta.url)), `${part.url} is missing`);
      const bars = (part.loopEnd - part.loopStart) / bar;
      assert.ok(Math.abs(bars - Math.round(bars)) < .002 && Math.round(bars) >= 8, `${part.url} loops ${bars} bars`);
    }
    assert.equal(track.menu.loopStart, 0);
    assert.equal(track.launch.drop, 3); assert.equal(track.launch.loopStart, 3, 'the build plays once; only the groove repeats');
    assert.equal(trackById(track.id), track);
  }
  assert.equal(trackById('nope'), null);
  assert.ok(DUCK.gain < .5 && DUCK.cutoff < 2000 && TRACK_GAIN > 0);
});

test('a chosen track is used as is; shuffle never repeats the last track', () => {
  assert.equal(pickTrack('umbra', 'umbra').id, 'umbra');
  for (const previous of [null, ...TRACKS.map(t => t.id)]) for (const r of [0, .2, .49, .5, .99, .999999, 1]) {
    const picked = pickTrack(SHUFFLE, previous, () => r);
    assert.ok(TRACKS.includes(picked)); assert.notEqual(picked.id, previous);
  }
  assert.equal(pickTrack('unknown', null, () => 0), TRACKS[0], 'an unknown setting shuffles');
  assert.equal(new Set([0, .3, .6, .9].map(r => pickTrack(SHUFFLE, null, () => r).id)).size, 4);
});

test('a voice that joins late lands where the song would be', () => {
  const part = { loopStart: 3, loopEnd: 103 };
  assert.equal(launchOffset(0, part), 0); assert.equal(launchOffset(-1, part), 0); assert.equal(launchOffset(NaN, part), 0);
  assert.equal(launchOffset(1.5, part), 1.5, 'still inside the build');
  assert.equal(launchOffset(60, part), 60);
  assert.equal(launchOffset(103, part), 3, 'the groove repeats without the build');
  assert.equal(launchOffset(253.5, part), 53.5);
});

class Param {
  constructor(value = 0) { this.value = value; this.targets = []; this.events = []; }
  setValueAtTime(v, t) { this.events.push(['set', v, t]); }
  linearRampToValueAtTime(v, t) { this.events.push(['ramp', v, t]); }
  exponentialRampToValueAtTime() {}
  setTargetAtTime(v, t, c) { assert.ok(c > 0 && Number.isFinite(t)); this.targets.push(v); }
  cancelScheduledValues() {}
}
class Node {
  constructor(kind) { this.kind = kind; for (const p of ['gain', 'frequency', 'detune', 'Q', 'threshold', 'ratio', 'attack', 'release']) this[p] = new Param(1); }
  connect(target) { this.to = target; return target; }
  start(when, offset) { this.started = [when, offset]; }
  stop(when) { this.stopped = when; }
}
function fakeWindow({ state = 'running' } = {}) {
  const made = { sources: [], gains: [], filters: [], oscillators: 0 };
  class Context {
    constructor() { this.currentTime = 10; this.sampleRate = 8000; this.state = state; this.destination = new Node('out'); made.ctx = this; }
    createGain() { const n = new Node('gain'); made.gains.push(n); return n; }
    createOscillator() { made.oscillators++; return new Node('osc'); }
    createBufferSource() { const n = new Node('source'); made.sources.push(n); return n; }
    createBiquadFilter() { const n = new Node('filter'); made.filters.push(n); return n; }
    createDynamicsCompressor() { return new Node('limiter'); }
    createBuffer(channels, length) { const data = new Float32Array(length); return { getChannelData: () => data }; }
    decodeAudioData(data) { return Promise.resolve({ duration: data.url.includes('-menu') ? 22.2 : 140, url: data.url }); }
    resume() { this.state = 'running'; return Promise.resolve(); }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
  }
  return { window: { AudioContext: Context }, made, Context };
}
const fetchAll = url => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve({ url }) });
const recorded = made => made.sources.filter(s => s.buffer?.url);
const [EH, GLASS] = TRACKS;
function player(options = {}) {
  const { made, Context } = fakeWindow(options), ctx = new Context(), bus = new Node('bus');
  return { made, ctx, bus, music: createMusicPlayer({ context: () => ctx, output: () => bus, fetcher: options.fetcher ?? fetchAll }) };
}

test('lobby loop, build on the first tick, drop on GO, flight loop, quiet pause, back to the menu', async () => {
  const { made, ctx, music } = player();
  assert.equal(await music.select(EH), true);
  music.update('menu');
  const [menu] = recorded(made);
  assert.match(menu.buffer.url, /event-horizon-menu/);
  assert.deepEqual([menu.loop, menu.loopStart, menu.loopEnd, menu.started[1]], [true, 0, EH.menu.loopEnd, 0], 'the opening repeats as a whole');
  assert.deepEqual(music.state, { track: 'event-horizon', loading: null, scene: 'menu', menu: true, launch: false, ready: true });
  music.update('menu'); music.update('menu'); assert.equal(recorded(made).length, 1, 'the ready screen keeps the same loop running');
  assert.ok(music.covers());

  ctx.currentTime = 20; music.countdown();
  const launch = recorded(made)[1];
  assert.match(launch.buffer.url, /event-horizon-launch/);
  assert.deepEqual(launch.started, [20.03, 0], 'the build starts from the top on the first tick');
  assert.deepEqual([launch.loop, launch.loopStart, launch.loopEnd], [true, 3, EH.launch.loopEnd], 'so the drop is 3 s later and only the groove repeats');
  assert.ok(menu.stopped > 20 && menu.stopped < 20.6, 'the menu gives way within the first beat');
  music.update('countdown'); ctx.currentTime = 23.03; music.update('flight'); ctx.currentTime = 200; music.update('flight');
  assert.equal(recorded(made).length, 2, 'GO and the flight need no new voice: the loop is the browser\'s own');
  assert.deepEqual(music.state, { track: 'event-horizon', loading: null, scene: 'flight', menu: false, launch: true, ready: true });

  const filter = made.filters[0], duck = filter.to;
  music.update('paused');
  assert.equal(duck.gain.targets.at(-1), DUCK.gain); assert.equal(filter.frequency.targets.at(-1), DUCK.cutoff);
  music.update('flight');
  assert.equal(duck.gain.targets.at(-1), 1); assert.equal(filter.frequency.targets.at(-1), DUCK.open);
  assert.equal(recorded(made).length, 2, 'a pause never restarts the song');

  ctx.currentTime = 300; music.update('menu');
  assert.ok(launch.stopped > 300 && launch.stopped < 300 + FADES.toMenu * 2, 'the results fade the flight music out');
  const again = recorded(made)[2];
  assert.match(again.buffer.url, /event-horizon-menu/); assert.equal(again.started[1], 0);
  assert.equal(again.to.gain.events[0][1], 0, 'and fade the quiet opening back in');
});

test('a count that is cancelled returns to the menu loop', async () => {
  const { made, ctx, music } = player();
  await music.select(GLASS); music.update('menu');
  ctx.currentTime = 30; music.countdown(); music.update('countdown');
  ctx.currentTime = 31.2; music.update('menu');
  const [, launch, menu] = recorded(made);
  assert.ok(launch.stopped > 31.2); assert.match(menu.buffer.url, /glass-tide-menu/);
  ctx.currentTime = 40; music.countdown();
  assert.deepEqual(recorded(made)[3].started, [40.03, 0], 'the next count builds from the top again');
});

test('late voices join in time: a slow download, a spectator, a count on the unlocking press', async () => {
  let release;
  const slow = url => url.includes('launch') ? new Promise(resolve => { release = () => resolve({ ok: true, arrayBuffer: () => Promise.resolve({ url }) }); }) : fetchAll(url);
  const { made, ctx, music } = player({ fetcher: slow });
  const loading = music.select(EH);
  await new Promise(resolve => setImmediate(resolve));
  music.update('menu'); assert.equal(recorded(made).length, 1, 'the small menu file plays while the launch file loads');
  ctx.currentTime = 50; music.countdown(); music.update('countdown');
  assert.equal(recorded(made).length, 1); assert.equal(music.covers(), false, 'nothing recorded yet, so the synth bed may play');
  ctx.currentTime = 51.4; release(); await loading; music.update('countdown');
  const late = recorded(made)[1];
  assert.ok(Math.abs(late.started[1] - 1.4) < 1e-9, 'it joins 1.4 s into the build, so the drop still lands on GO');

  const watcher = player(); await watcher.music.select(EH); watcher.music.update('menu'); watcher.music.update('flight');
  assert.equal(recorded(watcher.made)[1].started[1], 3, 'a spectator joins on the groove, not the build');

  const locked = player({ state: 'suspended' }); await locked.music.select(EH);
  locked.music.update('menu'); locked.music.countdown();
  assert.equal(recorded(locked.made).length, 0, 'nothing plays before the context runs');
  locked.ctx.state = 'running'; locked.music.update('countdown');
  assert.deepEqual(recorded(locked.made)[0].started, [10.03, 0], 'then the build starts from its top');
});

test('shuffle brings a new track to the results; a missing file keeps the old music', async () => {
  const { made, ctx, music } = player();
  await music.select(EH); music.update('menu'); music.countdown(); music.update('flight');
  ctx.currentTime = 100;
  const loading = music.select(GLASS);
  assert.equal(music.state.loading, 'glass-tide');
  music.update('menu');
  assert.equal(recorded(made).length, 2, 'the results wait a moment for the new track instead of flashing the old one');
  await loading; ctx.currentTime = 100.4; music.update('menu');
  assert.match(recorded(made)[2].buffer.url, /glass-tide-menu/);
  assert.equal(music.state.track, 'glass-tide');
  assert.equal(await music.select(GLASS), true); assert.equal(music.state.loading, null, 'choosing the playing track again loads nothing');
  ctx.currentTime = 110; music.countdown();
  assert.match(recorded(made)[3].buffer.url, /glass-tide-launch/);

  // A slow replacement: after the wait the current track's opening plays, then hands over.
  const stuck = player({ fetcher: url => url.includes('umbra') ? new Promise(() => {}) : fetchAll(url) });
  await stuck.music.select(EH); stuck.music.update('menu'); stuck.music.countdown(); stuck.music.update('flight');
  void stuck.music.select(trackById('umbra')); stuck.music.update('menu');
  assert.equal(recorded(stuck.made).length, 2);
  stuck.ctx.currentTime += FADES.hold + .1; stuck.music.update('menu');
  assert.match(recorded(stuck.made)[2].buffer.url, /event-horizon-menu/);

  const broken = player({ fetcher: () => Promise.resolve({ ok: false }) });
  assert.equal(await broken.music.select(EH), false);
  broken.music.update('menu'); broken.music.update('flight');
  assert.equal(recorded(broken.made).length, 0); assert.equal(broken.music.covers(), false); assert.equal(broken.music.playing, false);
  assert.equal(await player().music.select(null), false);
});

test('mute silences the music without restarting it', async () => {
  const { made, bus, music } = player();
  await music.select(EH); music.update('menu');
  const out = made.gains.find(g => g.to === bus);
  assert.equal(out.gain.value, TRACK_GAIN, 'menu and flight share one level: the menu file is mastered quieter');
  music.setMuted(true); assert.equal(out.gain.targets.at(-1), 0);
  music.setMuted(false); assert.equal(out.gain.targets.at(-1), TRACK_GAIN);
  assert.equal(recorded(made).length, 1);
});

test('the audio engine keeps the synth bed off while recorded music covers the screen', async t => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const realFetch = globalThis.fetch;
  const { window, made } = fakeWindow();
  globalThis.window = window; globalThis.fetch = fetchAll;
  const frame = (audio, scene, music) => audio.update({ music, scene, active: scene === 'flight', intensity: .5, boost: false });
  try {
    const audio = createAudio();
    assert.equal(await audio.selectTrack(EH), true);
    frame(audio, 'menu', false); assert.equal(recorded(made).length, 1, 'the lobby has music');
    frame(audio, 'menu', true); assert.equal(made.oscillators, 0, 'results: the recorded opening, not the bed');
    audio.countdown(); frame(audio, 'countdown', true); frame(audio, 'flight', true);
    assert.equal(recorded(made).length, 2); assert.equal(made.oscillators, 0);
    assert.deepEqual(audio.musicState, { track: 'event-horizon', loading: null, scene: 'flight', menu: false, launch: true, ready: true });
    audio.suspend(); assert.equal(made.ctx.state, 'suspended');
    audio.resume(); assert.equal(made.ctx.state, 'running', 'a hidden tab comes back with its music');

    globalThis.fetch = () => Promise.resolve({ ok: false });
    const plain = createAudio();
    assert.equal(await plain.selectTrack(EH), false);
    made.ctx.state = 'suspended'; plain.resume(); assert.equal(made.ctx.state, 'suspended', 'never resumes before anything played');
    made.ctx.state = 'running';
    frame(plain, 'menu', false); assert.equal(made.oscillators, 0, 'no file: the lobby stays silent, as before');
    frame(plain, 'flight', true); assert.ok(made.oscillators > 0, 'and the synth bed plays the flight');
  } finally { delete globalThis.window; globalThis.fetch = realFetch; }
});
