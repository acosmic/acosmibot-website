// Player-facing copy for every engine id lives in course-copy.mjs. These tests fail
// when the engine adds an id without copy, or when copy and engine drift apart.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ANOMALIES, BOUNTIES, FORMATIONS, FORMATS, GATE_BOONS, GATE_CURSES, PHASE_KINDS, POWERUPS, SHIPS, createRun, step } from './sim.mjs';
import { ANOMALY_COPY, BOUNTY_COPY, FORMATION_COPY, FORMAT_COPY, GATE_COPY, PHASE_COPY, POWERUP_COPY, SECTOR_NAMES, SHIP_COPY, STAGE_COPY,
  anomalyBonus, bountyGoal, bountyProgress, controlCopy, curseBonus, gateKind, phaseCueLine, phaseName,
  BASE_SHIP, ENERGY_FULL, climbSeconds, diveSeconds, shipFacts, shipRows, abilityRule, abilityButton } from './course-copy.mjs';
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

// ---- ships: every number on a ship card comes from the engine -------------------
const climbFrom = (id, from, to, boost) => {
  const s = createRun(1, 0, { anomalies: [], ship: id, format: 'endless' });
  s.radius = from; s.velocity = 0; let ticks = 0;
  while ((boost ? s.radius < to : s.radius > to) && ticks < 1200) { step(s, { boost }); ticks++; }
  return ticks;
};

test('ship facts are read from the SHIPS table and measured from the engine', () => {
  for (const ship of SHIPS) {
    const f = shipFacts(ship.id);
    assert.equal(f.heat, ship.heat); assert.equal(f.shift, ship.dash); assert.equal(f.recharge, ENERGY_FULL / ship.recharge);
    assert.equal(f.armor, ship.armor); assert.equal(f.shards, ship.shards); assert.equal(f.heatCap, ship.heatCap);
    assert.equal(f.ability, ship.ability); assert.equal(f.shot, ship.shot); assert.equal(f.ward, ship.ward); assert.equal(f.vent, ship.vent);
    assert.equal(f.abilityName, SHIP_COPY[ship.id].ability);
    assert.equal(f.climb, climbFrom(ship.id, .5, 1, true) / 60);
    assert.equal(f.dive, climbFrom(ship.id, 1, .5, false) / 60);
  }
  // The Kestrel climbs and dives fastest, at least 25% quicker than the Wayfarer (lane-change
  // speed, as its card shows: Wayfarer time / Kestrel time - 1); the Glacier is never quicker.
  for (const measure of [climbSeconds, diveSeconds]) {
    const order = [...SHIPS].sort((a, b) => measure(a.id) - measure(b.id)).map(s => s.id);
    assert.equal(order[0], 1, measure.name); assert.ok(measure(2) >= measure(0), measure.name);
    assert.ok(measure(0) / measure(1) - 1 >= .25, `${measure.name} ${measure(1)} vs ${measure(0)}`);
  }
  assert.ok(climbSeconds(2) > climbSeconds(0));
  // Only the Glacier is armoured: it launches with its shield up.
  for (const ship of SHIPS) assert.equal(createRun(1, 0, { anomalies: [], ship: ship.id }).shield, ship.armor > 0 ? 1 : 0);
  assert.deepEqual(SHIPS.filter(s => s.armor > 0).map(s => s.id), [2]);
});

test('an armoured hull re-arms its shield armor seconds after a hit', () => {
  const s = createRun(1, 0, { anomalies: [], ship: 2, format: 'endless' });
  s.nextWave = s.nextCrosser = s.nextGate = s.nextPowerup = s.slotAt = 1e9;
  assert.equal(s.shield, 1, 'launches armoured');
  s.shield = 0; s.shieldClock = 0;
  let ticks = 0;
  while (s.shield === 0 && ticks < 60 * 60) { step(s, { boost: s.radius < .8 }); ticks++; }
  assert.equal(s.shield, 1);
  assert.ok(Math.abs(ticks / 60 - SHIPS[2].armor) < 2 / 60, String(ticks / 60));
});

test('every ability fires at ENERGY_FULL energy; a Phase Shift or Cloak lasts its dash seconds', () => {
  const fired = s => s.events.some(e => ['dash', 'shot-charge', 'ward'].includes(e.type));
  for (const ship of SHIPS) {
    const s = createRun(1, 0, { anomalies: [], ship: ship.id, format: 'endless' });
    s.energy = ENERGY_FULL - 1e-6; step(s, { dash: true }); assert.equal(fired(s), false, `${ship.id} below full`);
    const t = createRun(1, 0, { anomalies: [], ship: ship.id, format: 'endless' });
    t.energy = ENERGY_FULL; step(t, { dash: true }); assert.ok(fired(t), `${ship.id} at full`);
    if (ship.ability === 'phase') assert.ok(Math.abs(t.phase - ship.dash) < .05, `${ship.id} Phase Shift lasts dash seconds`);
    else assert.equal(t.phase, 0, `${ship.id} has no Phase Shift`);
    if (ship.ability === 'ward') assert.ok(Math.abs(t.ward - ship.ward) < .05);
  }
});

