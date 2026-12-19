// Ship abilities on screen: the Breaker Shot's beam and shattered hazards, and the Ice
// Shield's raise, hold and break. Shared by the WebGL course layer (pixi-course.mjs) and
// the Canvas 2D fallback (canvas-course.mjs).
//
// Everything is derived from the (interpolated) run state alone, so a spectator (snapshots
// carry no events), the pilot and the crash replay see the same picture:
//   a shot      the ability energy falls from full while no Phase Shift starts (a Breaker
//               Shot ship; the Resonance Pulse sets phase, so it is never mistaken for one)
//   shattered   a hazard that vanishes ahead of the ship within SHATTER_WINDOW s of a shot
//   the shield  run.ward > 0; it ends broken when guard starts with it, else it ran out
//
// No per-frame allocation: the memo, its fixed shatter pool and the per-hazard records
// are created once (records when a hazard first appears) and mutated in place.

import { SHOT_HALF } from './sim.mjs';
export { SHOT_HALF };

const SHOT_LIFE = .42, SHOT_GROW = .1, SHATTER_LIFE = .55, SHATTER_WINDOW = .25, WARD_RAISE = .35, WARD_BREAK = .6;
const MAX_SHATTERS = 12;
export const ABILITY_FX = Object.freeze({ SHOT_LIFE, SHOT_GROW, SHATTER_LIFE, WARD_RAISE, WARD_BREAK, MAX_SHATTERS });
// The beam's half-width (geometric units): the engine clears hazards whose edge is within
// sim SHOT_HALF of the pilot's lane, so the drawn band is SHOT_HALF plus a typical hazard
// radius either side (the band that actually clears).
export const SHOT_BAND = SHOT_HALF + .036;

export function createAbilityMemo() {
  return {
    fresh: true, energy: 0, ward: 0,
    shot: { t0: -1e9, radius: 0, reach: 0 },
    wardUp: -1e9, wardBreak: -1e9, wardEnd: -1e9, wardMax: 0,
    debris: new Map(), gen: 0, shooting: false, point: null, R: 0,
    shatters: Array.from({ length: MAX_SHATTERS }, () => ({ t0: -1e9, x: 0, y: 0, size: 0, kind: 'rock', spawned: -1e9 })), cursor: 0,
  };
}

// Call once per drawn frame with the run being drawn and the visual clock. `point` maps
// (radius, angle) to screen {x, y}; `R` is the hole's radius in px (hazard sizes).
export function trackAbilities(m, run, t, point, R) {
  const rules = run.rules ?? null, ability = rules?.ability ?? 'phase', energy = run.energy ?? 0, ward = run.ward ?? 0;
  if (m.fresh) {
    // A flight joined mid-way (or a replay): what is already spent is not a new event.
    m.fresh = false; m.energy = energy; m.ward = ward; m.wardMax = rules?.ward ?? 0;
    m.gen++; collect(m, run, point, R, false);
    return m;
  }
  if (ability === 'shot' && m.energy >= 99.99 && energy < m.energy - 30 && !((run.phase ?? 0) > 0)) {
    m.shot.t0 = t; m.shot.radius = pilotRadiusOf(run); m.shot.reach = rules?.shot ?? 0;
  }
  if (ward > 0 && !(m.ward > 0)) { m.wardUp = t; m.wardMax = Math.max(ward, rules?.ward ?? ward); }
  else if (!(ward > 0) && m.ward > 0) { if ((run.guard ?? 0) > 0) m.wardBreak = t; else m.wardEnd = t; }
  m.energy = energy; m.ward = ward;
  m.gen++;
  collect(m, run, point, R, ability === 'shot' && t - m.shot.t0 < SHATTER_WINDOW);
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
  if (!this.shooting || !(rec.angle > -.1) || rec.kind === 'crystal') return; // crystals keep their own shatter art
  const s = this.shatters[this.cursor], p = this.point(rec.radius, rec.angle);
  this.cursor = (this.cursor + 1) % MAX_SHATTERS;
  s.t0 = this.shot.t0; s.x = p.x; s.y = p.y; s.size = rec.size * this.R; s.kind = rec.kind;
}

// The beam this frame, or null: k runs 0..1 over its life; `front` is how far along its
// reach the beam has grown (0..1; at once with reduced motion); alpha fades it out.
export function shotView(m, t, reduced) {
  const age = t - m.shot.t0;
  if (!(age >= 0 && age < SHOT_LIFE) || m.shot.reach <= 0) return null;
  const k = age / SHOT_LIFE, front = reduced ? 1 : Math.min(1, age / SHOT_GROW);
  return { k, front, alpha: (1 - k) * (1 - k), radius: m.shot.radius, reach: m.shot.reach };
}
// A shatter burst's progress (0..1), or -1 when it is not showing.
export function shatterAge(s, t) {
  const age = t - s.t0;
  return age >= 0 && age < SHATTER_LIFE ? age / SHATTER_LIFE : -1;
}
// The shield this frame: {raise, hold, left, broke, ended} with raise/broke/ended as 0..1
// progress (-1 when not playing) and left the share of its time still to run.
const WARD = { raise: -1, hold: false, left: 0, broke: -1, ended: -1 };
export function wardView(m, run, t) {
  const ward = run.ward ?? 0, up = t - m.wardUp, br = t - m.wardBreak, en = t - m.wardEnd;
  WARD.hold = ward > 0;
  WARD.left = ward > 0 && m.wardMax > 0 ? Math.min(1, ward / m.wardMax) : 0;
  WARD.raise = ward > 0 && up >= 0 && up < WARD_RAISE ? up / WARD_RAISE : -1;
  WARD.broke = br >= 0 && br < WARD_BREAK ? br / WARD_BREAK : -1;
  WARD.ended = en >= 0 && en < WARD_RAISE ? en / WARD_RAISE : -1;
  return WARD;
}
