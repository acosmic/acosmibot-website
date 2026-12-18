// Adversarial regressions for Event Horizon v13: each test reproduces a defect found in
// review (exploits, verifier edge cases, robustness), then pins the fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from './sim.mjs';

const portal = (id, pair, radius, angle, exit) => ({ id, pair, radius, angle, speed: 1, size: .04, used: false, exit });
const run = (seed = 7, flags = 0, override = null) => { const s = E.createRun(seed, flags, override); E.step(s, {}); return s; };

test('entering a portal emits one portal event even while an earlier portal is dropped', () => {
  const s = run(), R = E.pilotRadius(s);
  // [old portal leaving the field, exit portal Q, entry portal P at the pilot]: when X is
  // dropped the in-place compaction writes Q over X's slot, so a scan of the whole array
  // would meet Q twice.
  s.portals.push(portal(9001, 9000, .9, -1.1999, true), portal(9003, 9002, R > .8 ? .55 : 1, .02, true), portal(9004, 9002, R, .005, false));
  E.step(s, { boost: false });
  const events = s.events.filter(e => e.type === 'portal');
  assert.equal(events.length, 1, JSON.stringify(events));
  assert.equal(events[0].to, 9003);
});

test('a run alive at the 36,000-tick verifier cap ends there as complete', () => {
  // The verifier replays at most 36,000 inputs and rejects a run that is still alive, so a
  // pilot who survives 600 s must finish on that tick instead of holding an unverifiable run.
  for (const override of [null, { format: 'depth' }, { format: 'bossrush' }]) {
    const s = run(11, 1 | (2 << 1), override);
    s.tick = 35998;
    E.step(s, {});
    assert.equal(s.alive, true, 'still flying at tick 35,999');
    const before = s.score;
    E.step(s, {});
    assert.equal(s.tick, 36000);
    assert.equal(s.alive, false);
    assert.equal(s.cause, 'complete');
    const finish = s.events.find(e => e.type === 'finish');
    assert.deepEqual(finish, { type: 'finish', score: s.score, bonus: 0 });
    assert.ok(s.score >= before);
    E.step(s, {});
    assert.equal(s.tick, 36000, 'no ticks after the end');
  }
});
