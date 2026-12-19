// Pure helpers behind the lit-object look: procedural normal maps, light rigs, and
// the per-tier feature table. No Pixi and no DOM here, so everything is unit-tested.
//
// The look: every solid object is a little sculpted body. Its key light is the blazing
// accretion disk (warm, from the direction of the hole), a cool rim light catches the
// far edge so the silhouette always separates from space, and the rocket's engine adds
// a coloured point light when it passes close by.

import { tierFeatures } from './pipeline.mjs';

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

// ---- Feature tiers ----
// The budgets live in the shared tier table (pipeline.mjs, TIER_FEATURES); this
// adds the reduced-effects rule on top: no motion-only extras, lighting stays.
// Unknown tier names fall back to high.
const ORDER = ['low', 'medium', 'high', 'ultra'];
export function tierLevel(tier) {
  const i = ORDER.indexOf(tier);
  return i < 0 ? 2 : i;
}
export function objectFxSettings(tier = 'high', reduced = false) {
  const f = tierFeatures(tier);
  return {
    // Normal-mapped, lit hazards. Low keeps the baked sprite art (cheapest path).
    lit: f.lit,
    // Engine and flare point lights on lit objects.
    pointLights: f.pointLights,
    // Long soft shadows pointing away from the hole.
    shadows: f.shadows,
    // Ribbon trail length in seconds; low still gets the ribbon, just shorter.
    trailSeconds: reduced ? 0 : f.trailSeconds,
    // Animated glint sweep over shards and pickups; static in reduced effects.
    glint: !reduced && f.glint,
    // Dash afterimages.
    ghosts: reduced ? 0 : f.ghosts,
    // World-space speed streaks at depth and under boost.
    streaks: reduced ? 0 : f.streaks,
    // Hull heat shimmer and disk light on the ship.
    hullLight: f.hullLight,
    // Big blurred foreground debris silhouettes.
    foreground: reduced ? 0 : f.foreground,
    // New lit bakes per frame; objects without a bake yet show their sprite art.
    bakesPerFrame: f.bakesPerFrame,
  };
}

// ---- Colour helpers ----
export const hexToRgb = hex => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
export const mixRgb = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const scaleRgb = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

// ---- Light rigs ----
// The key light takes its colour from the season's disk, so a re-coloured hole (seasons
// or sector looks) relights every rock automatically. The rim is a complementary cool
// light, and the ambient is a dim sky fill so the dark side never drops to pure black.
const RIMS = {
  classic: [.42, .62, 1], halloween: [.62, .42, 1], thanksgiving: [.5, .66, 1], christmas: [1, .46, .52],
};
const AMBIENTS = {
  classic: [.15, .14, .24], halloween: [.16, .13, .22], thanksgiving: [.19, .15, .17], christmas: [.15, .18, .25],
};
export function lightRig(theme = 'classic', disk = [[1, .94, .82], [1, .58, .24], [.82, .2, .12]]) {
  const key = mixRgb(disk[0], disk[1], .42);
  return {
    key: scaleRgb(key, 1.25),
    rim: RIMS[theme] ?? RIMS.classic,
    ambient: AMBIENTS[theme] ?? AMBIENTS.classic,
  };
}
// Disk light falls off with distance from the hole. `radius` is in orbit units (the
// hazard lanes sit between about .55 and 1.05); returns a multiplier near 1 mid-field.
export const diskFalloff = radius => clamp(Math.pow(.72 / Math.max(.3, radius), 1.35), .55, 1.6);
// Unit key-light vector from an object toward the hole, tilted toward the viewer so the
// front faces catch some light too. World axes: x right, y down, z toward the viewer.
export function keyDirection(dx, dy, elevation = .55) {
  const d = Math.hypot(dx, dy) || 1, flat = Math.sqrt(1 - elevation * elevation);
  return [dx / d * flat, dy / d * flat, elevation];
}

