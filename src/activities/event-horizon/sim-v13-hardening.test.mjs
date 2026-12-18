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

// ---------------------------------------------------------------- robustness
const COURSE_KEYS = 'version,daily,weekday,sector,mirror,format,ship,anomalies,scoreBonus,deck,patterns,bounties,bossAt';
const lcg = x => (Math.imul(x, 1664525) + 1013904223) >>> 0;

test('only the documented flag bits shape a course (bit0 Daily, bits1-3 weekday when Daily)', () => {
  for (let i = 0, x = 99; i < 400; i++) {
    x = lcg(x);
    const seed = x, base = i & 15, junk = (lcg(x) & ~15) >>> 0;
    const want = JSON.stringify(E.describeCourse(seed, base & 1 ? base : 0));
    assert.equal(JSON.stringify(E.describeCourse(seed, (base | junk) >>> 0)), want, `flags ${base} | ${junk}`);
    assert.equal(JSON.stringify(E.createRun(seed, (base | junk) >>> 0).course), want);
  }
  // Weekday bits on a standard flight change nothing.
  for (let wd = 0; wd < 8; wd++) assert.deepEqual(E.describeCourse(12345, wd << 1), E.describeCourse(12345, 0));
});

test('describeCourse: 100k seeds and odd flags give plain JSON with a fixed key set and bounded size', () => {
  let x = 1, maxLen = 0;
  const extremes = [0, 1, 2, 3, 0x7fffffff, 0x80000000, 0xfffffffe, 0xffffffff];
  for (let i = 0; i < 100000; i++) {
    x = lcg(x);
    const seed = i < extremes.length ? extremes[i] : x, flags = i % 3 === 0 ? 0 : i % 3 === 1 ? 1 | ((i % 8) << 1) : lcg(x ^ 0x5bd1e995);
    const c = E.describeCourse(seed, flags), json = JSON.stringify(c);
    if (Object.keys(c).join() !== COURSE_KEYS) assert.fail(`keys ${Object.keys(c)} for ${seed}/${flags}`);
    maxLen = Math.max(maxLen, json.length);
    if (i % 97 === 0) assert.deepEqual(JSON.parse(json), c);
    if (!c.daily && (c.format !== 'endless' || c.weekday !== null)) assert.fail(`standard flight ${seed}/${flags}: ${json}`);
    if (c.daily && c.weekday === 6 && c.format !== 'bossrush') assert.fail(`Sunday is boss rush: ${json}`);
    if (c.format === 'bossrush' && c.weekday !== 6) assert.fail(`boss rush only on Sunday: ${json}`);
    if (c.ship !== ((seed >>> 0) || 1) % 4) assert.fail(`ship is seed & 3: ${seed} ${c.ship}`);
    if (c.anomalies.includes('inverted') && c.anomalies.includes('whitehole')) assert.fail(json);
    if (c.anomalies.includes('heavy') && c.anomalies.includes('light')) assert.fail(json);
    if (c.bounties.length !== 2 || c.patterns.length < 3 || c.patterns.length > 4 || c.deck.length !== 9) assert.fail(json);
  }
  assert.ok(maxLen < 700, 'descriptor size ' + maxLen);
});

test('nothing but the ship depends on the two low seed bits alone', () => {
  // Courses of seeds that share their two low bits still vary across every feature.
  for (let low = 0; low < 4; low++) {
    const sectors = new Set(), formats = new Set(), anomalies = new Set(), decks = new Set();
    for (let k = 1; k <= 600; k++) {
      const c = E.describeCourse((k << 2) | low, 1 | ((k % 6) << 1));
      sectors.add(c.sector); formats.add(c.format); decks.add(c.deck[0]);
      for (const a of c.anomalies) anomalies.add(a);
    }
    assert.equal(sectors.size, 8); assert.equal(formats.size, 3); assert.equal(anomalies.size, 8); assert.equal(decks.size, 9);
  }
});

