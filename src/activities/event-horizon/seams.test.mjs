// Integration seams of v13: where the pilot is drawn on special courses, the words the
// renderers draw on them, the in-hole text layout, the victory lap and the lobby look.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRun, step, pilotRadius, specialState } from './sim.mjs';
import { drawRadius, polarPoint, courseLook, edgeDeath, ENGINE } from './course-geometry.mjs';
import { drawCourseCanvas, beginCanvasWorld } from './canvas-course.mjs';
import { controlCopy, phaseTag, LANE_COPY } from './course-copy.mjs';
import { holeTextLayout, phaseBlock } from './phases-fx.mjs';
import { holeTextFor, bossCaption } from './darkn1de-fx.mjs';
import { won, createVictoryClock, victoryPose } from './juice.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = name => fs.readFileSync(path.join(here, name), 'utf8');
const white = () => createRun(5, 0, { anomalies: ['whitehole'] });

// ---- 1. Pilot placement ------------------------------------------------------------------
// Every module that draws something at the pilot. A raw lane read (`run.radius`) in any of
// them places the ship, a burst or an aura at the mirrored lane on a white-hole course.
// The only allowed reads are the listed lane-meaning ones (the lobby's own bob, the well
// pull and edge-death rules, which compare lanes with lanes).
const DRAW_PATHS = ['game.mjs', 'pixi-renderer.mjs', 'juice.mjs', 'pixi-object-fx.mjs', 'darkn1de-fx.mjs', 'pixi-darkn1de.mjs',
  'pixi-course.mjs', 'canvas-course.mjs', 'pixi-trail.mjs', 'phases-fx.mjs', 'black-hole.mjs', 'playback.mjs', 'course-geometry.mjs'];
const LANE_READS = {
  'game.mjs': [/run\.radius=\.83\+Math\.sin\(visualTime\*\.7\)\*\.025/g],                 // lobby bob (writes the dummy run)
  'course-geometry.mjs': [/return run\.radius;/g, /- run\.radius;/g, /run\.radius < ENGINE\.LANE_MIN/g], // drawRadius (lobby), wellPull, edgeDeath
};
test('no draw path places the pilot from the raw lane value', () => {
  for (const file of DRAW_PATHS) {
    let source = read(file);
    for (const allowed of LANE_READS[file] ?? []) source = source.replace(allowed, '');
    const hits = source.match(/\b(run|state|s|view|snap|sim|watched)\.radius\b/g) ?? [];
    assert.deepEqual(hits, [], `${file} reads the pilot's lane for placement; use drawRadius(run, mode) or pilotRadius(run)`);
  }
});

test('drawRadius mirrors the lane on a white-hole course and is the lane elsewhere', () => {
  const s = white();
  for (let i = 0; i < 120; i++) step(s, { boost: i % 3 === 0 });
  assert.ok(Math.abs(drawRadius(s, 'playing') - (1.53 - s.radius)) < 1e-12);
  assert.notEqual(drawRadius(s, 'playing'), s.radius);
  const plain = createRun(5, 0, { anomalies: [] });
  assert.equal(drawRadius(plain, 'playing'), plain.radius);
});

