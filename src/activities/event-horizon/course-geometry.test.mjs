import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRun } from './sim.mjs';
import {
  ENGINE, laneToGeo, courseLook, drawRadius, laneMarks, multiplierAt, laneForMultiplier, mirrorX, mirrorAnchor, mirrorAlign,
  polarPoint, polarDistance, flareRegion, jetRegion, hotLaneRegion, bodyRegion, pilotTouches, flareEta, wellPull, runKey,
  courseFxSettings, COURSE_TIERS,
} from './course-geometry.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const simSource = fs.readFileSync(path.join(here, 'sim.mjs'), 'utf8');
const close = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

// ---- Constants: the presentation copy must match the engine source --------------------
test('ENGINE constants match the values in sim.mjs', () => {
  const num = name => {
    const m = simSource.match(new RegExp(`\\b${name} = ([^,;]+)[,;]`));
    assert.ok(m, `${name} not found in sim.mjs`);
    return Function('TAU', 'PI', `return ${m[1]}`)(Math.PI * 2, Math.PI);
  };
  for (const name of ['LANE_MIN', 'LANE_MAX', 'HULL', 'FLARE_HALF', 'FLARE_SPEED', 'HOT_HALF', 'COMET_ANGLE', 'COMET_SPEED', 'COMET_HOT', 'MAGNET_POWERUP']) {
    assert.ok(close(ENGINE[name], num(name)), `${name}: ${ENGINE[name]} vs ${num(name)}`);
  }
  // Inline numbers the engine does not name: assert the exact source fragments exist.
  const fragments = [
    'Math.abs(m.angle) < .45 && polarDist(m.radius, R, m.angle) < m.size + HULL',           // CONTACT_ANGLE
    `w.angle < ${String(ENGINE.WELL_PULL_TO).replace(/^0/, '')} && w.angle > ${String(ENGINE.WELL_PULL_FROM).replace(/^-0/, '-')}`,
    `d < ${String(ENGINE.WELL_PULL_RANGE).replace(/^0/, '')} && d > -${String(ENGINE.WELL_PULL_RANGE).replace(/^0/, '')}`,
  ];
  for (const f of fragments) assert.ok(simSource.includes(f), `sim.mjs no longer contains: ${f}`);
  assert.equal(ENGINE.CONTACT_ANGLE, .45);
});

// ---- Look and lane mapping ---------------------------------------------------------------
test('white-hole mapping is its own inverse and flips the deadly edge outward', () => {
  for (const lane of [.465, .6, .8, 1.065]) {
    assert.ok(close(laneToGeo(laneToGeo(lane, true), true), lane));
    assert.equal(laneToGeo(lane, false), lane);
  }
  assert.ok(close(laneToGeo(ENGINE.LANE_MIN, true), ENGINE.LANE_MAX));
  const normal = laneMarks({ whitehole: false, heatEdge: .66 }), white = laneMarks({ whitehole: true, heatEdge: .66 });
  assert.ok(normal.deadly < normal.safe && white.deadly > white.safe, 'deadly edge is inner normally, outer on a white hole');
  assert.ok(close(white.deadly, ENGINE.LANE_MAX) && close(white.safe, ENGINE.LANE_MIN));
  assert.ok(close(white.heatEdge, laneToGeo(.66, true)));
  for (const band of white.bands) assert.ok(close(band.radius, laneToGeo(laneForMultiplier(band.multiplier), true)));
  for (const m of [2, 3, 4]) assert.ok(close(multiplierAt(laneForMultiplier(m)), m));
});

test('pilot is drawn at the engine radius; lobby is neutral', () => {
  const run = createRun(5, 0, { anomalies: ['whitehole'] });
  run.radius = .6;
  assert.ok(close(drawRadius(run, 'playing'), 1.53 - .6));
  assert.equal(drawRadius(run, 'intro'), .6);
  const look = courseLook(run, 'playing');
  assert.equal(look.whitehole, true);
  assert.equal(courseLook(run, 'intro').whitehole, false);
  const retro = createRun(42);
  assert.equal(courseLook(retro, 'intro').mirror, false, 'the lobby dummy run is a retro course but the lobby is not mirrored');
  assert.equal(courseLook(createRun(7, 0, { anomalies: ['retro'] }), 'playing').mirror, true);
  assert.equal(courseLook(retro, 'intro', { sector: 3 }).sector, 3, 'a Daily course supplies the lobby sector');
});

