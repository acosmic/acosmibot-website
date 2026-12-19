import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from './sim.mjs';
const { createRun, step, describeCourse, pilotRadius, DT, isInverted, thrustActive, comboWindow, specialState } = E;

const DAILY = weekday => 1 | (weekday << 1);
// A quiet scene: nothing spawns unless a test places it.
function quiet(seed = 42, flags = 0, override = { anomalies: [] }) {
  const s = createRun(seed, flags, override);
  s.nextWave = s.nextCrosser = s.nextGate = s.nextPowerup = s.slotAt = s.nextBoss = 1e9;
  return s;
}
function hold(s, lane, ticks, extra = {}) {
  for (let i = 0; i < ticks && s.alive; i++) step(s, { boost: (lane - s.radius - s.velocity * .45 > 0) !== isInverted(s), ...extra });
  return s;
}
const obj = (s, type, lane, angle, size = .033) => ({ id: s.nextId++, type, radius: lane, angle, size, spin: 0, shape: 0, speed: .6, checked: false });
function finiteEverywhere(v, path = 's') {
  if (typeof v === 'number') assert.ok(Number.isFinite(v), path + ' is ' + v);
  else if (v && typeof v === 'object') for (const k of Object.keys(v)) finiteEverywhere(v[k], path + '.' + k);
}

