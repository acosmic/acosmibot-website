import test from 'node:test';
import assert from 'node:assert/strict';
import { createInterpolator, blendField, angleDelta, tickAlpha, ANGLE, SIM_FIELDS } from './interp.mjs';
import { createRun, step, DT } from './sim.mjs';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);
const TABLE = {
  root: [{ name: 'radius', snap: .5 }],
  lists: { things: { key: 'id', fields: [{ name: 'x', snap: 5 }, { name: 'angle', kind: ANGLE }] } },
};

test('root fields blend between the previous and the current tick', () => {
  const interp = createInterpolator(TABLE), state = { radius: .5, things: [] };
  interp.capture(state); state.radius = .6;
  near(interp.view(state, 0).radius, .5);
  near(interp.view(state, .25).radius, .525);
  near(interp.view(state, .5).radius, .55);
  assert.equal(interp.view(state, 1), state);
});

test('views never write the simulation state and read unlisted fields live', () => {
  const interp = createInterpolator(TABLE), entity = { id: 1, x: 0, angle: 0, type: 'rock' };
  const state = { radius: .5, alive: true, things: [entity] };
  interp.capture(state); state.radius = .7; entity.x = 2;
  const before = JSON.stringify(state);
  const view = interp.view(state, .5);
  near(view.radius, .6); near(view.things[0].x, 1);
  assert.equal(view.things[0].type, 'rock');
  assert.equal(view.alive, true);
  state.alive = false; // later writes are visible through the view's prototype
  assert.equal(view.alive, false);
  state.alive = true;
  assert.equal(JSON.stringify(state), before);
  assert.notEqual(view.things, state.things);
});

test('a spawned entity is drawn where it is, never blended from stale data', () => {
  const interp = createInterpolator(TABLE), state = { radius: 0, things: [{ id: 1, x: 0, angle: 0 }] };
  interp.capture(state);
  state.things[0].x = 1;
  state.things.push({ id: 2, x: 4, angle: 0 });
  const view = interp.view(state, 0);
  near(view.things[0].x, 0);
  assert.equal(view.things[1], state.things[1]);
});

test('a despawned id is forgotten, so a later entity with that id does not slide in', () => {
  const interp = createInterpolator(TABLE), state = { radius: 0, things: [{ id: 7, x: 0, angle: 0 }] };
  interp.capture(state);
  state.things = [];
  interp.capture(state); // the tick where it disappeared
  state.things = [{ id: 7, x: 3, angle: 0 }];
  assert.equal(interp.view(state, 0).things[0], state.things[0]);
});

test('entities without ids are matched by identity', () => {
  const interp = createInterpolator(TABLE), rock = { x: 0, angle: 0 }, shard = { x: 10, angle: 0 };
  const state = { radius: 0, things: [rock, shard] };
  interp.capture(state); rock.x = 1; shard.x = 12;
  state.things = [shard, rock]; // order changes do not matter
  const view = interp.view(state, .5);
  near(view.things[0].x, 11); near(view.things[1].x, .5);
});

test('duplicate ids are drawn unblended', () => {
  const interp = createInterpolator(TABLE), state = { radius: 0, things: [{ id: 3, x: 0, angle: 0 }, { id: 3, x: 1, angle: 0 }] };
  interp.capture(state); state.things[0].x = 2;
  const view = interp.view(state, .5);
  assert.equal(view.things[0], state.things[0]);
});

test('jumps larger than the snap threshold are not smeared across the screen', () => {
  near(blendField({ snap: 1 }, 0, 5, .5), 5);
  near(blendField({ snap: 1 }, 0, .5, .5), .25);
  near(blendField({}, NaN, 2, .5), 2);
});

test('angles blend along the shortest arc', () => {
  near(angleDelta(3, -3), 2 * Math.PI - 6);
  const value = blendField({ kind: ANGLE }, Math.PI - .1, -Math.PI + .1, .5);
  near(Math.cos(value), -1, 1e-12);
});

test('another state object is never blended against captured values', () => {
  const interp = createInterpolator(TABLE), a = { radius: 0, things: [] }, b = { radius: 1, things: [] };
  interp.capture(a);
  assert.equal(interp.view(b, .5), b);
  interp.reset();
  assert.equal(interp.view(a, .5), a);
});

