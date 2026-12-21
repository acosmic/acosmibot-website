import test from 'node:test';
import assert from 'node:assert/strict';
import { RIDERS, SHIP_RIDERS, riderArt, riderCandidates, pickRider } from './rocket-art.mjs';
import { capeFrame, capeWeights, capeWind, createCapeMotion, capeOffset } from './cape-fx.mjs';
import { buildCapeGrid, CAPE_GRID } from './pixi-cape.mjs';
import { SHIPS } from './sim.mjs';

const allRiders = [...new Set(Object.values(SHIP_RIDERS).flat())];
const inSprite = p => p.every(v => Number.isFinite(v) && v >= -.5 && v <= .5);

// Points on the rigid art next to each cape (sprite units, measured on the masters):
// hood, face, hands, boot, the vehicle under the cloth, nose and nozzle.
const RIGID = {
  'rocket-grip.png': [[-.18, -.25], [-.17, -.21], [.05, -.2], [.12, -.08], [.0, .05], [-.12, .1], [-.15, .06], [-.2, .1], [-.3, .2], [-.16, .03]],
  'broom-grip.webp': [[-.16, -.24], [-.14, -.27], [.0, -.25], [.2, -.1], [-.08, .1], [-.1, .18], [-.2, .2], [-.35, .2]],  // The three ship models: hood, face, hand, boot, torso, then the fin or wing under the cloth.
  'ship-1-grip.webp': [[-0.185, -0.25], [-0.17, -0.2], [0, -0.25], [0.12, -0.07], [-0.07, 0.12], [-0.1, -0.05], [-0.2, 0.1], [-0.26, 0.14], [-0.17, 0.28]],
  'ship-2-grip.webp': [[-0.18, -0.28], [-0.17, -0.21], [0, -0.26], [0.08, -0.07], [-0.07, 0.1], [-0.1, -0.05], [-0.2, 0.025], [-0.25, 0.03], [-0.35, 0.09]],
  'ship-3-grip.webp': [[-0.17, -0.25], [-0.16, -0.2], [0, -0.26], [0.06, -0.05], [-0.09, 0.1], [-0.1, -0.05], [-0.2, 0.08], [-0.28, 0.12], [-0.38, 0.21]],
};

test('every rider and ship entry carries complete anchors and a valid cape region', () => {
  for (const art of allRiders) {
    assert.match(art.src, /^[\w-]+\.(png|webp)$/);
    for (const key of ['nose', 'nozzle', 'sparks']) assert.ok(art[key].length === 2 && art[key].every(Number.isFinite), `${art.src} ${key}`);
    assert.ok(inSprite(art.nose) && inSprite(art.nozzle), `${art.src} anchors inside the sprite`);
    const { cape } = art;
    assert.ok(cape, `${art.src} declares a cape`);
    for (const p of [...cape.root, cape.tip]) assert.ok(p.length === 2 && inSprite(p), `${art.src} cape point inside the sprite`);
    assert.ok(cape.width[0] > 0 && cape.width[1] > 0 && cape.pad > 0 && cape.falloff > 0 && cape.falloff < 1);
    const f = capeFrame(cape);
    assert.ok(f.length > .15, `${art.src} cape is long enough to move`);
    // The root is across the stream, not along it.
    assert.ok(Math.abs(f.rx * f.ux + f.ry * f.uy) < .5, `${art.src} root crosses the stream`);
    // The nose and nozzle are rigid.
    for (const p of [art.nose, art.nozzle]) assert.equal(capeWeights(f, ...p).w, 0, `${art.src} anchor ${p} is rigid`);
  }
});

test('the cape root is sewn on and the tip moves most', () => {
  for (const art of allRiders) {
    const f = capeFrame(art.cape);
    for (const p of art.cape.root) assert.equal(capeWeights(f, ...p).w, 0);
    const tip = capeWeights(f, ...art.cape.tip);
    assert.ok(Math.abs(tip.s - 1) < 1e-9 && tip.w > .99, `${art.src} tip is free`);
    // Weight never falls going from the root toward the tip along the axis.
    let last = 0;
    for (let s = 0; s <= 1; s += .02) {
      const w = capeWeights(f, f.mx + f.ux * f.length * s, f.my + f.uy * f.length * s).w;
      assert.ok(w >= last - 1e-12, `${art.src} rises at s=${s}`); last = w;
    }
  }
});

