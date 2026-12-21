// The opening (variety pass): every course shows its own identity within its first 20 s.
// Its signature phase (deck[0]) opens as a light act at 8-11 s, shorter phases follow with a
// breather between them, the first power-up comes at 13 s and the first gate at 20-24 s, and
// waves fly the course's own formations from the first one. describeCourse is unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as E from './sim.mjs';
const { createRun, step, describeCourse, specialState, isInverted, FORMATIONS } = E;

const DAILY = weekday => 1 | (weekday << 1);
const fnv = text => { let h = 2166136261; for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };
const seedAt = i => (Math.imul(i + 1, 2654435761) ^ 0x0de1a7) >>> 0;
// Flies with every hit grazed (Phase Shift held) so the schedule runs undisturbed.
function fly(s, seconds, onTick) {
  for (let i = 0; i < seconds * 60; i++) {
    s.alive = true; s.heat = 0; s.phase = 1;
    step(s, { boost: (s.radius < .82) !== isInverted(s) });
    if (onTick) onTick(s);
  }
  return s;
}

test('describeCourse is unchanged from the first v13 schedule (3,000 standard and Daily courses)', () => {
  const parts = [];
  for (let seed = 1; seed <= 3000; seed++) parts.push(JSON.stringify(describeCourse(seed * 2654435761 >>> 0, seed % 8 === 7 ? 0 : seed % 2 ? 0 : DAILY(seed % 7))));
  // Re-pinned for the ship abilities: Breaker Shot and Ice Shield courses are never offered
  // the "phase through" bounty (sim-v13-abilities.test checks that nothing else differs).
  assert.equal(fnv(parts.join('\n')), '6c14551d');
});

test('the signature phase opens light at 8-11 s; shorter phases follow after a 4 s breather', () => {
  for (let i = 0; i < 48; i++) {
    const flags = i % 4 === 0 ? 0 : i % 4 === 1 ? DAILY(i % 6) : i % 4 === 2 ? DAILY(6) : 0;
    const override = i % 8 === 7 ? { format: 'sprint' } : null, s = createRun(seedAt(i), flags, override), c = s.course;
    const starts = [];
    fly(s, 140, r => { for (const e of r.events) if (e.type === 'phase-start') starts.push({ at: r.clock, p: r.specials.find(p => p.id === e.id) }); });
    const before = starts.filter(x => c.bossAt === null || x.at < c.bossAt - 1e-6);
    assert.ok(before.length >= 1, 'no phase before the boss');
    const first = before[0];
    assert.ok(Math.abs(first.at - s.plan.firstPhase) < .05 && first.p.kind === c.deck[0] && first.p.light === true, JSON.stringify(first));
    assert.ok(Math.abs(first.p.end - first.p.start - Math.min(11, c.bossAt === null ? 1e9 : c.bossAt - first.p.start)) < 1e-9);
    for (let k = 1; k < before.length; k++) {
      const p = before[k].p, prev = before[k - 1].p;
      assert.equal(p.light, false); assert.equal(p.kind, c.deck[k % c.deck.length]);
      assert.ok(Math.abs(p.start - prev.end - 4) < 1e-9, 'breather');
      assert.ok(Math.abs(p.end - p.start - Math.min(s.plan.phaseLen, c.bossAt === null ? 1e9 : c.bossAt - p.start)) < 1e-9);
    }
    if (c.format === 'bossrush') assert.equal(before.length, 1, 'only the act before a 0:20 boss');
    else assert.ok(before.length >= 4, 'about one phase every 25 s: ' + before.length);
    for (const x of starts.slice(before.length)) assert.equal(x.p.light, false);
  }
});

