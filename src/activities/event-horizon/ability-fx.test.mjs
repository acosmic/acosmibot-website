// The ability picture (ability-fx.mjs) is derived from run state alone: a pilot, a
// spectator's snapshots and the crash replay must see the same shot, shatters and shield.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRun, step, SHIPS, pilotRadius } from './sim.mjs';
import { createAbilityMemo, trackAbilities, chargeView, shotView, shotFrame, shatterAge, wardView, laneOffset, ABILITY_FX, SHOT_HALF, SHOT_LANE, SHOT_LANES, SHOT_BAND, SHOT_CHARGE } from './ability-fx.mjs';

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
  // One rock that will be in the straight shot's path when it fires, one well inside it (nearer the hole).
  s.objects.push(rock(s, pilotRadius(s) + SHOT_LANE, .9), rock(s, pilotRadius(s) - .25, .9));
  trackAbilities(m, snapshot(s), t += 1 / 60, point, 100);
  assert.equal(chargeView(snapshot(s)), null, 'nothing charging before the press');
  step(s, { dash: true, boost: s.radius < .8 });
  trackAbilities(m, snapshot(s), t += 1 / 60, point, 100);
  // The charge: its progress comes straight from the state and climbs to the shot.
  let last = chargeView(snapshot(s)).k, frames = 0;
  assert.ok(last >= 0 && last < .1, 'the charge starts empty'); assert.equal(shotView(m, t, false), null, 'no beam while it charges');
  while (s.charge > 0) {
    step(s, { boost: s.radius < .8 }); trackAbilities(m, snapshot(s), t += 1 / 60, point, 100); frames++;
    const c = chargeView(snapshot(s));
    if (c) { assert.ok(c.k > last, 'the charge only grows'); last = c.k; assert.equal(c.reach, s.rules.shot); assert.ok(Math.abs(c.radius - pilotRadius(s)) < 1e-9, 'aimed from where the pilot is'); }
  }
  assert.equal(frames, Math.round(SHOT_CHARGE * 60)); assert.ok(last > .9, 'nearly full on the last charging frame');
  const R = pilotRadius(s), v = shotView(m, t, false);
  assert.ok(v, 'beams showing'); assert.ok(Math.abs(v.radius - R) < .01, 'drawn where the pilot is (within one tick of travel)'); assert.equal(v.reach, s.rules.shot);
  assert.ok(v.width > .9 && v.alpha > .9, 'at full strength as they fire');
  const showing = m.shatters.filter(x => shatterAge(x, t) >= 0);
  assert.equal(showing.length, 1, 'one hazard shattered, the far one kept');
  assert.equal(showing[0].kind, 'rock');
  // The beams are straight: from the ship along the orbit's tangent, offset outward from the hole.
  const f = shotFrame(point, .8);
  assert.ok(Math.abs(f.x) < 1e-9 && Math.abs(f.y + 80) < 1e-9, 'starts at the ship');
  assert.ok(Math.abs(f.tx - 1) < 1e-5 && Math.abs(f.ty) < 2e-3, 'points straight ahead (the tangent), not round the orbit');
  assert.ok(Math.abs(f.nx) < 1e-9 && Math.abs(f.ny + 1) < 1e-9, 'beams are spaced along the line out from the hole');
  const mirrored = shotFrame((radius, angle) => ({ x: -Math.sin(angle) * radius * 100, y: -Math.cos(angle) * radius * 100 }), .8);
  assert.ok(mirrored.tx < -.999, 'a mirrored course fires the other way');
  // Three beams side by side, centred on the pilot, together as wide as the band that clears.
  assert.deepEqual(Array.from({ length: SHOT_LANES }, (_, i) => +laneOffset(i).toFixed(6)), [-SHOT_LANE, 0, SHOT_LANE]);
  assert.ok(Math.abs(SHOT_BAND - (SHOT_HALF * SHOT_LANES + .036)) < 1e-12); assert.equal(SHOT_LANE, SHOT_HALF * 2);
  // A pilot who dies while charging shows no charge and never a beam; a new flight (the
  // charge resets from high) is not a shot either.
  const dead = quiet(SHOT), n = createAbilityMemo(); let u = 0;
  step(dead, {}); trackAbilities(n, snapshot(dead), u += 1 / 60, point, 100);
  step(dead, { dash: true }); trackAbilities(n, snapshot(dead), u += 1 / 60, point, 100);
  dead.alive = false; assert.equal(chargeView(snapshot(dead)), null);
  trackAbilities(n, snapshot(dead), u += 1 / 60, point, 100);
  trackAbilities(n, snapshot(quiet(SHOT)), u += 1 / 60, point, 100);
  assert.equal(shotView(n, u, false), null);
  // Reduced motion: the beam is at full reach at once; it is gone after its life.
  assert.equal(shotView(m, t + .01, true).front, 1);
  assert.equal(shotView(m, t + ABILITY_FX.SHOT_LIFE + .01, false), null);
  assert.ok(SHOT_HALF > 0 && SHOT_HALF < .1);
});

test('a joined-mid-flight memo does not replay what was already spent', () => {
  const s = quiet(SHOT);
  step(s, { dash: true });
  while (s.charge > 0) step(s, {});
  const m = createAbilityMemo();
  trackAbilities(m, snapshot(s), 1, point, 100);
  step(s, {}); trackAbilities(m, snapshot(s), 1 + 1 / 60, point, 100);
  assert.equal(shotView(m, 1 + 1 / 60, false), null);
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
