// V8 (Node) versus JavaScriptCore (iPhone Discord): the same (seed, flags, inputs) must give
// bit-identical state. The engine source is stripped of `export ` exactly as the server does,
// a driver is appended, and the script runs in both engines. Full-state hashes every 600 ticks.
// Default: 192 seeds x 12,000 ticks. EH_FULL=1: 400 seeds x 36,000 ticks (the cap: every
// surviving flight ends there as complete).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { PHASE_KINDS, POWERUPS, GATE_BOONS, GATE_CURSES } from './sim.mjs';

const JSC = process.env.EH_JSC || '/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc';
const FULL = process.env.EH_FULL === '1';
const SEEDS = FULL ? 400 : 192, TICKS = FULL ? 36000 : 12000;
const source = readFileSync(new URL('./sim.mjs', import.meta.url), 'utf8');
const strip = text => text.replace(/export /g, '');

// Runs in both engines. The pilot steers along the planner's guaranteed corridor (read from
// s.knots) with LCG jitter. With `pickups` it is the probe pilot (dev/eh13-probe.mjs): it
// also aims at every power-up, one gate of every trio and every rift portal inside the
// corridor band, sidesteps committed mines, and fires the Resonance Pulse when ready, so
// real flights reach every phase, Darkn1de, every power-up and every gate effect. Each line
// also lists what the flight reached.
const driver = (seeds, ticks, immortal, pickups) => `
var emitLine = typeof print === 'function' ? print : console.log;
function fnv(text) { var h = 2166136261; for (var i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); }
function geoOf(s, r) { return s.rules.whitehole ? 1.53 - r : r; }
function corridor(s, picks) {
  var k = s.knots, t = s.clock + (${pickups} ? .12 : .25);
  function point(knot) {
    for (var p = 0; p < picks.length; p++) if (Math.abs(knot.t - picks[p][0]) < .05 && picks[p][1] >= knot.lo - 1e-6 && picks[p][1] <= knot.hi + 1e-6) return picks[p][1];
    return knot.c;
  }
  if (t <= k[0].t) return point(k[0]);
  for (var j = 0; j + 1 < k.length; j++) if (k[j].t <= t && k[j + 1].t > t) { var a = point(k[j]), b = point(k[j + 1]); return a + (b - a) * (t - k[j].t) / (k[j + 1].t - k[j].t); }
  return point(k[k.length - 1]);
}
var lines = [];
for (var i = 0; i < ${seeds}; i++) {
  var seed = (Math.imul(i + 1, 2654435761) ^ 0x5bd1e995) >>> 0, flags = i % 3 === 0 ? 0 : 1 | ((i % 7) << 1);
  var override = i % 4 === 3 ? { anomalies: [ANOMALIES[(i >> 2) % ANOMALIES.length]], ship: (i >> 1) & 3 } : (i % 8 === 5 ? { format: FORMATS[i % 4] } : null);
  var s = createRun(seed, flags, override), x = seed | 1, target = .8, hashes = [], reached = {}, dodge = {};
  for (var t = 0; t < ${ticks} && s.alive; t++) {
    x = (Math.imul(x, 1103515245) + 12345) >>> 0;
    var picks = [];
    if (${pickups}) {
      for (var q = 0; q < s.powerups.length; q++) if (s.powerups[q].angle > -.05) picks.push([s.clock + s.powerups[q].angle / s.powerups[q].speed, geoOf(s, s.powerups[q].radius)]);
      var open = s.gates.filter(function (g) { return !g.done && g.angle > -.05; }).sort(function (a, b) { return geoOf(s, a.radius) - geoOf(s, b.radius); });
      if (open.length === 3) picks.push([s.clock + open[0].angle / open[0].speed, geoOf(s, open[open[0].trio % 3].radius)]);
      for (var q = 0; q < s.portals.length; q++) { var pt = s.portals[q]; if (!pt.used && !pt.exit && pt.angle > -.05) picks.push([s.clock + pt.angle / pt.speed, geoOf(s, pt.radius)]); }
    }
    target = corridor(s, picks) + (${pickups} ? 0 : (((x >>> 8) % 1000) / 1000 - .5) * .02);
    if (${pickups}) for (var q = 0; q < s.mines.length; q++) {
      var m = s.mines[q];
      if (!(m.angle < m.commit && m.angle > -.1)) continue;
      var lane = geoOf(s, m.radius);
      if (!(m.id in dodge)) {
        var T = s.clock + m.angle / m.speed, lo = 9, hi = -9;
        for (var kk = 0; kk < s.knots.length; kk++) if (Math.abs(s.knots[kk].t - T) < .3) { lo = Math.min(lo, s.knots[kk].lo); hi = Math.max(hi, s.knots[kk].hi); }
        if (lo > hi) lo = hi = target;
        dodge[m.id] = Math.abs(lane - target) < .085 ? (lane + .075 <= hi + .01 && (lane - .075 < lo - .01 || target >= lane) ? 1 : -1) : 0;
      }
      if (dodge[m.id]) target = lane + dodge[m.id] * .078;
    }
    var want = target - s.radius - s.velocity * .3 > 0;
    // Kestrel and Glacier also fire their Breaker Shot / Ice Shield now and then when full.
    step(s, { boost: isInverted(s) ? !want : want, dash: (!${pickups} && (x >>> 20) % 997 === 0) || resonanceReady(s)
      || (${pickups} && s.energy >= 100 && s.rules.ability !== 'phase' && (x >>> 20) % 97 === 0) });
    if (${immortal} && s.alive === false && s.cause !== 'complete') throw new Error('immortal copy died');
    for (var e = 0; e < s.events.length; e++) {
      var ev = s.events[e];
      if (ev.type === 'phase-start') reached['phase=' + ev.kind] = 1;
      else if (ev.type === 'powerup') reached['powerup=' + ev.kind] = 1;
      else if (ev.type === 'gate-pass') reached['gate=' + ev.effect] = 1;
      else if (ev.type === 'portal' || ev.type === 'boss-defeated' || ev.type === 'shield-break' || ev.type === 'bounty' || ev.type === 'finish'
        || ev.type === 'shot-charge' || ev.type === 'shot' || ev.type === 'shatter' || ev.type === 'ward' || ev.type === 'ward-end' || ev.type === 'ward-break' || ev.type === 'burst') reached[ev.type] = 1;
    }
    if (s.tick % 600 === 0) hashes.push(fnv(JSON.stringify(s)));
  }
  lines.push(i + ':' + seed + ':' + flags + ':' + s.tick + ':' + s.score + ':' + s.cause + ':' + fnv(JSON.stringify(s)) + ':' + hashes.join(',') + ':' + Object.keys(reached).sort().join(' '));
}
lines.push('trig ' + (function () { var a = 0; for (var k = 1; k < 20000; k++) a += fsin(k * .0137 - 70.3) * fcos(k * .021); return a; })());
emitLine(lines.join('\\n'));
`;

