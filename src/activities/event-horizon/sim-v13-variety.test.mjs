// Variety (plan 1.8.5): over 500 seeds every id appears and descriptors rarely repeat.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRun, step, describeCourse, ANOMALIES, PHASE_KINDS, FORMATIONS, GATE_BOONS, GATE_CURSES, POWERUPS, BOUNTIES, FORMATS } from './sim.mjs';

const SEEDS = 500;
const seedAt = i => (Math.imul(i + 1, 2654435761) ^ 0x9e3779b9) >>> 0;
const flagsAt = (daily, i) => daily ? 1 | ((i % 7) << 1) : 0;

for (const daily of [false, true]) test(`${daily ? 'Daily' : 'standard'} descriptors cover every id and rarely repeat`, () => {
  const seen = { anomalies: new Set(), deck: new Set(), patterns: new Set(), bounties: new Set(), formats: new Set(), ships: new Set(), sectors: new Set(), gates: new Set(), first: new Set() };
  const keys = new Map();
  for (let i = 0; i < SEEDS; i++) {
    const c = describeCourse(seedAt(i), flagsAt(daily, i));
    c.anomalies.forEach(a => seen.anomalies.add(a)); c.deck.forEach(k => seen.deck.add(k)); c.patterns.forEach(p => seen.patterns.add(p));
    c.bounties.forEach(b => seen.bounties.add(b.id)); seen.formats.add(c.format); seen.ships.add(c.ship); seen.sectors.add(c.sector);
    seen.first.add(c.deck[0]);
    assert.equal(c.deck.length, PHASE_KINDS.length); assert.equal(new Set(c.deck).size, PHASE_KINDS.length);
    assert.ok(c.patterns.length >= 3 && c.patterns.length <= 4); assert.equal(c.bounties.length, 2);
    assert.notEqual(c.bounties[0].id, c.bounties[1].id);
    for (const trio of createRun(seedAt(i), flagsAt(daily, i)).plan.trios) {
      trio.forEach(e => seen.gates.add(e));
      assert.equal(new Set(trio).size, 3);
      assert.ok(trio.some(e => GATE_CURSES.includes(e)) && trio.some(e => GATE_BOONS.includes(e)), 'trio mixes boons and curses: ' + trio);
    }
    const key = JSON.stringify(c);
    keys.set(key, (keys.get(key) ?? 0) + 1);
  }
  assert.deepEqual([...seen.anomalies].sort(), [...ANOMALIES].sort());
  assert.deepEqual([...seen.deck].sort(), [...PHASE_KINDS].sort());
  assert.deepEqual([...seen.first].sort(), [...PHASE_KINDS].sort(), 'every kind can open a run');
  assert.deepEqual([...seen.patterns].sort(), [...FORMATIONS].sort());
  assert.deepEqual([...seen.bounties].sort(), [...BOUNTIES].sort());
  assert.deepEqual([...seen.gates].sort(), [...GATE_BOONS, ...GATE_CURSES].sort());
  assert.equal(seen.ships.size, 4); assert.equal(seen.sectors.size, 8);
  if (daily) assert.deepEqual([...seen.formats].sort(), [...FORMATS].sort());
  let same = 0;
  for (const n of keys.values()) same += n * (n - 1) / 2;
  assert.ok(same / (SEEDS * (SEEDS - 1) / 2) < .02, 'identical pairs ' + same);
});

test('flights spawn every power-up, formation hazard and phase kind', () => {
  const powerups = new Set(), phases = new Set(), types = new Set();
  for (let i = 0; i < 24; i++) {
    const s = createRun(seedAt(i), flagsAt(i % 2 === 1, i));
    for (let t = 0; t < 60 * 260; t++) {
      s.alive = true; s.heat = 0; s.phase = 1;
      step(s, { boost: s.radius < .8 });
      for (const p of s.powerups) powerups.add(p.kind);
      for (const p of s.specials) phases.add(p.kind);
      for (const o of s.objects) types.add(o.type);
      if (s.mines.length) types.add('mine'); if (s.wells.length) types.add('well');
      if (s.portals.length) types.add('portal'); if (s.comets.length) types.add('comet');
      if (s.gates.length) types.add('gate'); if (s.flare) types.add('flare'); if (s.jets) types.add('jets');
    }
  }
  assert.deepEqual([...powerups].sort(), [...POWERUPS].sort());
  assert.deepEqual([...phases].sort(), [...PHASE_KINDS].sort());
  for (const t of ['rock', 'plasma', 'crystal', 'shard', 'mine', 'well', 'portal', 'comet', 'gate', 'flare', 'jets']) assert.ok(types.has(t), t);
});
