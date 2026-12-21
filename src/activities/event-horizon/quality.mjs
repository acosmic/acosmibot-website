// Adaptive quality: pure logic, no DOM or GPU access, so it is unit tested.
//
// The controller aims every rendered frame at a budget derived from the
// display refresh rate and the pilot's FPS target. It watches the interval
// between rendered frames, counts the frames that missed the budget, and moves
// along one ordered ladder of (tier, resolution scale) rungs: resolution is
// given up first within a tier, then the tier. It steps down quickly when
// frames are slow, steps up slowly when they are consistently fast, and every
// failed step up makes the next attempt at that rung wait twice as long, so it
// cannot oscillate.
//
// Sharpness comes before a frame rate above 60. When the target is faster than
// the steady 60 fps pace (a 120 Hz display with the 120 target, say), the fast
// pace may only cost the top rungs (down to FAST_FLOOR of the resolution). A
// page that still misses it falls back to the steady pace at full quality, and
// only that pace may spend the rest of the ladder. Steady rungs carry
// `steady: true`; the frame loop reads steadyPace() to pick its frame divisor.
//
// Giving up resolution is only worth it while it buys frame time. If three
// rungs in a row leave the frames no shorter (the page is held back by
// something else: the processor, the host app, a throttled window), the
// controller returns to where it started and holds there, for longer each time.

import { TIERS } from './pipeline.mjs';

export { TIERS };

// Rungs from richest to lightest. Within a tier the scale drops first; the
// next tier starts a little sharper again because dropping a tier frees more
// GPU time than the last resolution step did.
export const LADDER = Object.freeze([
  { tier: 'ultra', scale: 1 },
  { tier: 'high', scale: 1 }, { tier: 'high', scale: .85 }, { tier: 'high', scale: .72 },
  { tier: 'medium', scale: .85 }, { tier: 'medium', scale: .72 }, { tier: 'medium', scale: .6 },
  { tier: 'low', scale: .72 }, { tier: 'low', scale: .6 }, { tier: 'low', scale: .5 },
]);
// A tier the pilot chose keeps that tier and only adapts the resolution.
export const PINNED_SCALES = Object.freeze([1, .85, .72, .6, .5]);

export const QUALITY_MODES = Object.freeze(['auto', 'low', 'medium', 'high', 'ultra']);
export const FPS_TARGETS = Object.freeze(['60', '120', 'max']);

// A frame "misses" when it took this much longer than the budget: one dropped
// vsync at 60 Hz is 2x, so 1.3x ignores ordinary timer jitter.
export const SLOW_FACTOR = 1.3;
// Intervals above this are a hidden tab, a debugger, or a system stall, not
// rendering cost. Everything below it counts, including 300 ms frames from a
// software renderer.
export const STALL_MS = 1000;
const SETTLE_MS = 600;          // ignore frames right after a change (allocation hitches)
const DOWN_WINDOW_MS = 1000;    // how long a measurement window lasts
const DOWN_MIN_FRAMES = 4;      // ... and how many frames it needs at least
const DOWN_FRACTION = .25;      // step down when a quarter of the window missed
const UP_FRACTION = .04;        // a window this clean counts toward stepping up
const UP_AFTER_MS = 5000;       // clean time needed before trying the next rung up
const COOLDOWN_MS = 15000;      // first wait after failing at a rung; doubles per failure
const MAX_FAILURES = 4;         // then the rung stays closed until the settings or the screen change

// The fast pace never takes the resolution below this share of full.
export const FAST_FLOOR = .85;
const PACED_RATIO = 1.25;       // the steady budget must be this much longer to count as a second pace
const IMPROVED = .93;           // a step down helped when the mean frame is at least 7% shorter
const POINTLESS_STEPS = 3;      // rungs given up without that before the descent is undone
const HOLD_MS = 30000;          // first hold after an undone descent; doubles up to MAX_HOLD_MS
const MAX_HOLD_MS = 480000;
const HOPELESS_FACTOR = 4;      // frames this far over budget need every rung: never undo