test('step accepts missing, partial, extra or null input without throwing', () => {
  const s = run(3);
  for (const input of [undefined, null, {}, { boost: true }, { dash: 1 }, { boost: 1, dash: 0, extra: 'x', score: 1e9 }, 0, 'boost']) {
    E.step(s, input);
  }
  assert.ok(s.tick > 1 && s.score < 1e6);
  const a = run(5), b = run(5);
  for (let i = 0; i < 600; i++) { E.step(a, { boost: i % 50 < 20 }); E.step(b, { boost: i % 50 < 20, junk: i, score: 99 }); }
  assert.equal(JSON.stringify(a), JSON.stringify(b), 'extra fields have no effect');
});

test('seed 0 flies the seed-1 course; seed 0xffffffff is valid', () => {
  assert.deepEqual(E.describeCourse(0), E.describeCourse(1));
  const s = E.createRun(0xffffffff, 1 | (6 << 1));
  for (let i = 0; i < 1200 && s.alive; i++) E.step(s, { boost: i % 40 < 22 });
  assert.equal(s.seed, 0xffffffff);
  assert.equal(s.course.format, 'bossrush');
});

// ---------------------------------------------------------------- rules against the plan
import { loadProbeEngine, probeFlight } from '../../../dev/eh13-probe.mjs';
const P = await loadProbeEngine();

test('inverted: controls are inverted except during every Darkn1de inversion, round after round', () => {
  for (const [seed, override] of [[21, { anomalies: ['inverted'], format: 'bossrush' }], [22, { anomalies: ['inverted'] }], [23, { anomalies: [], format: 'bossrush' }]]) {
    const stages = new Set(), rounds = new Set();
    const W = { ...P, step(s, input) {
      P.step(s, input);
      const base = s.course.anomalies.includes('inverted');
      if (s.alive) {
        assert.equal(P.isInverted(s), base !== (s.darkStage === 1), `seed ${seed} stage ${s.darkStage} round ${s.bossRound}`);
        assert.equal(P.thrustActive(s, true), !P.isInverted(s));
      }
      stages.add(s.darkStage); if (s.darkStage === 1) rounds.add(s.bossRound);
      return s;
    } };
    const r = probeFlight(W, seed, 1 | (6 << 1), override, override.format ? 260 : 600, true);
    assert.deepEqual(r.hits, []);
    assert.ok(stages.has(1) && stages.has(2) && stages.has(3), 'reached every Darkn1de stage');
    if (override.format) assert.ok(rounds.size >= 3, 'boss rush rounds ' + rounds.size);
  }
});

test('whitehole: every drawable radius is mirrored, so a pilot aiming by geometry takes gates, power-ups and portals', () => {
  let gates = 0, powerups = 0, portals = 0;
  for (let i = 0; i < 6; i++) {
    const r = probeFlight(P, 1000 + i, i % 2 ? 1 | (i << 1) : 0, { anomalies: ['whitehole'] }, 300, true);
    assert.deepEqual(r.hits, []);
    gates += r.gates; powerups += r.powerups; portals += r.portals;
  }
  assert.ok(gates >= 6 && powerups >= 6, `gates ${gates} power-ups ${powerups} portals ${portals}`);
  const s = E.createRun(5, 0, { anomalies: ['whitehole'] });
  for (let i = 0; i < 30; i++) E.step(s, {});
  assert.equal(E.pilotRadius(s), 1.53 - s.radius);
});

test('every gate trio offers at least one boon', () => {
  for (let seed = 1; seed < 3000; seed += 7) for (const trio of E.createRun(seed, seed & 1 ? 1 | ((seed % 7) << 1) : 0).plan.trios) {
    assert.equal(trio.length, 3);
    assert.ok(trio.some(id => E.GATE_BOONS.includes(id)), JSON.stringify(trio));
  }
});

test('Daily pacing: crossers from about 0:10, first phase about 0:20; standard 20-45 s and 30-50 s', () => {
  for (let seed = 1; seed < 400; seed++) {
    const d = E.createRun(seed, 1 | ((seed % 6) << 1)).plan, st = E.createRun(seed, 0).plan;
    assert.ok(d.firstCrosser >= 9 && d.firstCrosser <= 11 && d.firstPhase >= 19 && d.firstPhase <= 21, JSON.stringify(d));
    assert.ok(st.firstCrosser >= 20 && st.firstCrosser <= 45 && st.firstPhase >= 30 && st.firstPhase <= 50, JSON.stringify(st));
  }
});
