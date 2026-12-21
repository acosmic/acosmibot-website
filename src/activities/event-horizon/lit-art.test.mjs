import test from 'node:test';
import assert from 'node:assert/strict';
import { objectFxSettings, tierLevel, lightRig, materialFor, isLitType, castsShadow, boxBlur, buildNormalMap, decodeNormal,
  keyDirection, diskFalloff, shadowShape, ribbonWidth, streakStrength, hexToRgb } from './lit-art.mjs';
import { paintShadow } from './pixi-depth.mjs';

test('feature tiers scale up and unknown tiers fall back to high', () => {
  const low = objectFxSettings('low'), medium = objectFxSettings('medium'), high = objectFxSettings('high'), ultra = objectFxSettings('ultra');
  assert.equal(low.lit, false); assert.equal(low.shadows, false); assert.equal(low.foreground, 0);
  assert.equal(medium.lit, true); assert.equal(medium.foreground, 0);
  assert.ok(high.foreground > 0 && ultra.foreground >= high.foreground);
  assert.ok(ultra.streaks >= high.streaks && high.streaks >= medium.streaks);
  assert.ok(ultra.trailSeconds >= high.trailSeconds);
  assert.deepEqual(objectFxSettings('future-tier'), high);
  assert.equal(tierLevel('nope'), tierLevel('high'));
});

test('reduced effects removes motion-only extras but keeps lighting', () => {
  const r = objectFxSettings('ultra', true);
  assert.equal(r.lit, true);
  assert.equal(r.foreground, 0); assert.equal(r.ghosts, 0); assert.equal(r.streaks, 0);
  assert.equal(r.trailSeconds, 0); assert.equal(r.glint, false);
});

test('light rig follows the disk colours and seasons get distinct rims', () => {
  const warm = lightRig('classic'), ice = lightRig('christmas', [[.95, .98, 1], [.5, .8, 1], [.2, .35, .85]]);
  assert.ok(warm.key[0] > warm.key[2], 'classic disk light is warm');
  assert.ok(ice.key[2] >= ice.key[0], 'christmas disk light is cool');
  assert.notDeepEqual(warm.rim, ice.rim);
  assert.deepEqual(hexToRgb(0xff8000), [1, 128 / 255, 0]);
});

test('materials and lit types', () => {
  assert.equal(isLitType('rock'), true);
  assert.equal(isLitType('plasma', 'classic'), false, 'classic plasma stays a self-luminous sprite');
  assert.equal(isLitType('plasma', 'halloween'), true);
  assert.equal(isLitType('shard'), true);
  assert.ok(materialFor('halloween', 'nope').gloss > 0, 'unknown type falls back to rock');
  assert.ok(materialFor('plasma', 'christmas').emit > 0);
  assert.equal(castsShadow('rock'), true); assert.equal(castsShadow('shard'), false);
});

test('box blur keeps a constant field constant and spreads a spike', () => {
  const flat = boxBlur(new Float32Array(25).fill(.5), 5, 5, 1);
  for (const v of flat) assert.ok(Math.abs(v - .5) < 1e-6);
  const spike = new Float32Array(49); spike[24] = 1;
  const b = boxBlur(spike, 7, 7, 1, 1);
  assert.ok(b[24] < 1 && b[23] > 0 && b[17] > 0);
});

test('normal map of a disc bulges outward like a dome', () => {
  const w = 48, h = 48, rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, inside = Math.hypot(x - 23.5, y - 23.5) < 16;
    rgba[i] = rgba[i + 1] = rgba[i + 2] = 160; rgba[i + 3] = inside ? 255 : 0;
  }
  const out = buildNormalMap(rgba, w, h, { radius: 16 });
  const at = (x, y) => decodeNormal(out, y * w + x);
  const centre = at(24, 24), right = at(37, 24), left = at(10, 24), top = at(24, 10), bottom = at(24, 37);
  assert.ok(centre[2] > .95, 'centre faces the viewer');
  assert.ok(right[0] > .2 && left[0] < -.2, 'sides lean outward in x');
  assert.ok(top[1] < -.2 && bottom[1] > .2, 'y is screen-down');
  for (let i = 0; i < w * h; i++) assert.equal(out[i * 4 + 3], 255);
});

test('key light points at the hole and falls off with distance', () => {
  const [x, y, z] = keyDirection(0, 10);
  assert.ok(Math.abs(x) < 1e-9 && y > 0 && z > 0);
  assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-9);
  assert.ok(diskFalloff(.57) > diskFalloff(1.01));
});

test('shadows lengthen toward the outer lanes; the wedge fades along its length', () => {
  assert.ok(shadowShape(10, 1)[0] > shadowShape(10, .6)[0]);
  const w = 32, h = 8, data = paintShadow(new Uint8ClampedArray(w * h * 4), w, h);
  const alpha = x => data[((h / 2) * w + x) * 4 + 3];
  assert.ok(alpha(4) > alpha(20) && alpha(20) > alpha(w - 1));
  assert.equal(alpha(w - 1), 0);
});

test('ribbon tapers to a point and widens under boost; streaks only at depth', () => {
  assert.ok(ribbonWidth(80, .1) > ribbonWidth(80, .8));
  assert.equal(ribbonWidth(80, 1), 0);
  assert.ok(ribbonWidth(80, .2, 1) > ribbonWidth(80, .2, 0));
  assert.equal(streakStrength(1, 0), 0);
  assert.ok(streakStrength(4.5, 0) > .8);
  assert.ok(streakStrength(2, 1) > 0);
});

test('pickups are fully self-lit in every season, so lighting can never darken a gem', () => {
  for (const theme of ['classic', 'halloween', 'thanksgiving', 'christmas']) for (const type of ['shard', 'resonance']) {
    const m = materialFor(type, theme);
    assert.equal(m.light, 0); assert.equal(m.emit, 1); assert.ok(m.emitAt < 0);
  }
});
