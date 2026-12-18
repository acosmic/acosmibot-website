// V8 (Node) versus JavaScriptCore (iPhone Discord): the same (seed, flags, inputs) must give
// bit-identical state. The engine source is stripped of `export ` exactly as the server does,
// a driver is appended, and the script runs in both engines. Full-state hashes every 600 ticks.
// Default: 48 seeds x 12,000 ticks. EH_FULL=1: 200 seeds x 36,000 ticks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const JSC = process.env.EH_JSC || '/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc';
const FULL = process.env.EH_FULL === '1';
const SEEDS = FULL ? 200 : 48, TICKS = FULL ? 36000 : 12000;
const source = readFileSync(new URL('./sim.mjs', import.meta.url), 'utf8');
const strip = text => text.replace(/export /g, '');

// Runs in both engines. The pilot steers along the planner's guaranteed corridor (read from
// s.knots) with LCG jitter and occasional Phase Shift, so real flights live long.
const driver = (seeds, ticks, immortal) => `
var emitLine = typeof print === 'function' ? print : console.log;
function fnv(text) { var h = 2166136261; for (var i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); }
function corridor(s) {
  var k = s.knots, t = s.clock + .25;
  for (var j = 0; j + 1 < k.length; j++) if (k[j].t <= t && k[j + 1].t > t) { var f = (t - k[j].t) / (k[j + 1].t - k[j].t); return k[j].c + (k[j + 1].c - k[j].c) * f; }
  return k[k.length - 1].c;
}
var lines = [];
for (var i = 0; i < ${seeds}; i++) {
  var seed = (Math.imul(i + 1, 2654435761) ^ 0x5bd1e995) >>> 0, flags = i % 3 === 0 ? 0 : 1 | ((i % 7) << 1);
  var override = i % 4 === 3 ? { anomalies: [ANOMALIES[(i >> 2) % ANOMALIES.length]], ship: (i >> 1) & 3 } : (i % 8 === 5 ? { format: FORMATS[i % 4] } : null);
  var s = createRun(seed, flags, override), x = seed | 1, target = .8, hashes = [];
  for (var t = 0; t < ${ticks} && s.alive; t++) {
    x = (Math.imul(x, 1103515245) + 12345) >>> 0;
    target = corridor(s) + (((x >>> 8) % 1000) / 1000 - .5) * .02;
    var want = target - s.radius - s.velocity * .3 > 0;
    step(s, { boost: isInverted(s) ? !want : want, dash: (x >>> 20) % 997 === 0 || resonanceReady(s) });
    if (${immortal} && s.alive === false && s.cause !== 'complete') throw new Error('immortal copy died');
    if (s.tick % 600 === 0) hashes.push(fnv(JSON.stringify(s)));
  }
  lines.push(i + ':' + seed + ':' + flags + ':' + s.tick + ':' + s.score + ':' + s.cause + ':' + fnv(JSON.stringify(s)) + ':' + hashes.join(','));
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
  compare('immortal', runBoth(immortal + driver(SEEDS, TICKS, true)));
});
test(`V8 and JavaScriptCore agree on ${SEEDS} real flights`, { skip, timeout: 900000 }, () => {
  const [a, b] = runBoth(strip(source) + driver(SEEDS, TICKS, false));
  compare('real', [a, b]);
  // The real flights must exercise more than the opening: most live past the first minute.
  const ticks = a.split('\n').slice(0, -1).map(line => +line.split(':')[3]);
  assert.ok(ticks.filter(t => t >= 3600).length > SEEDS / 4, 'too few long flights: ' + ticks.join(','));
});
test('the engine uses no transcendental or nondeterministic built-ins', () => {
  const code = source.replace(/\/\/.*$/gm, '');
  for (const banned of ['Math.hypot', 'Math.sin', 'Math.cos', 'Math.tan', 'Math.atan', 'Math.pow', 'Math.exp', 'Math.log', 'Math.round', 'Math.random', 'Date', 'console', '**', 'import ', 'await '])
    assert.equal(code.includes(banned), false, banned);
  // Every sort has an explicit comparator.
  for (const m of code.matchAll(/\.sort\(([^)]*)\)/g)) assert.ok(m[1].trim().length > 0, 'sort without comparator');
});
