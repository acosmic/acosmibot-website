// Corridor probe for Event Horizon v13 (test tooling): the fairness proof, checked by flying it.
//
// The engine commits a guaranteed corridor (s.knots: lane bands at field times, linear in
// between) and admits a hazard only if it keeps clear of that corridor, or reserves lanes
// the corridor provably can still avoid. If that proof is complete, a pilot who simply
// flies the corridor never touches anything. This module flies it on a test-only copy of
// the engine in which a contact or death is recorded instead of acted on, so one flight
// reports every hit the proof failed to prevent.
//
// The pilot: aims at the corridor 0.12 s ahead; sidesteps a homing mine after it commits
// (mines home by design and commit inside their corridor band); with `pickups` it takes
// every power-up, one gate of every trio (cycling low, middle, high) and every rift portal
// entry by aiming at that pickup's lane inside its band; fires the Resonance Pulse when ready. No Phase Shift.
// Ship flights with `ability` also fire a Breaker Shot or Ice Shield whenever it is full: the
// shot only removes hazards and the shield does not hide a contact from this probe (the hook
// below records it first), so neither can mask a hole in the proof, and a ship's ability is
// proven not to break the corridor. Phase ships never shift here (a Shift would hide hits).
//
// Each flight also counts "unproven spawns": lethal entities that appear while the
// committed corridor reaches less than the reaction time ahead, or after a planner fault.
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';

const ENGINE = process.env.EH_ENGINE || new URL('../src/activities/event-horizon/sim.mjs', import.meta.url).pathname;
const REACT = .45;

export async function loadProbeEngine(path = ENGINE) {
  let src = readFileSync(path, 'utf8');
  const die = 'function die(s, cause) {', contact = 'function contact(s, cause, grazePoints) {';
  if (!src.includes(die) || !src.includes(contact)) throw new Error('engine hooks not found');
  src = src.replace(die, die + ' PROBE.push({ t: s.clock, tick: s.tick, cause, kinds: s.specials.map(p => p.kind).join("+"), dark: s.darkStage }); return false;');
  src = src.replace(contact, contact + ' if (s.phase <= 0) { PROBE.push({ t: s.clock, tick: s.tick, cause, kinds: s.specials.map(p => p.kind).join("+"), dark: s.darkStage }); return true; }');
  src = 'export const PROBE = [];\n' + src;
  const dir = mkdtempSync(join(tmpdir(), 'eh13-probe-')), file = join(dir, 'engine.mjs');
  writeFileSync(file, src);
  try { return await import(pathToFileURL(file).href); } finally { rmSync(dir, { recursive: true, force: true }); }
}

const geo = (s, r) => s.rules.whitehole ? 1.53 - r : r;
function corridorTarget(s, t, picks) {
  const k = s.knots, point = knot => {
    for (const [at, lane] of picks) if (Math.abs(knot.t - at) < .05 && lane >= knot.lo - 1e-6 && lane <= knot.hi + 1e-6) return lane;
    return knot.c;
  };
  if (t <= k[0].t) return point(k[0]);
  for (let j = 0; j + 1 < k.length; j++) if (k[j].t <= t && k[j + 1].t > t) {
    const a = point(k[j]), b = point(k[j + 1]);
    return a + (b - a) * (t - k[j].t) / (k[j + 1].t - k[j].t);
  }
  return point(k[k.length - 1]);
}
// Lethal things a pilot can collide with, by stable id (spawn detection).
function lethalIds(s, out) {
  out.length = 0;
  for (const o of s.objects) if (o.type === 'rock' || o.type === 'plasma' || o.type === 'crystal') out.push(o.id);
  for (const list of [s.crossers, s.attacks, s.mines, s.wells, s.comets]) for (const o of list) out.push(o.id);
  if (s.flare && s.flare.armed) out.push('flare' + s.flare.pass);
  if (s.jets && s.jets.side >= 0 && s.jets.mode !== 'idle') out.push('jet' + s.jets.shot);
  return out;
}

