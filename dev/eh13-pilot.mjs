// Search-based test pilot for Event Horizon v13 (test and balance tooling only).
//
// The pilot only uses the public engine API: it clones the run state, tries a set of
// candidate controls on the clones for a short horizon, and flies the best one. Each
// candidate holds a target lane with a simple controller (boost when below target,
// corrected for inverted controls); some candidates press the ability button.
//
// Abilities. The pilot treats every ship's ability (Phase Shift, Cloak, Breaker Shot,
// Ice Shield) the same way: it keeps the charge for emergencies and, when every plain plan dies
// inside the horizon, tries pressing the button at a few moments on every lane. The
// rollouts run the real engine, so they see exactly what each ability does (a Phase
// Shift passes through, a Breaker Shot clears only the hazards in the lane ahead at the
// moment it fires, an Ice Shield absorbs one hit; while one is up, plain plans that take a
// single hit survive too) and keep the plan that survives best.
// Crystal hunting (spending a full Phase Shift to shatter an inbound crystal) is off by
// default (`hunt: true` turns it on, phase ships only): it is a use only phase ships have,
// and it cost the expert pilot both length and score (Wayfarer, 400 seeds, 300 s cap:
// median 204 s / 514k with it, 300 s / 737k without), so with it on, ship comparisons
// measured the hunting rather than the ships.
//
// With `pickups` (the default for balance runs) a plan is also worth what it collects
// inside the horizon: gates, power-ups, Resonance Shards, crystals shattered with Phase
// Shift, and bounties completed. Survival still outweighs everything, so the pilot takes
// a pickup only when the search finds a safe line to it. With `hunt`, when a phase ship's
// Phase Shift is charged and a crystal is inbound it also tries dash plans aimed at it.
//
// When the pilot dies, it rewinds to a checkpoint 1.5-6 s earlier and re-flies that
// stretch with a deeper two-stage search. A death that survives every rewind is a
// death the search could not avoid; tests treat those as potential unfairness.
// The final input log is replayed on a fresh run to prove the result is genuine.

const LANES = [.48, .55, .62, .69, .76, .83, .90, .97, 1.04];
const DEEP_LANES = [.5, .58, .66, .74, .82, .9, .98, 1.06];
const DASH_OFFSETS = [0, 6, 12, 20, 30];
const BACKTRACK = [90, 180, 300, 420];

// Fast structural clone. course, plan and rules are never mutated in place, so shared.
export function cloneRun(s) {
  const out = {};
  for (const k in s) out[k] = k === 'course' || k === 'plan' || k === 'rules' ? s[k] : copy(s[k]);
  return out;
}
function copy(v) {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) { const a = new Array(v.length); for (let i = 0; i < v.length; i++) a[i] = copy(v[i]); return a; }
  const o = {};
  for (const k in v) o[k] = copy(v[k]);
  return o;
}

// One control tick: hold `target` lane; optional dash this tick.
function control(engine, s, target, dash) {
  const want = target - s.radius - s.velocity * .45 > 0;
  return { boost: engine.isInverted(s) ? !want : want, dash };
}
const finished = s => !s.alive && s.cause === 'complete';
const alive = s => s.alive || finished(s);

// Simulates a plan on a clone. Returns survived ticks and a value (higher is better).
const PICKUP_VALUE = { gate: 4000, powerup: 4000, resonance: 3000, crystal: 1500, bounty: 3000 };
function rollout(engine, s0, plan, ticks, safety, pickups) {
  const s = cloneRun(s0), start = s.score;
  let t = 0, bonus = 0;
  for (; t < ticks && s.alive; t++) {
    const stage = plan.switchAt >= 0 && t >= plan.switchAt ? plan.second : plan.first;
    engine.step(s, control(engine, s, stage, t === plan.dashAt));
    if (pickups) for (let i = 0; i < s.events.length; i++) {
      const e = s.events[i].type;
      bonus += e === 'gate-pass' ? PICKUP_VALUE.gate : e === 'powerup' ? PICKUP_VALUE.powerup : e === 'resonance' ? PICKUP_VALUE.resonance
        : e === 'crystal' ? PICKUP_VALUE.crystal : e === 'bounty' ? PICKUP_VALUE.bounty : 0;
    }
  }
  const survived = alive(s) ? ticks : t;
  // Score gain, minus a heat penalty so the pilot does not cook beyond its horizon.
  // In safety mode (after a death) score barely matters: survive, stay cool, keep charge.
  const value = survived * 1e7 + (s.score - start) * (safety ? .02 : 1) - Math.max(0, s.heat - 40) * (safety ? 400 : 150) + (safety ? s.energy * 20 : bonus);
  return { survived, value };
}

