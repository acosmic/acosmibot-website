import test from 'node:test';
import assert from 'node:assert/strict';
import { createPerfSampler, recordFrame, percentile, perfBody, sendPerfSample, resetPerfSampler, MIN_FLIGHT_SECONDS } from './perf-sample.mjs';

const KEYS = ['tier', 'scale', 'fps', 'p95ms', 'refresh', 'gpu', 'target', 'auto', 'mobile'];
const fill = (sampler, count, ms, level) => { for (let i = 0; i < count; i++) recordFrame(sampler, ms, level); };

test('the body has exactly the documented fields and ranges', () => {
  const s = createPerfSampler();
  fill(s, 900, 1000 / 120, { tier: 'high', scale: .85, refresh: 120 });
  fill(s, 100, 1000 / 60, { tier: 'high', scale: .85, refresh: 120 });
  const body = perfBody(s, { flightSeconds: 30, gpu: 'apple', target: '120', auto: true, mobile: false });
  assert.deepEqual(Object.keys(body), KEYS);
  assert.deepEqual(body, { tier: 'high', scale: 85, fps: 120, p95ms: 17, refresh: 120, gpu: 'apple', target: '120', auto: true, mobile: false });
});

test('values are clamped and enums are enforced', () => {
  const s = createPerfSampler();
  fill(s, 60, 900, { tier: 'ultra', scale: .3, refresh: 1000 });
  const body = perfBody(s, { flightSeconds: 60, gpu: 'ANGLE (Apple M2)', target: 'fast', auto: 0, mobile: 1 });
  assert.equal(body.fps, 1); assert.equal(body.scale, 50); assert.equal(body.refresh, 400);
  assert.ok(body.p95ms <= 1000 && body.p95ms >= 1);
  assert.equal(body.gpu, 'other'); assert.equal(body.target, 'max');
  assert.equal(body.auto, false); assert.equal(body.mobile, true);
});

test('short flights and stalls are not reported', () => {
  const s = createPerfSampler();
  fill(s, 600, 16.7, { tier: 'high', scale: 1, refresh: 60 });
  assert.equal(perfBody(s, { flightSeconds: MIN_FLIGHT_SECONDS - .1, gpu: 'intel', target: '60' }), null);
  recordFrame(s, 5000, { tier: 'low', scale: .5 });
  assert.equal(s.frames, 600);
  resetPerfSampler(s);
  assert.equal(percentile(s, .5), 0);
});

test('the tier and scale reported are where the flight spent the most time', () => {
  const s = createPerfSampler();
  fill(s, 100, 33, { tier: 'high', scale: 1, refresh: 60 });
  fill(s, 600, 16.7, { tier: 'medium', scale: .72, refresh: 60 });
  const body = perfBody(s, { flightSeconds: 25, gpu: 'intel', target: '60', auto: true, mobile: false });
  assert.equal(body.tier, 'medium'); assert.equal(body.scale, 72); assert.equal(body.fps, 60);
});

test('sending fails silently and never sends an empty body', async () => {
  assert.equal(await sendPerfSample(async () => { throw new Error('offline'); }, { tier: 'high' }), false);
  let calls = 0;
  assert.equal(await sendPerfSample(async () => { calls++; }, null), false);
  assert.equal(calls, 0);
  const sent = [];
  assert.equal(await sendPerfSample(async (path, body) => { sent.push([path, body]); }, { tier: 'low' }), true);
  assert.deepEqual(sent, [['/perf', { tier: 'low' }]]);
});