test('the rigid art next to the cape stays still in the strongest wind', () => {
  const m = createCapeMotion(capeWind({ mode: 'dead', dying: 1 }));
  const out = {};
  for (const [src, points] of Object.entries(RIGID)) {
    const art = allRiders.find(a => a.src === src), f = capeFrame(art.cape);
    for (const sample of [0, 1, 2, 3, 4, 5]) {
      Object.assign(m.state, { theta: sample * 1.1, ripplePhase: sample * 2.3, swing: .45 * (sample % 2 ? 1 : -1), gain: 1.6 });
      for (const [x, y] of points) {
        const p = capeWeights(f, x, y);
        capeOffset(f, x, y, p, m.state, out);
        // Under a quarter of a pixel at the largest rider (84 px), in the strongest wind.
        assert.ok(Math.hypot(out.x, out.y) < .25 / 84, `${src} (${x}, ${y}) moved ${Math.hypot(out.x, out.y) * 84} px`);
      }
    }
  }
});

const FLIGHTS = [
  { mode: 'intro' }, { mode: 'ready' },
  { mode: 'playing', flying: true }, { mode: 'playing', flying: true, boost: 1 },
  { mode: 'playing', flying: true, boost: 1, multiplier: 5, velocity: -.37, tide: 1 },
  { mode: 'playing', flying: true, phase: true }, { mode: 'dead', dying: 1 },
  { mode: 'watching' }, { mode: 'playing', flying: true, victory: true, boost: 1 },
];
test('the wind is bounded, calm in the lobby and stronger with boost, depth, speed and death', () => {
  for (const flight of FLIGHTS) {
    const w = capeWind(flight);
    for (const [key, value] of Object.entries(w)) assert.ok(Number.isFinite(value) && value >= 0, `${key} ${value}`);
    assert.ok(w.strength <= 1.7 && w.freq <= 4 && w.amp <= .2 && w.gust <= 1 && w.sag <= .2);
  }
  const at = f => capeWind(f).strength, flight = { mode: 'playing', flying: true };
  assert.ok(at({ mode: 'intro' }) < at({ mode: 'ready' }) && at({ mode: 'ready' }) < at(flight));
  assert.ok(at({ ...flight, boost: 1 }) > at(flight));
  assert.ok(at({ ...flight, multiplier: 4 }) > at(flight));
  assert.ok(at({ ...flight, velocity: -.3 }) > at(flight));
  assert.ok(at({ mode: 'dead', dying: 1 }) > at({ ...flight, boost: 1, multiplier: 5 }));
  assert.ok(capeWind({ ...flight, tide: 1 }).gust > capeWind(flight).gust);
  assert.ok(capeWind({ ...flight, phase: true }).freq < capeWind(flight).freq * .6);
  // Small changes in the flight make small changes in the wind (no steps).
  for (let b = 0; b < 1; b += .01) assert.ok(Math.abs(at({ ...flight, boost: b + .01 }) - at({ ...flight, boost: b })) < .01);
  for (let k = 1; k < 5; k += .02) assert.ok(Math.abs(at({ ...flight, multiplier: k + .02 }) - at({ ...flight, multiplier: k })) < .01);
});