test('the first power-up comes at 13 s and the first gate at 20-24 s', () => {
  const late = [];
  let deferred = 0;
  for (let i = 0; i < 40; i++) {
    const s = createRun(seedAt(i + 100), i % 3 === 2 ? DAILY(i % 6) : 0);
    let power = -1, gate = -1, convoy = false;
    fly(s, 32, r => {
      if (power < 0 && r.powerups.length) power = r.clock;
      for (const e of r.events) if (e.type === 'gate-offer' && gate < 0) gate = r.clock;
      // A gate band spans the whole field, so a gate due while the convoy staircase replaces
      // waves, or while a pulsar sweep rises, waits for that phase to end.
      if (gate < 0 && r.clock >= r.plan.firstGate && r.specials.concat(r.pending).some(p => p.kind === 'convoy' || p.kind === 'pulsar')) convoy = true;
    });
    if (convoy && (gate < 0 || gate >= s.plan.firstGate + 4.5)) { deferred++; continue; }
    // A power-up waits for a wave whose widened band fits (and yields to rift and mine waves).
    assert.ok(power >= 13 && power < 30, 'power-up at ' + power);
    if (power >= 16.5) late.push(power);
    assert.ok(gate >= s.plan.firstGate && gate < s.plan.firstGate + 4.5, `gate at ${gate}, planned ${s.plan.firstGate}`);
  }
  assert.ok(late.length <= 6, 'late first power-ups: ' + late);
  assert.ok(deferred <= 8, 'gates deferred by a convoy or pulsar: ' + deferred);
});

// Formations are not in the state, so a test copy records the formation of every wave.
async function formationEngine() {
  const src = readFileSync(new URL('./sim.mjs', import.meta.url), 'utf8'), hook = 'function pickFormation(s) {\n';
  assert.ok(src.includes(hook));
  const dir = mkdtempSync(join(tmpdir(), 'eh13-open-')), file = join(dir, 'engine.mjs');
  writeFileSync(file, 'export const PICKS = [];\n' + src.replace(hook, 'function pickFormation(s) { const f = pickFormation0(s); PICKS.push(f); return f; }\nfunction pickFormation0(s) {\n'));
  try { return await import(pathToFileURL(file).href); } finally { rmSync(dir, { recursive: true, force: true }); }
}
test('waves fly the course\'s own formations from the first one, plus one guest', async () => {
  const F = await formationEngine();
  let favoured = 0, all = 0;
  const openers = new Set(), guests = new Set();
  for (let i = 0; i < 60; i++) {
    const s = F.createRun(seedAt(i + 300), i % 2 ? DAILY(i % 6) : 0);
    F.PICKS.length = 0;
    for (let t = 0; t < 90 * 60; t++) { s.alive = true; s.heat = 0; s.phase = 1; F.step(s, { boost: (s.radius < .82) !== F.isInverted(s) }); }
    const fav = s.course.patterns, extra = new Set(F.PICKS.filter(f => !fav.includes(f)));
    assert.ok(F.PICKS.length > 25, 'waves: ' + F.PICKS.length);
    assert.ok(extra.size <= 1, 'one guest per course: ' + [...extra]);
    for (const f of extra) guests.add(f);
    favoured += F.PICKS.filter(f => fav.includes(f)).length; all += F.PICKS.length;
    openers.add(F.PICKS[0]);
  }
  assert.ok(favoured / all >= .88 && favoured / all <= .97, 'favoured share ' + (favoured / all).toFixed(3));
  assert.ok(openers.size >= 6, 'openers: ' + [...openers]);
  assert.deepEqual([...guests].sort(), [...FORMATIONS].sort().filter(f => guests.has(f)));
  assert.ok(guests.size >= 6);
});