function runBoth(script) {
  const dir = mkdtempSync(join(tmpdir(), 'eh13-det-')), file = join(dir, 'det.js');
  try {
    writeFileSync(file, script);
    const node = spawnSync(process.execPath, [file], { encoding: 'utf8', maxBuffer: 64 << 20, timeout: 600000 });
    const jsc = spawnSync(JSC, [file], { encoding: 'utf8', maxBuffer: 64 << 20, timeout: 600000 });
    assert.equal(node.status, 0, node.stderr); assert.equal(jsc.status, 0, jsc.stderr || jsc.stdout);
    return [node.stdout.trim(), jsc.stdout.trim()];
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
function compare(label, [a, b]) {
  const la = a.split('\n'), lb = b.split('\n');
  assert.equal(la.length, SEEDS + 1, label + ' line count');
  for (let i = 0; i < la.length; i++) assert.equal(lb[i], la[i], `${label}: first divergence on line ${i}`);
}

const skip = !existsSync(JSC) && 'JavaScriptCore jsc not present on this machine';
test(`V8 and JavaScriptCore agree on ${SEEDS} seeds x ${TICKS} ticks (deaths disabled)`, { skip, timeout: 900000 }, () => {
  const immortal = strip(source).replace('function die(s, cause) {', 'function die(s, cause) { return false;');
  assert.notEqual(immortal, strip(source));
  const out = runBoth(immortal + driver(SEEDS, TICKS, true, false));
  compare('immortal', out);
  // Random input runs into hazards: Ice Shields break and burst on both engines.
  const reached = new Set(out[0].split('\n').slice(0, -1).flatMap(line => line.split(':')[8].split(' ')));
  for (const k of ['ward-break', 'burst']) assert.ok(reached.has(k), k + ' not reached');
});
test(`V8 and JavaScriptCore agree on ${SEEDS} real flights through every phase, Darkn1de, power-up and gate effect`, { skip, timeout: 900000 }, () => {
  const [a, b] = runBoth(strip(source) + driver(SEEDS, TICKS, false, true));
  compare('real', [a, b]);
  const flights = a.split('\n').slice(0, -1).map(line => line.split(':'));
  assert.ok(flights.filter(f => +f[3] >= 9000).length > SEEDS * .8, 'too few long flights: ' + flights.map(f => f[3]).join(','));
  const reached = new Set(flights.flatMap(f => f[8].split(' ')));
  const want = ['portal', 'boss-defeated', 'bounty', 'finish', 'shot-charge', 'shot', 'shatter', 'ward', 'ward-end'].concat(PHASE_KINDS.map(k => 'phase=' + k), POWERUPS.map(k => 'powerup=' + k),
    GATE_BOONS.concat(GATE_CURSES).map(k => 'gate=' + k));
  assert.deepEqual(want.filter(k => !reached.has(k)), [], 'reached: ' + [...reached].sort().join(' '));
});
test('the engine uses no transcendental or nondeterministic built-ins', () => {
  const code = source.replace(/\/\/.*$/gm, '');
  for (const banned of ['Math.hypot', 'Math.sin', 'Math.cos', 'Math.tan', 'Math.atan', 'Math.pow', 'Math.exp', 'Math.log', 'Math.round', 'Math.random', 'Date', 'console', '**', 'import ', 'await '])
    assert.equal(code.includes(banned), false, banned);
  // Every sort has an explicit comparator.
  for (const m of code.matchAll(/\.sort\(([^)]*)\)/g)) assert.ok(m[1].trim().length > 0, 'sort without comparator');
});