// A recording 2D context: every arc is stored with the transform in force.
function recorder() {
  const arcs = [], stack = [];
  let m = { a: 1, d: 1, e: 0, f: 0 };
  const gradient = { addColorStop() {} };
  const ctx = {
    canvas: { width: 1280, height: 800 },
    getTransform: () => ({ ...m }),
    save() { stack.push({ ...m }); }, restore() { m = stack.pop() ?? m; },
    translate(x, y) { m = { ...m, e: m.e + m.a * x, f: m.f + m.d * y }; },
    scale(x, y) { m = { ...m, a: m.a * x, d: m.d * y }; },
    arc(x, y, r) { arcs.push({ x: m.e + m.a * x, y: m.f + m.d * y, r: Math.abs(m.a) * r }); },
    createRadialGradient: () => gradient, createLinearGradient: () => gradient, measureText: () => ({ width: 10 }),
  };
  return { arcs, ctx: new Proxy(ctx, { get: (t, k) => k in t ? t[k] : () => {}, set: (t, k, v) => { t[k] = v; return true; } }) };
}
test('the Canvas fallback draws every ship effect around the drawn pilot on a white-hole course', () => {
  const s = white();
  for (let i = 0; i < 90; i++) step(s, { boost: i % 2 === 0 });
  s.shield = 1; s.timers.magnet = 5; s.timers.slow = 3; s.timers.double = 4;
  const g = { cx: 640, cy: 588, r: 448 }, { arcs, ctx } = recorder();
  beginCanvasWorld(ctx, g, s, 'playing');
  drawCourseCanvas(ctx, g, s, 'playing', 1, true);
  const drawn = polarPoint(g, pilotRadius(s), 0), lane = polarPoint(g, s.radius, 0);
  const at = p => arcs.filter(a => Math.abs(a.x - p.x) < .01 && Math.abs(a.y - p.y) < .01 && a.r > 1);
  assert.ok(at(drawn).length >= 5, `ship rings at the drawn pilot: ${at(drawn).length}`);
  assert.equal(at(lane).length, 0, 'nothing is drawn at the raw lane position');
});

test('a lobby, a flight being prepared and a watcher before the first frame show the lobby look', () => {
  const lobbyRun = createRun(42); // the lobby dummy happens to be a retro course
  assert.equal(courseLook(lobbyRun, 'playing').mirror, true);
  for (const mode of ['intro', 'preparing']) assert.equal(courseLook(lobbyRun, mode).mirror, false, mode);
  assert.equal(courseLook(lobbyRun, 'watching', null, true).mirror, false);
  // The Daily's sector shows in the lobby when it is supplied.
  assert.equal(courseLook(lobbyRun, 'intro', { sector: 5 }).sector, 5);
  assert.equal(courseLook(lobbyRun, 'intro', null).sector, 0);
});

test('edge deaths are told apart from hits by geometry, not by the cause text', () => {
  const s = createRun(3, 0, { anomalies: [] });
  for (let i = 0; i < 2000 && s.alive; i++) step(s, { boost: false });
  assert.equal(s.alive, false);
  assert.equal(edgeDeath(s), 'in');
  const w = white();
  for (let i = 0; i < 2000 && w.alive; i++) step(w, { boost: false });
  assert.equal(w.alive, false);
  assert.equal(edgeDeath(w), 'out');
  assert.equal(edgeDeath(createRun(3)), null);
});

// ---- 2. Words on special courses ------------------------------------------------------------
test('in-world cues follow the white hole and inversion', () => {
  const pulsar = { beam: .7, gravity: 1, kinds: ['pulsar'], kind: 'pulsar' };
  assert.equal(phaseTag(pulsar, createRun(1, 0, { anomalies: [] })), 'CLIMB OUTWARD');
  assert.equal(phaseTag(pulsar, white()), 'MOVE INWARD');
  assert.equal(controlCopy(createRun(1, 0, { anomalies: [] })).coolTag, 'BOOST TO COOL');
  assert.equal(controlCopy(white()).coolTag, 'BOOST IN TO COOL');
  assert.equal(controlCopy(createRun(1, 0, { anomalies: ['inverted'] })).coolTag, 'RELEASE TO COOL');
  assert.match(bossCaption({ darkStage: 1, rules: { whitehole: true }, course: {} })[1], /MOVE IN/);
  // No renderer hard-codes a directional cue or a lane label: the copy lives in course-copy.mjs.
  for (const file of ['pixi-renderer.mjs', 'phases-fx.mjs', 'game.mjs', 'pixi-course.mjs', 'canvas-course.mjs', 'black-hole.mjs']) {
    const source = read(file);
    for (const words of ["'CLIMB OUTWARD'", "'BOOST TO COOL'", "'HOT ORBIT · HIGH SCORE'", "'DEADLY EDGE'", "'SAFE WALL'"])
      assert.ok(!source.includes(words), `${file} hard-codes ${words}`);
  }
  assert.equal(LANE_COPY.title.white, 'WHITE HOLE');
});