export function probeFlight(E, seed, flags, override, seconds, pickups, ability = false) {
  E.PROBE.length = 0;
  const s = E.createRun(seed, flags, override), dodge = new Map(), seen = new Set(), ids = [];
  let dry = 0, unproven = 0, gates = 0, powerups = 0, portals = 0, faults = 0, firstDefeat = -1, fired = 0;
  const fires = ability && s.rules.ability !== 'phase';
  for (let i = 0; i < seconds * 60 && s.alive; i++) {
    const picks = [];
    if (pickups) {
      for (const p of s.powerups) if (p.angle > -.05) picks.push([s.clock + p.angle / p.speed, geo(s, p.radius)]);
      const open = s.gates.filter(g => !g.done && g.angle > -.05).sort((a, b) => geo(s, a.radius) - geo(s, b.radius));
      if (open.length === 3) picks.push([s.clock + open[0].angle / open[0].speed, geo(s, open[open[0].trio % 3].radius)]);
      for (const q of s.portals) if (!q.used && !q.exit && q.angle > -.05) picks.push([s.clock + q.angle / q.speed, geo(s, q.radius)]);
    }
    let target = corridorTarget(s, s.clock + .12, picks);
    for (const m of s.mines) if (m.angle < m.commit && m.angle > -.1) {
      const lane = geo(s, m.radius);
      if (!dodge.has(m.id)) {
        // Sidestep inside the corridor band at the mine's arrival.
        const T = s.clock + m.angle / m.speed;
        let lo = 9, hi = -9;
        for (const k of s.knots) if (Math.abs(k.t - T) < .3) { lo = Math.min(lo, k.lo); hi = Math.max(hi, k.hi); }
        if (lo > hi) lo = hi = target;
        dodge.set(m.id, Math.abs(lane - target) < .085 ? (lane + .075 <= hi + .01 && (lane - .075 < lo - .01 || target >= lane) ? 1 : -1) : 0);
      }
      if (dodge.get(m.id)) target = lane + dodge.get(m.id) * .078;
    }
    const want = target - s.radius - s.velocity * .3 > 0;
    E.step(s, { boost: E.isInverted(s) ? !want : want, dash: E.resonanceReady(s) || (fires && s.energy >= 100) });
    for (const e of s.events) if (e.type === 'shot' || e.type === 'ward') fired++; else if (e.type === 'gate-pass') gates++; else if (e.type === 'powerup') powerups++; else if (e.type === 'portal') portals++; else if (e.type === 'boss-defeated' && firstDefeat < 0) firstDefeat = s.time;
    const isDry = s.alive && s.knots[s.knots.length - 1].t < s.clock + REACT;
    if (isDry) dry++;
    const broken = isDry || s.planFaults > faults;
    faults = s.planFaults;
    for (const id of lethalIds(s, ids)) if (!seen.has(id)) { seen.add(id); if (broken) unproven++; }
  }
  const hits = [];
  for (const h of E.PROBE) { const last = hits[hits.length - 1]; if (!last || last.cause !== h.cause || h.tick - last.lastTick > 2) hits.push({ ...h, lastTick: h.tick }); else last.lastTick = h.tick; }
  return { seed, flags, override, pickups, ability, fired, seconds: s.time, clock: s.clock, faults: s.planFaults, dry, unproven, gates, powerups, portals,
    bossRounds: s.bossRound, afterBoss: firstDefeat < 0 ? -1 : s.time - firstDefeat, spawned: seen.size, hits: hits.map(h => `${h.t.toFixed(1)}s ${h.cause.split('.')[0]} [${h.kinds || '-'}${h.dark ? ' dark' + h.dark : ''}]`) };
}

// The standard sweep: standard and Daily (every weekday) flights, each anomaly alone, and
// every Daily format, with and without pickups.
export function probeJobs(n, seconds) {
  const jobs = [], seedAt = (i, salt) => (Math.imul(i + 1, 2654435761) ^ salt) >>> 0;
  for (const pickups of [false, true]) {
    for (let i = 0; i < n; i++) {
      jobs.push({ seed: seedAt(i, 0x1234567), flags: 0, override: null, seconds, pickups });
      jobs.push({ seed: seedAt(i, 0x7654321), flags: 1 | ((i % 7) << 1), override: null, seconds, pickups });
    }
    for (const id of ['heavy', 'light', 'retro', 'dense', 'inverted', 'starved', 'hotzone', 'whitehole'])
      for (let i = 0; i < Math.max(1, n >> 2); i++) jobs.push({ seed: seedAt(i, 0x55aa55), flags: i % 2 ? 1 | ((i % 6) << 1) : 0, override: { anomalies: [id] }, seconds, pickups });
    for (const format of ['sprint', 'depth', 'bossrush'])
      for (let i = 0; i < Math.max(1, n >> 2); i++) jobs.push({ seed: seedAt(i, 0x3141), flags: 1 | ((i % 7) << 1), override: { format }, seconds, pickups });
  }
  return jobs;
}

