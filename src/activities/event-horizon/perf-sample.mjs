// Anonymous performance sample: one small report per finished flight, so the
// quality defaults can be tuned from real devices. It carries only coarse,
// non-identifying numbers (no GPU string, user agent, ids or scores), is sent
// once per flight of 20 s or more, and fails silently.

export const MIN_FLIGHT_SECONDS = 20;

// Frame intervals are kept in a fixed histogram, not a growing list:
// 0.1 ms bins up to 100 ms, then 1 ms bins up to 1000 ms.
const FINE_BINS = 1000, FINE_MS = .1, COARSE_BINS = 900;
const BINS = FINE_BINS + COARSE_BINS;
const binOf = ms => ms < 100 ? Math.floor(ms / FINE_MS) : Math.min(BINS - 1, FINE_BINS + Math.floor(ms - 100));
const msOf = bin => bin < FINE_BINS ? (bin + .5) * FINE_MS : 100 + (bin - FINE_BINS) + .5;
const clampInt = (value, low, high) => Math.min(high, Math.max(low, Math.round(Number(value) || 0)));

export function createPerfSampler() {
  return { histogram: new Uint32Array(BINS), frames: 0, tierMs: new Map(), scaleMs: new Map(), refresh: 60 };
}

export function resetPerfSampler(sampler) {
  sampler.histogram.fill(0); sampler.frames = 0; sampler.tierMs.clear(); sampler.scaleMs.clear();
}

// Record one rendered frame. Intervals over a second (tab switches, pauses)
// are not rendering cost and are left out.
export function recordFrame(sampler, intervalMs, { tier, scale, refresh }) {
  if (!(intervalMs > 0) || intervalMs > 1000) return;
  sampler.histogram[binOf(intervalMs)]++;
  sampler.frames++;
  sampler.tierMs.set(tier, (sampler.tierMs.get(tier) ?? 0) + intervalMs);
  const percent = clampInt(scale * 100, 50, 100);
  sampler.scaleMs.set(percent, (sampler.scaleMs.get(percent) ?? 0) + intervalMs);
  if (refresh) sampler.refresh = refresh;
}

export function percentile(sampler, p) {
  if (!sampler.frames) return 0;
  const target = Math.max(1, Math.ceil(sampler.frames * p));
  let seen = 0;
  for (let bin = 0; bin < BINS; bin++) {
    seen += sampler.histogram[bin];
    if (seen >= target) return msOf(bin);
  }
  return msOf(BINS - 1);
}

// The level the flight spent the most time at.
const mostTime = map => [...map].sort((a, b) => b[1] - a[1])[0]?.[0];

const GPU_CLASSES = ['intel', 'amd', 'nvidia', 'apple', 'qualcomm', 'arm', 'software', 'other'];
const TIER_NAMES = ['low', 'medium', 'high', 'ultra'];
const TARGETS = ['60', '120', 'max'];

// Exactly the documented body, or null when the flight is too short to say anything.
export function perfBody(sampler, { flightSeconds, gpu, target, auto, mobile }) {
  if (!(flightSeconds >= MIN_FLIGHT_SECONDS) || sampler.frames < 30) return null;
  const median = percentile(sampler, .5);
  return {
    tier: TIER_NAMES.includes(mostTime(sampler.tierMs)) ? mostTime(sampler.tierMs) : 'high',
    scale: clampInt(mostTime(sampler.scaleMs) ?? 100, 50, 100),
    fps: clampInt(1000 / median, 1, 400),
    p95ms: clampInt(percentile(sampler, .95), 1, 1000),
    refresh: clampInt(sampler.refresh, 30, 400),
    gpu: GPU_CLASSES.includes(gpu) ? gpu : 'other',
    target: TARGETS.includes(target) ? target : 'max',
    auto: Boolean(auto),
    mobile: Boolean(mobile),
  };
}

// Post at most once per sampler lifetime (call resetPerfSampler for the next flight).
export async function sendPerfSample(post, body) {
  if (!body) return false;
  try { await post('/perf', body); return true; } catch { return false; }
}