// ---- 7. Text inside the hole ------------------------------------------------------------------
const rows = layout => {
  const out = [];
  if (layout.arc) out.push({ what: 'arc', top: -.30 * layout.r - 6, bottom: -.30 * layout.r + 6 });
  for (const line of layout.headline?.lines ?? []) out.push({ what: line.text, top: line.y - line.size / 2, bottom: line.y + line.size / 2 });
  if (layout.compact) out.push({ what: layout.compact.text, top: layout.compact.y - layout.compact.size / 2, bottom: layout.compact.y + layout.compact.size / 2 });
  for (const [i, text] of layout.caption.text.entries()) if (text) {
    const row = i ? layout.caption.cue : layout.caption.name;
    out.push({ what: text, top: row.y - row.size / 2, bottom: row.y + row.size / 2 });
  }
  return out.sort((a, b) => a.top - b.top);
};
test('in-hole text never overlaps, from a phone to a desktop, in every combination', () => {
  const phase1 = { lines: ['STELLAR', 'FLARES'], stacked: false, cue: 'NORMAL PULL', short: 'STELLAR FLARES' };
  const phase2 = { lines: ['STELLAR FLARES', 'COMET RUN'], stacked: true, cue: 'DOUBLE PRESSURE', short: 'FLARES + COMETS' };
  const combo = { title: 'CLOSE CALL', text: '3× COMBO' };
  for (const r of [150, 180, 260, 448, 520]) for (const phase of [null, phase1, phase2]) for (const c of [null, combo])
    for (const boss of [false, true]) for (const caption of [['', ''], ['BREACHSTORM', 'RESONANCE 0/10']]) {
      const layout = holeTextLayout({ r, phase, combo: c, boss, caption });
      layout.r = r; layout.caption.text = caption;
      const list = rows(layout);
      for (let i = 1; i < list.length; i++)
        assert.ok(list[i].top >= list[i - 1].bottom - .01, `r=${r} ${list[i - 1].what} overlaps ${list[i].what}`);
      // One headline at a time, none over his art, and the compact line holds the other.
      if (boss) assert.equal(layout.headline, null);
      if (c && !boss) assert.equal(layout.headline.kind, 'combo');
      if (c && phase && !boss) assert.equal(layout.compact.kind, 'phase');
      if (boss) assert.equal(layout.arc, false);
    }
});
test('the layout reads the phase and the boss from state alone', () => {
  const s = createRun(11, 13, { format: 'bossrush' });
  for (let i = 0; i < 60 * 40 && s.alive && !s.darkStage; i++) step(s, { boost: s.radius + s.velocity * .25 < .8 });
  const block = phaseBlock(s, specialState(s));
  const layout = holeTextFor({ g: { r: 180 }, run: s, phase: block });
  assert.ok(layout.caption.name.y > 0 && layout.caption.cue.y > layout.caption.name.y);
});

// ---- 5. A completed sprint is a win --------------------------------------------------------------
test('the victory lap starts when a run completes and keeps the ship on screen', () => {
  assert.equal(won({ alive: false, cause: 'complete' }), true);
  assert.equal(won({ alive: false, cause: 'rock' }), false);
  assert.equal(won({ alive: true, cause: '' }), false);
  const clock = createVictoryClock();
  assert.equal(clock(false, 1), -1);
  assert.equal(clock(true, 2), 0);
  assert.ok(Math.abs(clock(true, 3.5) - 1.5) < 1e-12);
  const pose = victoryPose(1.5, 448);
  assert.ok(pose.dy < 0 && pose.dy > -448 * .1, 'climbs a little, stays in view');
  assert.deepEqual(victoryPose(.2, 448, true).rings, []);
  assert.equal(victoryPose(-1, 448).dy, 0);
});

// Keep ENGINE in scope for the audit's lane bound (used by edgeDeath).
test('edge death bound is the engine lane minimum', () => assert.equal(ENGINE.LANE_MIN, .465));
