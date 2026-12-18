// Black-hole weather: slow organic motion of the accretion disk and occasional
// "solar flare" style events on the disk and rim. Pure and stateless: every
// value is a function of (sector weather, visual seed, weather time) plus an
// optional gameplay "excitement" input, so a paused frame is stable and a
// spectator sees the same kind of sky as the pilot. Nothing here reads or
// writes simulation state; the caller passes plain numbers.
//
// The hole shader (pixi-shaders.mjs) reads the result as uniforms. All event
// light lives inside the hole, its photon ring and the inner disk, and the
// shader multiplies it by the same screen-radius fade that ends the disk before
// the first scoring lane (sectors.mjs LANE_INNER). `eventReach` states the
// furthest radius each kind can reach; hole-weather.test.mjs checks it for every
// sector and intensity.
//
// Visual language (kept distinct from gameplay hazards): soft, volumetric light
// in the disk's own colours, no hard edges, no cones, beams or rings that sweep
// through the lanes, no warning colours.
//
// Weather time: the caller's clock (the hole's render time). Reduced effects
// runs it at a third of the speed and limits events to slow brightness changes.

import { SHADOW_RADIUS, DISK_INNER, LANE_INNER, lensStrength } from './sectors.mjs';

const TAU = Math.PI * 2;
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

export const EVENT_KINDS = Object.freeze(['prominence', 'hotspot', 'ripple', 'flare']);
// The text drawn inside the shadow (title, phase and combo callouts) sits above
// this screen height (hole units, y up). Band light inside the shadow stays below
// it; the shader also dims anything extra that strays above it.
export const QUIET_Y = -.05;
// Photon ring radius (shader: RS*1.012) and where prominences are anchored.
export const RIM_RADIUS = SHADOW_RADIUS * 1.012;
// Every event stays at least this far inside the sector's disk edge, which itself
// is inside the first lane.
export const EVENT_MARGIN = .012;

// ---- seeded hashing --------------------------------------------------------
function hash(seed, channel, slot) {
  let h = Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b);
  h ^= Math.imul((channel | 0) + 0x632be5ab, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 13), 0x27d4eb2f);
  h ^= Math.imul((slot | 0) + 0x165667b1, 0x2c1b3c6d);
  h ^= h >>> 15; h = Math.imul(h, 0x297a2d39); h ^= h >>> 12; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
// A slow, non-repeating value in [-1, 1]: three sines with irrational period
// ratios and seeded phases, plus smooth seeded value noise. Period ~ `period`.
function drift(t, seed, channel, period) {
  const f = t / period;
  const s = .42 * Math.sin(TAU * f + hash(seed, channel, 1) * TAU)
    + .26 * Math.sin(TAU * f * 1.618034 + hash(seed, channel, 2) * TAU)
    + .14 * Math.sin(TAU * f * .4142136 + hash(seed, channel, 3) * TAU);
  const x = f * .73 + hash(seed, channel, 4) * 97, i = Math.floor(x), u = x - i, w = u * u * (3 - 2 * u);
  const n = lerp(hash(seed, channel + 7919, i), hash(seed, channel + 7919, i + 1), w) * 2 - 1;
  return clamp(s + .3 * n, -1, 1);
}

