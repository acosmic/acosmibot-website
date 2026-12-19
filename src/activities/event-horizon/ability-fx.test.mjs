// The ability picture (ability-fx.mjs) is derived from run state alone: a pilot, a
// spectator's snapshots and the crash replay must see the same shot, shatters and shield.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRun, step, SHIPS, pilotRadius } from './sim.mjs';
import { createAbilityMemo, trackAbilities, shotView, shatterAge, wardView, ABILITY_FX, SHOT_HALF } from './ability-fx.mjs';

const SHOT = SHIPS.findIndex(s => s.ability === 'shot'), WARD = SHIPS.findIndex(s => s.ability === 'ward');
const point = (radius, angle) => ({ x: Math.sin(angle) * radius * 100, y: -Math.cos(angle) * radius * 100 });
function quiet(ship) {
  const s = createRun(42, 0, { anomalies: [], ship, format: 'endless' });
  s.nextWave = s.nextCrosser = s.nextGate = s.nextPowerup = s.slotAt = s.nextBoss = 1e9;
  s.shield = 0;
  return s;
}
const rock = (s, radius, angle) => ({ id: s.nextId++, type: 'rock', radius, angle, size: .036, spin: 0, shape: 0, speed: .6, checked: false, collected: false });
// A spectator: a structured copy of each state (snapshots carry no events), drawn at 60 fps.
const snapshot = s => ({ ...structuredClone(s), events: [] });

test('the shot beam and its shatters come from state alone (spectator snapshots)', () => {
  const s = quiet(SHOT), m = createAbilityMemo();
  let t = 0;
  for (let i = 0; i < 10; i++) { step(s, { boost: s.radius < .8 }); trackAbilities(m, snapshot(s), t += 1 / 60, point, 100); }
  assert.equal(shotView(m, t, false), null);
  const R = pilotRadius(s);
  s.objects.push(rock(s, R, .2), rock(s, R + .3, .2));
  trackAbilities(m, snapshot(s), t += 1 / 60, point, 100);
  step(s, { dash: true, boost: s.radius < .8 });
  trackAbilities(m, snapshot(s), t += 1 / 60, point, 100);
  const v = shotView(m, t, false);
  assert.ok(v, 'beam showing'); assert.ok(Math.abs(v.radius - R) < .01, 'drawn where the pilot is (within one tick of travel)'); assert.equal(v.reach, s.rules.shot);
  const showing = m.shatters.filter(x => shatterAge(x, t) >= 0);
  assert.equal(showing.length, 1, 'one hazard shattered, the far one kept');
  assert.equal(showing[0].kind, 'rock');
  // Reduced motion: the beam is at full reach at once; it is gone after its life.
  assert.equal(shotView(m, t + .01, true).front, 1);
  assert.equal(shotView(m, t + ABILITY_FX.SHOT_LIFE + .01, false), null);
  assert.ok(SHOT_HALF > 0 && SHOT_HALF < .1);
});

test('a joined-mid-flight memo does not replay what was already spent', () => {
  const s = quiet(SHOT);
  step(s, { dash: true });
  const m = createAbilityMemo();
  trackAbilities(m, snapshot(s), 1, point, 100);
  assert.equal(shotView(m, 1, false), null);
  // Rocks passing behind the ship normally are never shatters.
  const t = quiet(SHOT), n = createAbilityMemo();
  t.objects.push(rock(t, .5, -2.65));
  trackAbilities(n, snapshot(t), 0, point, 100);
  for (let i = 0; i < 30; i++) { step(t, { boost: t.radius < .8 }); trackAbilities(n, snapshot(t), (i + 1) / 60, point, 100); }
  assert.equal(n.shatters.filter(x => shatterAge(x, 30 / 60) >= 0).length, 0);
});