function baseLadder(mode, maxTier) {
  const cap = TIERS.indexOf(maxTier);
  if (mode && mode !== 'auto') {
    const tier = TIERS[Math.min(TIERS.indexOf(mode), cap)] ?? 'high';
    return PINNED_SCALES.map(scale => ({ tier, scale }));
  }
  const ladder = LADDER.filter(rung => TIERS.indexOf(rung.tier) <= cap);
  // A capped ladder (reduced effects, black-frame fallback) starts at full resolution.
  if (ladder[0] && ladder[0].scale < 1) ladder.unshift({ tier: ladder[0].tier, scale: 1 });
  return ladder;
}
// `paced`: the target pace is faster than the steady one. The ladder is then the sharp
// top rungs at the fast pace, followed by every rung again at the steady pace.
export function ladderFor(mode, maxTier = 'ultra', paced = false) {
  const base = baseLadder(mode, maxTier);
  if (!paced) return base;
  const fast = [];
  for (const rung of base) { if (rung.scale < FAST_FLOOR) break; fast.push(rung); }
  return [...fast, ...base.map(rung => ({ ...rung, steady: true }))];
}

// `start`: 'default' (high at full resolution, or the top of a pinned ladder)
// or 'lightest' (software renderers begin at the bottom and only climb if the
// frames prove they can).
export function createQualityController({ mode = 'auto', maxTier = 'ultra', budgetMs = 1000 / 60, steadyMs = budgetMs, start = 'default', now = 0 } = {}) {
  const q = {
    mode, maxTier, budgetMs, steadyMs: Math.max(budgetMs, steadyMs), start, ladder: [], index: 0,
    descent: null, holdUntil: 0, holdMs: HOLD_MS,
    blockedUntil: [], cooldown: [], failures: [], enteredAt: 0, steppedUpAt: -Infinity,
    settleUntil: now + SETTLE_MS, windowStart: now, windowFrames: 0, windowSlow: 0, windowMs: 0,
    cleanMs: 0, changes: 0,
  };
  configure(q, { mode, maxTier, start }, now);
  return q;
}

function startIndex(q, start) {
  if (start === 'lightest') return q.ladder.length - 1;
  if (q.mode !== 'auto') return 0;
  const high = q.ladder.findIndex(rung => rung.tier === 'high' && rung.scale === 1);
  return high >= 0 ? high : 0;
}

// Apply new settings. Keeps the current resolution when the ladder allows it.
export function configure(q, { mode = q.mode, maxTier = q.maxTier, start = q.start } = {}, now = 0) {
  const previous = q.ladder[q.index];
  q.mode = mode; q.maxTier = maxTier; q.start = start;
  q.ladder = ladderFor(mode, maxTier, isPaced(q));
  q.descent = null; q.holdUntil = 0; q.holdMs = HOLD_MS;
  q.blockedUntil = q.ladder.map(() => 0);
  q.cooldown = q.ladder.map(() => COOLDOWN_MS);
  q.failures = q.ladder.map(() => 0);
  q.index = startIndex(q, start);
  if (previous && start !== 'lightest') {
    const at = wanted => q.ladder.findIndex(r => r.tier === previous.tier && r.scale === previous.scale && !!r.steady === wanted);
    const same = at(!!previous.steady) >= 0 ? at(!!previous.steady) : at(!previous.steady);
    if (same >= 0 && mode === 'auto') q.index = same;
  }
  restart(q, now);
  return level(q);
}

const isPaced = q => q.steadyMs > q.budgetMs * PACED_RATIO;
// `budgetMs`: one frame at the target pace. `steadyMs`: one frame at the steady 60 fps
// pace (the same when the target is no faster). A second pace appearing or going away
// (another display, another target) rebuilds the ladder around the current rung.
// Returns true when that changed the level (read it with level(q)).
export function setBudget(q, budgetMs, now = 0, steadyMs = budgetMs) {
  steadyMs = Math.max(budgetMs, steadyMs);
  if (Math.abs(budgetMs - q.budgetMs) < .05 && Math.abs(steadyMs - q.steadyMs) < .05) return false;
  const paced = isPaced(q), before = q.ladder[q.index];
  q.budgetMs = budgetMs; q.steadyMs = steadyMs;
  if (isPaced(q) === paced) { restart(q, now); return false; }
  const after = configure(q, {}, now);
  return !before || after.tier !== before.tier || after.scale !== before.scale || !!after.steady !== !!before.steady;
}
// True while the controller wants frames at the steady pace instead of the target's.
export const steadyPace = q => !!q.ladder[q.index]?.steady;
const rungBudget = q => q.ladder[q.index]?.steady ? q.steadyMs : q.budgetMs;

