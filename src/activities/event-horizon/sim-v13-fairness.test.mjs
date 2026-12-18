// Fairness (plan 1.8.3): the search-based test pilot (dev/eh13-pilot.mjs) must survive
// 45 s on >= 99% and 150 s on >= 90% of endless flights, standard and Daily, and on each
// anomaly alone. The pilot and engine are deterministic, so results are stable.
// Default: a 16-flight sample. EH_FULL=1: 300 standard + 300 Daily + 8 anomalies x 60.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runPool } from '../../../dev/eh13-pool.mjs';
import { ANOMALIES } from './sim.mjs';

const FULL = process.env.EH_FULL === '1';
const N = FULL ? 300 : 6, PER_ANOMALY = FULL ? 60 : 0;
const seedAt = (i, salt) => (Math.imul(i + 1, 2654435761) ^ salt) >>> 0;
const endless = { format: 'endless' };
const jobs = [];
for (let i = 0; i < N; i++) {
  jobs.push({ tag: 'standard', seed: seedAt(i, 0x1234567), flags: 0, options: { seconds: 150 } });
  // Daily flags across the week; the format is pinned to endless for the survival bar.
  jobs.push({ tag: 'daily', seed: seedAt(i, 0x7654321), flags: 1 | ((i % 7) << 1), options: { seconds: 150, override: endless } });
}
for (const id of ANOMALIES) for (let i = 0; i < PER_ANOMALY; i++)
  jobs.push({ tag: 'anomaly:' + id, seed: seedAt(i, 0x55aa55), flags: 0, options: { seconds: 150, override: { anomalies: [id] } } });
// Default runs also fly two Daily-format samples (sprint/depth/boss rush) to 150 s.
if (!FULL) for (const format of ['sprint', 'depth', 'bossrush']) jobs.push({ tag: 'format:' + format, seed: seedAt(9, 0x3141), flags: 1, options: { seconds: 150, override: { format } } });

const started = Date.now();
const results = await runPool(jobs);
const wall = (Date.now() - started) / 1000;
const groups = new Map();
for (const r of results) { if (!groups.has(r.tag)) groups.set(r.tag, []); groups.get(r.tag).push(r); }

test('every pilot flight replays to the identical result', () => {
  assert.deepEqual(results.filter(r => !r.replayOk).map(r => r.seed), []);
});
for (const [tag, list] of groups) test(`pilot survival bar: ${tag} (${list.length} flights)`, t => {
  const s45 = list.filter(r => r.alive || r.seconds >= 45).length / list.length;
  const s150 = list.filter(r => r.alive).length / list.length;
  const deaths = list.filter(r => !r.alive).map(r => `${r.seed}/${r.flags} at ${r.seconds.toFixed(1)}s ${r.course.anomalies.join('+')} ship${r.course.ship} [${r.deaths[0]?.kinds}] ${r.cause}`);
  const faults = list.reduce((a, r) => a + r.planFaults, 0), rewinds = list.reduce((a, r) => a + r.rewinds, 0);
  t.diagnostic(`45s ${(s45 * 100).toFixed(1)}%  150s ${(s150 * 100).toFixed(1)}%  planFaults ${faults}  rewinds ${rewinds}  mean ${(list.reduce((a, r) => a + r.ms, 0) / list.length / 1000).toFixed(1)}s/flight  wall ${wall.toFixed(0)}s`);
  for (const d of deaths) t.diagnostic('death: ' + d);
  if (tag.startsWith('format:')) { assert.ok(list.every(r => r.alive || r.seconds >= 45)); return; }
  assert.ok(s45 >= .99, `45 s survival ${s45}`);
  assert.ok(s150 >= .90, `150 s survival ${s150}`);
  // In the fixed default sample no death is acceptable: each one is something the
  // rewinding search could not avoid.
  if (!FULL) assert.deepEqual(deaths, []);
});
