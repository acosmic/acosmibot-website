// Pure geometry for drawing the v13 course: where the pilot sits, how a white-hole or
// retro (mirrored) course is laid out, and the exact danger region of every v13 hazard.
// No Pixi and no DOM, so both renderers (pixi-course.mjs, canvas-course.mjs), the dev lab
// and the geometry audit (course-geometry.test.mjs) share one definition of "what is
// drawn". Presentation only: nothing here writes simulation state.
//
// Coordinates follow sim.mjs: a lane radius runs from the deadly edge (.465) to the safe
// wall (1.065); every radius stored on an entity is geometric (distance from the hole in
// camera-radius units). The two are equal except on a white-hole course, where
// geometric = 1.53 - lane. Game angle 0 points straight up from the hole (the pilot);
// x = sin(angle) * radius, y = -cos(angle) * radius.
import { pilotRadius } from './sim.mjs';

const TAU = Math.PI * 2;

// Engine numbers the renderer needs that sim.mjs does not export. They are copied here
// once, and course-geometry.test.mjs reads sim.mjs's source and fails if any of them
// drifts from the engine, so a retune of the engine cannot silently desync the drawing.
export const ENGINE = Object.freeze({
  LANE_MIN: .465,          // deadly edge (lane)
  LANE_MAX: 1.065,         // safe wall (lane)
  HULL: .028,              // pilot hull radius: contact when the hull overlaps a hazard
  CONTACT_ANGLE: .45,      // entities are only tested within this angle of the pilot
  FLARE_HALF: .14,         // flare cone half-width, radians
  FLARE_SPEED: TAU / 4.4,  // flare rotation, radians per field second
  HOT_HALF: .05,           // comet hot-lane half-width
  COMET_ANGLE: 2.9,        // where a comet waits during its warning
  COMET_SPEED: 1.6,        // comet angular speed once it runs
  COMET_HOT: 3.5,          // seconds a lane stays hot behind a comet
  WELL_PULL_RANGE: .35,    // the pilot feels a well within this many lanes...
  WELL_PULL_FROM: -.4,     // ...while the well's angle is inside (FROM, TO)
  WELL_PULL_TO: .8,
  WELL_BEND_ANGLE: .45,    // rocks within this angle of a well bend toward its lane...
  WELL_BEND_RANGE: .2,     // ...when within this radial distance of it
  MAGNET_POWERUP: .06,     // extra pickup reach while the magnet power-up runs
  GATE_MISS_ANGLE: -.15,   // a trio counts as missed once a gate passes this angle
  MULT_TOP: .94,           // multiplier = 1 + clamp((MULT_TOP - lane) / MULT_SPAN, 0, 1) * 4
  MULT_SPAN: .45,
  HEAT_EDGE: .66,          // default heat edge (lane); s.rules.heatEdge is authoritative
});
const LANE_SUM = ENGINE.LANE_MIN + ENGINE.LANE_MAX;

// ---- Course look ----------------------------------------------------------------
// Lane -> geometric radius for one course (the mapping is its own inverse).
export const laneToGeo = (lane, whitehole) => whitehole ? LANE_SUM - lane : lane;

// The lobby flies a dummy run (seed 42, which happens to be a retro course), so outside
// a flight the look is neutral: no mirror, no white hole, default heat edge, and the
// sector of the Daily course when the lobby supplies one (sector 0 otherwise). The dummy
// run is also on screen while a flight is being prepared and while a watcher waits for
// the first snapshot, so callers that know pass `lobby` for those moments too.
export const NEUTRAL_LOOK = Object.freeze({ mirror: false, whitehole: false, heatEdge: ENGINE.HEAT_EDGE, sector: 0, flight: false });
export const lobbyMode = mode => mode === 'intro' || mode === 'preparing';
export function courseLook(run, mode, lobbyCourse = null, lobby = lobbyMode(mode)) {
  if (lobby || !run) {
    const sector = Number.isInteger(lobbyCourse?.sector) ? lobbyCourse.sector : 0;
    return sector === 0 ? NEUTRAL_LOOK : { ...NEUTRAL_LOOK, sector };
  }
  const course = run.course ?? null, rules = run.rules ?? null;
  const heatEdge = Number.isFinite(rules?.heatEdge) ? rules.heatEdge : ENGINE.HEAT_EDGE;
  return {
    mirror: !!course?.mirror,
    whitehole: !!rules?.whitehole,
    heatEdge,
    sector: Number.isInteger(course?.sector) ? course.sector : 0,
    flight: true,
  };
}
// Where to draw the pilot: pilotRadius(s) in a flight, the raw lobby bob in the lobby.
export function drawRadius(run, mode) {
  if (mode === 'intro') return run.radius;
  return pilotRadius(run);
}
// How a dead pilot left the lanes: 'in' (fell through the event horizon), 'out' (thrown
// over a white hole's outer edge) or null (hit by something). The engine kills when the
// lane drops below LANE_MIN; the cause text is copy and is not matched here.
export function edgeDeath(run) {
  if (!run || run.alive || !(run.radius < ENGINE.LANE_MIN + 1e-9)) return null;
  return run.rules?.whitehole ? 'out' : 'in';
}
export const lookKey = look => `${look.whitehole ? 'w' : 'n'}:${look.heatEdge.toFixed(3)}`;