test('ship stat rows are the real numbers, in a fixed order, signed against the baseline', () => {
  const b = shipFacts(BASE_SHIP);
  for (const ship of SHIPS) {
    const rows = shipRows(ship.id), f = shipFacts(ship.id), row = key => rows.find(r => r.key === key);
    assert.deepEqual(rows.map(r => r.key), ['climb', 'dive', 'heat', 'limit', 'ability', 'effect', ...(ship.burst > 0 ? ['burst'] : []), 'recharge', 'shards', 'armor']);
    if (ship.burst > 0) { assert.equal(row('burst').label, 'On break'); assert.equal(row('burst').value, 'Ice burst'); assert.match(row('burst').spoken, /shatters the hazards close by/); }
    assert.equal(row('armor').value, ship.armor > 0 ? `1 hit / ${Math.round(ship.armor)} s` : 'None');
    assert.equal(row('shards').value, `+${ship.shards}%`); assert.equal(row('shards').spoken, `each shard adds ${ship.shards}% charge`); assert.equal(row('shards').tone, ship.shards > 5 ? 'good' : ship.shards < 5 ? 'bad' : 'same');
    const cap = Math.round((f.heatCap - b.heatCap) * 100);
    assert.equal(row('limit').value, cap === 0 ? 'Standard' : `${cap > 0 ? '+' : '−'}${Math.abs(cap)}%`);
    const climb = Math.round((b.climb / f.climb - 1) * 100), dive = Math.round((b.dive / f.dive - 1) * 100), heat = Math.round((f.heat - b.heat) * 100);
    assert.equal(row('climb').value, climb === 0 ? 'Standard' : `${climb > 0 ? '+' : '−'}${Math.abs(climb)}%`);
    assert.equal(row('dive').value, dive === 0 ? 'Standard' : `${dive > 0 ? '+' : '−'}${Math.abs(dive)}%`);
    assert.equal(row('heat').value, heat === 0 ? 'Standard' : `${heat > 0 ? '+' : '−'}${Math.abs(heat)}%`);
    assert.equal(row('ability').value, SHIP_COPY[ship.id].ability);
    if (ship.ability === 'phase') { assert.equal(row('effect').label, 'Lasts'); assert.equal(Number.parseFloat(row('effect').value), ship.dash); }
    if (ship.ability === 'ward') { assert.equal(row('effect').label, 'Holds'); assert.match(row('effect').value, new RegExp(`^1 hit · ${ship.ward}(\\.0)? s$`)); }
    if (ship.ability === 'shot') { assert.equal(row('effect').label, 'Clears'); assert.match(row('effect').spoken, /no protection/); }
    assert.equal(row('recharge').value, `${Math.round(ENERGY_FULL / ship.recharge)} s`);
    // Tone: faster lane changes, slower heat, longer Shift and quicker recharge are good.
    assert.equal(row('climb').tone, climb > 0 ? 'good' : climb < 0 ? 'bad' : 'same');
    assert.equal(row('dive').tone, dive > 0 ? 'good' : dive < 0 ? 'bad' : 'same');
    assert.equal(row('heat').tone, heat < 0 ? 'good' : heat > 0 ? 'bad' : 'same');
    for (const r of rows) assert.ok(r.spoken.length > 0 && r.label.length > 0);
  }
  assert.ok(shipRows(BASE_SHIP).every(r => r.tone === 'same'));
});

test('ship copy follows the SHIPS table when the engine is retuned (no copied numbers)', () => {
  const ship = SHIPS[3], saved = { ...ship };
  try {
    ship.heat = .5; ship.dash = .9; ship.recharge = 10;
    const rows = shipRows(3), row = key => rows.find(r => r.key === key);
    assert.equal(row('heat').value, '−50%'); assert.equal(row('effect').value, '0.9 s'); assert.equal(row('recharge').value, '10 s');
    assert.match(abilityRule(3), /0\.9 s/);
  } finally { Object.assign(ship, saved); }
  assert.equal(shipRows(3).find(r => r.key === 'heat').value, `+${Math.round((SHIPS[3].heat - 1) * 100)}%`);
});

