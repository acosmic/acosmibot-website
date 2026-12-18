// Fairness proof, checked by flying it (dev/eh13-probe.mjs). The planner commits a
// guaranteed corridor and admits a hazard only if that corridor provably avoids it, so a
// pilot who flies the corridor (with the documented mine sidestep, optionally taking every
// power-up and one gate of every trio) must never touch anything, the corridor must never
// run dry, and no lethal entity may spawn while the proof is broken.
// Default: 2 x 31 flights x 300 s. EH_FULL=1: 2 x 950 flights x 600 s.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runProbe, probeJobs } from '../../../dev/eh13-probe.mjs';

const FULL = process.env.EH_FULL === '1';
const results = await runProbe(probeJobs(FULL ? 200 : 4, FULL ? 600 : 300));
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
});