// Multiplier as the engine computes it, and the lane where it reaches `m`.
export const multiplierAt = lane => 1 + Math.max(0, Math.min(1, (ENGINE.MULT_TOP - lane) / ENGINE.MULT_SPAN)) * 4;
export const laneForMultiplier = m => ENGINE.MULT_TOP - (m - 1) / 4 * ENGINE.MULT_SPAN;

// Every ring the lane layer draws, already in geometric radii for this look.
//   deadly: the edge that kills; safe: the wall that holds; heat: [inner, outer] of the
//   heat zone; heatEdge: its boundary line; bands: multiplier thresholds 2x..4x.
export function laneMarks(look) {
  const geo = lane => laneToGeo(lane, look.whitehole);
  const a = geo(ENGINE.LANE_MIN), b = geo(look.heatEdge);
  return {
    whitehole: look.whitehole,
    deadly: geo(ENGINE.LANE_MIN),
    safe: geo(ENGINE.LANE_MAX),
    heat: [Math.min(a, b), Math.max(a, b)],
    heatEdge: b,
    bands: [2, 3, 4].map(m => ({ multiplier: m, radius: geo(laneForMultiplier(m)) })),
  };
}

// ---- Mirroring ----------------------------------------------------------------------
// Retro courses draw the playfield mirrored left-right about the hole's vertical axis.
// Positions mirror; glyphs never do (callers keep text upright).
export const mirrorX = (x, cx, mirror) => mirror ? 2 * cx - x : x;
// Text anchored at `anchorX` (0 left .. 1 right) beside a mirrored point should extend
// the other way, so it stays on the same side of the thing it labels.
export const mirrorAnchor = (anchorX, mirror) => mirror ? 1 - anchorX : anchorX;
export const mirrorAlign = (align, mirror) => !mirror ? align
  : align === 'left' ? 'right' : align === 'right' ? 'left' : align === 'start' ? 'end' : align === 'end' ? 'start' : align;

// ---- Angles and points --------------------------------------------------------------
// Game angle -> the standard screen angle used by canvas/Pixi arcs (0 = +x, y down).
export const screenAngle = gameAngle => gameAngle - Math.PI / 2;
export function polarPoint(g, radius, angle, out = {}) {
  out.x = g.cx + Math.sin(angle) * radius * g.r;
  out.y = g.cy - Math.cos(angle) * radius * g.r;
  return out;
}
// Shortest signed difference a - b, in (-PI, PI].
export function angleDiff(a, b) {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU; else if (d <= -Math.PI) d += TAU;
  return d;
}
// Distance from a point at (r, angle) to the pilot at (R, 0): the engine's polarDist.
export function polarDistance(r, R, angle) {
  const h = Math.sin(angle * .5), d = r - R;
  return Math.sqrt(d * d + 4 * r * R * h * h);
}

// Identifies one flight for per-run presentation memory, without reading seed, rng,
// plan, knots or reserve: spectator snapshots strip or zero those (a watcher must not
// learn a Daily seed). A new flight, the crash replay or a late join also shows up as
// the tick going backwards, which callers check separately.
export function runKey(run) {
  const c = run?.course;
  return c ? `${run.flags ?? 0}:${c.format}:${c.ship}:${c.sector}:${(c.anomalies ?? []).join(',')}` : 'none';
}

// ---- Danger regions ---------------------------------------------------------------
// One descriptor per hazard, in the shape both renderers draw. `lethal` says whether
// touching it right now kills (or, for hot lanes, heats); telegraph-only states are
// drawn but are not lethal. The audit tests feed these to pilotTouches and compare the
// answer with what the engine decided on the same tick.

// Rotating flare: an annular wedge of half-width FLARE_HALF centred on `angle`, covering
// geometric radii [from, to]. It is lethal only while armed, and only at the pilot's
// angle (the engine tests the wedge against angle 0).
export function flareRegion(flare) {
  if (!flare) return null;
  return { kind: 'flare', id: flare.id, angle: flare.angle, half: ENGINE.FLARE_HALF,
    from: flare.from, to: flare.to, armed: !!flare.armed, lethal: !!flare.armed && flare.to > flare.from };
}
// Twin jets: a radial band [from, to] along the pilot's column. Warned, then fired.
export function jetRegion(jets) {
  if (!jets || jets.side < 0 || jets.mode === 'idle') return null;
  return { kind: 'jet', id: jets.id, shot: jets.shot, side: jets.side, from: jets.from, to: jets.to,
    mode: jets.mode, eta: jets.eta, lethal: jets.mode === 'fire' };
}
// A comet's hot lane: the band radius +- HOT_HALF, heating (not killing) while hot.
export function hotLaneRegion(comet) {
  if (!comet || !(comet.hot > 0)) return null;
  return { kind: 'hot', id: comet.id, from: comet.radius - ENGINE.HOT_HALF, to: comet.radius + ENGINE.HOT_HALF,
    radius: comet.radius, heat: comet.hot / ENGINE.COMET_HOT, lethal: true };
}
// A round body (rock, crystal, mine, well, comet head, gate, portal, power-up): a disc
// of radius `size` (+ `reach` for pickups pulled by a magnet) at (radius, angle).
export function bodyRegion(e, kind, reach = 0) {
  return { kind, id: e.id, radius: e.radius, angle: e.angle, size: e.size + reach, lethal: true };
}

