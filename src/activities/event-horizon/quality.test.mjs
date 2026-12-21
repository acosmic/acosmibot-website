import test from 'node:test';
import assert from 'node:assert/strict';
import { createQualityController, sampleFrame, level, configure, setBudget, steadyPace, ladderFor, LADDER, FAST_FLOOR, STALL_MS,
  createRefreshMeter, sampleRefresh, resetRefresh, snapRefresh, frameDivisor, frameBudget, frameDue, gpuClass, isSoftwareRenderer } from './quality.mjs';
import { pipeline, updatePipeline, onPipelineChange, tierFeatures, TIERS } from './pipeline.mjs';

// Drive the controller with a frame-time function for `seconds` of wall time.
function run(q, seconds, frameMs, start = 0) {
  let now = start, changes = [];
  while (now < start + seconds * 1000) {
    const ms = typeof frameMs === 'function' ? frameMs(now, level(q)) : frameMs;
    now += ms;
    if (sampleFrame(q, ms, now)) changes.push({ at: now, ...level(q) });
  }
  return { now, changes };
}
// A GPU that needs `cost` ms at full scale on high; cost scales with pixels and tier.
const TIER_COST = { low: .45, medium: .75, high: 1, ultra: 1.4 };
const gpu = (cost, vsync = 1000 / 60) => (now, { tier, scale }) => {
  const work = cost * TIER_COST[tier] * scale * scale;
  return Math.ceil(work / vsync - 1e-9) * vsync; // presented on the next vsync
};

test('auto starts on high at full resolution; software starts on the lightest rung', () => {
  assert.deepEqual(level(createQualityController()), { tier: 'high', scale: 1 });
  assert.deepEqual(level(createQualityController({ start: 'lightest' })), LADDER.at(-1));
});

test('sacrifice order: resolution first within a tier, then the tier', () => {
  const tiers = LADDER.map(r => TIERS.indexOf(r.tier));
  for (let i = 1; i < LADDER.length; i++) {
    assert.ok(tiers[i] <= tiers[i - 1]);
    if (tiers[i] === tiers[i - 1]) assert.ok(LADDER[i].scale < LADDER[i - 1].scale);
  }
  for (const rung of LADDER) assert.ok(rung.scale >= .5 && rung.scale <= 1);
});

test('an overloaded GPU leaves high quickly and settles where frames fit', () => {
  const q = createQualityController();
  const fits = ({ tier, scale }) => 30 * TIER_COST[tier] * scale * scale <= 1000 / 60;
  let fitting = 0, total = 0;
  const { changes } = run(q, 60, (now, rung) => { // 30 ms per frame at high/full: 33 ms presented
    const ms = gpu(30)(now, rung);
    if (now > 5000) { total += ms; if (fits(rung)) fitting += ms; }
    return ms;
  });
  assert.ok(changes.length >= 1 && changes[0].at < 2500, 'first step within ~2 s');
  // Occasional probes of the next rung up are allowed; the time is spent where frames fit.
  assert.ok(fitting / total > .9, `fitting ${(fitting / total).toFixed(2)}`);
});

test('a truly slow renderer (300 ms frames) is counted, not ignored', () => {
  const q = createQualityController();
  run(q, 20, 316);
  assert.equal(level(q).tier, 'low');
});

test('tab-switch stalls do not count as slow frames', () => {
  const q = createQualityController();
  let now = 0;
  for (let i = 0; i < 20; i++) { now += 5000; sampleFrame(q, 5000, now); }
  for (let i = 0; i < 200; i++) { now += 16.7; sampleFrame(q, 16.7, now); }
  assert.deepEqual(level(q), { tier: 'high', scale: 1 });
  assert.ok(STALL_MS >= 1000);
});

test('steps up when consistently fast, reaching ultra on a strong GPU', () => {
  const q = createQualityController();
  run(q, 30, gpu(6));
  assert.deepEqual(level(q), { tier: 'ultra', scale: 1 });
});

test('hysteresis: a borderline GPU does not oscillate', () => {
  // Fits high at 85% (11.6 ms) but not at full resolution (16.1 ms > budget at 120 Hz).
  const q = createQualityController({ budgetMs: 1000 / 120 });
  const { changes } = run(q, 600, gpu(10, 1000 / 120));
  assert.ok(changes.length <= 12, `${changes.length} changes in 10 minutes`);
  assert.equal(changes.filter(c => c.at > 360000).length, 0, 'settled for good after a few probes');
  // failed probes wait longer and longer
  const ups = changes.filter((c, i) => i && LADDER.findIndex(r => r.tier === c.tier && r.scale === c.scale) < LADDER.findIndex(r => r.tier === changes[i - 1].tier && r.scale === changes[i - 1].scale));
  for (let i = 2; i < ups.length; i++) assert.ok(ups[i].at - ups[i - 1].at >= ups[i - 1].at - ups[i - 2].at - 2000);
});

