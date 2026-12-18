// The pilot's cape in the black hole's wind. Presentation only: nothing here reads or
// writes the simulation; the renderer feeds it what the flight looks like.
//
// Three parts, all pure:
//   capeFrame(cape)            the cape region of a rider (rocket-art.mjs `cape`) as a
//                              frame: root line, stream axis and length, band widths
//   capeWeights(frame, x, y)   where a sprite point sits on the cloth (s from root 0 to
//                              tip 1, v across) and how freely it moves (w, 0 = rigid)
//   capeWind(flight)           what the wind is doing (strength, flutter frequency,
//                              amplitude, ripple, sag, gustiness) for a flight state
//   createCapeMotion()         eases toward capeWind's targets frame by frame and keeps
//                              the travelling-wave phases and the cape's swing lag
//   capeOffset(frame, point, motion, out)   a point's displacement in sprite units
// pixi-cape.mjs turns these into a deformed mesh of the rider's own artwork.
const TAU = Math.PI * 2;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrap = a => a - TAU * Math.floor(a / TAU);

// Travelling waves along the cloth: cycles from root to tip, and how far past the tip
// the stream coordinate may run (vertices in the empty margin beyond the tip).
const WAVE = 1.05, RIPPLE_WAVE = 2.2, TAIL = 1.25;
// Largest swing of the cape about its root from the rider's turns (radians).
const SWING_MAX = .45;

export function capeFrame(cape) {
  const [[ax, ay], [bx, by]] = cape.root;
  const mx = (ax + bx) / 2, my = (ay + by) / 2;
  const dx = cape.tip[0] - mx, dy = cape.tip[1] - my, length = Math.hypot(dx, dy);
  const ux = dx / length, uy = dy / length;
  // Root direction; s is measured from the root line along the stream (so every point
  // on the root segment has s = 0 even when the root is not square to the stream).
  let rx = bx - ax, ry = by - ay;
  const rl = Math.hypot(rx, ry) || 1; rx /= rl; ry /= rl;
  const cross = rx * uy - ry * ux;
  return { ax, ay, mx, my, ux, uy, nx: -uy, ny: ux, rx, ry, cross: Math.abs(cross) < 1e-6 ? 1e-6 : cross, length,
    width: cape.width, pad: cape.pad, falloff: cape.falloff };
}

// out: {s, v, w}. s: 0 on the root line, 1 at the tip. v: signed distance across the
// stream axis in units of the local band half-width. w: freedom of motion, 0..1.
export function capeWeights(f, x, y, out = {}) {
  const px = x - f.ax, py = y - f.ay;
  const s = (f.rx * py - f.ry * px) / f.cross / f.length;
  const across = (x - f.mx) * f.nx + (y - f.my) * f.ny;
  const half = f.width[0] + (f.width[1] - f.width[0]) * clamp(s, 0, 1);
  const outside = Math.abs(across) - half;
  const lateral = outside <= 0 ? 1 : 1 - smoothstep(0, f.pad, outside);
  // Fades in from the root over `falloff`, and out in the margin beyond the tip.
  const rise = smoothstep(0, f.falloff, s), tail = 1 - smoothstep(TAIL - .1, TAIL + .05, s);
  out.s = s; out.v = across / half; out.w = s <= 1e-9 ? 0 : rise * lateral * tail; // the root line itself, to rounding
  return out;
}

// flight: {mode, flying, boost 0..1, velocity (radial), multiplier 1..5, tide 0..1,
//          phase (Phase Shift on), dying 0..1 (falling into the hole), victory}
// Strength is the wind the cloth feels: calm in the lobby, the orbital stream in flight,
// more under thrust, deeper in the well (the multiplier), with radial speed and in the
// Tide's surges (gusts). Phase Shift drops the pilot half out of the wind: a slow, heavy
// billow. Falling through the horizon the cape thrashes.
export function capeWind({ mode = 'intro', flying = false, boost = 0, velocity = 0, multiplier = 1, tide = 0, phase = false, dying = 0, victory = false } = {}) {
  const lobby = mode === 'intro' || mode === 'preparing';
  let strength = lobby ? .3 : flying || victory ? .62 : mode === 'ready' ? .48 : .42;
  if (flying || victory) {
    strength += .38 * clamp(boost, 0, 1) + .32 * clamp((multiplier - 1) / 3, 0, 1)
      + .22 * clamp(Math.abs(velocity) / .34, 0, 1);
  }
  let gust = .15 + .85 * clamp(tide, 0, 1), freqScale = 1, ampScale = 1;
  if (phase) { strength *= .6; freqScale = .5; ampScale = 1.2; }
  if (dying > 0) { const d = clamp(dying, 0, 1); strength += (1.7 - strength) * d; gust += (1 - gust) * d; }
  strength = clamp(strength, 0, 1.7);
  return {
    strength,
    freq: (.8 + 1.45 * strength) * freqScale,
    amp: (.075 + .05 * Math.min(strength, 1.2)) * ampScale,
    ripple: (.35 + .3 * Math.min(1, strength)) * (phase ? .5 : 1),
    sag: .2 * (1 - Math.min(1, strength / .9)),
    gust: clamp(gust, 0, 1),
  };
}

