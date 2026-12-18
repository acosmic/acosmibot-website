// Score curves for the shared all-time board: v12 against natural and plain v13 standard
// flights, flown by the pickup-aware search pilot for 300 s and replayed to read the score
// at each checkpoint. Medians are over flights still alive at that checkpoint.
//   node dev/eh13-balance-curve.mjs [seeds 30] [groups v12,natural,plain]
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { API_DIR, enginePath } from '../src/activities/event-horizon/test-support/api-engines.mjs';
const V12 = API_DIR ? 'file://' + enginePath(12) : null;
const V13 = new URL('../src/activities/event-horizon/sim.mjs', import.meta.url).href;
const CHECK = [60, 120, 180, 240, 300];
if (isMainThread) {
  const N = +(process.argv[2] || 30), groups = (process.argv[3] || 'v12,natural,plain').split(',').filter(g => g !== 'v12' || V12);
  const seedAt = i => (Math.imul(i + 1, 2246822519) ^ 0x0badcafe) >>> 0;
  const jobs = [];
  for (const g of groups) for (let i = 0; i < N; i++) jobs.push({ g, seed: seedAt(i), engine: g === 'v12' ? V12 : V13, override: g === 'plain' ? { anomalies: [], ship: 0 } : null });
  const res = []; let next = 0;
  await new Promise(done => { let live = 0;
    for (let w = 0; w < Math.min(availableParallelism() - 1, jobs.length); w++) { live++;
      const wk = new Worker(new URL(import.meta.url));
      const feed = () => next < jobs.length ? wk.postMessage(jobs[next++]) : (wk.terminate(), --live || done());
      wk.on('message', r => { res.push(r); feed(); }); wk.once('online', feed); } });
  const med = a => { a = a.sort((x, y) => x - y); return a.length ? a[a.length >> 1] : NaN; };
  console.log('group      ' + CHECK.map(c => (c + 's').padStart(16)).join(''));
  const m = {};
  for (const g of groups) { m[g] = CHECK.map((c, k) => med(res.filter(r => r.g === g && r.at[k] !== null).map(r => r.at[k])));
    console.log(g.padEnd(10) + CHECK.map((c, k) => `${Math.round(m[g][k])} (${res.filter(r => r.g === g && r.at[k] !== null).length})`.padStart(16)).join('')); }
  if (m.v12) for (const g of groups) if (g !== 'v12') console.log(`${g}/v12  ` + CHECK.map((c, k) => (m[g][k] / m.v12[k]).toFixed(3).padStart(16)).join(''));
} else {
  const { fly } = await import('./eh13-pilot.mjs');
  const cache = {};
  parentPort.on('message', async job => {
    const E = cache[job.engine] ??= await import(job.engine);
    const r = fly(E, job.seed, 0, { seconds: 300, override: job.override, pickups: true });
    const s = E.createRun(job.seed, 0, job.override), at = CHECK.map(() => null);
    for (let i = 0; i < r.inputs.length && s.alive; i++) {
      E.step(s, { boost: !!(r.inputs[i] & 1), dash: !!(r.inputs[i] & 2) });
      const k = CHECK.indexOf(s.tick / 60); if (k >= 0 && s.alive) at[k] = s.score;
    }
    parentPort.postMessage({ g: job.g, seed: job.seed, at });
  });
}