// ---- geometry limits (pure, tested) ----------------------------------------
// Room between the rim and the sector's disk edge for anything that rises.
const roomOf = outer => outer - RIM_RADIUS - EVENT_MARGIN;
export const PROMINENCE_THICK = [.004, .0085];
export const PROMINENCE_GLOW = 2.4; // glow sigma in core widths
export function prominenceHeight(outer, intensity) {
  const thick = lerp(PROMINENCE_THICK[0], PROMINENCE_THICK[1], clamp(intensity, 0, 1));
  return clamp(.024 + .05 * clamp(intensity, 0, 1), 0, roomOf(outer) - 2.2 * thick * PROMINENCE_GLOW);
}
export function prominenceThickness(intensity) { return lerp(PROMINENCE_THICK[0], PROMINENCE_THICK[1], clamp(intensity, 0, 1)); }
export const SPOT_SIGMA = .011;
export function hotspotRadius(outer, u) {
  return lerp(DISK_INNER + .014, Math.min(.42, outer - EVENT_MARGIN - 2.2 * SPOT_SIGMA), clamp(u, 0, 1));
}
export const BAND2_WIDTH = [.011, .019];
export function band2Radius(outer, u, width) {
  return lerp(DISK_INNER + .016, Math.min(.425, outer - EVENT_MARGIN - 2.2 * width), clamp(u, 0, 1));
}
export const RIPPLE_GLOW = { radius: SHADOW_RADIUS * 1.03, sigma: .016 };
// Furthest screen radius (hole units) any light of an event kind can reach,
// for a sector theme and an intensity in 0..1 (emission below 1% of its peak).
export function eventReach(kind, theme, intensity = 1) {
  const outer = theme.outer;
  switch (kind) {
    case 'prominence': {
      const thick = prominenceThickness(intensity);
      return RIM_RADIUS + prominenceHeight(outer, intensity) + 2.2 * thick * PROMINENCE_GLOW;
    }
    // In-plane radius; the near side projects inward and the lensed far side is
    // compressed (sectors.mjs lensedArcRadius < R), so the screen radius is smaller.
    case 'hotspot': return hotspotRadius(outer, 1) + 2.2 * SPOT_SIGMA;
    case 'band2': return band2Radius(outer, 1, BAND2_WIDTH[1]) + 2.2 * BAND2_WIDTH[1];
    case 'ripple': return RIPPLE_GLOW.radius + 2.2 * RIPPLE_GLOW.sigma;
    // A flare brightens the existing disk light, which already ends at `outer`.
    case 'flare': return Math.min(outer, LANE_INNER);
    default: return 0;
  }
}

// ---- schedules ------------------------------------------------------------
// Each kind runs on its own slot clock (incommensurate lengths). In a slot an
// event happens with the sector's probability, starts at a random offset and
// lives entirely inside the slot, so evaluating one slot is enough and the
// gaps between events are irregular (0 to almost two slot lengths).
const CHANNELS = {
  prominence: { id: 11, slot: 29, dur: [6.5, 10.5] },
  hotspot: { id: 12, slot: 37, dur: [10, 16] },
  ripple: { id: 13, slot: 19, dur: [2.8, 4.4] },
  flare: { id: 14, slot: 53, dur: [3.5, 6.5] },
};
const BAND2 = { id: 21, slot: 83, dur: [.5, .82], form: 9, fade: 11 };
export const SCHEDULE = Object.freeze({ channels: CHANNELS, band2: BAND2 });

function slotEvent(kind, tw, w, seed, out) {
  const c = CHANNELS[kind], index = EVENT_KINDS.indexOf(kind);
  const slot = Math.max(c.slot / w.storm, c.dur[1] * 1.35);
  const i = Math.floor(tw / slot);
  const r = k => hash(seed, c.id * 31 + k, i);
  out.on = false;
  if (r(0) >= clamp(w.mix[index], 0, .95)) return out;
  const dur = lerp(c.dur[0], c.dur[1], r(1)), start = i * slot + (slot - dur) * r(2);
  const s = (tw - start) / dur;
  if (s < 0 || s >= 1) return out;
  // Mostly modest, now and then spectacular.
  let intensity = .3 + .6 * Math.pow(r(3), 2.2);
  if (r(4) < .12) intensity = .88 + .12 * r(5);
  out.on = true; out.s = s; out.t0 = start; out.dur = dur; out.intensity = intensity * w.punch;
  out.u = r(6); out.v = r(7);
  return out;
}

// ---- the result object ------------------------------------------------------
export function createWeather() {
  return {
    // Band motion (uniforms of the main disk).
    tilt: .3, lens: 0, roll: 0, falloff: 3, gain: 1, gust: [0, 0, 0, 0],
    // Second band: tilt, roll, radius, amplitude / width, dissolve, phase, beam.
    band2: [.45, 0, .4, 0], band2b: [.015, 1, 0, 0],
    // Events. prominence: angle, half separation, height, amplitude / thickness, drain, phase, detail
    prom: [0, .04, 0, 0], promb: [.006, 0, 0, 0],
    // hotspot: disk radius, disk angle, amplitude, tail length
    spot: [.4, 0, 0, .04],
    // ripple: origin angle, front angle, amplitude, width
    ripple: [0, 0, 0, .3],
    flare: 0,
    // Low-tier fallback: band squash and roll for the baked stream arcs.
    squash: 1,
    active: [],
  };
}

const scratch = { on: false, s: 0, t0: 0, dur: 0, intensity: 0, u: 0, v: 0 };