// Rates (1/s) at which the eased values follow their targets: fast enough that boost
// visibly snaps the cloth, slow enough that no state change pops.
const RATE = { strength: 5, freq: 2.5, amp: 4, ripple: 3, sag: 2.5, gust: 2 };
const SPRING = 38, DAMPING = 7.5, SUBSTEP = 1 / 240;

export function createCapeMotion(initial = capeWind()) {
  const m = { theta: 0, ripplePhase: 1.7, gustPhase: .4, gustPhase2: 2.2, swing: 0, swingVelocity: 0, rotation: null,
    strength: initial.strength, freq: initial.freq, amp: initial.amp, ripple: initial.ripple, sag: initial.sag, gust: initial.gust,
    gain: 1 };
  return {
    state: m,
    // dt: render seconds (already slowed in slow motion). rotation: the rider's on-screen
    // rotation, whose changes the cloth lags behind. frozen: hold still (hitstop).
    step(dt, target, rotation = 0, frozen = false) {
      if (m.rotation === null) m.rotation = rotation;
      if (frozen || !(dt > 0)) { m.rotation = rotation; return m; }
      dt = Math.min(dt, .1);
      const freq = m.freq;
      for (const key in RATE) m[key] += (target[key] - m[key]) * (1 - Math.exp(-dt * RATE[key]));
      // The phases integrate the eased frequency (trapezoid: the same at 60 and 144 Hz).
      const advance = TAU * (freq + m.freq) / 2 * dt;
      m.theta = wrap(m.theta + advance);
      m.ripplePhase = wrap(m.ripplePhase + advance * 1.62);
      // Gusts: a slow, irregular swell of the flutter (two incommensurate sines, each
      // phase wrapped on its own so neither ever jumps).
      const gustRate = TAU * (.3 + .35 * m.gust) * dt;
      m.gustPhase = wrap(m.gustPhase + gustRate); m.gustPhase2 = wrap(m.gustPhase2 + gustRate * 2.31);
      m.gain = 1 + m.gust * (.38 * Math.sin(m.gustPhase) + .22 * Math.sin(m.gustPhase2));
      // The cloth keeps its heading for a moment when the rider turns, then springs back.
      let turn = rotation - m.rotation; m.rotation = rotation;
      if (!Number.isFinite(turn) || Math.abs(turn) > 1) turn = 0;
      m.swing -= turn;
      for (let left = dt; left > 1e-9; left -= SUBSTEP) {
        const h = Math.min(SUBSTEP, left);
        m.swingVelocity += (-SPRING * m.swing - DAMPING * m.swingVelocity) * h;
        m.swing += m.swingVelocity * h;
      }
      if (Math.abs(m.swing) > SWING_MAX) { m.swing = Math.sign(m.swing) * SWING_MAX; m.swingVelocity *= .5; }
      return m;
    },
    reset(target = capeWind()) { Object.assign(m, { swing: 0, swingVelocity: 0, rotation: null, gain: 1 }); for (const key in RATE) m[key] = target[key]; },
  };
}

// The displacement of one cloth point (from capeWeights) in sprite units. `x, y` is the
// point's rest position. Positive swing turns the cloth toward the frame's normal.
export function capeOffset(f, x, y, p, m, out = {}) {
  if (!(p.w > 0)) { out.x = 0; out.y = 0; return out; }
  const s = Math.min(p.s, TAIL), reach = p.w * Math.pow(Math.max(s, 0), 1.25), L = f.length;
  const a = m.amp * m.gain;
  const wave = Math.sin(m.theta - TAU * WAVE * s + .55 * p.v) + m.ripple * Math.sin(m.ripplePhase - TAU * RIPPLE_WAVE * s - .9 * p.v);
  const normal = L * reach * a * wave;
  const along = L * reach * a * .22 * Math.sin(m.theta - TAU * WAVE * s - 1.2);
  // Swing and sag turn the cloth about the root; the turn grows along it.
  const angle = (m.swing - m.sag) * p.w * Math.min(s, 1.1);
  const dx = x - f.mx, dy = y - f.my, c = Math.cos(angle) - 1, sn = Math.sin(angle);
  out.x = f.nx * normal + f.ux * along + dx * c - dy * sn;
  out.y = f.ny * normal + f.uy * along + dx * sn + dy * c;
  return out;
}