// The opening is the first 8 s of field time on every format (a Daily starts 20 s up the ramp
// and a sprint ramps twice as fast, so ramp time cannot mark it): hazards are kept at 60%,
// 70% on a Daily, and none are thinned after it.
test('the first 8 s fly sparse on every format: 60% of hazards, 70% on a Daily', async () => {
  const src = readFileSync(new URL('./sim.mjs', import.meta.url), 'utf8');
  const line = '  if (opening && rand(s) >= (s.course.daily ? DAILY_FILL : OPEN_FILL)) return;\n';
  assert.ok(src.includes(line));
  const dir = mkdtempSync(join(tmpdir(), 'eh13-fill-')), file = join(dir, 'engine.mjs');
  writeFileSync(file, 'export const PUTS = [];\n' + src.replace(line,
    '  const keep = !opening || rand(s) < (s.course.daily ? DAILY_FILL : OPEN_FILL);\n  PUTS.push([s.clock, opening, keep]);\n  if (!keep) return;\n'));
  let F;
  try { F = await import(pathToFileURL(file).href); } finally { rmSync(dir, { recursive: true, force: true }); }
  const share = { standard: [0, 0], Daily: [0, 0], sprint: [0, 0] };
  for (let i = 0; i < 120; i++) {
    const group = i % 3 === 0 ? 'standard' : i % 3 === 1 ? 'Daily' : 'sprint';
    const s = F.createRun(seedAt(i + 900), group === 'standard' ? 0 : DAILY(i % 6), group === 'sprint' ? { format: 'sprint' } : null);
    F.PUTS.length = 0;
    for (let t = 0; t < 16 * 60; t++) { s.alive = true; s.heat = 0; s.phase = 1; F.step(s, { boost: (s.radius < .82) !== F.isInverted(s) }); }
    for (const [clock, opening, keep] of F.PUTS) {
      assert.equal(opening, clock < 8, `${group} ${clock}`);
      if (opening) { share[group][0]++; if (keep) share[group][1]++; } else assert.ok(keep);
    }
  }
  const kept = g => share[g][1] / share[g][0];
  assert.ok(share.standard[0] > 400 && share.Daily[0] > 400 && share.sprint[0] > 400, JSON.stringify(share));
  assert.ok(Math.abs(kept('standard') - .6) < .05, 'standard ' + kept('standard').toFixed(3));
  assert.ok(Math.abs(kept('Daily') - .7) < .05, 'Daily ' + kept('Daily').toFixed(3));
  assert.ok(Math.abs(kept('sprint') - .7) < .05, 'sprint ' + kept('sprint').toFixed(3));
});

// A phase placed directly on an otherwise quiet course.
function scene(kind, light, seconds) {
  const s = createRun(77, 0, { anomalies: [] });
  s.nextCrosser = s.nextGate = s.nextPowerup = s.slotAt = s.nextBoss = 1e9;
  s.pending.push({ id: s.nextId++, kind, start: 1, end: 1 + seconds, rung: 0, direction: 1, beamChecked: -1, side0: 0, aligned: false, base: .66, step: .04, light });
  const events = [], spawned = new Set();
  fly(s, seconds + 2, r => {
    for (const e of r.events) events.push(e);
    for (const list of [r.comets, r.wells, r.mines]) for (const o of list) spawned.add(o.id);
  });
  return { s, events, spawned: spawned.size };
}
test('the light act: jets hold every other shot, flares arm every other pass, the pulsar sweeps every other cycle', () => {
  for (const light of [false, true]) {
    // Shots whose side cannot be cleared of the corridor are held in either form.
    const shots = scene('jets', light, 30).events.filter(e => e.type === 'jet-warn').map(e => e.shot);
    assert.ok(shots.length >= (light ? 1 : 2), `${light} jets ${shots}`);
    if (light) assert.ok(shots.every(k => k % 2 === 0), 'odd shot fired: ' + shots);
    else assert.ok(shots.some(k => k % 2 === 1));
    const passes = scene('flares', light, 30).events.filter(e => e.type === 'flare-warn').length;
    assert.ok(light ? passes >= 3 && passes <= 4 : passes >= 6 && passes <= 7, `${light} flare passes ${passes}`);
  }
  for (const light of [false, true]) {
    const s = createRun(77, 0, { anomalies: [] });
    s.specials.push({ id: 1, kind: 'pulsar', start: 0, end: 40, rung: 0, direction: 1, beamChecked: -1, side0: 0, aligned: false, base: .66, step: .04, light });
    s.clock = 3; assert.notEqual(specialState(s).beam, null);
    s.clock = 11; assert.equal(specialState(s).beam === null, light, 'odd cycle');
    s.specials[0].kind = 'tide';
    s.clock = 3; assert.equal(specialState(s).gravity, light ? 1 : 1.15, 'tide surge length');
    s.clock = 2; assert.equal(specialState(s).gravity, 1.15);
  }
});
test('the light act brings comets, wells and mines sparser', () => {
  for (const kind of ['comets', 'wells', 'mines']) {
    const normal = scene(kind, false, 40).spawned, light = scene(kind, true, 40).spawned;
    // A well lives about 6 s, so the normal 6-8 s rhythm and the light 10-12 s one differ least.
    assert.ok(light > 0 && light < normal * (kind === 'wells' ? 1 : .75), `${kind}: light ${light}, normal ${normal}`);
  }
});
