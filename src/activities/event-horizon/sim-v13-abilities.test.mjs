// Ship abilities on the one ability button (sim ABILITIES): Phase Shift and Cloak (phase),
// Breaker Shot (shot) and Ice Shield (ward). Engine behaviour only; the copy is tested in
// course-copy.test.mjs and the picture in ability-fx.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from './sim.mjs';
import { SHOT_HALF } from './ability-fx.mjs';
const { createRun, step, pilotRadius, SHIPS, ABILITIES, describeCourse } = E;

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
    const want = { phase: 'dash', shot: 'shot', ward: 'ward' }[ship.ability];
    assert.ok(types(s).includes(want), `ship ${ship.id} fires ${want}`);
    for (const other of ['dash', 'shot', 'ward']) if (other !== want) assert.ok(!types(s).includes(other), `ship ${ship.id} not ${other}`);
    assert.ok(s.energy < 1, 'energy spent');
    assert.equal(s.phase > 0, ship.ability === 'phase'); assert.equal(s.ward > 0, ship.ability === 'ward');
    // Heat: vented by the press, then one tick of cooling above the heat edge (-25/s).
    assert.ok(Math.abs(s.heat - Math.max(0, Math.min(100, 60 - ship.vent) - 25 / 60)) < 1e-9, `ship ${ship.id} vent ${s.heat}`);
    // Held down, it does not fire again.
    s.energy = 100; step(s, { dash: true });
    assert.ok(!types(s).includes(want), 'a held button does not repeat');
  }
});

test('Breaker Shot shatters the debris, crystals, mines and comets in the lane ahead, and nothing else', () => {
  const s = quiet(SHOT); s.radius = .8; keep(s, .8);
  const R = pilotRadius(s), reach = s.rules.shot;
  const hit = [rock(s, 'rock', R, reach * .5), rock(s, 'plasma', R + .01, reach * .8, .046), rock(s, 'crystal', R - .01, .02)];
  // The band is SHOT_HALF plus the hazard's size either side (the renderers draw the beam
  // from the same SHOT_HALF): just inside is hit, just outside is not.
  hit.push(rock(s, 'rock', R - SHOT_HALF - .036 + .004, reach * .9));
  const behind = rock(s, 'rock', R, -.3); behind.checked = true;
  const miss = [rock(s, 'rock', R + SHOT_HALF + .036 + .004, reach * .5), rock(s, 'rock', R, reach + .05), behind, rock(s, 'shard', R, reach * .5, .02)];
  s.objects.push(...hit, ...miss);
  const m1 = mine(s, R, reach * .6), m2 = mine(s, R + .2, reach * .6), c1 = comet(s, R - .02, reach * .7), c2 = comet(s, R, reach * .7); c2.warning = .5;
  s.mines.push(m1, m2); s.comets.push(c1, c2);
  const crosser = { id: s.nextId++, type: 'crosser', x: .3, y: -R, vx: -.8, vy: 0, targetY: -R, warning: 0, age: 0, size: .04, spin: 0, shape: 0, checked: false, minDistance: 10, tideCaptured: false };
  s.crossers.push(crosser);
  const score = s.score, near = s.nearMisses;
  s.energy = 100; keep(s, .8, { dash: true });
  const shot = s.events.find(e => e.type === 'shot'), shattered = s.events.filter(e => e.type === 'shatter');
  assert.ok(shot); assert.equal(shot.hits, 6); assert.equal(shot.reach, reach); assert.ok(Math.abs(shot.radius - R) < .01);
  assert.deepEqual(shattered.map(e => e.kind).sort(), ['comet', 'crystal', 'mine', 'plasma', 'rock', 'rock']);
  assert.equal(s.shattered, 6);
  for (const o of hit) assert.ok(!s.objects.includes(o), `${o.type} gone`);
  for (const o of miss) assert.ok(s.objects.includes(o), `${o.type} at ${o.radius.toFixed(3)}/${o.angle} kept`);
  assert.deepEqual(s.mines, [m2]); assert.deepEqual(s.comets, [c2]); assert.ok(s.crossers.includes(crosser));
  // Shattered hazards pay nothing: no points beyond one tick of time score, no close call, no graze, no crystal.
  assert.equal(s.nearMisses, near); assert.equal(s.phaseThroughs, 0); assert.equal(s.crystals, 0); assert.equal(s.combo, 0);
  assert.ok(s.score - score < 2, `score +${s.score - score}`);
  assert.equal(s.phase, 0, 'no Phase Shift');
});

test('a shattered hazard never counts as a close call later, and the shot gives no protection', () => {
  // The shot band is the hull plus SHOT_HALF - HULL (.002), so it clears what would hit and
  // almost nothing that would only be skimmed. Control: a rock skimmed .015 outside the hull
  // (outside the band) is a close call on this flight and survives the shot.
  const near = gap => { const s = quiet(SHOT); s.radius = .8; keep(s, .8); const R = pilotRadius(s); s.objects.push(rock(s, 'rock', R + .036 + .028 + gap, .3)); return s; };
  const a = near(.015); a.energy = 100; keep(a, a.radius, { dash: true }); for (let i = 0; i < 90; i++) keep(a, .8);
  assert.equal(a.shattered, 0); assert.equal(a.nearMisses, 1, 'control flight makes the close call');
  // One just inside the band (.001 from the hull) is shattered, marked checked, and never pays.
  const b = near(.001); b.energy = 100; keep(b, b.radius, { dash: true });
  assert.equal(b.shattered, 1);
  for (let i = 0; i < 90; i++) keep(b, .8);
  assert.equal(b.nearMisses, 0); assert.ok(b.alive);
  // A crosser is not shattered: it still kills a Breaker Shot ship that just fired.
  const s = quiet(SHOT); s.radius = .8; keep(s, .8);
  const R = pilotRadius(s);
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
      return { tick: s.tick, score: s.score, shattered: s.shattered, ward: s.ward, phase: s.phase, events, cause: s.cause };
    };
    assert.deepEqual(fly(), fly());
  }
});