// ---- Materials ----
// gloss: Blinn exponent; spec: specular strength; emitAt: albedo luminance above which a
// pixel glows on its own (2 = never); emit: how strongly; light: how much of the light
// rig applies (0 = fully self-lit); relief: normal-map bump strength.
const MATERIALS = {
  rock: { gloss: 18, spec: .16, emitAt: 2, emit: 0, light: 1, relief: 1 },
  crosser: { gloss: 18, spec: .16, emitAt: 2, emit: 0, light: 1, relief: 1 },
  // Pickups are fully self-lit: the light rig never darkens a gem, so it can never read as debris.
  shard: { gloss: 40, spec: 0, emitAt: -1, emit: 1, light: 0, relief: .7 },
  resonance: { gloss: 40, spec: 0, emitAt: -1, emit: 1, light: 0, relief: .7 },
  plasma: { gloss: 10, spec: .1, emitAt: .5, emit: .9, light: .35, relief: .6 },
  crystal: { gloss: 48, spec: .8, emitAt: .62, emit: .7, light: 1, relief: 1 },
  mine: { gloss: 30, spec: .55, emitAt: .7, emit: 1, light: 1, relief: 1 },
  pickup: { gloss: 44, spec: .9, emitAt: .6, emit: .85, light: .5, relief: .8 },
};
// Seasonal skins keep their hazard type but get a finish that suits the drawing.
const SEASON_MATERIALS = {
  'christmas:rock': { gloss: 30, spec: .35, emitAt: 2, emit: 0, light: 1, relief: .8 },
  'christmas:crosser': { gloss: 26, spec: .3, emitAt: 2, emit: 0, light: 1, relief: .7 },
  'christmas:plasma': { gloss: 50, spec: .9, emitAt: .3, emit: .9, light: .3, relief: .6 },
  'halloween:rock': { gloss: 14, spec: .2, emitAt: .78, emit: .9, light: 1, relief: .8 },
  'halloween:crosser': { gloss: 40, spec: .5, emitAt: 2, emit: 0, light: 1, relief: .7 },
  'halloween:plasma': { gloss: 16, spec: .25, emitAt: .78, emit: 1, light: .55, relief: .8 },
  'thanksgiving:rock': { gloss: 12, spec: .12, emitAt: 2, emit: 0, light: 1, relief: .7 },
  'thanksgiving:crosser': { gloss: 18, spec: .18, emitAt: 2, emit: 0, light: 1, relief: .7 },
  'thanksgiving:plasma': { gloss: 30, spec: .5, emitAt: .45, emit: .9, light: .3, relief: .6 },
};
export function materialFor(type, theme = 'classic') {
  return SEASON_MATERIALS[`${theme}:${type}`] ?? MATERIALS[type] ?? MATERIALS.rock;
}
// Which sim objects get the lit treatment. Classic plasma stays a self-luminous sprite;
// seasonal plasma skins (lanterns, bulbs, gravy) are solid drawings, so they get lit
// with a strong emissive term instead.
export function isLitType(type, theme = 'classic') {
  if (type === 'plasma') return theme !== 'classic';
  return type === 'rock' || type === 'crosser' || type === 'shard' || type === 'resonance' || type === 'crystal';
}
// Objects that block disk light and cast a long shadow.
export const castsShadow = type => type === 'rock' || type === 'crosser' || type === 'crystal' || type === 'mine';

// ---- Procedural normal maps ----
// Separable box blur, repeated for a near-Gaussian result. Edges clamp.
export function boxBlur(src, w, h, radius, passes = 3) {
  const r = Math.max(0, Math.round(radius));
  if (!r) return Float32Array.from(src);
  let a = Float32Array.from(src), b = new Float32Array(src.length);
  const span = r * 2 + 1;
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += a[row + clamp(k, 0, w - 1)];
      for (let x = 0; x < w; x++) {
        b[row + x] = sum / span;
        sum += a[row + Math.min(w - 1, x + r + 1)] - a[row + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += b[clamp(k, 0, h - 1) * w + x];
      for (let y = 0; y < h; y++) {
        a[y * w + x] = sum / span;
        sum += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x];
      }
    }
  }
  return a;
}

