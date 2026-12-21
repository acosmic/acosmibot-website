// Ship abilities on the one ability button (sim ABILITIES): Phase Shift and Cloak (phase),
// Breaker Shot (shot) and Ice Shield (ward). Engine behaviour only; the copy is tested in
// course-copy.test.mjs and the picture in ability-fx.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from './sim.mjs';
import { SHOT_HALF } from './ability-fx.mjs';
const { createRun, step, pilotRadius, SHIPS, ABILITIES, describeCourse, SHOT_LANES, SHOT_CHARGE } = E;
const BAND = SHOT_HALF * SHOT_LANES, CHARGE_TICKS = Math.round(SHOT_CHARGE * 60);

const SHOT = SHIPS.findIndex(s => s.ability === 'shot'), WARD = SHIPS.findIndex(s => s.ability === 'ward');
// A quiet scene: nothing spawns unless a test places it.
function quiet(ship, seed = 42) {
  const s = createRun(seed, 0, { anomalies: [], ship, format: 'endless' });
  s.nextWave = s.nextCrosser = s.nextGate = s.nextPowerup = s.slotAt = s.nextBoss = 1e9;
  return s;
}
// Hold a lane (the same controller as the test pilots).
const keep = (s, lane, extra = {}) => step(s, { boost: lane - s.radius - s.velocity * .45 > 0, ...extra });
const rock = (s, type, radius, angle, size = .036) => ({ id: s.nextId++, type, radius, angle, size, spin: 0, shape: 0, speed: .6, checked: false, collected: false });
const mine = (s, radius, angle) => ({ id: s.nextId++, radius, angle, speed: .6, size: .035, commit: .6, checked: false, near: false });
const comet = (s, radius, angle) => ({ id: s.nextId++, radius, angle, size: .04, warning: 0, hot: 0, checked: false });
const types = s => s.events.map(e => e.type);
// Press the Breaker Shot and hold the lane through its charge; returns the tick's state
// in which it fired (s.events holds the shot and its shatters).
function fire(s, lane = s.radius, place = null) {
  s.energy = 100; keep(s, lane, { dash: true });
  for (let i = 0; i < CHARGE_TICKS - 1; i++) keep(s, lane);
  // The shot fires at the start of the next tick, before anything moves: hazards placed
  // now are measured exactly where they are put.
  if (place) place(pilotRadius(s));
  keep(s, lane);
  return s;
}
// Polar place of a point `along` the straight shot and `side` off its centre line (outward
// positive), for a pilot at radius R: [radius, angle].
const straight = (R, along, side = 0) => [Math.hypot(along, R + side), Math.atan2(along, R + side)];

test('every ship has one ability from ABILITIES; only phase ships have a Phase Shift', () => {
  assert.deepEqual(ABILITIES, ['phase', 'shot', 'ward']);
  assert.deepEqual(SHIPS.map(s => s.ability), ['phase', 'shot', 'ward', 'phase']);
  for (const ship of SHIPS) {
    const r = createRun(1, 0, { anomalies: [], ship: ship.id }).rules;
    assert.equal(r.ability, ship.ability);
    assert.equal(r.dash > 0, ship.ability === 'phase', `ship ${ship.id} dash`);
    assert.equal(r.shot > 0, ship.ability === 'shot', `ship ${ship.id} shot`);
    assert.equal(r.ward > 0, ship.ability === 'ward', `ship ${ship.id} ward`);
  }
  // Phase Shift base 1.25 s; the Wraith's Cloak lasts 3 s (the owner's call).
  assert.equal(SHIPS[0].dash, 1.25); assert.equal(SHIPS[3].dash, 3);
  // Only the Ice Shield bursts.
  for (const ship of SHIPS) assert.equal(ship.burst > 0, ship.ability === 'ward', `ship ${ship.id} burst`);
});

