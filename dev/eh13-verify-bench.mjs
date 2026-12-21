// Verification-cost benchmark, step 1 (Node): finds the most expensive natural courses
// and writes 36,000-tick input logs for them, so dev/eh13-verify-bench.py can time the
// server's py_mini_racer replay on exactly those flights.
//   node dev/eh13-verify-bench.mjs [--courses 400] [--top 5] [--out dir] [--engine path]
// The flights come from a test-only copy of the engine with deaths disabled (so every log
// is a full 36,000 ticks of real hazards); the pilot follows the planner's corridor.
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : fallback; };
const COURSES = +arg('courses', 400), TOP = +arg('top', 5), TICKS = 36000;
const SRC = arg('engine', new URL('../src/activities/event-horizon/sim.mjs', import.meta.url).pathname);
const OUT = arg('out', join(tmpdir(), 'eh13-bench'));
const source = readFileSync(SRC, 'utf8');
const dir = mkdtempSync(join(tmpdir(), 'eh13-bench-'));
writeFileSync(join(dir, 'immortal.mjs'), source.replace('function die(s, cause) {', 'function die(s, cause) { return false;'));
const E = await import(pathToFileURL(join(dir, 'immortal.mjs')).href);
rmSync(dir, { recursive: true, force: true });

function corridor(s) {
  const k = s.knots, t = s.clock + .25;
  for (let j = 0; j + 1 < k.length; j++) if (k[j].t <= t && k[j + 1].t > t) return k[j].c + (k[j + 1].c - k[j].c) * (t - k[j].t) / (k[j + 1].t - k[j].t);
  return k[k.length - 1].c;
}
function flight(seed, flags) {
  const s = E.createRun(seed, flags), inputs = new Array(TICKS);
  let x = seed | 1;
  const t0 = performance.now();
  for (let t = 0; t < TICKS; t++) {
    x = (Math.imul(x, 1103515245) + 12345) >>> 0;
    const want = corridor(s) - s.radius - s.velocity * .3 > 0;
    const input = { boost: E.isInverted(s) ? !want : want, dash: (x >>> 20) % 997 === 0 || E.resonanceReady(s) };
    inputs[t] = (input.boost ? 1 : 0) | (input.dash ? 2 : 0);
    E.step(s, input);
    if (!s.alive) { inputs.length = t + 1; break; }
  }
  return { seed, flags, ms: performance.now() - t0, ticks: s.tick, inputs };
}
const seedAt = i => (Math.imul(i + 1, 2654435761) ^ 0x27d4eb2f) >>> 0;
const rows = [];
for (let i = 0; i < COURSES; i++) {
  const flags = i % 2 ? 0 : 1 | ((i >> 1) % 7 << 1);
  const r = flight(seedAt(i), flags);
  delete r.inputs; rows.push(r);
}
rows.sort((a, b) => b.ms - a.ms || a.seed - b.seed);
mkdirSync(OUT, { recursive: true });
const picked = [];
for (const r of rows.slice(0, TOP)) {
  // Re-run (warm) for the log; keep the cost ranking from the first pass.
  const f = flight(r.seed, r.flags);
  picked.push({ seed: r.seed, flags: r.flags, nodeMs: +r.ms.toFixed(1), ticks: f.ticks, course: E.describeCourse(r.seed, r.flags), inputs: f.inputs });
}
const med = rows.map(r => r.ms).sort((a, b) => a - b)[rows.length >> 1];
writeFileSync(join(OUT, 'flights.json'), JSON.stringify({ engine: SRC, flights: picked }));
console.log(`node warm-ish per-course ms over ${rows.length} courses: median ${med.toFixed(1)}, worst ${rows[0].ms.toFixed(1)}`);
for (const p of picked) console.log(`  seed ${p.seed} flags ${p.flags} ${p.course.format} [${p.course.anomalies}] ${p.nodeMs} ms, ${p.ticks} ticks`);
console.log('wrote ' + join(OUT, 'flights.json'));