function fly(hz, seconds, script) {
  const motion = createCapeMotion(), dt = 1 / hz, frames = [];
  for (let i = 0; i < seconds * hz; i++) {
    const t = i * dt, { flight, rotation = 0, frozen = false } = script(t);
    motion.step(dt, capeWind(flight), rotation, frozen);
    // The state after this step belongs to the end of the frame.
    frames.push({ t: (i + 1) * dt, ...motion.state });
  }
  return frames;
}
// State changes fall on frame boundaries at both rates (multiples of 1/12 s), so the two
// runs see the same flight.
const after = (t, at) => t + 1e-9 >= at;
const script = t => ({ flight: { mode: after(t, 1) ? 'playing' : 'intro', flying: after(t, 1), boost: after(t, 2) && !after(t, 3) ? 1 : 0, multiplier: 1 + t / 2, tide: after(t, 3) ? .8 : 0, phase: after(t, 4) && !after(t, 55 / 12) },
  rotation: .72 - .6 * .3 * Math.sin(t * 2), frozen: after(t, 4.75) && !after(t, 58 / 12) });

test('the cape eases between states: no pops, and the same motion at 60 and 144 Hz', () => {
  for (const hz of [60, 120, 144]) {
    const frames = fly(hz, 6, script);
    for (let i = 1; i < frames.length; i++) {
      const a = frames[i - 1], b = frames[i], dt = b.t - a.t;
      // Eased values move at a bounded rate (per second).
      for (const [key, limit] of [['strength', 8], ['amp', .5], ['freq', 10], ['sag', 1], ['gain', 6]]) assert.ok(Math.abs(b[key] - a[key]) / dt < limit, `${hz} Hz ${key} at ${b.t}`);
      assert.ok(Math.abs(b.swing) <= .45 + 1e-9);
    }
  }
  const at = (frames, t) => frames.find(f => f.t >= t - 1e-6);
  const a = fly(60, 6, script), b = fly(144, 6, script);
  for (const t of [1.5, 2.5, 3.5, 4.5, 5.5]) {
    for (const key of ['strength', 'amp', 'freq', 'sag', 'swing']) assert.ok(Math.abs(at(a, t)[key] - at(b, t)[key]) < .03, `${key} at ${t}`);
    const dphase = Math.abs(Math.atan2(Math.sin(at(a, t).theta - at(b, t).theta), Math.cos(at(a, t).theta - at(b, t).theta)));
    assert.ok(dphase < .2, `phase at ${t}: ${dphase}`);
  }
});

test('a hitstop freezes the cloth and a ten minute flight does not drift', () => {
  const motion = createCapeMotion(), wind = capeWind({ mode: 'playing', flying: true });
  motion.step(1 / 60, wind, .7);
  const held = { ...motion.state };
  motion.step(1 / 60, wind, .7, true);
  assert.equal(motion.state.theta, held.theta); assert.equal(motion.state.swing, held.swing);
  for (let i = 0; i < 600 * 144; i++) motion.step(1 / 144, capeWind({ mode: 'playing', flying: true, boost: i % 700 < 200 ? 1 : 0, multiplier: 1 + (i % 9000) / 2250 }), .72 + .1 * Math.sin(i / 90));
  const m = motion.state;
  for (const key of ['theta', 'ripplePhase', 'gustPhase', 'gustPhase2']) assert.ok(m[key] >= 0 && m[key] < Math.PI * 2, `${key} wraps`);
  for (const value of Object.values(m)) assert.ok(value === null || Number.isFinite(value));
  assert.ok(Math.abs(m.swing) < .45);
});

test('the cloth is a travelling wave, root to tip, and moves visibly at game size', () => {
  const art = RIDERS.rocket, f = capeFrame(art.cape), motion = createCapeMotion(capeWind({ mode: 'playing', flying: true }));
  const point = s => { const x = f.mx + f.ux * f.length * s, y = f.my + f.uy * f.length * s; return { x, y, p: capeWeights(f, x, y) }; };
  const normal = (q, m) => { const o = capeOffset(f, q.x, q.y, q.p, m, {}); return o.x * f.nx + o.y * f.ny; };
  const mid = point(.5), tip = point(.95);
  // The crest at s=.5 reaches s=.95 a little later: the wave travels outward.
  const samples = [];
  for (let i = 0; i < 240; i++) { motion.step(1 / 120, capeWind({ mode: 'playing', flying: true }), .72); samples.push([normal(mid, motion.state), normal(tip, motion.state)]); }
  const peak = k => samples.reduce((best, s, i) => s[k] > samples[best][k] ? i : best, 60);
  const lag = ((peak(1) - peak(0)) % 60 + 60) % 60;
  assert.ok(lag > 0 && lag < 40, `tip lags the middle (${lag} frames)`);
  const range = k => Math.max(...samples.map(s => s[k])) - Math.min(...samples.map(s => s[k]));
  assert.ok(range(1) > range(0), 'the tip moves most');
  // At the desktop rider size (75 px) the tip travels a few pixels.
  assert.ok(range(1) * 75 > 3 && range(1) * 75 < 14, `tip travel ${range(1) * 75} px`);
});