test('each press fires the ship\'s own ability at full energy only, and vents its heat', () => {
  for (const ship of SHIPS) {
    const low = quiet(ship.id); low.energy = 99.99; step(low, { dash: true, boost: true });
    assert.ok(!types(low).some(t => ['dash', 'shot', 'ward'].includes(t)), `ship ${ship.id} below full`);
    const s = quiet(ship.id); s.heat = 60; s.radius = .9;
    step(s, { dash: true, boost: true });
    const want = { phase: 'dash', shot: 'shot-charge', ward: 'ward' }[ship.ability];
    assert.ok(types(s).includes(want), `ship ${ship.id} fires ${want}`);
    for (const other of ['dash', 'shot-charge', 'shot', 'ward']) if (other !== want) assert.ok(!types(s).includes(other), `ship ${ship.id} not ${other}`);
    assert.equal(s.charge > 0, ship.ability === 'shot', `ship ${ship.id} charge`);
    assert.ok(s.energy < 1, 'energy spent');
    assert.equal(s.phase > 0, ship.ability === 'phase'); assert.equal(s.ward > 0, ship.ability === 'ward');
    // Heat: vented by the press, then one tick of cooling above the heat edge (-25/s).
    assert.ok(Math.abs(s.heat - Math.max(0, Math.min(100, 60 - ship.vent) - 25 / 60)) < 1e-9, `ship ${ship.id} vent ${s.heat}`);
    // Held down, it does not fire again.
    s.energy = 100; step(s, { dash: true });
    assert.ok(!types(s).includes(want), 'a held button does not repeat');
  }
});

test('the press charges for half a second, then the shot fires from where the pilot is by then', () => {
  assert.equal(SHOT_CHARGE, .5); assert.equal(SHOT_LANES, 3); assert.equal(SHIPS[SHOT].shot, 1.2);
  const s = quiet(SHOT); s.radius = .8; keep(s, .8);
  s.energy = 100; keep(s, .8, { dash: true });
  assert.deepEqual(s.events.filter(e => e.type === 'shot-charge'), [{ type: 'shot-charge', seconds: SHOT_CHARGE }]);
  assert.equal(s.charge, SHOT_CHARGE); assert.ok(s.energy < 1, 'the energy is spent by the press');
  // A rock beside the pilot's line at the press, on it once the pilot has climbed to aim.
  const target = rock(s, 'rock', .96, .5); s.objects.push(target);
  let fired = -1;
  for (let i = 1; i <= CHARGE_TICKS + 2 && fired < 0; i++) {
    keep(s, .93);
    if (types(s).includes('shot')) fired = i; else assert.ok(s.charge > 0 && s.charge < SHOT_CHARGE, `still charging at tick ${i}`);
  }
  assert.equal(fired, CHARGE_TICKS, 'exactly half a second after the press');
  assert.equal(s.charge, 0);
  const shot = s.events.find(e => e.type === 'shot');
  assert.ok(shot.radius > .84 && shot.radius < .93, `fires from where the pilot climbed to, not from the press at .8 (${shot.radius})`); assert.equal(shot.hits, 1);
  assert.ok(!s.objects.includes(target));
  // The same rock is out of a shot fired from .8, where the press was.
  const low = quiet(SHOT); low.radius = .8; keep(low, .8); const kept = rock(low, 'rock', .96, .5); low.objects.push(kept);
  fire(low, .8); assert.equal(low.shattered, 0); assert.ok(low.objects.includes(kept));
  // A second press while charging neither restarts the charge nor fires twice.
  const again = quiet(SHOT); again.radius = .8; keep(again, .8); again.energy = 100; keep(again, .8, { dash: true });
  for (let i = 0; i < 10; i++) keep(again, .8);
  const left = again.charge; again.energy = 100; keep(again, .8, { dash: true });
  assert.ok(!types(again).includes('shot-charge')); assert.ok(Math.abs(again.charge - (left - 1 / 60)) < 1e-9); assert.equal(again.energy, 100, 'the press is not spent');
  // A pilot who dies while charging never fires.
  const dead = quiet(SHOT); dead.radius = .8; keep(dead, .8); const R = pilotRadius(dead);
  dead.objects.push(rock(dead, 'rock', R, .08), rock(dead, 'rock', R, .9));
  dead.energy = 100; keep(dead, .8, { dash: true });
  let shots = 0; for (let i = 0; i < 60; i++) { keep(dead, .8); if (types(dead).includes('shot')) shots++; }
  assert.equal(dead.alive, false); assert.equal(shots, 0); assert.equal(dead.shattered, 0);
});

