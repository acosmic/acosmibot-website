// Player-facing copy for every engine id lives in course-copy.mjs. These tests fail
// when the engine adds an id without copy, or when copy and engine drift apart.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ANOMALIES, BOUNTIES, FORMATIONS, FORMATS, GATE_BOONS, GATE_CURSES, PHASE_KINDS, POWERUPS, SHIPS, createRun, step } from './sim.mjs';
import { ANOMALY_COPY, BOUNTY_COPY, FORMATION_COPY, FORMAT_COPY, GATE_COPY, PHASE_COPY, POWERUP_COPY, SECTOR_NAMES, SHIP_COPY, STAGE_COPY,
  anomalyBonus, bountyGoal, bountyProgress, controlCopy, curseBonus, gateKind, phaseCueLine, phaseName, shipBars } from './course-copy.mjs';
import { ICONS, hasIcon } from './course-icons.mjs';
import { phaseNames } from './phases-fx.mjs';
import { sectorTheme } from './sectors.mjs';
import { SPRINT_SECONDS, DEPTH_MULTIPLIER } from './course-hud.mjs';

const nonEmpty = value => typeof value === 'string' && value.trim().length > 0;

test('every engine-exported id has player-facing copy and an icon', () => {
  for (const id of FORMATS) { assert.ok(nonEmpty(FORMAT_COPY[id]?.name), id); assert.ok(nonEmpty(FORMAT_COPY[id]?.rule), id); assert.ok(hasIcon('format', id), id); }
  for (const id of ANOMALIES) { assert.ok(nonEmpty(ANOMALY_COPY[id]?.name), id); assert.ok(nonEmpty(ANOMALY_COPY[id]?.rule), id); assert.ok(hasIcon('anomaly', id), id); }
  for (const id of PHASE_KINDS) { assert.ok(nonEmpty(PHASE_COPY[id]?.name), id); assert.ok(nonEmpty(PHASE_COPY[id]?.cue), id); assert.ok(hasIcon('phase', id), id); assert.ok(nonEmpty(phaseNames[id]), id); }
  for (const id of FORMATIONS) assert.ok(nonEmpty(FORMATION_COPY[id]?.name), id);
  for (const id of [...GATE_BOONS, ...GATE_CURSES]) { assert.ok(nonEmpty(GATE_COPY[id]?.name), id); assert.ok(hasIcon('gate', id), id); }
  for (const id of POWERUPS) { assert.ok(nonEmpty(POWERUP_COPY[id]?.name), id); assert.ok(nonEmpty(POWERUP_COPY[id]?.rule), id); assert.ok(hasIcon('powerup', id), id); }
  for (const id of BOUNTIES) { assert.ok(nonEmpty(BOUNTY_COPY[id]?.name), id); assert.ok(nonEmpty(bountyGoal({ id, target: 7 })), id); assert.ok(hasIcon('bounty', id), id); }
  for (const id of SHIPS.keys()) { assert.ok(nonEmpty(SHIP_COPY[id]?.name), id); assert.ok(nonEmpty(SHIP_COPY[id]?.personality), id); }
  for (const id of ['orbit', 'asteroids', 'inversion', 'breachstorm']) assert.ok(nonEmpty(STAGE_COPY[id]?.name), id);
  // No copy for ids the engine does not have (stale copy hides renames).
  assert.deepEqual(Object.keys(FORMAT_COPY).sort(), [...FORMATS].sort());
  assert.deepEqual(Object.keys(ANOMALY_COPY).sort(), [...ANOMALIES].sort());
  assert.deepEqual(Object.keys(GATE_COPY).sort(), [...GATE_BOONS, ...GATE_CURSES].sort());
  assert.deepEqual(Object.keys(POWERUP_COPY).sort(), [...POWERUPS].sort());
  assert.deepEqual(Object.keys(BOUNTY_COPY).sort(), [...BOUNTIES].sort());
  assert.equal(SHIP_COPY.length, SHIPS.length);
  assert.ok(Object.keys(ICONS).length >= 6);
});

test('gate descriptions are exactly five words; boons and curses differ in words, not only colour', () => {
  for (const [id, copy] of Object.entries(GATE_COPY)) assert.equal(copy.blurb.trim().split(/\s+/).length, 5, `${id}: ${copy.blurb}`);
  for (const id of GATE_BOONS) assert.equal(gateKind(id), 'boon');
  for (const id of GATE_CURSES) { assert.equal(gateKind(id), 'curse'); assert.ok(curseBonus(id) > 0, id); }
});