function bestPlan(engine, s, opts, deep) {
  const H = deep ? opts.deepHorizon : opts.horizon;
  let best = null;
  const consider = plan => {
    const r = rollout(engine, s, plan, H, deep, opts.pickups);
    if (!best || r.value > best.value) best = { ...plan, value: r.value, survived: r.survived };
  };
  if (engine.resonanceReady(s)) return { first: .85, second: .85, switchAt: -1, dashAt: 0, survived: H };
  if (!deep) for (const lane of LANES) consider({ first: lane, second: lane, switchAt: -1, dashAt: -1 });
  else for (const a of DEEP_LANES) for (const b of DEEP_LANES) consider({ first: a, second: b, switchAt: 45, dashAt: -1 });
  if (opts.pickups && opts.hunt === true && !deep && best.survived >= H && s.energy >= 100 && phaseShip(s) && crystalInbound(s)) {
    // Shatter an inbound crystal with Phase Shift when a line to it is safe.
    for (const at of DASH_OFFSETS) for (const lane of LANES) consider({ first: lane, second: lane, switchAt: -1, dashAt: at });
  }
  if (best.survived < H && s.energy >= 100) {
    // Every plain plan dies inside the horizon: try the ability at a few moments.
    const lanes = deep ? DEEP_LANES : LANES;
    for (const at of DASH_OFFSETS) for (const lane of lanes) consider({ first: lane, second: lane, switchAt: -1, dashAt: at });
  }
  return best;
}

// Engines before the abilities have no rules.ability: every ship there has Phase Shift.
const phaseShip = s => (s.rules.ability ?? 'phase') === 'phase';
function crystalInbound(s) {
  for (let i = 0; i < s.objects.length; i++) { const o = s.objects[i]; if (o.type === 'crystal' && o.angle > .05 && o.angle < .9) return true; }
  return false;
}

export function fly(engine, seed, flags = 0, options = {}) {
  const opts = { seconds: 150, override: null, every: 8, horizon: 108, deepHorizon: 180, rewinds: 60, pickups: false, ...options };
  const maxTicks = Math.round(opts.seconds * 60);
  let s = engine.createRun(seed, flags, opts.override);
  const inputs = new Uint8Array(maxTicks), checkpoints = new Map();
  let plan = null, planTick = 0, deepUntil = -1, rewinds = 0, attempt = 0, lastDeath = -1;
  const deaths = [];
  while (s.alive && s.tick < maxTicks) {
    if (s.tick % 60 === 0 && !checkpoints.has(s.tick)) checkpoints.set(s.tick, cloneRun(s));
    if (s.tick % opts.every === 0 || !plan) { plan = bestPlan(engine, s, opts, s.tick < deepUntil); planTick = s.tick; }
    const t = s.tick - planTick;
    const lane = plan.switchAt >= 0 && t >= plan.switchAt ? plan.second : plan.first;
    const input = control(engine, s, lane, t === plan.dashAt);
    inputs[s.tick] = (input.boost ? 1 : 0) | (input.dash ? 2 : 0);
    engine.step(s, input);
    if (!s.alive && !finished(s)) {
      const tick = s.tick;
      if (tick !== lastDeath) { attempt = 0; lastDeath = tick; }
      if (rewinds >= opts.rewinds || attempt >= BACKTRACK.length) {
        deaths.push({ tick, cause: s.cause, kinds: s.specials.map(p => p.kind), darkStage: s.darkStage });
        break;
      }
      // Rewind and re-fly the stretch before the death with the deeper search.
      const back = Math.max(0, Math.floor((tick - BACKTRACK[attempt]) / 60) * 60);
      let from = back;
      while (!checkpoints.has(from)) from -= 60;
      s = cloneRun(checkpoints.get(from));
      for (const k of [...checkpoints.keys()]) if (k > from) checkpoints.delete(k);
      deepUntil = tick + 90; plan = null; rewinds++; attempt++;
      lastDeath = tick;
    }
  }
  const ticks = s.tick;
  // Replay the final input log on a fresh run: the result must be identical.
  const r = engine.createRun(seed, flags, opts.override);
  for (let i = 0; i < ticks && r.alive; i++) engine.step(r, { boost: !!(inputs[i] & 1), dash: !!(inputs[i] & 2) });
  const replayOk = r.tick === s.tick && r.score === s.score && r.alive === s.alive && r.cause === s.cause;
  return {
    seed, flags, ticks, seconds: ticks / 60, alive: alive(s), cause: s.cause, score: s.score, replayOk, rewinds,
    deaths, planFaults: s.planFaults ?? 0, course: s.course ?? null, shards: s.shards, nearMisses: s.nearMisses,
    maxCombo: s.maxCombo ?? 0, crystals: s.crystals ?? 0, bossRounds: s.bossRound ?? 0, mods: s.mods ?? null, bounties: (s.bounties ?? []).filter(b => b.done).map(b => b.id),
    inputs: inputs.slice(0, ticks),
  };
}