test('a pinned tier only adapts resolution', () => {
  const q = createQualityController({ mode: 'medium' });
  assert.deepEqual(level(q), { tier: 'medium', scale: 1 });
  run(q, 20, gpu(40));
  assert.equal(level(q).tier, 'medium');
  assert.ok(level(q).scale < 1);
});

test('reduced effects caps the ladder at medium', () => {
  const ladder = ladderFor('auto', 'medium');
  assert.ok(ladder.every(r => r.tier === 'medium' || r.tier === 'low'));
  const q = createQualityController({ maxTier: 'medium' });
  assert.deepEqual(level(q), { tier: 'medium', scale: 1 });
  assert.deepEqual(ladderFor('auto', 'low')[0], { tier: 'low', scale: 1 });
  configure(q, { maxTier: 'ultra' });
  run(q, 30, gpu(4));
  assert.equal(level(q).tier, 'ultra');
});

test('a higher budget (lower FPS target) lets a slower GPU keep high', () => {
  const at120 = createQualityController({ budgetMs: frameBudget(120, 1) });
  run(at120, 20, gpu(12, 1000 / 120));
  const at60 = createQualityController({ budgetMs: frameBudget(120, 2) });
  run(at60, 20, gpu(12, 1000 / 60));
  assert.ok(LADDER.indexOf(LADDER.find(r => r.tier === level(at60).tier && r.scale === level(at60).scale)) <=
    LADDER.indexOf(LADDER.find(r => r.tier === level(at120).tier && r.scale === level(at120).scale)));
  setBudget(at60, 5);
  assert.equal(at60.budgetMs, 5);
});

test('refresh detection snaps to common rates and only rises after agreement', () => {
  assert.equal(snapRefresh(1000 / 8.33), 120);
  assert.equal(snapRefresh(1000 / 6.94), 144);
  assert.equal(snapRefresh(59.2), 60);
  assert.equal(snapRefresh(0), 60);
  assert.equal(snapRefresh(90), 90, 'nearest rate, not the first within tolerance');
  assert.equal(snapRefresh(170.4), 170);
  assert.equal(snapRefresh(179.6), 180);
  const m = createRefreshMeter();
  for (let i = 0; i < 90; i++) sampleRefresh(m, 1000 / 120 + (i % 3) * .2);
  assert.equal(m.hz, 60);
  for (let i = 0; i < 90; i++) sampleRefresh(m, 1000 / 120 + (i % 3) * .2);
  assert.equal(m.hz, 120);
  for (let i = 0; i < 180; i++) sampleRefresh(m, 50); // a slow page does not lower it
  assert.equal(m.hz, 120);
});

// Feed `windows` windows of 90 intervals produced by interval(i).
const feed = (m, windows, interval) => { for (let i = 0; i < windows * 90; i++) sampleRefresh(m, interval(i)); return m.hz; };
const at = hz => i => 1000 / hz + (i % 3) * .15;

test('refresh estimate recovers to a slower display after four steady windows', () => {
  const m = createRefreshMeter();
  assert.equal(feed(m, 2, at(144)), 144);
  assert.equal(feed(m, 3, at(60)), 144, 'three windows are not enough');
  assert.equal(feed(m, 1, at(60)), 60, 'the fourth steady window lowers it');
  assert.equal(feed(m, 2, at(120)), 120, 'and it rises again on a faster display');
});

test('refresh estimate does not come down for an uneven page or a very slow one', () => {
  const m = createRefreshMeter();
  feed(m, 2, at(120));
  // A page that misses some refreshes: a mix of one- and two-refresh intervals.
  assert.equal(feed(m, 10, i => i % 4 === 0 ? 1000 / 120 : 2000 / 120), 120);
  // Steady at two rates' worth of windows, interrupted: the count starts over.
  feed(m, 3, at(60)); feed(m, 1, at(120)); assert.equal(feed(m, 3, at(60)), 120);
  // A page crawling at 20 to 30 fps is not a display.
  assert.equal(feed(m, 10, () => 40), 120);
});

