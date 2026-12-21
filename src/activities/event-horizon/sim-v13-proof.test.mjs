// Fairness proof, checked by flying it (dev/eh13-probe.mjs). The planner commits a
// guaranteed corridor and admits a hazard only if that corridor provably avoids it, so a
// pilot who flies the corridor (with the documented mine sidestep, optionally taking every
// power-up and one gate of every trio) must never touch anything, the corridor must never
// run dry, and no lethal entity may spawn while the proof is broken.
// Default: 114 flights x 400 s, 48 ship flights (every ship on every anomaly and format), plus
// 16 boss flights. EH_FULL=1: 2 x 950 flights x 600 s, 288 ship flights, plus 160 (40 per ship).
import test from 'node:test';
import assert from 'node:assert/strict';
import { runProbe, probeJobs, shipJobs } from '../../../dev/eh13-probe.mjs';

const FULL = process.env.EH_FULL === '1';
const results = await runProbe(probeJobs(FULL ? 200 : 12, FULL ? 600 : 400).concat(shipJobs(FULL ? 6 : 1, FULL ? 600 : 400)));
const sum = k => results.reduce((a, r) => a + r[k], 0);

test(`no unproven hazard spawns across ${results.length} corridor flights`, t => {
  t.diagnostic(`lethal spawns ${sum('spawned')}, unproven ${sum('unproven')}, faults ${sum('faults')}, dry ticks ${sum('dry')}`);
  assert.equal(sum('unproven'), 0);
  assert.equal(sum('faults'), 0, 'planFaults: the corridor could not be extended');
  assert.equal(sum('dry'), 0, 'the committed corridor ran out within the reaction time');
  assert.ok(sum('spawned') > results.length * 200, 'flights must actually spawn hazards');
});
test('a pilot flying the guaranteed corridor is never touched, with or without pickups', t => {
  t.diagnostic(`gates ${sum('gates')}, power-ups ${sum('powerups')}, Darkn1de defeats ${sum('bossRounds')}`);
  const hits = results.filter(r => r.hits.length).map(r => `${r.seed}/${r.flags} ${JSON.stringify(r.override)} pickups=${r.pickups}: ${r.hits.slice(0, 2).join('; ')}`);
  assert.deepEqual(hits, []);
  // The sweep must reach the boss and take pickups, or it proves little.
  assert.ok(sum('gates') > results.length && sum('powerups') > results.length && sum('bossRounds') > results.length / 4);
  // Kestrel and Glacier ship flights fire their Breaker Shot / Ice Shield all along.
  const fired = ship => results.filter(r => r.override?.ship === ship).reduce((n, r) => n + r.fired, 0);
  t.diagnostic(`abilities fired: Breaker Shot ${fired(1)}, Ice Shield ${fired(2)}`);
  assert.ok(fired(1) > 20 && fired(2) > 20);
});

// Darkn1de coverage: real sweeps through the boss and at least 120 s beyond, for standard,
// Daily, boss rush and `inverted`, the pilot collecting Resonance Shards (they ride the
// corridor) and firing the Pulse when ready.
const per = FULL ? 40 : 4, seedAt = (i, salt) => (Math.imul(i + 11, 2246822519) ^ salt) >>> 0, bossJobs = [];
for (let i = 0; i < per; i++) {
  const pickups = i % 2 === 1;
  bossJobs.push({ group: 'standard', seed: seedAt(i, 0x0b05), flags: 0, override: null, seconds: 600, pickups });
  bossJobs.push({ group: 'Daily', seed: seedAt(i, 0x0da1), flags: 1 | ((i % 6) << 1), override: { format: i % 3 ? 'endless' : 'depth' }, seconds: 600, pickups });
  bossJobs.push({ group: 'bossrush', seed: seedAt(i, 0x0b0b), flags: 1 | (6 << 1), override: null, seconds: 600, pickups });
  bossJobs.push({ group: 'ship ' + (1 + i % 3), seed: seedAt(i, 0x5a1b), flags: i % 2 ? 1 | ((i % 6) << 1) : 0, override: { ship: 1 + i % 3, format: i % 3 === 2 ? 'bossrush' : 'endless' }, seconds: 600, pickups });
  bossJobs.push({ group: 'inverted', seed: seedAt(i, 0x1271), flags: i % 2 ? 1 | ((i % 6) << 1) : 0, override: { anomalies: ['inverted'], format: i % 2 ? 'endless' : undefined }, seconds: 600, pickups });
}
const bossResults = await runProbe(bossJobs);
test(`Darkn1de: ${bossJobs.length} flights through the boss and 120 s beyond (standard, Daily, boss rush, every ship, inverted)`, t => {
  const bad = [];
  for (let i = 0; i < bossJobs.length; i++) {
    const job = bossJobs[i], r = bossResults[i];
    if (r.hits.length || r.faults || r.dry || r.unproven || r.afterBoss < 120) bad.push(`${job.group} ${r.seed}/${r.flags}: hits ${r.hits.join('; ')} faults ${r.faults} dry ${r.dry} unproven ${r.unproven} after boss ${r.afterBoss.toFixed(0)} s`);
  }
  const rounds = g => bossResults.filter((r, i) => bossJobs[i].group === g).reduce((a, r) => a + r.bossRounds, 0);
  t.diagnostic(`defeats: standard ${rounds('standard')}, Daily ${rounds('Daily')}, boss rush ${rounds('bossrush')}, inverted ${rounds('inverted')}`);
  assert.deepEqual(bad, []);
  assert.ok(rounds('bossrush') >= per * 6, 'boss rush keeps returning (about 80 s a round)');
});
