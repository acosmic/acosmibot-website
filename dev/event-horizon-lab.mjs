// Development-only lab for the v13 entity layer. Mounts the real flight renderer (WebGL)
// or the Canvas 2D fallback with a real v13 run, and lets you pick seed / flags /
// overrides, jump to a phase, pause, single-step, and switch renderer, tier, reduced
// effects, mirror and sector. Not a production entry point (see rollupOptions.input in
// vite.config.ts); open /dev/event-horizon-lab.html on the dev server.
//
// "Deaths ignored" runs a lab-only copy of sim.mjs whose die() returns false (patched
// from the source text at load time; sim.mjs itself is never edited). Cheats mutate the
// lab's own run (timers, shield) and exist only here. URL: ?seed=&flags=&anomalies=a,b&
// format=&ship=&jump=&tier=&renderer=&clean=1&w=&h=
import { createRun as realCreateRun, step as realStep, specialState, DT, isInverted, ANOMALIES } from '../src/activities/event-horizon/sim.mjs';
import simSource from '../src/activities/event-horizon/sim.mjs?raw';
import { createInterpolator, tickAlpha } from '../src/activities/event-horizon/interp.mjs';
import { createFlightRenderer } from '../src/activities/event-horizon/pixi-renderer.mjs';
import { flightCamera, rocketSize, obstacleSize } from '../src/activities/event-horizon/camera.mjs';
import { seasonTheme, paintBackdrop, hazardRotation } from '../src/activities/event-horizon/seasonal.mjs';
import { riderArt } from '../src/activities/event-horizon/rocket-art.mjs';
import { drawBlackHole } from '../src/activities/event-horizon/black-hole.mjs';
import { drawObjectArt } from '../src/activities/event-horizon/object-art.mjs';
import { drawSpecial, phaseBlock } from '../src/activities/event-horizon/phases-fx.mjs';
import { drawDarkn1de, POSE_NAMES, holeTextFor } from '../src/activities/event-horizon/darkn1de-fx.mjs';
import { tideStrength } from '../src/activities/event-horizon/tide-fx.mjs';
import { beginCanvasWorld, drawCourseLanes, drawCourseCanvas } from '../src/activities/event-horizon/canvas-course.mjs';
import { drawRadius, polarPoint } from '../src/activities/event-horizon/course-geometry.mjs';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
if (params.get('clean') === '1') document.body.classList.add('clean');