test('mirroring moves positions, not glyphs', () => {
  assert.equal(mirrorX(100, 300, true), 500);
  assert.equal(mirrorX(100, 300, false), 100);
  assert.equal(mirrorAnchor(0, true), 1);
  assert.equal(mirrorAnchor(.5, true), .5);
  assert.equal(mirrorAlign('left', true), 'right');
  assert.equal(mirrorAlign('center', true), 'center');
  assert.equal(mirrorAlign('left', false), 'left');
});

test('polar points: angle 0 is straight above the hole, positive angles to the right', () => {
  const g = { cx: 100, cy: 100, r: 50 };
  const top = polarPoint(g, 1, 0), right = polarPoint(g, 1, Math.PI / 2);
  assert.ok(close(top.x, 100) && close(top.y, 50));
  assert.ok(close(right.x, 150) && close(right.y, 100));
  assert.ok(close(polarDistance(.8, .8, 0), 0));
});

test('per-run memory never reads the stripped spectator fields', () => {
  const run = createRun(9);
  const stripped = { ...JSON.parse(JSON.stringify(run)), seed: 0, rng: 0 };
  delete stripped.plan; delete stripped.knots; delete stripped.reserve;
  assert.equal(runKey(stripped), runKey(run));
});

test('tier settings: low is the cheapest readable tier; reduced effects stop pulsing', () => {
  assert.equal(COURSE_TIERS.low.shaders, false);
  assert.equal(COURSE_TIERS.low.lit, false);
  assert.ok(COURSE_TIERS.low.particles <= COURSE_TIERS.medium.particles);
  assert.equal(courseFxSettings('ultra', true).pulse, false);
  assert.ok(courseFxSettings('ultra', true).particles <= 8);
  assert.equal(courseFxSettings('unknown').shaders, COURSE_TIERS.high.shaders);
});

test('flare and jet bands from sampled states', () => {
  const flare = { id: 1, angle: .05, from: .265, to: .6, armed: true };
  const region = flareRegion(flare);
  assert.ok(pilotTouches(region, .55) && pilotTouches(region, .6 + ENGINE.HULL - .001));
  assert.ok(!pilotTouches(region, .6 + ENGINE.HULL + .001));
  assert.ok(!pilotTouches({ ...region, angle: .3 }, .5), 'outside the cone');
  assert.ok(pilotTouches({ ...region, angle: Math.PI * 2 - .1 }, .5), 'cone wraps through TAU');
  assert.equal(flareRegion({ ...flare, armed: false }).lethal, false);
  assert.equal(flareEta({ ...flare, angle: Math.PI * 2 - .05 }), 0);
  assert.ok(close(flareEta({ ...flare, angle: 1.14 }), 1 / ENGINE.FLARE_SPEED));
  assert.equal(jetRegion({ id: 1, side: -1, mode: 'idle' }), null);
  const jet = jetRegion({ id: 1, shot: 1, side: 1, from: .8, to: 1.265, mode: 'warn', eta: 1 });
  assert.equal(jet.lethal, false);
  assert.ok(pilotTouches(jet, .79) && !pilotTouches(jet, .77));
  const well = { radius: .7, angle: .2, size: .05 };
  assert.equal(wellPull(well, { radius: .6, rules: {} }), 1);
  assert.equal(wellPull(well, { radius: .8, rules: {} }), -1);
  assert.equal(wellPull({ ...well, angle: 1 }, { radius: .6, rules: {} }), 0);
});