// Forget the current measurement (resize, tab switch, pause, settings change).
export function restart(q, now = 0) {
  q.settleUntil = now + SETTLE_MS; q.windowStart = now;
  q.windowFrames = q.windowSlow = q.windowMs = 0; q.cleanMs = 0;
}

export const level = q => q.ladder[q.index];

function move(q, to, now) {
  const from = q.index;
  if (to === from) return false;
  if (to > from) {
    // A rung we leave soon after climbing to it was too much: wait twice as
    // long before the next attempt, and give up on it after a few failures.
    const failedProbe = q.enteredAt === q.steppedUpAt && now - q.steppedUpAt < UP_AFTER_MS * 2;
    if (failedProbe) q.failures[from]++;
    q.blockedUntil[from] = q.failures[from] >= MAX_FAILURES ? Infinity : now + q.cooldown[from];
    if (failedProbe) q.cooldown[from] *= 2;
  } else q.steppedUpAt = now;
  q.index = to; q.enteredAt = now; q.changes++;
  restart(q, now);
  return true;
}

// Feed the interval between two rendered frames. Returns true when the level
// changed; read it with level(q).
export function sampleFrame(q, intervalMs, now) {
  if (!(intervalMs > 0) || intervalMs > STALL_MS) { restart(q, now); return false; }
  if (now < q.settleUntil) { q.windowStart = now; return false; }
  const budget = rungBudget(q);
  q.windowFrames++; q.windowMs += intervalMs;
  if (intervalMs > budget * SLOW_FACTOR) q.windowSlow++;
  const elapsed = now - q.windowStart;
  if (elapsed < DOWN_WINDOW_MS || q.windowFrames < DOWN_MIN_FRAMES) return false;
  const slowFraction = q.windowSlow / q.windowFrames, mean = q.windowMs / q.windowFrames;
  q.windowStart = now; q.windowFrames = q.windowSlow = q.windowMs = 0;
  if (slowFraction > DOWN_FRACTION) {
    q.cleanMs = 0;
    if (now < q.holdUntil) return false; // lower rungs were shown not to help: keep the picture
    // Is the descent buying frame time? (Not asked of a page far over budget: it needs every rung.)
    const steady = steadyPace(q), d = q.descent;
    if (mean > budget * HOPELESS_FACTOR) q.descent = null;
    else if (!d || d.steady !== steady) q.descent = { from: q.index, mean, steps: 0, steady };
    else if (mean < d.mean * IMPROVED) { d.from = q.index; d.mean = mean; d.steps = 0; }
    else if (++d.steps >= POINTLESS_STEPS) {
      q.descent = null; q.holdUntil = now + q.holdMs; q.holdMs = Math.min(MAX_HOLD_MS, q.holdMs * 2);
      return move(q, d.from, now);
    }
    // Far over budget (a weak GPU on the wrong settings): skip rungs. Every frame taking two
    // refreshes (a mean of exactly twice the budget) is one step's worth, not two.
    const steps = mean > budget * 4 ? 3 : mean > budget * 2.2 ? 2 : 1;
    return move(q, Math.min(q.ladder.length - 1, q.index + steps), now);
  }
  q.descent = null;
  if (slowFraction > UP_FRACTION) { q.cleanMs = 0; return false; }
  q.cleanMs += elapsed;
  if (q.cleanMs < UP_AFTER_MS || q.index === 0 || now < q.blockedUntil[q.index - 1]) return false;
  return move(q, q.index - 1, now);
}

// ---- Display refresh rate ----

const COMMON_RATES = [30, 48, 50, 60, 72, 75, 85, 90, 100, 120, 144, 165, 170, 175, 180, 200, 240, 280, 300, 360];
export function snapRefresh(hz) {
  if (!(hz > 0)) return 60;
  // The nearest common rate within 6% (several are closer together than that).
  let best = 0;
  for (const rate of COMMON_RATES) {
    if (Math.abs(hz - rate) <= rate * .06 && (!best || Math.abs(hz - rate) < Math.abs(hz - best))) best = rate;
  }
  return best || Math.round(Math.min(400, Math.max(30, hz)));
}

