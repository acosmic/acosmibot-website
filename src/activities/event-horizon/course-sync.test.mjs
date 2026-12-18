// Spectators and frame blending for v13 state: the pilot's snapshot drops planner
// internals, the relay drops plan/seed/rng, and everything a watcher shows still works.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRun, step, pilotRadius } from './sim.mjs';
import { LiveClient, snapshotForView } from './live.mjs';
import { SnapshotPlayback } from './playback.mjs';
import { createInterpolator } from './interp.mjs';
import { FLIGHT_FIELDS, V13_LISTS, createSingleBlender } from './flight-fields.mjs';
import { formatStatus, effectList } from './course-hud.mjs';
import { bountyProgress } from './course-copy.mjs';
import { bossTimeline, darkn1deView, bossCaption } from './darkn1de-fx.mjs';
import { resultLines } from './flight-results.mjs';
import { autopilot } from './dev-tools.mjs';

const settle = () => new Promise(resolve => setImmediate(resolve));
class Socket {
  constructor(url) { this.url = url; this.readyState = 0; this.bufferedAmount = 0; this.handlers = {}; this.sent = []; }
  addEventListener(type, handler) { (this.handlers[type] ??= []).push(handler); }
  emit(type, event = {}) { for (const fn of this.handlers[type] || []) fn(event); }
  open() { this.readyState = 1; this.emit('open'); }
  send(raw) { this.sent.push(JSON.parse(raw)); }
  message(message) { this.emit('message', { data: JSON.stringify(message) }); }
  close(code = 1000) { this.readyState = 3; this.emit('close', { code }); }
}
async function connected() {
  const sockets = [];
  const live = new LiveClient({ api: async () => ({ ticket: 't', path: '/event-horizon-live', protocol: 1 }), onMessage() {}, onStatus() {},
    origin: 'https://example.discordsays.com', socketFactory: url => { const s = new Socket(url); sockets.push(s); return s; } });
  live.start(); await settle(); sockets[0].open(); sockets[0].message({ type: 'authenticated' });
  return { live, socket: sockets[0] };
}
// A flight with v13 entities on screen.
function flightAt(seed, seconds) {
  const s = createRun(seed, 0);
  while (s.alive && s.time < seconds) step(s, autopilot(s));
  assert.ok(s.alive, 'autopilot survived to the sample time');
  return s;
}
// What the relay does before viewers receive a snapshot.
const relay = state => { const { plan, ...rest } = state; return { ...rest, seed: 0, rng: 0 }; };

test('pilot snapshots drop knots, reserve and plan but keep course and entity lists', async () => {
  const { live, socket } = await connected();
  try {
    const run = flightAt(5, 43), original = structuredClone(run);
    live.snapshot(run, 'playing', 0);
    const sent = socket.sent.at(-1).state;
    for (const key of ['knots', 'reserve', 'plan']) assert.ok(!(key in sent), key);
    for (const key of ['course', 'rules', 'mods', 'timers', 'bounties', ...Object.keys(V13_LISTS), 'clock', 'bossRound']) assert.ok(key in sent, key);
    assert.deepEqual(sent.events, []); assert.deepEqual(run, original);
  } finally { live.stop(); }
});

test('a watcher HUD works from a relayed state without seed, rng or plan', async () => {
  const { live, socket } = await connected();
  try {
    for (const [seed, seconds, flags] of [[5, 43, 0], [11, 115, 0], [9, 30, 13]]) {
      const run = createRun(seed, flags);
      while (run.alive && run.time < seconds) step(run, autopilot(run));
      live.snapshot(run, 'playing', 0);
      const view = snapshotForView({ type: 'snapshot', state: relay(socket.sent.at(-1).state) });
      assert.ok(view, 'relayed snapshot is accepted');
      assert.deepEqual(formatStatus(view), formatStatus(run));
      assert.deepEqual(effectList(view), effectList(run));
      assert.deepEqual(view.bounties.map(b => bountyProgress(view, b)), run.bounties.map(b => bountyProgress(run, b)));
      assert.deepEqual(bossTimeline(view), bossTimeline(run));
      assert.deepEqual(bossCaption(view), bossCaption(run));
      assert.equal(pilotRadius(view), pilotRadius(run));
      assert.doesNotThrow(() => darkn1deView(view));
      assert.deepEqual(resultLines(view, {}), resultLines(run, {}));
    }
  } finally { live.stop(); }
});

test('spectator playback blends v13 lists by id and the flare angle', () => {
  const a = flightAt(11, 115), b = structuredClone(a);
  step(b, autopilot(b));
  assert.ok(b.flare && a.flare && b.flare.id === a.flare.id, 'a flare is on screen in both frames');
  const p = new SnapshotPlayback();
  p.push(relay(a), 'playing', 0, 1000); p.push(relay(b), 'playing', 0, 1100);
  const view = p.sample(1150).state;
  assert.ok(Number.isFinite(view.clock));
  const lo = Math.min(a.flare.angle, b.flare.angle), hi = Math.max(a.flare.angle, b.flare.angle);
  assert.ok(view.flare.angle >= lo - 1e-9 && view.flare.angle <= hi + 1e-9);
  for (const name of Object.keys(V13_LISTS)) for (const item of view[name] ?? []) {
    const before = a[name].find(o => o.id === item.id), after = b[name].find(o => o.id === item.id);
    if (before && after) assert.ok(Math.abs(item.radius - (before.radius + after.radius) / 2) < .2, name);
  }
});

test('frame interpolation covers gates and power-ups with stable ids, never writing sim state', () => {
  const s = flightAt(5, 43);
  assert.ok(s.gates.length > 0, 'gates on screen');
  const interp = createInterpolator(FLIGHT_FIELDS), singles = createSingleBlender();
  interp.capture(s); singles.capture(s);
  const before = structuredClone(s.gates);
  step(s, autopilot(s));
  const snapshot = JSON.stringify(s);
  const view = singles.apply(interp.view(s, .5), s, .5);
  for (const gate of view.gates) {
    const prev = before.find(g => g.id === gate.id), now = s.gates.find(g => g.id === gate.id);
    if (prev && now) assert.ok(Math.abs(gate.angle - (prev.angle + now.angle) / 2) < 1e-6);
  }
  assert.ok(view.clock > s.clock - 1 / 60 && view.clock <= s.clock);
  assert.equal(JSON.stringify(s), snapshot);
});