// Immortal engine: same file, die() returns false. The fallback is the real engine.
const DIE = /function die\(s, cause\) \{[^\n]*\n/;
let immortal = null;
if (DIE.test(simSource)) {
  const patched = simSource.replace(DIE, 'function die(s, cause) { return false; }\n');
  immortal = await import(/* @vite-ignore */ URL.createObjectURL(new Blob([patched], { type: 'text/javascript' })));
} else console.warn('lab: die() not found; deaths cannot be ignored');
const engine = () => ($('immortal').checked && immortal) ? immortal : { createRun: realCreateRun, step: realStep };

// ---- Controls -------------------------------------------------------------------------
$('anomalies').innerHTML = ANOMALIES.map(id => `<label><input type="checkbox" value="${id}" /> ${id}</label>`).join('');
for (const [key, id] of [['seed', 'seed'], ['tier', 'tier'], ['renderer', 'renderer'], ['format', 'format'], ['ship', 'ship']]) if (params.has(key)) $(id).value = params.get(key);
if (params.has('flags')) { const f = +params.get('flags'); $('daily').checked = !!(f & 1); $('weekday').value = String((f >>> 1) & 7); }
if (params.has('anomalies')) {
  $('override').checked = true;
  const want = params.get('anomalies').split(',').filter(Boolean);
  for (const box of $('anomalies').querySelectorAll('input')) box.checked = want.includes(box.value);
}

// ---- Stage ------------------------------------------------------------------------------
const glCanvas = $('gl'), c2d = $('c2d'), ctx = c2d.getContext('2d');
let width = 0, height = 0, ratio = 1, camera = null, backdrop = null, stars = [], holeCache = null;
let season = 'classic', reduced = false;
const gpu = await createFlightRenderer(glCanvas, {});
const darkImages = Object.fromEntries(POSE_NAMES.map(name => { const image = new Image(); image.src = `/activities/event-horizon/assets/darkn1de-${name}.webp`; return [name, image]; }));
const rocket = new Image(); rocket.src = `/activities/event-horizon/assets/${riderArt(seasonTheme(season).rider).src}`;

function resize() {
  width = params.has('w') ? +params.get('w') : innerWidth; height = params.has('h') ? +params.get('h') : innerHeight;
  camera = flightCamera(width, height); holeCache = null;
  ratio = Math.min(devicePixelRatio || 1, reduced ? 1.25 : 2);
  for (const c of [glCanvas, c2d]) { c.style.width = `${width}px`; c.style.height = `${height}px`; }
  c2d.width = Math.round(width * ratio); c2d.height = Math.round(height * ratio);
  stars = Array.from({ length: reduced ? 90 : 230 }, (_, i) => ({ x: Math.sin(i * 93.13) * .5 + .5, y: Math.cos(i * 17.47) * .5 + .5,
    size: .4 + (i % 4) * .35, phase: i * .84, layer: 1 + i % 3 }));
  backdrop = document.createElement('canvas'); backdrop.width = Math.ceil(width); backdrop.height = Math.ceil(height);
  paintBackdrop(backdrop.getContext('2d'), width, height, season);
  gpu.resize({ width, height, ratio, deviceRatio: devicePixelRatio || 1, camera, reduced, backdrop, stars, season });
  gpu.setQuality({ tier: $('tier').value, scale: 1 });
}
addEventListener('resize', resize);

// ---- Run --------------------------------------------------------------------------------
let run = null, paused = false, acc = 0, t = 0, last = performance.now(), boostHeld = false;
const interp = createInterpolator();
function flags() { return $('daily').checked ? 1 | (+$('weekday').value << 1) : 0; }
function override() {
  const o = {};
  if ($('override').checked) o.anomalies = [...$('anomalies').querySelectorAll('input:checked')].map(b => b.value);
  if ($('format').value) o.format = $('format').value;
  if ($('ship').value !== '') o.ship = +$('ship').value;
  return Object.keys(o).length ? o : null;
}
function createRun() {
  run = engine().createRun(+$('seed').value >>> 0, flags(), override());
  interp.reset(); acc = 0;
  $('mirror').checked = !!run.course.mirror;
  applyLook();
  return run.course;
}
function applyLook() {
  if (!run) return;
  // Look-only course fields (the sim never reads them): lab overrides.
  const course = { ...run.course, mirror: $('mirror').checked };
  if ($('sector').value !== '') course.sector = +$('sector').value;
  run.course = course;
}
function input(s) {
  const target = +$('target').value, want = s.radius + s.velocity * .25 < target;
  return { boost: isInverted(s) ? !want : want, dash: $('phase').checked && s.energy >= 100 };
}
function tick(s = run, cheatDash = false) {
  const i = input(s); if (cheatDash) i.dash = true;
  interp.capture(s); engine().step(s, i); boostHeld = i.boost;
}

// Jump: step the sim (with the autopilot) until the requested thing is on screen.
const active = (s, kind) => s.specials.some(p => p.kind === kind);
const JUMPS = {
  flares: s => s.flare?.armed && s.flare.to > s.flare.from && s.flare.angle < 1.4,
  jets: s => s.jets?.mode === 'warn' && s.jets.eta < .8,
  wells: s => s.wells.length && s.wells[0].angle < .9,
  rift: s => s.portals.length && s.portals[0].angle < .8,
  comets: s => s.comets.some(c => c.warning > 0 && c.warning < .7),
  mines: s => s.mines.length && s.mines[0].angle < 1.5,
  convoy: s => active(s, 'convoy') && s.clock > s.specials[0].start + 6,
  tide: s => active(s, 'tide') && s.clock > s.specials[0].start + 3,
  pulsar: s => active(s, 'pulsar') && specialState(s).beam !== null && specialState(s).beam > .55,
  gate: s => s.gates.length && s.gates[0].angle < .75,
  powerup: s => s.powerups.length && s.powerups[0].angle < .7,
  crystal: s => s.objects.some(o => o.type === 'crystal' && o.angle < .8 && o.angle > .3),
  boss: s => s.darkStage === 1 && s.clock > s.darkArrivedAt + 4,
  breach: s => s.darkStage === 2 && s.clock > s.breachAt + 4,
};
function jump(kind) {
  if (!run) createRun();
  const s = run, limit = s.tick + 60 * 600;
  const done = predicate => { while (s.tick < limit && !predicate(s)) tick(s); return predicate(s); };
  let ok;
  if (kind === 'pairs' || kind === 'stress') {
    ok = done(x => x.darkStage === 2 && x.clock > x.breachAt + 3);
    if (ok && kind === 'pairs') {
      s.resonance = 10; tick(s, true);           // lab cheat: a Resonance Pulse defeats him
      ok = done(x => x.specials.length === 2 && x.clock > x.specials[1].start + 4);
    } else if (ok) {
      // Busiest frame we can build: the Breachstorm plus two field phases at once.
      for (const k of (params.get('stress') ?? 'flares,comets').split(',')) {
        s.pending.push({ id: s.nextId++, kind: k, start: s.clock, end: s.clock + 120, rung: 0, direction: 1, beamChecked: -1, side0: 0, aligned: false, base: .66, step: .04 });
      }
      ok = done(x => x.specials.length >= 2 && x.clock > x.specials.at(-1).start + 5);
    }
  } else ok = done(JUMPS[kind] ?? (() => true));
  interp.reset();
  $('jumpStatus').textContent = ok ? `t=${s.time.toFixed(1)}s` : 'not reached';
  return { ok, time: s.time, clock: s.clock, kinds: s.specials.map(p => p.kind), darkStage: s.darkStage };
}
function cheat(name) {
  const s = run;
  if (name === 'magnet' || name === 'double') s.timers[name] = 8;
  if (name === 'slow') s.timers.slow = 5;
  if (name === 'shield') s.shield = 1;
  if (name === 'break') { s.shield = 0; s.guard = .6; }
  if (name === 'charge') s.energy = 100;
}

// What a watcher receives from the relay: a JSON snapshot without the planner internals
// and the Daily seed (plan, knots, reserve removed; seed and rng zeroed; no events). Here
// they are removed outright and every read of them is counted (__lab.forbiddenReads), so
// the lab proves the renderers never depend on them.
const FORBIDDEN = new Set(['seed', 'rng', 'plan', 'knots', 'reserve']);
const forbiddenReads = {};
function spectatorSnapshot(s) {
  const copy = JSON.parse(JSON.stringify(s));
  for (const key of FORBIDDEN) delete copy[key];
  copy.events = [];
  return new Proxy(copy, { get(target, key) { if (FORBIDDEN.has(key)) forbiddenReads[key] = (forbiddenReads[key] ?? 0) + 1; return target[key]; } });
}

// ---- Canvas fallback (mirrors game.mjs's Canvas pass, minus HUD and juice) --------------
function drawCanvas(view, mode, dt) {
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.save();
  ctx.drawImage(backdrop, 0, 0, width, height);
  for (const star of stars) { ctx.globalAlpha = .35 + star.layer * .11; ctx.fillStyle = '#bfe6ff'; ctx.fillRect(star.x * width, star.y * height, star.size, star.size); }
  ctx.globalAlpha = 1;
  const look = beginCanvasWorld(ctx, camera, view, mode);
  drawBlackHole(ctx, t, camera, reduced, holeCache ??= {}, { lane: false }, tideStrength(view, reduced), view.time, seasonTheme(season).hole);
  const holeText = mode !== 'intro' ? holeTextFor({ g: camera, run: view, reduced, phase: phaseBlock(view, specialState(view)) }) : null;
  drawCourseLanes(ctx, camera, look, { arc: holeText?.arc ?? true });
  if (mode !== 'intro') {
    for (const o of [...view.objects, ...view.crossers]) {
      const p = o.type === 'crosser' ? { x: camera.cx + o.x * camera.r, y: camera.cy + o.y * camera.r } : polarPoint(camera, o.radius, o.angle);
      if (o.type === 'crosser' && o.warning > 0) continue;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(hazardRotation(o, season)); drawObjectArt(ctx, o, obstacleSize(camera.r, o.size), reduced, season); ctx.restore();
    }
    drawCourseCanvas(ctx, camera, view, mode, t, reduced);
    drawDarkn1de(ctx, camera, view, darkImages, reduced, null, holeText);
    drawSpecial(ctx, camera, view, specialState(view), reduced, true, season, holeText);
  }
  const p = polarPoint(camera, drawRadius(view, mode), 0), size = rocketSize(camera.r);
  ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.PI * .23 - view.velocity * .6);
  if (rocket.complete && rocket.naturalWidth) ctx.drawImage(rocket, -size / 2, -size / 2, size, size);
  ctx.restore();
  ctx.restore();
}