test('ship taglines and ability lines agree with the measured stats and the engine', () => {
  const tone = (id, key) => shipRows(id).find(r => r.key === key).tone;
  assert.match(SHIP_COPY[1].personality, /fastest lane changes.*hot/i); assert.ok(shipFacts(1).heatCap < 1); assert.equal(tone(1, 'climb'), 'good'); assert.equal(tone(1, 'dive'), 'good'); assert.equal(tone(1, 'heat'), 'bad');
  assert.match(SHIP_COPY[2].personality, /armored.*cool.*slower/i); assert.equal(tone(2, 'armor'), 'good'); assert.equal(tone(1, 'limit'), 'bad'); assert.equal(tone(2, 'heat'), 'good'); assert.equal(tone(2, 'climb'), 'bad');
  assert.ok(shipFacts(2).armor > 0);
  assert.match(SHIP_COPY[3].personality, /cloak.*sooner/i); assert.equal(tone(3, 'effect'), 'good'); assert.equal(tone(3, 'recharge'), 'good');
  assert.match(SHIP_COPY[BASE_SHIP].personality, /standard/i);
  assert.deepEqual(SHIP_COPY.map(c => c.ability), ['Phase Shift', 'Breaker Shot', 'Ice Shield', 'Cloak']);
  assert.ok(!SHIP_COPY.some(c => /resonance/i.test(c.ability)), 'never the boss mechanic\'s name');
  // The rule sentence states only what the engine does.
  assert.match(abilityRule(0), /^Passes through hazards for 1\.25 s and vents heat\.$/);
  assert.match(abilityRule(3), new RegExp(`for ${SHIPS[3].dash.toFixed(1)} s`));
  assert.match(abilityRule(1), /Charges for 0\.5 s, then fires three laser beams/); assert.match(abilityRule(1), /straight ahead/); assert.match(abilityRule(1), /cuts across the lanes outside yours/); assert.match(abilityRule(1), /does not protect/); assert.match(abilityRule(1), /score nothing/);
  assert.equal(/vents heat/.test(abilityRule(1)), SHIPS[1].vent > 0);
  assert.match(abilityRule(2), /absorbs one hit/); assert.equal(/Ice burst/.test(abilityRule(2)), SHIPS[2].burst > 0); assert.equal(/vents heat/.test(abilityRule(2)), SHIPS[2].vent > 0);
  for (const ship of SHIPS) {
    const b = abilityButton(ship.id);
    assert.equal(b.label, SHIP_COPY[ship.id].ability.toUpperCase()); assert.match(b.ready, / ready$/); assert.match(b.charging, / charging$/);
  }
});

test('control copy follows the white hole and inversion', () => {
  const plain = controlCopy(createRun(1, 0, { anomalies: [] }));
  assert.equal(plain.holdTitle, 'HOLD TO BOOST'); assert.equal(plain.safe, 'outward'); assert.match(plain.critical, /BOOST OUT/);
  const white = controlCopy(createRun(1, 0, { anomalies: ['whitehole'] }));
  assert.equal(white.safe, 'inward'); assert.match(white.critical, /BOOST IN/); assert.equal(white.zone, 'Outer Score');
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

test('Phase Shift lasts the ship\'s dash seconds: 1.25 s on the Wayfarer', () => {
  assert.equal(SHIPS[0].dash, 1.25);
  for (const ship of SHIPS.filter(s => s.ability === 'phase')) {
    const s = createRun(1, 0, { anomalies: [], ship: ship.id });
    s.nextWave = s.nextCrosser = s.nextGate = s.nextPowerup = s.slotAt = 1e9;
    step(s, { boost: true, dash: true });
    let ticks = 1;
    while (s.phase > 0 && ticks < 600) { step(s, { boost: s.radius < .8 }); ticks++; }
    // The press tick plus one tick per started 1/60 s of the shift (a whole-second shift
    // can run one tick more: the 1/60 steps leave a rounding residue).
    const want = 1 + Math.ceil(ship.dash * 60 - 1e-9);
    assert.ok(ticks === want || ticks === want + 1, `ship ${ship.id}: ${ticks} ticks`);
  }
});

test('control copy names the flight\'s ability', () => {
  for (const ship of SHIPS) {
    const c = controlCopy(createRun(4 + ship.id, 0, { anomalies: [], ship: ship.id }));
    assert.match(c.canvasLabel, new RegExp(`Shift activates ${SHIP_COPY[ship.id].ability}\\.$`));
    assert.equal(c.abilityTip, `SHIFT · ${SHIP_COPY[ship.id].ability.toUpperCase()}`);
  }
  assert.match(controlCopy(null).canvasLabel, /Phase Shift/);
});