test('sector names match the sector looks, ship names are unique', () => {
  SECTOR_NAMES.forEach((name, i) => assert.equal(name, sectorTheme(i, 'classic').name));
  assert.equal(new Set(SHIP_COPY.map(s => s.name)).size, SHIP_COPY.length);
  assert.equal(phaseName('nonsense'), 'NEW PHASE');
});

test('anomaly and curse bonuses are measured from the engine, not copied', () => {
  for (const id of ANOMALIES) {
    const bonus = anomalyBonus(id);
    assert.ok(bonus >= 0 && bonus < .5, id);
    assert.equal(bonus, createRun(1, 0, { anomalies: [id] }).course.scoreBonus, id);
  }
  // Course bonus with two anomalies is the sum (what the card and results show).
  const pair = createRun(1, 0, { anomalies: ['heavy', 'whitehole'] }).course.scoreBonus;
  assert.ok(Math.abs(pair - anomalyBonus('heavy') - anomalyBonus('whitehole')) < 1e-9);
});

test('ship bars come from the SHIPS table and stay in 0.3..1', () => {
  for (const id of SHIPS.keys()) for (const bar of shipBars(id)) assert.ok(bar.fraction >= .3 && bar.fraction <= 1, `${id} ${bar.key}`);
  // Each stat has a best ship (bar at 1) unless all ships are equal.
  for (const key of ['thrust', 'speed', 'cooling', 'shift']) assert.ok(SHIPS.some((_, id) => shipBars(id).find(b => b.key === key).fraction === 1), key);
});

test('control copy follows the white hole and inversion', () => {
  const plain = controlCopy(createRun(1, 0, { anomalies: [] }));
  assert.equal(plain.holdTitle, 'HOLD TO BOOST'); assert.equal(plain.safe, 'outward'); assert.match(plain.critical, /BOOST OUT/);
  const white = controlCopy(createRun(1, 0, { anomalies: ['whitehole'] }));
  assert.equal(white.safe, 'inward'); assert.match(white.critical, /BOOST IN/); assert.equal(white.zone, 'Outer edge scores');
  const inverted = controlCopy(createRun(1, 0, { anomalies: ['inverted'] }));
  assert.equal(inverted.holdTitle, 'HOLD TO DIVE'); assert.match(inverted.critical, /RELEASE/);
  assert.equal(controlCopy(null).holdTitle, 'HOLD TO BOOST');
  assert.equal(phaseCueLine({ beam: 1, gravity: 1, kinds: ['pulsar'], kind: 'pulsar' }, createRun(1, 0, { anomalies: ['whitehole'] })), 'Move inward ahead of the ring');
});

test('bounty progress reads live state and reports completion', () => {
  const s = createRun(1234, 0);
  for (const b of s.bounties) {
    const p = bountyProgress(s, b);
    assert.ok(p.fraction >= 0 && p.fraction <= 1, b.id); assert.equal(p.done, false); assert.ok(nonEmpty(p.label));
    assert.equal(bountyProgress(s, { ...b, done: true }).done, true);
  }
});

// course-hud hard-codes two engine rules it cannot import; pin them to the engine.
test('sprint length and depth threshold match the engine', () => {
  const s = createRun(2, 0, { format: 'sprint', anomalies: [] });
  let finish = null;
  while (s.alive && s.tick < 20000) {
    s.radius = .9; s.velocity = 0; s.heat = 0; s.phase = 1; // keep the pilot alive
    step(s, {});
    finish ??= s.events.find(e => e.type === 'finish');
  }
  assert.equal(s.cause, 'complete'); assert.ok(finish);
  assert.ok(Math.abs(s.time - SPRINT_SECONDS) < 1 / 30, `sprint ended at ${s.time}`);
  // Depth: no time score below the threshold multiplier, time score at it.
  const depth = (lane) => { const d = createRun(3, 0, { format: 'depth', anomalies: [] }); d.radius = lane; d.velocity = 0; d.heat = 0; d.phase = 1; const before = d.score; step(d, {}); return { gain: d.score - before, multiplier: d.multiplier }; };
  let below = null, above = null;
  for (let lane = 1.05; lane > .5; lane -= .005) { const r = depth(lane); if (r.multiplier < DEPTH_MULTIPLIER - .05 && !below) below = r; if (r.multiplier >= DEPTH_MULTIPLIER + .05) { above = r; break; } }
  assert.ok(below && above, 'probe found both sides');
  assert.equal(below.gain, 0); assert.ok(above.gain > 0);
});