// ---- Frame loop ---------------------------------------------------------------------------
const frames = [], costs = [];
let sampling = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const elapsed = Math.min(.1, (now - last) / 1000); last = now;
  const mode = $('lobby').checked ? 'intro' : 'playing';
  if (!run) return;
  if (!paused && mode !== 'intro') {
    acc += elapsed * +$('speed').value;
    while (acc >= DT) { tick(); acc -= DT; }
  }
  t += elapsed;
  if (mode === 'intro') run.radius = .83 + Math.sin(t * .7) * .025;
  let view = paused || mode === 'intro' ? run : interp.view(run, tickAlpha(acc, DT));
  if ($('spectator').checked && mode !== 'intro') view = spectatorSnapshot(run);
  const started = performance.now();
  if ($('renderer').value === 'canvas') drawCanvas(view, mode, elapsed);
  else gpu.render({ run: view, mode, watching: false, boost: boostHeld, flying: mode !== 'intro', t, dt: elapsed, frameMs: elapsed * 1000,
    phase: specialState(view), particles: [], comboUntil: 0, comboText: '', comboTitle: '', rocket, darkImages, juice: null, death: null, season,
    course: mode === 'intro' && $('sector').value !== '' ? { sector: +$('sector').value } : null });
  if (sampling > now) { frames.push(elapsed * 1000); costs.push(performance.now() - started); }
  showCounts(view);
}
function showCounts(s) {
  const n = k => (s[k] ?? []).length;
  $('counts').textContent = [
    `t ${s.time.toFixed(1)}s  clock ${s.clock.toFixed(1)}  tick ${s.tick}  alive ${s.alive}  ${gpu.tier}`,
    `course ${s.course.format} ship ${s.course.ship} sector ${s.course.sector} [${s.course.anomalies.join(',')}]${s.course.mirror ? ' mirror' : ''}`,
    `phases ${s.specials.map(p => p.kind).join('+') || '-'}  dark ${s.darkStage}`,
    `objects ${n('objects')} crossers ${n('crossers')} attacks ${n('attacks')}`,
    `gates ${n('gates')} powerups ${n('powerups')} mines ${n('mines')} wells ${n('wells')}`,
    `portals ${n('portals')} comets ${n('comets')} crystals ${s.objects.filter(o => o.type === 'crystal').length}`,
    `flare ${s.flare ? (s.flare.armed ? `armed ${s.flare.from.toFixed(2)}-${s.flare.to.toFixed(2)}` : 'idle') : '-'}  jets ${s.jets ? `${s.jets.mode} ${s.jets.side}` : '-'}`,
    `radius ${s.radius.toFixed(3)} heat ${s.heat.toFixed(0)} shield ${s.shield} timers ${Object.entries(s.timers).filter(([, v]) => v > 0).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(' ') || '-'}`,
  ].join('\n');
}
const pct = (list, q) => { const s = [...list].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0; };