test('refresh estimate does not oscillate between a page-limited and a display rate', () => {
  // On a 120 Hz panel a page that holds a steady 60 lowers the estimate to 60
  // (the controller then holds 60). It only rises again if the page produces
  // 120 Hz frames, which the steady-60 page does not.
  const m = createRefreshMeter();
  feed(m, 2, at(120));
  const seen = new Set();
  for (let k = 0; k < 12; k++) seen.add(feed(m, 1, at(60)));
  assert.deepEqual([...seen], [120, 60]);
  assert.equal(m.hz, 60);
});

test('resetRefresh starts the estimate over at 60', () => {
  const m = createRefreshMeter();
  feed(m, 2, at(144)); resetRefresh(m);
  assert.equal(m.hz, 60);
  assert.equal(feed(m, 2, at(90)), 90);
});

test('FPS target pacing renders an even divisor of the refresh rate', () => {
  assert.equal(frameDivisor(120, '60'), 2);
  assert.equal(frameDivisor(119.9, '60'), 2);
  assert.equal(frameDivisor(144, '120'), 1);
  assert.equal(frameDivisor(144, '60'), 2);
  assert.equal(frameDivisor(240, '120'), 2);
  assert.equal(frameDivisor(60, '120'), 1);
  assert.equal(frameDivisor(240, 'max'), 1);
  assert.ok(frameDue(1000, 991.7, 120, 1));
  assert.ok(!frameDue(1000, 991.7, 120, 2));
  assert.ok(frameDue(1000, 983.3, 120, 2));
});

test('GPU classes are coarse and software renderers are detected', () => {
  const cases = {
    'ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Max, Unspecified Version)': 'apple',
    'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)': 'software',
    'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002503) Direct3D11 vs_5_0 ps_5_0, D3D11)': 'nvidia',
    'ANGLE (AMD, AMD Radeon RX 6600 (0x000073FF) Direct3D11 vs_5_0 ps_5_0, D3D11)': 'amd',
    'ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)': 'intel',
    'Adreno (TM) 740': 'qualcomm', 'Mali-G78 MP14': 'arm', 'Apple GPU': 'apple',
    'llvmpipe (LLVM 15.0.7, 256 bits)': 'software',
    'ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)': 'software',
    'PowerVR Rogue GE8320': 'other', '': 'other',
  };
  for (const [renderer, expected] of Object.entries(cases)) assert.equal(gpuClass(renderer), expected, renderer);
  assert.ok(isSoftwareRenderer('Google SwiftShader'));
  assert.ok(!isSoftwareRenderer('Apple M1'));
});

test('the pipeline descriptor notifies listeners and derives tier features', () => {
  const seen = [];
  const off = onPipelineChange(p => seen.push(p.tier));
  updatePipeline({ tier: 'ultra' });
  assert.equal(pipeline.ultra, true);
  assert.equal(pipeline.features, tierFeatures('ultra'));
  assert.equal(updatePipeline({ tier: 'ultra' }), false);
  updatePipeline({ tier: 'high' });
  off();
  updatePipeline({ tier: 'low' });
  assert.deepEqual(seen, ['ultra', 'high']);
  assert.equal(tierFeatures('low').post, false);
  assert.ok(tierFeatures('high').bloomScale < 1);
  updatePipeline({ tier: 'high' });
});

test('the frame loop re-budgets when only the refresh rate changes (divisor unchanged)', async () => {
  // 60 -> 144 Hz with the 120 target (and any rate with Max) keeps divisor 1, so the loop must
  // not wait for a divisor change before calling setBudget.
  const { readFile } = await import('node:fs/promises');
  const { frameDivisor, frameBudget } = await import('./quality.mjs');
  assert.equal(frameDivisor(60, '120'), 1); assert.equal(frameDivisor(144, '120'), 1); assert.equal(frameDivisor(240, 'max'), 1);
  const q = createQualityController();
  setBudget(q, frameBudget(144, 1), 0);
  assert.ok(Math.abs(q.budgetMs - 1000 / 144) < 1e-9);
  const source = await readFile(new URL('./game.mjs', import.meta.url), 'utf8');
  assert.match(source, /frameDivisorNow=divisor;if\(quality&&setBudget\(quality,frameBudget\(refreshMeter\.hz,targetDivisor\),now,frameBudget\(refreshMeter\.hz,steadyDivisor\)\)\)applyQuality\(\);/);
  assert.doesNotMatch(source, /if\(divisor!==frameDivisorNow\)/);
});

// ---- Sharpness before a frame rate above 60 ----

// A 120 Hz display: frames land on its vsync at the fast pace, on every other one at the steady pace.
const HZ120 = 1000 / 120;
const paced = () => createQualityController({ budgetMs: HZ120, steadyMs: 2 * HZ120 });
const gpu120 = cost => (now, rung) => {
  const step = rung.steady ? 2 * HZ120 : HZ120, work = cost * TIER_COST[rung.tier] * rung.scale * rung.scale;
  return Math.ceil(work / step - 1e-9) * step;
};