// Every ship on every anomaly and every Daily format (ship override; half with pickups),
// firing its Breaker Shot or Ice Shield whenever full (see the header).
// The planner reads the ship's thrust, top speed and damping, so each ship is proven on its
// own, heavy gravity and white hole included.
export function shipJobs(n, seconds) {
  const jobs = [], seedAt = (i, salt) => (Math.imul(i + 1, 2654435761) ^ salt) >>> 0;
  for (let ship = 0; ship < 4; ship++) {
    for (const id of ['heavy', 'light', 'retro', 'dense', 'inverted', 'starved', 'hotzone', 'whitehole'])
      for (let i = 0; i < n; i++) jobs.push({ seed: seedAt(i, 0x5a1700 + ship), flags: i % 2 ? 1 | ((i % 6) << 1) : 0, override: { ship, anomalies: [id] }, seconds, pickups: i % 2 === 1, ability: true });
    for (const format of ['sprint', 'depth', 'bossrush'])
      for (let i = 0; i < n; i++) jobs.push({ seed: seedAt(i, 0x5a1800 + ship), flags: 1 | ((i % 7) << 1), override: { ship, format }, seconds, pickups: i % 2 === 1, ability: true });
    for (let i = 0; i < n; i++) jobs.push({ seed: seedAt(i, 0x5a1900 + ship), flags: 0, override: { ship, anomalies: ['heavy', 'hotzone'] }, seconds, pickups: i % 2 === 1, ability: true });
  }
  return jobs;
}

export async function runProbe(jobs, threads = Math.max(1, availableParallelism() - 1)) {
  const results = new Array(jobs.length);
  let next = 0;
  await new Promise((resolve, reject) => {
    let live = Math.min(threads, jobs.length);
    if (!live) return resolve();
    for (let w = 0; w < Math.min(threads, jobs.length); w++) {
      const worker = new Worker(new URL(import.meta.url));
      const feed = () => { if (next < jobs.length) { const i = next++; worker.postMessage({ i, job: jobs[i] }); } else { worker.terminate(); if (!--live) resolve(); } };
      worker.on('message', ({ i, result, error }) => { if (error) return reject(new Error(error)); results[i] = result; feed(); });
      worker.on('error', reject);
      worker.once('online', feed);
    }
  });
  return results;
}

if (!isMainThread) {
  const E = await loadProbeEngine();
  parentPort.on('message', ({ i, job }) => {
    try { parentPort.postMessage({ i, result: probeFlight(E, job.seed, job.flags, job.override, job.seconds, job.pickups, job.ability) }); }
    catch (e) { parentPort.postMessage({ i, error: String(e && e.stack || e) }); }
  });
} else if (process.argv[1] && process.argv[1].endsWith('eh13-probe.mjs')) {
  // node dev/eh13-probe.mjs [n=200] [seconds=600]
  const n = +(process.argv[2] || 200), seconds = +(process.argv[3] || 600), t0 = Date.now();
  const results = await runProbe(probeJobs(n, seconds));
  const sum = k => results.reduce((a, r) => a + r[k], 0);
  console.log(`${results.length} flights x ${seconds}s in ${((Date.now() - t0) / 1000).toFixed(0)}s: hits ${results.filter(r => r.hits.length).length} flights, faults ${sum('faults')}, dry ticks ${sum('dry')}, unproven spawns ${sum('unproven')} of ${sum('spawned')}, gates ${sum('gates')}, power-ups ${sum('powerups')}, portals ${sum('portals')}, boss defeats ${sum('bossRounds')}`);
  for (const r of results) if (r.hits.length || r.faults || r.unproven) console.log(`  ${r.seed}/${r.flags} ${JSON.stringify(r.override)} pickups=${r.pickups} faults ${r.faults} unproven ${r.unproven}: ${r.hits.slice(0, 3).join('; ')}`);
}