// ---- Wiring ----------------------------------------------------------------------------------
$('create').onclick = () => createRun();
$('jump').onclick = () => jump($('jumpKind').value);
$('pause').onclick = () => { paused = !paused; $('pause').textContent = paused ? 'Resume' : 'Pause'; };
$('step').onclick = () => { paused = true; tick(); interp.reset(); };
$('step10').onclick = () => { paused = true; for (let i = 0; i < 10; i++) tick(); interp.reset(); };
for (const b of document.querySelectorAll('[data-cheat]')) b.onclick = () => cheat(b.dataset.cheat);
$('tier').onchange = () => gpu.setQuality({ tier: $('tier').value, scale: 1 });
$('renderer').onchange = () => { const canvas = $('renderer').value === 'canvas'; glCanvas.hidden = canvas; c2d.hidden = !canvas; };
$('reduced').onchange = () => { reduced = $('reduced').checked; resize(); };
$('season').onchange = () => { season = $('season').value; resize(); };
$('mirror').onchange = applyLook; $('sector').onchange = applyLook;
addEventListener('keydown', e => { if (e.key === 'h' || e.key === 'H') document.body.classList.toggle('clean'); if (e.key === ' ') $('pause').click(); });

resize();
createRun();
$('renderer').onchange();
if (params.has('jump')) jump(params.get('jump'));
requestAnimationFrame(frame);