test('alpha follows the accumulator and is clamped', () => {
  near(tickAlpha(DT / 2, DT), .5);
  assert.equal(tickAlpha(-1, DT), 0);
  assert.equal(tickAlpha(DT * 3, DT), 1);
  assert.equal(tickAlpha(NaN, DT), 1);
});

// The frame loop with a hitstop or pause simply stops adding time: the
// accumulator, and so the drawn image, holds still and resumes seamlessly.
function frameLoop(interp, state, frames, frameDt, hold = () => false) {
  let accumulator = 0;
  const radii = [];
  for (let f = 0; f < frames; f++) {
    if (!hold(f)) accumulator += frameDt;
    while (accumulator >= DT) { interp.capture(state); step(state, { boost: f % 40 < 20, dash: false }); accumulator -= DT; }
    radii.push(interp.view(state, tickAlpha(accumulator, DT)).radius);
  }
  return radii;
}

test('at 120 Hz every frame shows new motion (no doubled 60 Hz frames)', () => {
  const state = createRun(5), interp = createInterpolator();
  const radii = frameLoop(interp, state, 240, DT / 2);
  let repeats = 0;
  // Frame 0 precedes the first tick; from then on no frame repeats the last one.
  for (let i = 2; i < radii.length; i++) if (radii[i] === radii[i - 1]) repeats++;
  assert.equal(repeats, 0);
  // and the drawn path stays within one tick of the simulation
  assert.ok(Math.abs(radii.at(-1) - state.radius) < .02);
});

test('at 144 Hz the drawn motion has no tick-sized steps', () => {
  const state = createRun(9), interp = createInterpolator();
  const radii = frameLoop(interp, state, 288, 1 / 144);
  const steps = radii.slice(1).map((r, i) => Math.abs(r - radii[i])).slice(10);
  const max = Math.max(...steps), mean = steps.reduce((s, v) => s + v, 0) / steps.length;
  assert.ok(max < mean * 3, `uneven motion: max ${max} mean ${mean}`);
});

test('a hitstop freezes the picture and then continues without a jump', () => {
  const state = createRun(3), interp = createInterpolator();
  const radii = frameLoop(interp, state, 120, DT / 2, f => f >= 50 && f < 56);
  for (let f = 51; f < 56; f++) assert.equal(radii[f], radii[50]);
  assert.ok(Math.abs(radii[56] - radii[55]) < .01);
});

test('the default table covers every moving list of the current engine', () => {
  const state = createRun(11), interp = createInterpolator();
  for (let i = 0; i < 1200 && state.alive; i++) { interp.capture(state); step(state, { boost: i % 50 < 26, dash: false }); }
  for (const name of Object.keys(SIM_FIELDS.lists)) assert.ok(Array.isArray(state[name]), name);
  const before = JSON.stringify(state);
  interp.view(state, .3);
  assert.equal(JSON.stringify(state), before);
});

test('v13 lists and single entities are interpolated; a portal jump snaps', () => {
  const close = (a, b) => Math.abs(a - b) < 1e-9;
  for (const name of ['gates', 'powerups', 'mines', 'wells', 'portals', 'comets']) assert.ok(SIM_FIELDS.lists[name], `missing ${name}`);
  const interp = createInterpolator();
  const s = { tick: 0, time: 0, radius: .6, velocity: 0, clock: 0, flare: { id: 1, angle: 1 }, jets: { id: 2, eta: 1 },
    gates: [], powerups: [], mines: [], wells: [], portals: [{ id: 5, radius: .7, angle: .5 }], comets: [], objects: [], crossers: [], attacks: [] };
  interp.capture(s);
  s.tick = 1; s.flare.angle = .9; s.portals[0].angle = .48; s.radius = .6 + .24; // a portal teleport
  const view = interp.view(s, .5);
  assert.ok(close(view.flare.angle, .95));
  assert.ok(close(view.portals[0].angle, .49));
  assert.equal(view.radius, .84, 'the pilot snaps through a portal');
  assert.equal(s.flare.angle, .9, 'the view never writes the sim state');
  s.flare = { id: 9, angle: 3 }; // a new flare (new id) is drawn where it is
  interp.capture(s); s.flare.angle = 2.9;
  assert.ok(close(interp.view(s, .5).flare.angle, 2.95));
});
