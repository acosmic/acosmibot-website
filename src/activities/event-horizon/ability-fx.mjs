// Ship abilities on screen: the Breaker Shot's charge, its three straight beams and shattered hazards, and the Ice
// Shield's raise, hold, and break with its Ice burst. Shared by the WebGL course layer (pixi-course.mjs) and
// the Canvas 2D fallback (canvas-course.mjs).
//
// Everything is derived from the (interpolated) run state alone, so a spectator (snapshots
// carry no events), the pilot and the crash replay see the same picture:
//   a charge    run.charge > 0 on a living pilot: the Breaker Shot was pressed and fires
//               when it reaches 0 (the charge's progress is read straight from the state)
//   a shot      run.charge reaches 0 from just above it while the pilot lives (a new flight
//               resets it from anywhere; a pilot who died charging keeps it)
//   shattered   a hazard that vanishes ahead of the ship within SHATTER_WINDOW s of a shot
//   the shield  run.ward > 0; it ends broken when guard starts with it, else it ran out
//   Ice burst   a broken shield on a ship with rules.burst > 0; hazards that vanish near the
//               ship within SHATTER_WINDOW s of the break were shattered by it
//
// No per-frame allocation: the memo, its fixed shatter pool and the per-hazard records
// are created once (records when a hazard first appears) and mutated in place.

import { SHOT_HALF, SHOT_LANES, SHOT_CHARGE } from './sim.mjs';
export { SHOT_HALF, SHOT_LANES, SHOT_CHARGE };

const SHOT_LIFE = .6, SHOT_GROW = .12, SHATTER_LIFE = .55, SHATTER_WINDOW = .25, WARD_RAISE = .35, WARD_BREAK = .6, BURST_LIFE = .55, BURST_GROW = .16;
const FIRED_BELOW = .25; // a charge that ends from above this was reset (a new flight), not fired
const BURST_ARC = .45; // as sim BURST_ARC: the burst reaches no further ahead or behind (rad)
const MAX_SHATTERS = 24;
export const ABILITY_FX = Object.freeze({ SHOT_LIFE, SHOT_GROW, SHATTER_LIFE, WARD_RAISE, WARD_BREAK, BURST_LIFE, BURST_GROW, MAX_SHATTERS });
// The shot is SHOT_LANES straight beams side by side, SHOT_LANE apart, fired from the pilot
// along the orbit's tangent (straight ahead). The engine clears hazards whose edge is within
// SHOT_HALF * SHOT_LANES of the centre line, so the whole drawn band is that plus a typical
// hazard radius either side (what actually clears). `reach` is the beams' length (geometric).
export const SHOT_LANE = SHOT_HALF * 2;
export const SHOT_BAND = SHOT_HALF * SHOT_LANES + .036;
// Sideways offset of beam i (0..SHOT_LANES-1) from the centre line (outward positive).
export const laneOffset = i => (i - (SHOT_LANES - 1) / 2) * SHOT_LANE;
// Where a shot from `radius` is on screen: its origin (x, y), the unit direction it travels
// (tx, ty: straight ahead, the orbit's tangent there) and the unit direction outward from
// the hole (nx, ny: beams are offset along it). `point` maps (radius, angle) to screen and
// may reuse one object. One shared result: read it before the next call.
const FRAME = { x: 0, y: 0, tx: 1, ty: 0, nx: 0, ny: -1 };
export function shotFrame(point, radius) {
  let p = point(radius, 0);
  const x = p.x, y = p.y;
  p = point(radius, .002);
  let tx = p.x - x, ty = p.y - y;
  p = point(radius + .05, 0);
  let nx = p.x - x, ny = p.y - y;
  const tl = Math.hypot(tx, ty) || 1, nl = Math.hypot(nx, ny) || 1;
  FRAME.x = x; FRAME.y = y; FRAME.tx = tx / tl; FRAME.ty = ty / tl; FRAME.nx = nx / nl; FRAME.ny = ny / nl;
  return FRAME;
}