test('every v12 export still exists with the same meaning', () => {
  for (const name of ['DT', 'clamp', 'isInverted', 'comboBonus', 'comboWindow', 'RAZOR_GAP', 'CLOSE_GAP', 'thrustActive', 'resonanceReady', 'specialState', 'createRun', 'step'])
    assert.ok(name in E, name);
  assert.equal(DT, 1 / 60); assert.equal(E.clamp(5, 0, 1), 1);
  assert.equal(comboWindow(), 6); assert.equal(E.comboBonus(12), .96);
  for (const name of ['describeCourse', 'pilotRadius', 'fsin', 'VERSION']) assert.ok(name in E, name);
  assert.equal(E.VERSION, 13);
});
test('fsin and fcos are accurate to 1e-8 over a wide range', () => {
  for (let x = -60; x <= 60; x += .0173) {
    assert.ok(Math.abs(E.fsin(x) - Math.sin(x)) < 1e-8, 'sin ' + x);
    assert.ok(Math.abs(E.fcos(x) - Math.cos(x)) < 1e-8, 'cos ' + x);
  }
});
test('createRun(seed) with no flags is a standard endless flight and matches describeCourse', () => {
  const s = createRun(1234567);
  assert.equal(s.course.format, 'endless'); assert.equal(s.course.daily, false); assert.equal(s.course.weekday, null);
  assert.deepEqual(s.course, describeCourse(1234567, 0));
  assert.deepEqual(JSON.parse(JSON.stringify(describeCourse(99, 3))), describeCourse(99, 3));
  assert.equal(s.course.version, 13);
  for (const key of ['radius', 'velocity', 'heat', 'energy', 'phase', 'score', 'multiplier', 'combo', 'comboClock', 'shards', 'nearMisses',
    'objects', 'crossers', 'attacks', 'specials', 'alive', 'cause', 'events', 'time', 'tick', 'darkStage', 'resonance']) assert.ok(key in s, key);
});
test('ship is the seed\'s two low bits; everything else mixes the whole seed', () => {
  const anomalies = new Set(), sectors = new Set();
  for (let k = 0; k < 64; k++) {
    const seed = (k << 2) | 3, c = describeCourse(seed);
    assert.equal(c.ship, 3);
    anomalies.add(c.anomalies.join()); sectors.add(c.sector);
  }
  assert.ok(anomalies.size > 10); assert.equal(sectors.size, 8);
  for (let seed = 1; seed < 50; seed++) assert.equal(describeCourse(seed).ship, seed & 3);
});
test('formats: standard is endless, Sunday Daily is boss rush, other Dailies draw endless/sprint/depth', () => {
  const counts = { endless: 0, sprint: 0, depth: 0, bossrush: 0 };
  for (let seed = 1; seed <= 2000; seed++) {
    assert.equal(describeCourse(seed).format, 'endless');
    const sunday = describeCourse(seed, DAILY(6));
    assert.equal(sunday.format, 'bossrush'); assert.equal(sunday.bossAt, 20); assert.equal(sunday.weekday, 6);
    counts[describeCourse(seed, DAILY(seed % 6)).format]++;
  }
  assert.equal(counts.bossrush, 0);
  assert.ok(Math.abs(counts.endless / 2000 - .5) < .05, JSON.stringify(counts));
  assert.ok(Math.abs(counts.sprint / 2000 - .25) < .05 && Math.abs(counts.depth / 2000 - .25) < .05, JSON.stringify(counts));
  for (let seed = 1; seed < 200; seed++) {
    const c = describeCourse(seed, DAILY(1));
    if (c.format === 'sprint') assert.equal(c.bossAt, null);
    else assert.ok(c.bossAt >= 19 + 3 * 35 && c.bossAt <= 21 + 5 * 45);
  }
});
test('anomalies: counts, exclusions and score bonus', () => {
  const bonus = { heavy: .03, light: 0, retro: 0, dense: 0, inverted: .06, starved: .05, hotzone: .2, whitehole: .04 };
  for (let seed = 1; seed <= 4000; seed++) for (const flags of [0, DAILY(seed % 7)]) {
    const c = describeCourse(seed, flags), a = c.anomalies;
    assert.ok(a.length >= 1 && a.length <= (flags ? 3 : 2), a.join());
    assert.ok(!(a.includes('heavy') && a.includes('light')));
    assert.ok(!(a.includes('inverted') && a.includes('whitehole')));
    if (a.includes('whitehole')) assert.ok(a.length <= 2);
    assert.equal(c.mirror, a.includes('retro'));
    assert.ok(Math.abs(c.scoreBonus - a.reduce((t, id) => t + bonus[id], 0)) < 1e-9);
    assert.deepEqual([...a].sort((x, y) => E.ANOMALIES.indexOf(x) - E.ANOMALIES.indexOf(y)), a);
  }
});
test('Daily pacing skips the quiet opening; every course opens its act at 8-11 s', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const d = createRun(seed, DAILY(2)), s = createRun(seed);
    assert.ok(d.plan.firstCrosser >= 9 && d.plan.firstCrosser <= 11 && d.plan.firstPhase >= 8 && d.plan.firstPhase <= 11);
    assert.ok(s.plan.firstCrosser >= 20 && s.plan.firstCrosser <= 45 && s.plan.firstPhase >= 8 && s.plan.firstPhase <= 11);
    for (const p of [d.plan, s.plan]) assert.ok(p.phaseLen >= 18 && p.phaseLen <= 24 && p.firstGate >= 20 && p.firstGate <= 25);
  }
  const d = createRun(7, DAILY(0)), seen = {};
  for (let i = 0; i < 60 * 25; i++) {
    d.alive = true; d.heat = 0; d.phase = 1; d.radius = .9; d.velocity = 0; step(d, {});
    for (const e of d.events) if (!(e.type in seen)) seen[e.type] = d.clock;
  }
  assert.ok(Math.abs(seen['storm-start'] - d.plan.firstCrosser) < .05);
  assert.ok(Math.abs(seen['phase-start'] - d.plan.firstPhase) < .05);
  assert.equal(seen.course, DT);
});
test('heavy falls faster than light; inverted flips controls and Darkn1de flips them back', () => {
  const heavy = quiet(5, 0, { anomalies: ['heavy'] }), light = quiet(5, 0, { anomalies: ['light'] }), plain = quiet(5, 0, { anomalies: [] });
  for (let i = 0; i < 40; i++) for (const s of [heavy, light, plain]) step(s, {});
  assert.ok(heavy.radius < plain.radius && plain.radius < light.radius);
  const inv = quiet(5, 0, { anomalies: ['inverted'] });
  assert.equal(isInverted(inv), true); assert.equal(thrustActive(inv, false), true);
  step(inv, {}); assert.ok(inv.velocity > 0);
  inv.darkStage = 1; assert.equal(isInverted(inv), false); assert.equal(thrustActive(inv, true), true);
  assert.equal(isInverted({ ...plain, darkStage: 1 }), true);
});
test('whitehole mirrors the pilot: falling drifts outward and the outer edge kills', () => {
  const s = quiet(9, 0, { anomalies: ['whitehole'] });
  assert.ok(Math.abs(pilotRadius(s) - (1.53 - s.radius)) < 1e-12);
  const before = pilotRadius(s);
  for (let i = 0; i < 30; i++) step(s, {});
  assert.ok(pilotRadius(s) > before);
  for (let i = 0; i < 900 && s.alive; i++) step(s, {});
  assert.equal(s.alive, false); assert.match(s.cause, /white hole/);
  // The multiplier sits at the outer edge.
  const deep = quiet(9, 0, { anomalies: ['whitehole'] }); deep.radius = .5; step(deep, {});
  assert.ok(deep.multiplier > 4.5 && pilotRadius(deep) > 1);
});
test('hotzone heats further out; starved only charges from shards', () => {
  const hot = quiet(3, 0, { anomalies: ['hotzone'] }), plain = quiet(3, 0, { anomalies: [] });
  for (const s of [hot, plain]) { s.radius = .7; s.velocity = 0; for (let i = 0; i < 30; i++) { s.radius = .7; step(s, {}); } }
  assert.ok(hot.heat > 5); assert.equal(plain.heat, 0);
  const starved = quiet(3, 0, { anomalies: ['starved'] }); starved.energy = 10;
  for (let i = 0; i < 60; i++) { starved.radius = .9; step(starved, {}); }
  assert.equal(starved.energy, 10);
  starved.objects = [obj(starved, 'shard', starved.radius, 0, .018)]; step(starved, {});
  assert.equal(starved.energy, 22);
});
test('dense moves the field about 20% faster', () => {
  const dense = quiet(4, 0, { anomalies: ['dense'] }), plain = quiet(4, 0, { anomalies: [] });
  for (const s of [dense, plain]) { s.nextWave = 0; step(s, {}); }
  assert.ok(Math.abs(dense.objects[0].speed / plain.objects[0].speed - 1.2) < 1e-9);
});
test('crystal rocks shatter under Phase Shift for points, charge and two stacks, and kill otherwise', () => {
  // A Phase Shift ship (seed 42 alone would fly the Glacier, whose button raises a shield).
  const s = quiet(42, 0, { anomalies: [], ship: 0 }); s.energy = 100;
  s.objects = [obj(s, 'crystal', .8, .005, .036)];
  step(s, { dash: true });
  const e = s.events.find(x => x.type === 'crystal');
  assert.ok(e && e.combo === 2); assert.equal(s.combo, 2); assert.ok(s.energy >= 25); assert.equal(s.objects.length, 0);
  // Without a Phase Shift the crystal is debris.
  const t = quiet(42, 0, { anomalies: [], ship: 0 }); t.objects = [obj(t, 'crystal', .8, .005, .036)]; step(t, {});
  assert.equal(t.alive, false); assert.match(t.cause, /debris/);
});
test('gates grant effects for the rest of the run, resolve their trio once, and cap stacking', () => {
  const s = quiet(11, 0, { anomalies: [] });
  const gate = (effect, lane, trio) => ({ id: s.nextId++, trio, effect, radius: lane, angle: .005, speed: .6, size: .05, done: false });
  s.gates = [gate('longchain', s.radius, 0), gate('glass', s.radius + .17, 0), gate('magnet', s.radius - .17, 0)];
  step(s, {});
  assert.deepEqual(s.events.filter(e => e.type.startsWith('gate')).map(e => [e.type, e.effect, e.level]), [['gate-pass', 'longchain', 1]]);
  assert.equal(comboWindow(0, s), 7.5); assert.ok(s.gates.every(g => g.done));
  for (let i = 0; i < 80; i++) step(s, {});
  assert.equal(s.events.some(e => e.type === 'gate-miss'), false);
  for (const effect of ['glass', 'glass', 'longchain', 'longchain']) {
    s.gates = [gate(effect, s.radius, 1)]; step(s, {});
  }
  assert.equal(s.mods.glass, 1); assert.equal(s.mods.longchain, 2);
  assert.ok(Math.abs(s.rules.scoreScale - 1.1) < 1e-9); assert.equal(s.rules.heatMax, 75);
  // Missing a whole trio reports a single gate-miss.
  const m = quiet(12); m.gates = [0, 1, 2].map(i => ({ id: i + 1, trio: 0, effect: 'shield', radius: .5 + i * .2, angle: -.14, speed: .6, size: .05, done: false }));
  m.radius = 1.06; step(m, {});
  assert.equal(m.events.filter(e => e.type === 'gate-miss').length, 1);
});
test('power-ups: timed magnet, shield until hit, slow field clock, double score', () => {
  const s = quiet(13);
  const pick = kind => { s.powerups = [{ id: s.nextId++, kind, radius: s.radius, angle: .005, speed: .6, size: .035 }]; step(s, {}); };
  pick('magnet'); assert.equal(s.timers.magnet, 8);
  let ended = false;
  for (let i = 0; i < 8 * 60 + 2; i++) { s.radius = .8; s.velocity = 0; step(s, {}); ended ||= s.events.some(e => e.type === 'powerup-end' && e.kind === 'magnet'); }
  assert.ok(ended);
  pick('shield'); assert.equal(s.shield, 1);
  s.objects = [obj(s, 'rock', s.radius, .005)]; step(s, {});
  assert.ok(s.alive); assert.ok(s.events.some(e => e.type === 'shield-break')); assert.equal(s.shield, 0);
  const clock = s.clock; pick('slow');
  for (let i = 0; i < 60; i++) { s.radius = .8; s.velocity = 0; step(s, {}); }
  assert.ok(Math.abs(s.clock - clock - (DT + 60 * DT * .6)) < 1e-6);
  const a = quiet(14), b = quiet(14);
  a.powerups = [{ id: 1, kind: 'double', radius: a.radius, angle: .005, speed: .6, size: .035 }];
  step(a, {}); step(b, {});
  const sa = a.score, sb = b.score; step(a, {}); step(b, {});
  assert.ok(Math.abs((a.score - sa) / (b.score - sb) - 2) < .02);
});
test('portals move the pilot to the partner lane instantly, keep velocity, and close', () => {
  const s = quiet(15); s.radius = .8; s.velocity = .1;
  s.portals = [{ id: 50, pair: 49, radius: .8, angle: .005, speed: .6, size: .04, used: false, exit: false },
    { id: 51, pair: 49, radius: .62, angle: .005, speed: .6, size: .04, used: false, exit: true }];
  step(s, { boost: true });
  const e = s.events.find(x => x.type === 'portal');
  assert.ok(e && e.to === 51); assert.ok(Math.abs(s.radius - .62) < 1e-9); assert.ok(s.velocity > .09);
  step(s, {}); assert.equal(s.events.some(x => x.type === 'portal'), false);
});
test('bounties pay their reward once', () => {
  const s = quiet(16);
  s.bounties = [{ id: 'shards', target: 2, reward: 1000, done: false }, { id: 'survive', target: 1, reward: 500, done: false }];
  const paid = [];
  for (let i = 0; i < 90; i++) {
    s.radius = .9; s.velocity = 0;
    if (i < 2) s.objects = [obj(s, 'shard', s.radius, .005, .018)];
    step(s, {}); paid.push(...s.events.filter(e => e.type === 'bounty').map(e => e.id));
  }
  assert.deepEqual(paid.sort(), ['shards', 'survive']);
});
test('sprint completes at exactly 180 s with a bonus; depth pays time only at 3x or deeper', () => {
  const s = quiet(17, 0, { format: 'sprint' });
  let finish = null;
  while (s.alive) { s.radius = .9; s.velocity = 0; s.heat = 0; step(s, {}); finish ??= s.events.find(e => e.type === 'finish'); }
  assert.equal(s.tick, 10800); assert.equal(s.cause, 'complete'); assert.ok(finish && finish.bonus > 0);
  const shallow = quiet(18, 0, { format: 'depth' }), deep = quiet(18, 0, { format: 'depth' });
  for (let i = 0; i < 60; i++) { shallow.radius = .9; deep.radius = .6; deep.heat = 0; step(shallow, {}); step(deep, {}); }
  assert.equal(shallow.score, 0); assert.ok(deep.score > 0);
});
test('boss rush: Darkn1de at 0:20, a bonus per defeat, and a faster return 30 s later', () => {
  const s = createRun(19, DAILY(6));
  s.nextWave = s.nextCrosser = s.nextGate = s.nextPowerup = 1e9;
  const events = [];
  const run = until => { while (s.clock < until - 1e-9) { s.heat = 0; s.radius = .9; s.velocity = 0; s.phase = 1; step(s, {}); events.push(...s.events.map(e => [e.type, +s.clock.toFixed(2), e])); } };
  run(20.1);
  assert.deepEqual(events.find(e => e[0] === 'dark-arrival').slice(0, 2), ['dark-arrival', 20]);
  run(40.1); assert.equal(s.darkStage, 2);
  s.resonance = 10; s.dashHeld = false; step(s, { dash: true });
  const defeat = s.events.find(e => e.type === 'boss-defeated');
  assert.ok(defeat && defeat.bonus > 0 && defeat.round === 1);
  const at = s.clock; run(at + 30.1);
  assert.equal(s.darkStage, 1); assert.equal(s.bossRound, 1);
});
test('every new phase is telegraphed at least 0.9 s', () => {
  const minimum = {};
  for (let seed = 1; seed <= 12; seed++) {
    const s = createRun(seed * 7777, DAILY(seed % 6));
    for (let i = 0; i < 60 * 240; i++) {
      s.alive = true; s.heat = 0; s.phase = 1; s.guard = 0;
      step(s, { boost: s.radius < .82 });
      for (const e of s.events) if ('eta' in e) minimum[e.type] = Math.min(minimum[e.type] ?? 9, e.eta);
      for (const o of s.objects) if (o.tick === undefined) { o.tick = s.tick; assert.ok(o.angle / o.speed >= .9 - 1e-9, 'object telegraph'); }
    }
  }
  for (const type of ['flare-warn', 'jet-warn', 'comet']) assert.ok(minimum[type] >= .9, type + ' ' + minimum[type]);
});
test('ids are unique, numeric, start at 1, and persist across ticks', () => {
  const s = createRun(21, DAILY(3)), seen = new Map();
  for (let i = 0; i < 60 * 200; i++) {
    s.alive = true; s.heat = 0; s.phase = 1; step(s, { boost: s.radius < .8 });
    for (const list of [s.objects, s.crossers, s.attacks, s.gates, s.powerups, s.mines, s.wells, s.portals, s.comets, s.specials]) {
      const ids = new Set();
      for (const o of list) {
        assert.ok(Number.isInteger(o.id) && o.id >= 1); assert.ok(!ids.has(o.id)); ids.add(o.id);
        if (seen.has(o.id)) assert.equal(seen.get(o.id), o); seen.set(o.id, o);
      }
    }
  }
});
test('same seed, flags and inputs reproduce the run; state stays finite and JSON-safe', () => {
  for (const flags of [0, DAILY(1), DAILY(6)]) {
    const a = createRun(918, flags), b = createRun(918, flags);
    for (let i = 0; i < 60 * 120; i++) { const input = { boost: i % 90 < 47, dash: i % 400 === 130 }; step(a, input); step(b, input); }
    assert.deepEqual(a, b);
    finiteEverywhere(a);
    assert.deepEqual(JSON.parse(JSON.stringify(a)), a);
  }
});
test('specialState reports geometric beams and the new phase state', () => {
  const s = createRun(23, 0, { anomalies: ['whitehole'] });
  s.specials = [{ id: 1, kind: 'pulsar', start: 0, end: 40, beamChecked: -1 }];
  s.clock = 1;
  const st = specialState(s);
  assert.equal(st.kind, 'pulsar'); assert.ok(Math.abs(st.beam - (1.53 - st.beamLane)) < 1e-12);
});