// tw: weather time (s). w: theme.weather. Options:
//   seed       visual seed (integer)
//   reduced    reduced effects
//   fx         tier level: 0 band motion only, 1 events (cheaper), 2 full
//   depth      0..1 how deep the pilot is diving (smoothed by the caller)
//   pulse      {t0, intensity} a gameplay pulse in weather time, or null
//   forced     {kind, t0, intensity, hold} dev override, or null
//   band2      'auto' | 'on' | 'off' (dev)
export function holeWeather(tw, theme, { seed = 1, reduced = false, fx = 2, depth = 0, pulse = null, forced = null, band2: band2Mode = 'auto' } = {}, out = createWeather()) {
  const w = theme.weather, base = theme.tilt;
  const calm = reduced ? .55 : 1, pace = w.pace;
  const t = tw * pace;
  out.active.length = 0;
  // A. Band motion. Tilt opens more than it flattens, so the band never climbs
  // into the text zone; roll is a gentle precession of the disk's axis.
  const n1 = drift(t, seed, 1, 47);
  const tiltF = n1 >= 0 ? 1 + w.sway * n1 * calm : 1 + w.sway * .3 * n1 * calm;
  out.tilt = base * tiltF;
  out.lens = lensStrength(out.tilt);
  out.roll = w.roll * calm * drift(t, seed, 2, 67);
  out.falloff = 3 + 1.1 * w.breath * calm * drift(t, seed, 3, 23);
  out.gain = 1 + .2 * w.breath * calm * drift(t, seed, 4, 31) + .06 * clamp(depth, 0, 1);
  // Turbulence travelling along the band: a monotonic phase with a wobbling speed.
  const speed = .07 * w.gust * pace;
  out.gust[0] = tw * speed + .6 * speed / .105 * Math.sin(tw * .105 + hash(seed, 5, 0) * TAU);
  out.gust[1] = w.gust * calm * (.6 + .4 * drift(t, seed, 6, 41));
  out.gust[2] = tw * .021 * pace;
  out.squash = tiltF;
  if (fx <= 0) { out.band2[3] = 0; out.prom[3] = out.spot[2] = out.ripple[2] = out.flare = 0; return out; }

  // Second band: forms, lives a while and dissolves, not on a beat.
  const b = BAND2, slot = b.slot / Math.sqrt(pace), i = Math.floor(tw / slot);
  const r = k => hash(seed, b.id * 31 + k, i);
  let env = 0;
  const happens = band2Mode === 'on' || (band2Mode === 'auto' && r(0) < w.band2);
  if (happens) {
    const dur = band2Mode === 'on' ? slot : slot * lerp(b.dur[0], b.dur[1], r(1));
    const start = band2Mode === 'on' ? i * slot : i * slot + (slot - dur) * r(2);
    const age = tw - start, left = start + dur - tw;
    if (band2Mode === 'on') env = 1;
    else if (age >= 0 && left > 0) env = smooth(0, b.form * (reduced ? 1.6 : 1), age) * smooth(0, b.fade * (reduced ? 1.6 : 1), left);
  }
  if (env > 0) {
    const width = lerp(BAND2_WIDTH[0], BAND2_WIDTH[1], r(5));
    out.band2[0] = clamp(base + .1 + .16 * r(3), .34, .58);
    out.band2[1] = (r(4) * 2 - 1) * w.band2Roll + .04 * calm * drift(t, seed, 22, 29);
    out.band2[2] = band2Radius(theme.outer, r(6), width);
    out.band2[3] = (.3 + .25 * r(7)) * env * (reduced ? .6 : 1);
    out.band2b[0] = width;
    // Dissolve threshold: the band condenses out of clumps and breaks back into them.
    out.band2b[1] = reduced ? -1 : 1.15 * (1 - env) - .12;
    out.band2b[2] = tw * .09 * pace;
    out.active.push({ kind: 'band2', env });
  } else out.band2[3] = 0;

  // B. Events.
  out.prom[3] = out.spot[2] = out.ripple[2] = out.flare = 0;
  const boost = 1 + .3 * clamp(depth, 0, 1);
  for (const kind of EVENT_KINDS) {
    if (reduced && kind !== 'flare') continue;
    let e = slotEvent(kind, tw, w, seed, scratch);
    if (forced && forced.kind === kind) {
      const c = CHANNELS[kind], dur = (c.dur[0] + c.dur[1]) / 2;
      let s = forced.hold != null ? forced.hold : (tw - forced.t0) / dur;
      if (forced.hold == null && forced.repeat) s = ((s % 1) + 1) % 1;
      if (s >= 0 && s < 1) { e = { on: true, s, t0: forced.t0, dur, intensity: forced.intensity ?? 1, u: forced.u ?? hash(seed, 99, Math.floor(forced.t0)), v: forced.v ?? .5 }; }
    }
    if (!e.on) continue;
    const I = clamp(e.intensity * boost, 0, 1), s = e.s;
    out.active.push({ kind, s, intensity: I });
    if (kind === 'prominence') {
      // Anchored on the rim, never on the top (the title sits inside there).
      out.prom[0] = -Math.PI / 2 + (e.u * 2 - 1) * 2.1;
      out.prom[1] = .028 + .03 * e.v;
      const hMax = prominenceHeight(theme.outer, I);
      const rise = s < .42 ? 1 - Math.pow(1 - s / .42, 2.2) : 1 - .8 * Math.pow((s - .42) / .58, 1.6);
      out.prom[2] = hMax * rise;
      out.prom[3] = (1.1 + 1.3 * I) * smooth(0, .1, s) * (1 - smooth(.72, 1, s));
      out.promb[0] = prominenceThickness(I);
      out.promb[1] = smooth(.4, 1, s);
      out.promb[2] = tw * .5;
      out.promb[3] = fx >= 2 ? 1 : 0;
    } else if (kind === 'hotspot') {
      out.spot[0] = hotspotRadius(theme.outer, e.v);
      // Orbits with the gas (the shader's rigid spin, a little faster inside).
      out.spot[1] = e.u * TAU - .34 * theme.flow * (tw - e.t0);
      out.spot[2] = (1.4 + 2 * I) * smooth(0, .14, s) * (1 - smooth(.55, 1, s));
      out.spot[3] = .025 + .07 * s;
    } else if (kind === 'ripple') {
      out.ripple[0] = e.u * TAU;
      out.ripple[1] = Math.PI * (1 - Math.pow(1 - s, 1.8));
      out.ripple[2] = (.8 + 1.4 * I) * smooth(0, .07, s) * Math.pow(1 - s, 1.2);
      out.ripple[3] = .2 + .45 * s;
    } else if (kind === 'flare') {
      const env2 = reduced ? Math.pow(Math.sin(Math.PI * s), 2) : smooth(0, .16, s) * Math.exp(-Math.max(0, s - .16) * 2.6) * (1 - smooth(.8, 1, s));
      out.flare = Math.max(out.flare, (reduced ? .22 : .55) * I * env2);
    }
  }
  // Gameplay pulse (a combo milestone): a ripple around the ring and a soft
  // brightening. Never needed: without gameplay input the sky runs on its own.
  if (pulse && tw >= pulse.t0) {
    const s = (tw - pulse.t0) / (reduced ? 9 : 3.2), I = clamp(pulse.intensity, 0, 1);
    if (s < 1) {
      out.active.push({ kind: 'pulse', s, intensity: I });
      if (reduced) out.flare = Math.max(out.flare, .15 * I * Math.pow(Math.sin(Math.PI * s), 2));
      else {
        out.flare = Math.max(out.flare, .3 * I * smooth(0, .1, s) * (1 - smooth(.25, 1, s)));
        const amp = (.7 + 1.1 * I) * smooth(0, .06, s) * Math.pow(1 - s, 1.3);
        if (amp > out.ripple[2]) {
          out.ripple[0] = pulse.angle ?? -Math.PI / 2; out.ripple[1] = Math.PI * (1 - Math.pow(1 - s, 1.8));
          out.ripple[2] = amp; out.ripple[3] = .2 + .45 * s;
        }
      }
    }
  }
  return out;
}

// Highest screen y (hole units, y up) of the main band's bright inner edge inside
// the shadow, for a tilt and roll. Used by tests to keep the text zone clear.
export function bandTop(tilt, roll, R = DISK_INNER, halfWidth = .3) {
  let top = -Infinity;
  for (let k = 0; k <= 200; k++) {
    const th = Math.PI + Math.PI * k / 200; // near half: in-plane y < 0
    const dx = R * Math.cos(th), dy = R * Math.sin(th) * tilt;
    // Screen point = rotate(-roll) of the disk-frame point.
    const x = Math.cos(roll) * dx - Math.sin(roll) * dy, y = Math.sin(roll) * dx + Math.cos(roll) * dy;
    if (Math.abs(x) <= halfWidth && Math.hypot(x, y) < SHADOW_RADIUS) top = Math.max(top, y);
  }
  return top;
}