export function createAbilityMemo() {
  return {
    fresh: true, energy: 0, ward: 0, charge: 0,
    shot: { t0: -1e9, radius: 0, reach: 0 },
    wardUp: -1e9, wardBreak: -1e9, wardEnd: -1e9, wardMax: 0, burst: { t0: -1e9, radius: 0, reach: 0 },
    debris: new Map(), gen: 0, shooting: 0, shatterT0: -1e9, point: null, R: 0,
    shatters: Array.from({ length: MAX_SHATTERS }, () => ({ t0: -1e9, x: 0, y: 0, size: 0, kind: 'rock', ice: false, spawned: -1e9 })), cursor: 0,
  };
}

// Call once per drawn frame with the run being drawn and the visual clock. `point` maps
// (radius, angle) to screen {x, y}; `R` is the hole's radius in px (hazard sizes).
export function trackAbilities(m, run, t, point, R) {
  const rules = run.rules ?? null, ability = rules?.ability ?? 'phase', energy = run.energy ?? 0, ward = run.ward ?? 0, charge = run.charge ?? 0;
  if (m.fresh) {
    // A flight joined mid-way (or a replay): what is already spent is not a new event.
    m.fresh = false; m.energy = energy; m.ward = ward; m.charge = charge; m.wardMax = rules?.ward ?? 0;
    m.gen++; collect(m, run, point, R, false);
    return m;
  }
  if (ability === 'shot' && m.charge > 0 && m.charge < FIRED_BELOW && charge === 0 && run.alive !== false) {
    m.shot.t0 = t; m.shot.radius = pilotRadiusOf(run); m.shot.reach = rules?.shot ?? 0;
  }
  if (ward > 0 && !(m.ward > 0)) { m.wardUp = t; m.wardMax = Math.max(ward, rules?.ward ?? ward); }
  else if (!(ward > 0) && m.ward > 0) {
    if ((run.guard ?? 0) > 0) {
      m.wardBreak = t;
      if ((rules?.burst ?? 0) > 0) { m.burst.t0 = t; m.burst.radius = pilotRadiusOf(run); m.burst.reach = rules.burst; }
    } else m.wardEnd = t;
  }
  m.energy = energy; m.ward = ward; m.charge = charge;
  m.gen++;
  // Hazards that vanish now were shattered by a fresh shot (1) or Ice burst (2).
  const mode = ability === 'shot' && t - m.shot.t0 < SHATTER_WINDOW ? 1 : t - m.burst.t0 < SHATTER_WINDOW ? 2 : 0;
  m.shatterT0 = mode === 1 ? m.shot.t0 : m.burst.t0;
  collect(m, run, point, R, mode);
  return m;
}
// The drawn pilot radius (geometric): lanes mirror under the white hole.
function pilotRadiusOf(run) { return run.rules?.whitehole ? 1.53 - run.radius : run.radius; }

// Hazards a shot can shatter: debris (rocks, plasma, crystals), mines and comets. Each
// record keeps where the hazard was last drawn; one that is gone while a shot is fresh,
// and was still ahead of the ship, becomes a shatter burst.
const EMPTY = [];
function collect(m, run, point, R, shooting) {
  const gen = m.gen, objects = run.objects ?? EMPTY, mines = run.mines ?? EMPTY, comets = run.comets ?? EMPTY;
  for (let i = 0; i < objects.length; i++) { const o = objects[i]; if (o.type === 'rock' || o.type === 'plasma' || o.type === 'crystal') see(m, o.id, o.type, o.radius, o.angle, o.size, gen); }
  for (let i = 0; i < mines.length; i++) { const o = mines[i]; see(m, o.id, 'mine', o.radius, o.angle, o.size, gen); }
  for (let i = 0; i < comets.length; i++) { const o = comets[i]; see(m, o.id, 'comet', o.radius, o.angle, o.size, gen); }
  m.shooting = shooting; m.point = point; m.R = R;
  m.debris.forEach(sweep, m);
}
function see(m, id, kind, radius, angle, size, gen) {
  let rec = m.debris.get(id);
  if (!rec) { rec = { kind, radius: 0, angle: 0, size: 0, gen }; m.debris.set(id, rec); }
  rec.kind = kind; rec.radius = radius; rec.angle = angle; rec.size = size; rec.gen = gen;
}
function sweep(rec, id, map) {
  // `this` is the memo (Map.forEach's thisArg): no closure per frame.
  if (rec.gen === this.gen) return;
  map.delete(id);
  if (!this.shooting || rec.kind === 'crystal') return; // crystals keep their own shatter art
  if (this.shooting === 1 ? !(rec.angle > -.1) : !(rec.angle > -BURST_ARC - .05 && rec.angle < BURST_ARC + .05)) return;
  const s = this.shatters[this.cursor], p = this.point(rec.radius, rec.angle);
  this.cursor = (this.cursor + 1) % MAX_SHATTERS;
  s.t0 = this.shatterT0; s.x = p.x; s.y = p.y; s.size = rec.size * this.R; s.kind = rec.kind; s.ice = this.shooting === 2;
}