// requestAnimationFrame fires once per display refresh when the page keeps up.
// Each window of intervals gives two readings: the fastest common interval
// (10th percentile) and the slowest (90th).
//
// Up: when the fastest interval shows a higher rate in two windows in a row.
// A page that cannot keep up only ever looks slower, so this is never wrong.
//
// Down: a slower display (the window moved to another monitor, a battery
// saver capped the panel) looks exactly like a page that cannot keep up. The
// estimate comes down only when LOWER_AFTER windows in a row are steady at one
// slower rate (fastest and slowest readings agree), and never below
// LOWEST_DISPLAY. If the cause was the page, the lower estimate is still the
// right one: the quality controller then holds that steady rate instead of
// chasing one the page cannot reach. This cannot oscillate: going back up
// needs frames at the higher rate, which the page only produces when it can
// keep up, and then the higher estimate is correct.
// resetRefresh starts over from 60 when the window changes screens.
const LOWER_AFTER = 4, LOWEST_DISPLAY = 48;
export function createRefreshMeter({ window = 90 } = {}) {
  return { hz: 60, samples: new Float64Array(window), count: 0, pending: 0, lowerHz: 0, lowerWindows: 0 };
}
export function resetRefresh(m) {
  m.hz = 60; m.count = 0; m.pending = 0; m.lowerHz = 0; m.lowerWindows = 0;
}
export function sampleRefresh(m, deltaMs) {
  if (!(deltaMs > 2) || deltaMs > 100) return m.hz;
  m.samples[m.count++] = deltaMs;
  if (m.count < m.samples.length) return m.hz;
  m.count = 0;
  const sorted = Float64Array.from(m.samples).sort();
  const fastest = snapRefresh(1000 / sorted[Math.floor(sorted.length * .1)]);
  const slowest = snapRefresh(1000 / sorted[Math.floor(sorted.length * .9)]);
  if (fastest > m.hz) {
    if (m.pending === fastest) { m.hz = fastest; m.pending = 0; } else m.pending = fastest;
  } else m.pending = 0;
  const steadyLower = fastest < m.hz && slowest === fastest && fastest >= LOWEST_DISPLAY;
  if (!steadyLower) { m.lowerHz = 0; m.lowerWindows = 0; return m.hz; }
  if (m.lowerHz === fastest) m.lowerWindows++; else { m.lowerHz = fastest; m.lowerWindows = 1; }
  if (m.lowerWindows >= LOWER_AFTER) { m.hz = fastest; m.lowerHz = 0; m.lowerWindows = 0; }
  return m.hz;
}

// ---- FPS target and frame pacing ----

// Render every Nth refresh so the rate is even and at least the target:
// 120 Hz with a 60 target draws every 2nd refresh; 144 Hz with 120 draws every
// refresh (dropping to 72 would miss the target, uneven skipping would judder).
export function frameDivisor(refreshHz, target) {
  if (target === 'max' || !refreshHz) return 1;
  return Math.max(1, Math.floor(refreshHz / Number(target) + .1));
}
export const frameBudget = (refreshHz, divisor) => 1000 / refreshHz * divisor;
// Half a refresh of slack absorbs timestamp jitter without skipping a frame we want.
export const frameDue = (now, lastRender, refreshHz, divisor) =>
  divisor <= 1 || now - lastRender >= (divisor - .5) * 1000 / refreshHz;

// ---- GPU identity ----

// Coarse vendor class only. The raw renderer string never leaves the browser.
export function gpuClass(renderer = '') {
  const r = String(renderer).toLowerCase();
  if (isSoftwareRenderer(r)) return 'software';
  if (/nvidia|geforce|quadro|tesla|rtx|gtx/.test(r)) return 'nvidia';
  if (/\bamd\b|radeon|ati technologies|\bati\b/.test(r)) return 'amd';
  if (/intel|iris|uhd graphics|hd graphics/.test(r)) return 'intel';
  if (/apple|\bm[1-9]\b/.test(r)) return 'apple';
  if (/adreno|qualcomm|snapdragon/.test(r)) return 'qualcomm';
  if (/mali|\barm\b|immortalis/.test(r)) return 'arm';
  return 'other';
}
export function isSoftwareRenderer(renderer = '') {
  return /swiftshader|llvmpipe|softpipe|software|basic render|lavapipe/i.test(String(renderer));
}