// Builds a tangent-space normal map from painted artwork (canvas RGBA, not premultiplied).
// Height = a soft dome from the silhouette (so every shape reads as a rounded body) plus
// a high-pass of the luminance (dark craters dip, bright ridges rise). Output RGBA:
// R,G = normal x,y (0.5 = flat), B = cavity occlusion (1 = open), A = 255.
// `radius` is the object's radius in bitmap pixels; `relief` scales the surface detail.
export function buildNormalMap(rgba, w, h, { radius = Math.min(w, h) / 3, relief = 1, dome = 1 } = {}) {
  const n = w * h, alpha = new Float32Array(n), lum = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = rgba[i * 4 + 3] / 255;
    alpha[i] = a;
    lum[i] = a > 0 ? (rgba[i * 4] * .299 + rgba[i * 4 + 1] * .587 + rgba[i * 4 + 2] * .114) / 255 : 0;
  }
  const soft = boxBlur(alpha, w, h, radius * .3, 3);
  const local = boxBlur(lum, w, h, Math.max(1, radius * .12), 2);
  const height = new Float32Array(n), detail = new Float32Array(n);
  const domeHeight = radius * 1.25 * dome, detailHeight = radius * .22 * relief;
  for (let i = 0; i < n; i++) {
    // sqrt shapes the blurred mask into a rounded shoulder instead of a cone.
    const d = Math.sqrt(clamp(soft[i], 0, 1));
    detail[i] = (lum[i] - local[i]) * alpha[i];
    height[i] = d * domeHeight + detail[i] * detailHeight;
  }
  const out = new Uint8ClampedArray(n * 4);
  const at = (x, y) => height[clamp(y, 0, h - 1) * w + clamp(x, 0, w - 1)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    // Sobel gradient in pixels.
    const gx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1)) / 8;
    const gy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1)) / 8;
    let nx = -gx, ny = -gy, nz = 1;
    const len = Math.hypot(nx, ny, nz);
    nx /= len; ny /= len;
    const i = y * w + x, cavity = clamp(1 + detail[i] * 1.5, .45, 1);
    out[i * 4] = Math.round((nx * .5 + .5) * 255);
    out[i * 4 + 1] = Math.round((ny * .5 + .5) * 255);
    out[i * 4 + 2] = Math.round(cavity * 255);
    out[i * 4 + 3] = 255;
  }
  return out;
}
// Decodes one texel of a normal map (for tests and CPU-side checks).
export function decodeNormal(out, i) {
  const x = out[i * 4] / 255 * 2 - 1, y = out[i * 4 + 1] / 255 * 2 - 1;
  return [x, y, Math.sqrt(Math.max(0, 1 - x * x - y * y))];
}

// ---- Shadow geometry ----
// Shadow length grows toward the outer lanes (the disk is a near, wide light, so its
// shadows lengthen with distance). Returns [length, width] in pixels.
export function shadowShape(rr, radius) {
  const reach = clamp((radius - .45) / .6, 0, 1);
  return [rr * (4.5 + reach * 5.5), rr * 1.9];
}

// ---- Trail profile ----
// Ribbon half-width along the trail: full at the nozzle, tapering to a point. `u` runs
// 0 (head) to 1 (tail); boost and heat widen it.
export function ribbonWidth(size, u, boost = 0, heat = 0) {
  const taper = Math.pow(clamp(1 - u, 0, 1), .8) * clamp(u * 14 + .35, 0, 1);
  return size * (.05 + .045 * boost + .02 * heat) * taper;
}
// Speed-streak strength from depth (multiplier 1..5) and boost; 0 means hidden.
export const streakStrength = (multiplier = 1, boost = 0) => clamp((multiplier - 2.4) / 2.2 + boost * .35, 0, 1);