test('Breaker Shot fires straight ahead: three beams wide, across the lanes outside the pilot, and nothing else', () => {
  const s = quiet(SHOT); s.radius = .8; keep(s, .8);
  const reach = s.rules.shot, hit = [], miss = [];
  let m1, m2, c1, c2, crosser, R;
  fire(s, .8, at => {
    R = at;
    const put = (list, type, along, side, size) => { const o = rock(s, type, ...straight(R, along, side), size); list.push(o); s.objects.push(o); return o; };
    // One hazard on each beam (centre, inner, outer), near and far.
    put(hit, 'rock', .3, 0); put(hit, 'plasma', .5, 2 * SHOT_HALF, .046); put(hit, 'crystal', .05, -2 * SHOT_HALF); put(hit, 'rock', .7, .01);
    // The band is SHOT_HALF * SHOT_LANES plus the hazard's size either side of the centre
    // line (the renderers draw the beams from the same numbers): just inside is hit, just
    // outside is not; so is the far end of its length.
    put(hit, 'rock', .45, -BAND - .036 + .004); put(hit, 'rock', reach - .01, 0, .018);
    put(miss, 'rock', .45, BAND + .036 + .004); put(miss, 'rock', .45, -BAND - .036 - .004); put(miss, 'rock', reach + .05, 0, .018);
    put(miss, 'shard', .3, 0, .02);
    // The shot is straight and the orbit is not: a rock in the pilot's own lane a quarter
    // of the way round has curved out of its path, and one straight ahead is two lanes out.
    const round = rock(s, 'rock', R, .9); miss.push(round); s.objects.push(round);
    assert.ok(Math.hypot(.6, R) - R > .15, 'the shot crosses into the outer lanes');
    const behind = rock(s, 'rock', R, -.3); behind.checked = true; miss.push(behind); s.objects.push(behind);
    m1 = mine(s, ...straight(R, .4, .05)); m2 = mine(s, ...straight(R, .4, .2)); m1.commit = m2.commit = 9;
    c1 = comet(s, ...straight(R, .55, -.07)); c2 = comet(s, ...straight(R, .55, 0)); c2.warning = 5;
    s.mines.push(m1, m2); s.comets.push(c1, c2);
    crosser = { id: s.nextId++, type: 'crosser', x: .6, y: -R - .2, vx: 0, vy: 0, targetY: -R - .2, warning: 9, age: 0, size: .04, spin: 0, shape: 0, checked: false, minDistance: 10, tideCaptured: false };
    s.crossers.push(crosser);
  });
  const shot = s.events.find(e => e.type === 'shot'), shattered = s.events.filter(e => e.type === 'shatter');
  assert.ok(shot, 'fired'); assert.equal(shot.reach, reach); assert.ok(Math.abs(shot.radius - R) < 1e-9);
  assert.deepEqual(shattered.map(e => e.kind).sort(), ['comet', 'crystal', 'mine', 'plasma', 'rock', 'rock', 'rock', 'rock']);
  assert.equal(shot.hits, 8); assert.equal(s.shattered, 8);
  for (const o of hit) assert.ok(o.collected, `${o.type} at ${o.radius.toFixed(3)}/${o.angle.toFixed(2)} gone`);
  for (const o of miss) assert.ok(s.objects.includes(o) && !o.collected, `${o.type} at ${o.radius.toFixed(3)}/${o.angle.toFixed(2)} kept`);
  assert.ok(!s.mines.includes(m1) && s.mines.includes(m2)); assert.ok(!s.comets.includes(c1) && s.comets.includes(c2)); assert.ok(s.crossers.includes(crosser));
  // Shattered hazards pay nothing: no close call, no graze, no crystal.
  assert.equal(s.nearMisses, 0); assert.equal(s.phaseThroughs, 0); assert.equal(s.crystals, 0); assert.equal(s.combo, 0);
  assert.equal(s.phase, 0, 'no Phase Shift');
  // Things on the far side of the hole are never measured, whatever their angle says.
  const far = quiet(SHOT); far.radius = .8; keep(far, .8);
  fire(far, .8, at => { far.objects.push(rock(far, 'rock', at, 2 * Math.PI + .3), rock(far, 'rock', at, Math.PI - .2)); far.comets.push(comet(far, at, -2 * Math.PI + .3)); });
  assert.equal(far.shattered, 0);
});

test('a shattered hazard never counts as a close call later, and the shot gives no protection', () => {
  // Control: a rock skimmed just outside the hull is a close call on a flight that never fires.
  const near = () => { const s = quiet(SHOT); s.radius = .8; keep(s, .8); const R = pilotRadius(s); s.objects.push(rock(s, 'rock', R + .036 + .028 + .015, .45)); return s; };
  const a = near(); for (let i = 0; i < 150; i++) keep(a, .8);
  assert.equal(a.shattered, 0); assert.equal(a.nearMisses, 1, 'control flight makes the close call');
  // The same rock is inside the three lanes: shattered, marked checked, and never pays.
  const b = near(); fire(b, .8);
  assert.equal(b.shattered, 1);
  for (let i = 0; i < 150; i++) keep(b, .8);
  assert.equal(b.nearMisses, 0); assert.ok(b.alive);
  // A crosser is not shattered: it still kills a Breaker Shot ship that just fired.
  const s = quiet(SHOT); s.radius = .8; keep(s, .8);
  const R = pilotRadius(s);
  fire(s, .8);
  s.crossers.push({ id: s.nextId++, type: 'crosser', x: .05, y: -R, vx: -.8, vy: 0, targetY: -R, warning: 0, age: 0, size: .04, spin: 0, shape: 0, checked: false, minDistance: 10, tideCaptured: false });
  s.energy = 100; keep(s, .8, { dash: true });
  for (let i = 0; i < 20 && s.alive; i++) keep(s, .8);
  assert.equal(s.alive, false); assert.match(s.cause, /asteroid/);
});