// The charge this frame, or null: k runs 0..1 from the press to the shot; radius is where
// the beams would fire from now (the pilot aims while it charges) and reach how far.
const CHARGE = { k: 0, radius: 0, reach: 0 };
export function chargeView(run) {
  const charge = run.charge ?? 0, reach = run.rules?.shot ?? 0;
  if (!(charge > 0) || !(reach > 0) || run.alive === false) return null;
  CHARGE.k = Math.min(1, Math.max(0, 1 - charge / SHOT_CHARGE)); CHARGE.radius = pilotRadiusOf(run); CHARGE.reach = reach;
  return CHARGE;
}
// The beams this frame, or null: k runs 0..1 over their life; `front` is how far along
// their reach they have grown (0..1; at once with reduced motion); alpha fades them out
// and `width` thins them (1..0). Draw one beam per lane at radius + laneOffset(i).
export function shotView(m, t, reduced) {
  const age = t - m.shot.t0;
  if (!(age >= 0 && age < SHOT_LIFE) || m.shot.reach <= 0) return null;
  const k = age / SHOT_LIFE, front = reduced ? 1 : Math.min(1, age / SHOT_GROW);
  return { k, front, alpha: (1 - k) * (1 - k), width: 1 - k * k, radius: m.shot.radius, reach: m.shot.reach };
}
// A shatter burst's progress (0..1), or -1 when it is not showing.
export function shatterAge(s, t) {
  const age = t - s.t0;
  return age >= 0 && age < SHATTER_LIFE ? age / SHATTER_LIFE : -1;
}
// The shield this frame: {raise, hold, left, broke, ended, burst, front, reach} with
// raise/broke/ended/burst as 0..1 progress (-1 when not playing), left the share of its time
// still to run, and the Ice burst's front (0..1 of its reach; at once with reduced motion)
// and reach (geometric units, centre to hazard edge, as the engine measures it).
const WARD = { raise: -1, hold: false, left: 0, broke: -1, ended: -1, burst: -1, front: 0, reach: 0 };
export function wardView(m, run, t, reduced = false) {
  const ward = run.ward ?? 0, up = t - m.wardUp, br = t - m.wardBreak, en = t - m.wardEnd;
  WARD.hold = ward > 0;
  WARD.left = ward > 0 && m.wardMax > 0 ? Math.min(1, ward / m.wardMax) : 0;
  WARD.raise = ward > 0 && up >= 0 && up < WARD_RAISE ? up / WARD_RAISE : -1;
  WARD.broke = br >= 0 && br < WARD_BREAK ? br / WARD_BREAK : -1;
  WARD.ended = en >= 0 && en < WARD_RAISE ? en / WARD_RAISE : -1;
  const bu = t - m.burst.t0;
  WARD.burst = bu >= 0 && bu < BURST_LIFE && m.burst.reach > 0 ? bu / BURST_LIFE : -1;
  WARD.front = WARD.burst < 0 ? 0 : reduced ? 1 : 1 - (1 - Math.min(1, bu / BURST_GROW)) ** 2;
  WARD.reach = m.burst.reach;
  return WARD;
}