// Automation hook for headless QA (CDP Runtime.evaluate).
window.__lab = {
  create(options = {}) {
    if ('seed' in options) $('seed').value = options.seed;
    if ('daily' in options) $('daily').checked = options.daily;
    if ('weekday' in options) $('weekday').value = options.weekday;
    if ('format' in options) $('format').value = options.format ?? '';
    if ('ship' in options) $('ship').value = options.ship ?? '';
    if ('anomalies' in options) {
      $('override').checked = !!options.anomalies;
      for (const box of $('anomalies').querySelectorAll('input')) box.checked = (options.anomalies ?? []).includes(box.value);
    }
    if ('immortal' in options) $('immortal').checked = options.immortal;
    return createRun();
  },
  jump, cheat,
  set(options = {}) {
    for (const [key, value] of Object.entries(options)) {
      const node = $(key);
      if (!node) continue;
      if (node.type === 'checkbox') node.checked = !!value; else node.value = String(value);
      node.onchange?.();
    }
  },
  pause(on = true) { paused = on; },
  step(n = 1) { for (let i = 0; i < n; i++) tick(); interp.reset(); },
  run: () => run,
  stats: () => gpu.stats(),
  forbiddenReads: () => ({ ...forbiddenReads }),
  // Real WebGL context loss and restore (WEBGL_lose_context) for the robustness checks.
  loseContext() { const gl = glCanvas.getContext('webgl2') ?? glCanvas.getContext('webgl'); const ext = gl?.getExtension('WEBGL_lose_context'); window.__labLose = ext; ext?.loseContext(); return !!ext; },
  restoreContext() { window.__labLose?.restoreContext(); return !!window.__labLose; },
  renderer: () => gpu,
  // Frame intervals and render-call CPU time over `seconds`.
  async perf(seconds = 8) {
    frames.length = costs.length = 0; sampling = performance.now() + seconds * 1000;
    await new Promise(r => setTimeout(r, seconds * 1000 + 50));
    return { frames: frames.length, intervalMedian: pct(frames, .5), intervalP95: pct(frames, .95), renderMedian: pct(costs, .5), renderP95: pct(costs, .95), tier: gpu.tier };
  },
};