test('Ice Shield absorbs exactly one hit within its time, then guard; it pays nothing', () => {
  const s = quiet(WARD); s.radius = .8; keep(s, .8); s.shield = 0; s.shieldClock = 0;
  s.energy = 100; keep(s, .8, { dash: true });
  assert.deepEqual(s.events.find(e => e.type === 'ward'), { type: 'ward', seconds: s.rules.ward });
  assert.ok(Math.abs(s.ward - s.rules.ward) < 1e-9);
  const R = pilotRadius(s), score = s.score;
  s.objects.push(rock(s, 'rock', R, .01));
  keep(s, .8);
  assert.ok(s.alive); assert.ok(types(s).includes('ward-break')); assert.equal(s.ward, 0); assert.ok(Math.abs(s.guard - .6) < 1e-9);
  assert.equal(s.phaseThroughs, 0); assert.equal(s.nearMisses, 0); assert.ok(s.score - score < 2);
  // During guard a second hit is harmless; after it, a hit kills (no armour, no shield).
  s.objects.push(rock(s, 'rock', pilotRadius(s), .01)); keep(s, .8); assert.ok(s.alive);
  for (let i = 0; i < 40; i++) keep(s, .8);
  s.objects.push(rock(s, 'plasma', pilotRadius(s), .01, .046)); keep(s, .8);
  assert.equal(s.alive, false);
});

test('the hit that breaks the Ice Shield sets off an Ice burst: it shatters hazards close by, pays nothing', () => {
  const s = quiet(WARD); s.radius = .8; keep(s, .8); s.shield = 0; s.shieldClock = 0;
  s.energy = 100; keep(s, .8, { dash: true });
  const R = pilotRadius(s), reach = s.rules.burst, score = s.score, combo = s.combo;
  assert.ok(reach > .05 && reach <= .2);
  // The rock that breaks the shield, hazards within reach (a lane out, ahead and just
  // behind), and hazards beyond it, a comet still in its warning and a crosser.
  const hit = rock(s, 'rock', R, .01), near = rock(s, 'plasma', R + reach * .8, .03), behind = rock(s, 'rock', R - reach * .5, -.05);
  const far = rock(s, 'rock', R + reach + .08, 0), ahead = rock(s, 'rock', R, .5);
  const m = mine(s, R + reach * .5, .04), c = comet(s, R - reach * .6, .02), warned = comet(s, R, .06); warned.warning = 1;
  s.objects.push(hit, near, behind, far, ahead); s.mines.push(m); s.comets.push(c, warned);
  s.crossers.push({ id: s.nextId++, type: 'crosser', x: 1.2, y: -R, vx: -.1, vy: 0, targetY: -R, warning: 0, age: 0, size: .04, spin: 0, shape: 0, checked: false, minDistance: 10, tideCaptured: false });
  keep(s, .8);
  assert.ok(s.alive); assert.equal(s.ward, 0);
  const ev = s.events, burst = ev.find(e => e.type === 'burst'), broke = ev.findIndex(e => e.type === 'ward-break');
  assert.ok(broke >= 0 && ev.indexOf(burst) > broke, 'the burst follows the break in the same tick');
  assert.ok(Math.abs(burst.reach - reach) < 1e-12); assert.ok(Math.abs(burst.radius - pilotRadius(s)) < 1e-12);
  const shattered = ev.filter(e => e.type === 'shatter').map(e => e.id).sort((a, b) => a - b);
  assert.deepEqual(shattered, [near.id, behind.id, m.id, c.id].sort((a, b) => a - b));
  assert.equal(burst.hits, 4); assert.equal(s.shattered, 4);
  assert.equal(near.collected && behind.collected, true); assert.equal(far.checked || ahead.checked, false);
  assert.ok(!s.mines.includes(m)); assert.ok(s.comets.includes(warned) && !s.comets.includes(c)); assert.equal(s.crossers.length, 1);
  assert.equal(s.nearMisses, 0); assert.equal(s.combo, combo); assert.ok(s.score - score < 2, 'a burst pays nothing');
});

