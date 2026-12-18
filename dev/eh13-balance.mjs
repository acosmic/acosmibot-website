// Balance report for Event Horizon v13, flown by the search-based test pilot.
//   node dev/eh13-balance.mjs [--seeds 60] [--seconds 180] [--only plain,heavy,...] [--pickups 0|1] [--out file]
// Groups: v12 baseline, plain v13 (ship 0, no anomalies), each anomaly alone (ship 0),
// each ship on the plain course, and each format on the plain course (Daily flags).
// Scores are compared at a fixed flight-time cap; "ratio" is median / plain median.
// The pilot takes gates, power-ups, Resonance Shards, crystals and bounties when safe
// (--pickups 0 for the old pure-score pilot); v12 is flown by the same pilot.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { runPool } from './eh13-pool.mjs';
import { API_DIR, enginePath } from '../src/activities/event-horizon/test-support/api-engines.mjs';

const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : fallback; };
const SEEDS = +arg('seeds', 60), SECONDS = +arg('seconds', 180), ONLY = arg('only', ''), PICKUPS = arg('pickups', '1') !== '0';
const OUT = arg('out', API_DIR ? dirname(API_DIR) + '/tmp/eh13/reports/engine-balance.txt' : 'engine-balance.txt');
const API_V12 = arg('v12', API_DIR ? 'file://' + enginePath(12) : null);
const engine = await import('../src/activities/event-horizon/sim.mjs');
const { ANOMALIES } = engine;

const groups = [
  ...(API_V12 ? [{ name: 'v12', engine: API_V12, override: null, flags: 0 }] : []),
  { name: 'plain', override: { anomalies: [], ship: 0 }, flags: 0 },
  ...ANOMALIES.map(id => ({ name: id, override: { anomalies: [id], ship: 0 }, flags: 0 })),
  ...[1, 2, 3].map(ship => ({ name: 'ship' + ship, override: { anomalies: [], ship }, flags: 0 })),
  ...['endless', 'sprint', 'depth', 'bossrush'].map(format => ({ name: 'daily-' + format, override: { anomalies: [], ship: 0, format }, flags: 1 })),
  { name: 'natural-standard', override: null, flags: 0 },
  { name: 'natural-daily', override: null, flags: 'daily' },
  { name: 'natural-daily-endless', override: { format: 'endless' }, flags: 'daily' },
].filter(g => !ONLY || ONLY.split(',').includes(g.name));

const seedAt = i => (Math.imul(i + 1, 2246822519) ^ 0x0badcafe) >>> 0;
const started = Date.now();
const all = [];
for (const g of groups) {
  const jobs = [];
  for (let i = 0; i < SEEDS; i++) jobs.push({ tag: g.name, seed: seedAt(i), flags: g.flags === 'daily' ? 1 | ((i % 7) << 1) : g.flags, options: { seconds: SECONDS, override: g.override, pickups: PICKUPS } });
  process.stderr.write(`${g.name}: ${jobs.length} flights... `);
  const res = await runPool(jobs, g.engine ? { engine: g.engine } : {});
  process.stderr.write(`done (${((Date.now() - started) / 1000).toFixed(0)}s)\n`);
  all.push(...res);
}

const median = xs => { const a = [...xs].sort((x, y) => x - y); return a.length ? (a.length % 2 ? a[a.length >> 1] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2) : 0; };
const pct = (xs, p) => { const a = [...xs].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))] ?? 0; };
const by = name => all.filter(r => r.tag === name);
const plainMedian = median(by('plain').map(r => r.score));
const lines = [];
const out = s => { lines.push(s); console.log(s); };
out(`Event Horizon v13 balance report — search pilot${PICKUPS ? ' (pickups)' : ''}, ${SEEDS} seeds per group, scores at ${SECONDS} s or death`);
out(`generated ${new Date().toISOString()} | wall ${((Date.now() - started) / 1000).toFixed(0)}s | engine ${engine.VERSION}`);
out('');
out('group                  n  surv%  median    p25      p75      ratio  shards  close  chain  crystal bounties  gates  boss  rewinds faults');
for (const g of groups) {
  const r = by(g.name);
  if (!r.length) continue;
  const scores = r.map(x => x.score), m = median(scores);
  const bounties = r.reduce((a, x) => a + x.bounties.length, 0) / r.length;
  const gates = r.reduce((a, x) => a + (x.mods ? Object.values(x.mods).reduce((p, q) => p + q, 0) : 0), 0) / r.length, boss = r.reduce((a, x) => a + (x.bossRounds || 0), 0) / r.length;
  out(`${g.name.padEnd(21)} ${String(r.length).padStart(3)}  ${(100 * r.filter(x => x.alive).length / r.length).toFixed(0).padStart(4)}  ${Math.round(m).toString().padStart(7)}  ${Math.round(pct(scores, .25)).toString().padStart(7)}  ${Math.round(pct(scores, .75)).toString().padStart(7)}  ${(m / (plainMedian || 1)).toFixed(2).padStart(5)}  ${median(r.map(x => x.shards)).toFixed(0).padStart(6)}  ${median(r.map(x => x.nearMisses)).toFixed(0).padStart(5)}  ${median(r.map(x => x.maxCombo)).toFixed(0).padStart(5)}  ${median(r.map(x => x.crystals ?? 0)).toFixed(0).padStart(7)}  ${bounties.toFixed(2).padStart(8)}  ${gates.toFixed(1).padStart(5)} ${boss.toFixed(2).padStart(5)}  ${(r.reduce((a, x) => a + x.rewinds, 0) / r.length).toFixed(1).padStart(7)} ${r.reduce((a, x) => a + x.planFaults, 0).toString().padStart(6)}`);
}
// Bounty completion within the cap, per id (natural courses only carry seeded bounties).
const bountyStats = {};
for (const r of all) if (r.course) for (const b of r.course.bounties) {
  const k = `${b.id}@${b.target}`; bountyStats[k] ??= { done: 0, n: 0, reward: b.reward };
  bountyStats[k].n++; if (r.bounties.includes(b.id)) bountyStats[k].done++;
}
out('');
out('bounty@target       completion  reward');
for (const k of Object.keys(bountyStats).sort()) { const b = bountyStats[k]; out(`${k.padEnd(20)} ${(100 * b.done / b.n).toFixed(0).padStart(5)}% of ${String(b.n).padStart(4)}  ${b.reward}`); }
const deaths = all.filter(r => !r.alive && r.cause !== 'complete');
out('');
out(`deaths (${deaths.length}):`);
for (const d of deaths) out(`  ${d.tag} seed ${d.seed} flags ${d.flags} at ${d.seconds.toFixed(1)}s ship${d.course?.ship ?? '-'} [${d.deaths[0]?.kinds ?? ''}] ${d.cause}`);
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, lines.join('\n') + '\n');
console.error('wrote ' + OUT);
