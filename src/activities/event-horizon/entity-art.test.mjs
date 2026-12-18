import test from 'node:test';
import assert from 'node:assert/strict';
import { GATE_EFFECTS, POWER_UPS, iconNames, gateTone, drawGate, drawPowerUp, drawMine, drawCrystalRock, drawCrystalFragment,
  drawMineHalo, drawGravityWell, drawPortal, drawCometHead, ENTITY_ART, TONES } from './entity-art.mjs';
import { litRockOutline, rockOutline, drawRockAlbedo, drawShard } from './object-art.mjs';

// A minimal Canvas 2D stand-in that tracks the transform and records the farthest point
// of every unclipped fill or stroke, so silhouettes can be checked against `rr`.
function recorder() {
  let m = [1, 0, 0, 1, 0, 0], stack = [], path = [], clipped = 0, extent = 0;
  const apply = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const mul = (a, b, c, d, e, f) => { const [A, B, C, D, E, F] = m; m = [A * a + C * b, B * a + D * b, A * c + C * d, B * c + D * d, A * e + C * f + E, B * e + D * f + F]; };
  const add = (x, y) => path.push(apply(x, y));
  const paint = () => { if (!clipped) for (const [x, y] of path) extent = Math.max(extent, Math.hypot(x, y)); };
  const gradient = () => ({ addColorStop() {} });
  const ctx = {
    save() { stack.push([m, clipped]); }, restore() { [m, clipped] = stack.pop(); },
    translate(x, y) { mul(1, 0, 0, 1, x, y); }, scale(x, y) { mul(x, 0, 0, y, 0, 0); },
    rotate(a) { const c = Math.cos(a), s = Math.sin(a); mul(c, s, -s, c, 0, 0); },
    beginPath() { path = []; }, closePath() {}, moveTo: add, lineTo: add,
    quadraticCurveTo(cx, cy, x, y) { add(cx, cy); add(x, y); },
    bezierCurveTo(a, b, c, d, x, y) { add(a, b); add(c, d); add(x, y); },
    arc(x, y, r) { for (let i = 0; i < 16; i++) add(x + Math.cos(i * Math.PI / 8) * r, y + Math.sin(i * Math.PI / 8) * r); },
    ellipse(x, y, rx, ry) { for (let i = 0; i < 16; i++) add(x + Math.cos(i * Math.PI / 8) * rx, y + Math.sin(i * Math.PI / 8) * ry); },
    rect(x, y, w, h) { add(x, y); add(x + w, y + h); }, roundRect(x, y, w, h) { add(x, y); add(x + w, y + h); },
    fill: paint, stroke: paint, clip() { clipped++; },
    fillRect(x, y, w, h) { path = []; add(x, y); add(x + w, y + h); paint(); }, strokeRect() {},
    createRadialGradient: gradient, createLinearGradient: gradient, setLineDash() {},
    get extent() { return extent; },
  };
  return ctx;
}

test('every gate effect and power-up has an icon; tones follow the colour language', () => {
  for (const e of [...GATE_EFFECTS.boon, ...GATE_EFFECTS.curse, ...POWER_UPS]) assert.ok(iconNames.includes(e), e);
  for (const e of GATE_EFFECTS.boon) assert.equal(gateTone(e), 'boon');
  for (const e of GATE_EFFECTS.curse) assert.equal(gateTone(e), 'curse');
  assert.ok(Object.keys(TONES).every(k => /^#[0-9a-f]{6}$/i.test(TONES[k].main)));
});

test('hazard silhouettes stay inside their collision radius', () => {
  for (const rr of [10, 24]) {
    for (const armed of [false, true]) { const c = recorder(); drawMine(c, rr, armed); assert.ok(c.extent <= rr + 1e-6, `mine ${c.extent}`); }
    for (const shape of [0, 77, 4321, 9999]) {
      const c = recorder(); drawCrystalRock(c, rr, shape); assert.ok(c.extent <= rr + 1e-6, `crystal ${shape} ${c.extent}`);
      const r = recorder(); drawRockAlbedo(r, rr, shape); assert.ok(r.extent <= rr + 1e-6, `rock ${shape} ${r.extent}`);
      for (const [x, y] of litRockOutline(rr, shape).outline) assert.ok(Math.hypot(x, y) <= rr);
      for (const [x, y] of rockOutline(rr, shape).outline) assert.ok(Math.hypot(x, y) <= rr + 1e-9);
    }
  }
});

test('self-luminous art stays inside its bake box', () => {
  const size = 100;
  for (const [name, draw] of [
    ...[...GATE_EFFECTS.boon, ...GATE_EFFECTS.curse].map(e => [e, c => drawGate(c, size, e)]),
    ...POWER_UPS.map(k => [k, c => drawPowerUp(c, size, k)]),
    ['halo', c => drawMineHalo(c, size)], ['well', c => drawGravityWell(c, size)],
    ['portal0', c => drawPortal(c, size, 0)], ['portal1', c => drawPortal(c, size, 1)],
    ['comet', c => drawCometHead(c, size)], ['fragment', c => drawCrystalFragment(c, size, 2)],
  ]) { const c = recorder(); draw(c); assert.ok(c.extent <= size / 2 + 1e-6, `${name} ${c.extent}`); }
});

test('shard gem keeps its established silhouette', () => {
  const c = recorder(); drawShard(c, 10, true);
  assert.ok(c.extent <= 15 + 1e-6);
});

test('entity registry names a draw or shader for each kind', () => {
  for (const [kind, art] of Object.entries(ENTITY_ART)) assert.ok(art.draw || art.shader, kind);
});