test('an Ice Shield that runs out unhit does not burst; other ships never burst', () => {
  const s = quiet(WARD); s.radius = .8; keep(s, .8);
  s.energy = 100; keep(s, .8, { dash: true });
  const R = pilotRadius(s); s.objects.push(rock(s, 'rock', R + .1, .02)); // passes within reach, never touches
  let bursts = 0;
  while (s.ward > 0) { keep(s, .8); bursts += types(s).filter(t => t === 'burst').length; }
  for (let i = 0; i < 5; i++) { keep(s, .8); bursts += types(s).filter(t => t === 'burst').length; }
  assert.equal(bursts, 0); assert.equal(s.shattered, 0);
  for (const ship of SHIPS.filter(x => x.ability !== 'ward')) {
    const t = quiet(ship.id); t.radius = .8; keep(t, .8); t.shield = 1;
    t.objects.push(rock(t, 'rock', pilotRadius(t), .01), rock(t, 'rock', pilotRadius(t) + .1, .02)); keep(t, .8);
    assert.ok(types(t).includes('shield-break')); assert.ok(!types(t).includes('burst')); assert.equal(t.shattered, 0);
  }
});

test('Ice Shield runs out after its seconds with ward-end, and is used before a gate or power-up shield', () => {
  const s = quiet(WARD); s.radius = .8; keep(s, .8);
  s.energy = 100; keep(s, .8, { dash: true });
  let ticks = 1, ended = 0;
  while (s.ward > 0 && ticks < 1000) { keep(s, .8); ticks++; if (types(s).includes('ward-end')) ended++; }
  assert.equal(ended, 1); assert.ok(Math.abs(ticks / 60 - s.rules.ward) <= 2 / 60, `${ticks / 60} s`);
  const t = quiet(WARD); t.radius = .8; keep(t, .8); t.shield = 1;
  t.energy = 100; keep(t, .8, { dash: true });
  t.objects.push(rock(t, 'rock', pilotRadius(t), .01)); keep(t, .8);
  assert.ok(types(t).includes('ward-break')); assert.ok(!types(t).includes('shield-break')); assert.equal(t.shield, 1);
});

test('the Resonance Pulse takes the button over on every ship', () => {
  for (const ship of SHIPS) {
    const s = quiet(ship.id); s.radius = .85;
    s.darkStage = 2; s.resonance = 10; s.energy = 0;
    keep(s, .85, { dash: true });
    assert.ok(types(s).includes('resonance-pulse') && types(s).includes('boss-defeated'), `ship ${ship.id}`);
    assert.ok(types(s).includes('dash')); assert.ok(!types(s).includes('shot') && !types(s).includes('ward'));
    assert.ok(Math.abs(s.phase - (2.5 - 0)) < .02); assert.equal(s.darkStage, 3);
  }
});

test('only phase ships are offered the "phase through" bounty; the rest of the course is the same for every ship', () => {
  const offered = [0, 0, 0, 0];
  for (let i = 1; i <= 3000; i++) {
    const seed = (i << 2) >>> 0, flags = i % 3 ? 0 : 1 | ((i % 7) << 1);
    const per = SHIPS.map(ship => createRun(seed, flags, { ship: ship.id }).course);
    for (const ship of SHIPS) if (per[ship.id].bounties.some(b => b.id === 'phase')) offered[ship.id]++;
    for (const c of per) {
      const { bounties, ship, ...rest } = c, { bounties: b0, ship: s0, ...base } = per[0];
      assert.deepEqual(rest, base);
    }
  }
  assert.ok(offered[0] > 300 && offered[3] > 300, String(offered));
  assert.equal(offered[1], 0); assert.equal(offered[2], 0);
  assert.equal(describeCourse(4 | 1).ship, 1);
});

test('ability flights are deterministic and replay exactly', () => {
  for (const ship of SHIPS) {
    const fly = () => {
      const s = createRun(777 + ship.id, 0, { ship: ship.id });
      let x = 9 + ship.id, hold = false, events = 0;
      for (let t = 0; t < 6000 && s.alive; t++) {
        x = (Math.imul(x, 1103515245) + 12345) >>> 0;
        if (x % 17 === 0) hold = !hold;
        step(s, { boost: hold || s.radius < .62, dash: (x >>> 10) % 41 === 0 });
        events += s.events.length;
      }
      return { tick: s.tick, score: s.score, shattered: s.shattered, ward: s.ward, charge: s.charge, phase: s.phase, events, cause: s.cause };
    };
    assert.deepEqual(fly(), fly());
  }
});