// ---- Geometry audit against the real engine ----------------------------------------------
// A test-only copy of sim.mjs reports every hazard contact (and hot-lane tick) with the
// entity involved, and never kills the pilot, so long varied runs can be sampled. Each
// engine hit must lie inside the drawn region; each untouched, live hazard that the pilot
// is clearly inside of (by a margin) would be a drawing that lies.
async function auditEngine() {
  let src = simSource.replace(/function die\(s, cause\) \{[^\n]*\n/, 'function die(s, cause) { return false; }\n');
  const hook = (v, kind) => [`{ ${v}.checked = true; contact(`, `{ ${v}.checked = true; globalThis.__hit?.(s, '${kind}', ${v}); contact(`];
  for (const [v, kind] of [['m', 'mine'], ['w', 'well'], ['c', 'comet'], ['f', 'flare'], ['j', 'jet']]) {
    const [a, b] = hook(v, kind);
    assert.ok(src.includes(a), `audit hook for ${kind} no longer matches sim.mjs`);
    src = src.replaceAll(a, b);
  }
  const hot = 'if (a[i].hot > 0 && Math.abs(a[i].radius - R) < HOT_HALF + HULL) return true;';
  assert.ok(src.includes(hot), 'audit hook for hot lanes no longer matches sim.mjs');
  src = src.replace(hot, 'if (a[i].hot > 0 && Math.abs(a[i].radius - R) < HOT_HALF + HULL) { globalThis.__hit?.(s, "hot", a[i], R); return true; }');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eh-audit-'));
  const file = path.join(dir, 'sim-audit.mjs');
  fs.writeFileSync(file, src);
  try { return await import(pathToFileURL(file).href); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
function regionsFor(s) {
  const out = [];
  const flare = flareRegion(s.flare);
  if (flare?.lethal && !s.flare.checked) out.push(flare);
  const jet = jetRegion(s.jets);
  if (jet?.lethal && !s.jets.checked) out.push(jet);
  for (const [list, kind] of [[s.mines, 'mine'], [s.wells, 'well'], [s.comets, 'comet']]) {
    for (const e of list ?? []) if (!e.checked && !(kind === 'comet' && e.warning > 0)) out.push(bodyRegion(e, kind));
  }
  return out;
}

test('geometry audit: engine hits are inside the drawn regions, clear misses are not', async () => {
  const sim = await auditEngine();
  const { pilotRadius } = sim;
  const hits = {}, misses = {}, problems = [];
  globalThis.__hit = (s, kind, e, R = pilotRadius(s)) => {
    const region = kind === 'flare' ? flareRegion(e) : kind === 'jet' ? jetRegion(e) : kind === 'hot' ? hotLaneRegion(e) : bodyRegion(e, kind);
    // Exact: the engine's own test and the drawn region agree with zero tolerance.
    if (!pilotTouches(region, R, 0)) problems.push(`${kind} hit outside drawn region at R=${R.toFixed(3)} ${JSON.stringify(region)}`);
    hits[kind] = (hits[kind] ?? 0) + 1;
  };
  try {
    const courses = [
      [7, null], [3, null], [6, null], [49, null], [2, null], [32, null],
      [5, { anomalies: ['whitehole'] }], [6, { anomalies: ['whitehole'] }], [3, { anomalies: ['whitehole', 'retro'] }],
      [49, { anomalies: ['whitehole', 'heavy'] }], [2, { anomalies: ['whitehole'] }], [7, { anomalies: ['whitehole'] }],
    ];
    for (const [seed, override] of courses) {
      const s = sim.createRun(seed, 0, override);
      for (let i = 0; i < 60 * 150; i++) {
        // A wandering pilot: drifts through every lane so it meets hazards from all sides.
        const target = .62 + .4 * Math.sin(i / 97 + seed) * Math.sin(i / 251);
        const lane = s.radius + s.velocity * .2;
        sim.step(s, { boost: (lane < target) !== sim.isInverted(s) });
        const R = pilotRadius(s);
        for (const region of regionsFor(s)) {
          if (!pilotTouches(region, R, .004)) continue; // clearly inside (sampled after the tick)
          // Clearly inside a live region yet the engine did not register a contact.
          misses[region.kind] = (misses[region.kind] ?? 0) + 1;
          problems.push(`${region.kind} drawn over the pilot without a hit at R=${R.toFixed(3)} ${JSON.stringify(region)}`);
        }
      }
    }
  } finally { delete globalThis.__hit; }
  console.log('audit hits by kind', hits, 'false-danger samples', misses);
  assert.deepEqual(problems.slice(0, 5), []);
  for (const kind of ['flare', 'jet', 'mine', 'well', 'comet', 'hot']) assert.ok(hits[kind] > 0, `audit never exercised ${kind}`);
});