test('every ship has an entry; missing ship art falls back to the ship-0 art and its anchors', () => {
  for (const ship of SHIPS) assert.ok(riderArt('rocket', ship.id), `ship ${ship.id}`);
  assert.equal(riderArt('rocket', 0), RIDERS.rocket);
  assert.deepEqual([1, 2, 3].map(id => riderArt('rocket', id).src), ['ship-1-grip.webp', 'ship-2-grip.webp', 'ship-3-grip.webp']);
  // The broom is every ship's ride in its season; unknown riders and ships stay safe.
  for (const id of [0, 1, 2, 3]) assert.equal(riderArt('broom', id), RIDERS.broom);
  assert.equal(riderArt('nope', 2).src, 'ship-2-grip.webp');
  assert.equal(riderArt('rocket', 9), RIDERS.rocket); assert.equal(riderArt('rocket', -1), RIDERS.rocket); assert.equal(riderArt('rocket', undefined), RIDERS.rocket);
  assert.deepEqual(riderCandidates('broom', 2).map(a => a.src), ['broom-grip.webp', 'rocket-grip.png']);

  const status = table => src => table[src] ?? 'loading';
  const ship2 = riderArt('rocket', 2);
  assert.equal(pickRider('rocket', 2, status({ 'ship-2-grip.webp': 'ready', 'rocket-grip.png': 'ready' })), ship2);
  assert.equal(pickRider('rocket', 2, status({ 'ship-2-grip.webp': 'failed', 'rocket-grip.png': 'ready' })), RIDERS.rocket);
  assert.equal(pickRider('rocket', 2, status({ 'rocket-grip.png': 'ready' })), RIDERS.rocket);
  assert.equal(pickRider('rocket', 2, status({})), null);
  assert.equal(pickRider('broom', 1, status({ 'rocket-grip.png': 'ready' })), RIDERS.rocket);
  // Every candidate is asked for (so the fallbacks load too), once per pick.
  const asked = []; pickRider('rocket', 3, src => { asked.push(src); return 'loading'; });
  assert.deepEqual(asked, ['ship-3-grip.webp', 'rocket-grip.png']);
});

test('the cape mesh: one grid size for every rider, rest pose is the sprite, cloth only inside the cape', () => {
  for (const art of allRiders) {
    const grid = buildCapeGrid(art.cape);
    assert.equal(grid.columns, CAPE_GRID.columns); assert.equal(grid.rows, CAPE_GRID.rows);
    assert.equal(grid.rest.length, CAPE_GRID.columns * CAPE_GRID.rows * 2);
    // UVs are the rest positions shifted to 0..1: at rest the mesh is the sprite.
    for (let i = 0; i < grid.rest.length; i++) assert.ok(Math.abs(grid.uvs[i] - (grid.rest[i] + .5)) < 1e-6);
    for (const v of grid.rest) assert.ok(v >= -.5 - 1e-6 && v <= .5 + 1e-6);
    // The grid covers the whole sprite and its corners.
    assert.equal(Math.min(...grid.rest), -.5); assert.equal(Math.max(...grid.rest), .5);
    assert.ok(grid.cloth.length > 60, `${art.src} has a dense cloth (${grid.cloth.length})`);
    for (const c of grid.cloth) assert.ok(c.w > 0 && c.s > 0);
    assert.ok(Math.max(...grid.indices) < grid.rest.length / 2);
  }
});