test('a target faster than 60 adds a second pace: sharp rungs at the fast pace, then every rung at the steady one', () => {
  const ladder = ladderFor('auto', 'ultra', true), fast = ladder.filter(r => !r.steady), steady = ladder.filter(r => r.steady);
  assert.deepEqual(fast, [{ tier: 'ultra', scale: 1 }, { tier: 'high', scale: 1 }, { tier: 'high', scale: .85 }]);
  assert.ok(fast.every(r => r.scale >= FAST_FLOOR));
  assert.deepEqual(steady.map(({ tier, scale }) => ({ tier, scale })), LADDER);
  assert.ok(ladder.findIndex(r => r.steady) === fast.length, 'the fast pace is tried first');
  assert.deepEqual(ladderFor('medium', 'ultra', true).map(r => `${r.scale}${r.steady ? 's' : ''}`), ['1', '0.85', '1s', '0.85s', '0.72s', '0.6s', '0.5s']);
  assert.deepEqual(ladderFor('auto', 'ultra', false), ladderFor('auto', 'ultra'), 'one pace: the ladder is as before');
  const q = paced();
  assert.deepEqual(level(q), { tier: 'high', scale: 1 }); assert.equal(steadyPace(q), false);
  assert.equal(steadyPace(createQualityController()), false);
});

test('a page that cannot hold 120 falls back to a steady 60 at full resolution instead of blurring', () => {
  // 13 ms a frame on high: too slow for 8.3 ms even at 85%, comfortable at 16.7 ms.
  const q = paced();
  let sharp = 0, total = 0;
  run(q, 120, (now, rung) => { const ms = gpu120(13)(now, rung); if (now > 10000) { total += ms; if (rung.scale === 1) sharp += ms; } return ms; });
  assert.equal(steadyPace(q), true); assert.equal(level(q).scale, 1); assert.ok(['high', 'ultra'].includes(level(q).tier), level(q).tier);
  assert.ok(sharp / total > .9, `at full resolution ${(sharp / total).toFixed(2)} of the time`);
  // A GPU that can do 120 stays at the fast pace and climbs to ultra.
  const strong = paced(); run(strong, 40, gpu120(4));
  assert.deepEqual(level(strong), { tier: 'ultra', scale: 1 }); assert.equal(steadyPace(strong), false);
  // One that cannot hold 60 on high still spends the steady rungs to get there.
  const weak = paced(); run(weak, 60, gpu120(30));
  assert.equal(steadyPace(weak), true); assert.ok(30 * TIER_COST[level(weak).tier] * level(weak).scale ** 2 <= 2 * HZ120 + 1e-9, JSON.stringify(level(weak)));
});

test('a page held back by something other than the GPU gets its sharpness back and keeps it', () => {
  // Every frame takes 25 ms whatever the resolution (a throttled host, a busy processor).
  const q = createQualityController();
  let sharp = 0, total = 0;
  const { changes } = run(q, 300, (now, rung) => { total += 25; if (rung.tier === 'high' && rung.scale === 1) sharp += 25; return 25; });
  assert.deepEqual(level(q), { tier: 'high', scale: 1 });
  assert.ok(sharp / total > .85, `sharp ${(sharp / total).toFixed(2)} of the time`);
  assert.ok(changes.length <= 16, `${changes.length} changes in five minutes: each retry waits longer`);
  // The same on a 120 Hz display: it ends at the steady pace, at full resolution.
  const p = paced(); run(p, 300, 25);
  assert.equal(level(p).scale, 1); assert.equal(steadyPace(p), true);
});

test('a second pace appearing keeps the rung; the level only reports a change when it changed', () => {
  const q = createQualityController();
  assert.equal(setBudget(q, 1000 / 60, 0, 1000 / 60), false);
  assert.equal(setBudget(q, HZ120, 0, 2 * HZ120), false, 'high at full resolution exists at the fast pace too');
  assert.equal(q.ladder.some(r => r.steady), true); assert.deepEqual(level(q), { tier: 'high', scale: 1 });
  run(q, 60, gpu120(13)); assert.equal(steadyPace(q), true);
  // Back on a 60 Hz display the steady rung becomes the plain one: the pace flag goes, the picture stays.
  const before = level(q); assert.equal(setBudget(q, 1000 / 60, 0, 1000 / 60), true);
  assert.equal(steadyPace(q), false); assert.equal(level(q).tier, before.tier); assert.equal(level(q).scale, before.scale);
});