// Does the pilot's hull (a disc of radius HULL - margin at (R, 0)) touch a region?
// margin > 0 asks "clearly inside", margin < 0 "clearly outside".
export function pilotTouches(region, R, margin = 0) {
  if (!region) return false;
  const hull = ENGINE.HULL - margin;
  switch (region.kind) {
    case 'flare': {
      if (Math.abs(angleDiff(0, region.angle)) > region.half) return false;
      return R + hull > region.from && R - hull < region.to;
    }
    case 'jet': case 'hot': case 'band':
      return R + hull > region.from && R - hull < region.to;
    default:
      if (Math.abs(region.angle) >= ENGINE.CONTACT_ANGLE) return false;
      return polarDistance(region.radius, R, region.angle) < region.size + hull;
  }
}

// ---- Telegraph timing (presentation) ------------------------------------------------
// Seconds until the flare cone's leading edge reaches the pilot (field time), or null.
export function flareEta(flare) {
  if (!flare) return null;
  // Angles live in [0, TAU) and fall; just past the wrap the cone is still on the pilot.
  if (flare.angle > TAU - ENGINE.FLARE_HALF) return 0;
  return Math.max(0, flare.angle - ENGINE.FLARE_HALF) / ENGINE.FLARE_SPEED;
}
// Seconds until a comet reaches the pilot's angle (field time), or 0 once it has.
export function cometEta(comet) {
  if (!comet) return 0;
  return Math.max(0, comet.warning ?? 0) + Math.max(0, comet.angle) / ENGINE.COMET_SPEED;
}
// The well's influence on the pilot right now: -1 pulled inward, +1 outward, 0 none.
// Mirrors movePilot (lane units), returned as a geometric direction for drawing.
export function wellPull(well, run) {
  if (!well || !run) return 0;
  if (!(well.angle < ENGINE.WELL_PULL_TO && well.angle > ENGINE.WELL_PULL_FROM)) return 0;
  const whitehole = !!run.rules?.whitehole;
  const d = laneToGeo(well.radius, whitehole) - run.radius;
  if (!(d < ENGINE.WELL_PULL_RANGE && d > -ENGINE.WELL_PULL_RANGE)) return 0;
  const lane = d > 0 ? 1 : -1;
  return whitehole ? -lane : lane;
}
// Is a hazard object inside a well's bending window (moveObjects)?
export function bentByWell(o, well) {
  if (!well || !o) return false;
  if (o.type !== 'rock' && o.type !== 'plasma' && o.type !== 'crystal') return false;
  const d = well.radius - o.radius;
  return Math.abs(o.angle - well.angle) < ENGINE.WELL_BEND_ANGLE && d < ENGINE.WELL_BEND_RANGE && d > -ENGINE.WELL_BEND_RANGE;
}
// Combined magnet reach on shards and power-ups (gate levels + power-up).
export const magnetReach = run => (run?.rules?.magnet ?? 0) + ((run?.timers?.magnet ?? 0) > 0 ? ENGINE.MAGNET_POWERUP : 0);

// ---- Per-tier knobs -------------------------------------------------------------------
// The one place that decides what each quality tier spends on the v13 entity layer, for
// merging into the shared tier table. low is the cheapest readable version: flat vector
// telegraphs instead of noise shaders, baked sprites instead of lit meshes, few sparks.
//   shaders    animated meshes for flare, jets, hot lanes, wells and portals
//   lit        normal-mapped mines and power-ups (crystals follow objectFx's own `lit`)
//   particles  shatter / pickup / flash sprites alive at once
//   fieldLines well-to-rock bend lines and magnet pull lines
//   tint       full-screen slow-time tint (the ship ring always shows)
//   whiteGlow  the white-hole core glow
export const COURSE_TIERS = Object.freeze({
  low: Object.freeze({ shaders: false, lit: false, particles: 8, fieldLines: false, tint: true, whiteGlow: false }),
  medium: Object.freeze({ shaders: true, lit: true, particles: 16, fieldLines: true, tint: true, whiteGlow: true }),
  high: Object.freeze({ shaders: true, lit: true, particles: 28, fieldLines: true, tint: true, whiteGlow: true }),
  ultra: Object.freeze({ shaders: true, lit: true, particles: 40, fieldLines: true, tint: true, whiteGlow: true }),
});
// Reduced effects keeps every telegraph but drops motion: no pulsing, fewer sparks.
export function courseFxSettings(tier = 'high', reduced = false) {
  const base = COURSE_TIERS[tier] ?? COURSE_TIERS.high;
  return reduced ? { ...base, particles: Math.min(base.particles, 8), pulse: false } : { ...base, pulse: true };
}