test('the Ice Shield raises, holds with its time draining, then breaks on a hit or ends', () => {
  const s = quiet(WARD), m = createAbilityMemo();
  let t = 0;
  trackAbilities(m, snapshot(s), t, point, 100);
  step(s, { dash: true, boost: true }); trackAbilities(m, snapshot(s), t += 1 / 60, point, 100);
  let w = wardView(m, s, t);
  assert.ok(w.hold); assert.ok(w.raise >= 0 && w.raise < 1); assert.ok(w.left > .98);
  for (let i = 0; i < 60; i++) { step(s, { boost: s.radius < .8 }); trackAbilities(m, snapshot(s), t += 1 / 60, point, 100); }
  w = wardView(m, s, t);
  assert.equal(w.raise, -1); assert.ok(Math.abs(w.left - (s.rules.ward - 61 / 60) / s.rules.ward) < .01);
  s.objects.push(rock(s, pilotRadius(s), .01));
  step(s, { boost: s.radius < .8 }); trackAbilities(m, snapshot(s), t += 1 / 60, point, 100);
  w = wardView(m, s, t);
  assert.equal(w.hold, false); assert.ok(w.broke >= 0); assert.equal(w.ended, -1);
  // The break sets off the Ice burst: its reach is the engine's, and it grows at once with
  // reduced motion.
  assert.ok(w.burst >= 0 && w.burst < .1); assert.equal(w.reach, s.rules.burst);
  assert.ok(w.front < 1); assert.equal(wardView(m, s, t, true).front, 1);
  assert.equal(wardView(m, s, t + ABILITY_FX.BURST_LIFE).burst, -1);
  // Running out instead of breaking.
  const u = quiet(WARD), n = createAbilityMemo();
  let k = 0;
  trackAbilities(n, snapshot(u), k, point, 100);
  step(u, { dash: true, boost: true }); trackAbilities(n, snapshot(u), k += 1 / 60, point, 100);
  while (u.ward > 0) { step(u, { boost: u.radius < .8 }); trackAbilities(n, snapshot(u), k += 1 / 60, point, 100); }
  w = wardView(n, u, k);
  assert.ok(w.ended >= 0); assert.equal(w.broke, -1); assert.equal(w.burst, -1, 'a shield that runs out does not burst');
});

test('hazards the Ice burst shatters (around the ship, behind it too) show as ice shatters', () => {
  const s = quiet(WARD), m = createAbilityMemo();
  let t = 0;
  trackAbilities(m, snapshot(s), t, point, 100);
  step(s, { dash: true, boost: true }); trackAbilities(m, snapshot(s), t += 1 / 60, point, 100);
  const R = pilotRadius(s), reach = s.rules.burst;
  s.objects.push(rock(s, R, .01), rock(s, R + reach * .7, .03), rock(s, R - reach * .5, -.06), rock(s, R + .4, .2));
  trackAbilities(m, snapshot(s), t += 1 / 60, point, 100);
  step(s, { boost: s.radius < .8 }); trackAbilities(m, snapshot(s), t += 1 / 60, point, 100);
  const shattered = s.events.filter(e => e.type === 'shatter').length;
  assert.equal(shattered, 2);
  for (let i = 0; i < 3; i++) { step(s, { boost: s.radius < .8 }); trackAbilities(m, snapshot(s), t += 1 / 60, point, 100); }
  const shown = m.shatters.filter(x => shatterAge(x, t) >= 0);
  assert.equal(shown.length, shattered); assert.ok(shown.every(x => x.ice));
});

test('tracking allocates nothing per frame once the hazards are known', () => {
  const s = quiet(SHOT), m = createAbilityMemo();
  for (let i = 0; i < 5; i++) s.objects.push(rock(s, .6 + i * .05, 1 + i * .1));
  trackAbilities(m, s, 0, point, 100);
  const records = [...m.debris.values()], shatters = m.shatters.slice();
  for (let i = 1; i < 30; i++) { step(s, { boost: s.radius < .8 }); trackAbilities(m, s, i / 60, point, 100); }
  assert.deepEqual([...m.debris.values()].map(r => records.includes(r)), records.map(() => true), 'records reused, not rebuilt');
  assert.ok(m.shatters.every((x, i) => x === shatters[i]), 'the shatter pool is fixed');
});
