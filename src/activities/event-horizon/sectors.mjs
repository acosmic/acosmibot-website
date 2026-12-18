// Sector looks: each run's `course.sector` (0-7) picks a place in the galaxy.
// A sector is presentation only. It sets the colour script for the black hole,
// the nebula fog, the starfield and the infalling dust, plus a few small shape
// parameters, so every sector feels like a different place while hazards,
// pickups and the scoring lanes read exactly the same.
//
// Seasons keep their identity. Classic uses the eight hand-tuned looks below.
// Halloween, Thanksgiving and Christmas supply their own palette family and the
// sector only nudges it (a small hue turn, which accent leads the fog) and
// borrows the sector's shape, so a Christmas run is always icy blue and green,
// just a slightly different icy blue and green in each sector.
//
// Colours are display-referred RGB in 0..1 (the hole shader adds light in this
// space; an HDR pipeline treats them as linear scene values).

export const SECTOR_COUNT = 8;

// The innermost scoring lane starts at radius .465 (the simulation's death
// line). The accretion disk must have faded to nothing before it.
export const LANE_INNER = .465;
// Width of the screen-space fade that ends the disk light at `outer`.
export const LANE_FADE = .06;

// Shape parameters, shared by every season.
//   tilt       cos(inclination): how flat the disk looks (smaller = more edge-on)
//   outer      outer disk radius in hole units; emission is zero beyond it
//   ringSharpness photon ring sharpness (1 = default width, higher = thinner, brighter)
//   turbulence noise scale of the plasma (higher = finer, busier gas)
//   flow       how fast the turbulence churns
//   beam       Doppler beaming strength (approaching side brighter and bluer)
//   streaks    strength of the infall streaks inside the disk
//   fogDensity nebula fog density
//   warp       how swirly the fog is
const SHAPES = [
  { tilt: .30, outer: .450, ringSharpness: 1.0, turbulence: 1.00, flow: 1.0, beam: .55, streaks: .8, fogDensity: 1.00, warp: 1.0 },
  { tilt: .22, outer: .458, ringSharpness: 1.6, turbulence: 1.45, flow: 1.5, beam: .80, streaks: 1.0, fogDensity: .80, warp: 1.3 },
  { tilt: .36, outer: .462, ringSharpness: .80, turbulence: .70, flow: .7, beam: .40, streaks: .6, fogDensity: .90, warp: .8 },
  { tilt: .28, outer: .446, ringSharpness: 1.1, turbulence: 1.10, flow: 1.0, beam: .50, streaks: .9, fogDensity: 1.20, warp: 1.2 },
  { tilt: .26, outer: .450, ringSharpness: 1.9, turbulence: 1.30, flow: 1.3, beam: .65, streaks: 1.2, fogDensity: .90, warp: 1.4 },
  { tilt: .32, outer: .458, ringSharpness: 1.3, turbulence: .90, flow: .8, beam: .50, streaks: .7, fogDensity: .75, warp: .9 },
  { tilt: .34, outer: .445, ringSharpness: 1.0, turbulence: 1.20, flow: .9, beam: .50, streaks: .8, fogDensity: 1.10, warp: 1.1 },
  { tilt: .25, outer: .455, ringSharpness: 1.4, turbulence: 1.10, flow: 1.2, beam: .70, streaks: 1.0, fogDensity: 1.00, warp: 1.2 },
];

// Weather: the slow life of the disk and its occasional eruptions
// (hole-weather.mjs). Shared by every season, like the shape.
//   pace       speed of all slow motion (higher = livelier)
//   sway       how far the disk's tilt opens (fraction of tilt)
//   roll       precession of the disk's axis (radians, max)
//   breath     how much the band's thickness and brightness breathe
//   gust       strength of turbulence travelling along the band
//   storm      event rate multiplier
//   punch      event intensity multiplier
//   band2      chance per slot that a second, fainter band forms
//   band2Roll  how far the second band is tilted against the first (radians)
//   mix        per-kind chance per slot: [prominence, hotspot, ripple, flare]
const WEATHER = [
  // Amber Classic: balanced.
  { pace: 1.0, sway: .10, roll: .05, breath: .60, gust: .35, storm: 1.0, punch: .82, band2: .45, band2Roll: .2, mix: [.5, .45, .45, .35] },
  // Blue Quasar: stormy, fast gusts, hotspots and ripples.
  { pace: 1.35, sway: .12, roll: .045, breath: .80, gust: .55, storm: 1.4, punch: .95, band2: .55, band2Roll: .24, mix: [.35, .6, .6, .45] },
  // Red Giant: slow and heavy, rare but tall prominences.
  { pace: .70, sway: .07, roll: .04, breath: .50, gust: .25, storm: .75, punch: 1.0, band2: .30, band2Roll: .16, mix: [.75, .3, .3, .4] },
  // Emerald Nebula: gentle, a second band often.
  { pace: .85, sway: .10, roll: .05, breath: .70, gust: .35, storm: .9, punch: .75, band2: .65, band2Roll: .22, mix: [.45, .45, .4, .35] },
  // Violet Magnetar: stormy, ring ripples, strong precession.
  { pace: 1.25, sway: .14, roll: .05, breath: .70, gust: .50, storm: 1.3, punch: .9, band2: .45, band2Roll: .28, mix: [.45, .4, .7, .4] },
  // White Gold: calm and regal, slow brightenings.
  { pace: .80, sway: .08, roll: .04, breath: .55, gust: .30, storm: .85, punch: .8, band2: .35, band2Roll: .18, mix: [.35, .4, .35, .6] },
  // Deep Teal: the calmest place in the galaxy.
  { pace: .60, sway: .06, roll: .03, breath: .45, gust: .22, storm: .6, punch: .65, band2: .30, band2Roll: .15, mix: [.4, .4, .35, .3] },
  // Crimson and Ice: the most tilted, hotspots.
  { pace: 1.10, sway: .16, roll: .055, breath: .65, gust: .45, storm: 1.1, punch: .9, band2: .50, band2Roll: .3, mix: [.4, .6, .45, .35] },
].map(w => Object.freeze({ ...w, mix: Object.freeze(w.mix) }));

// Classic palettes. disk = [hot inner gas, mid disk, cool outer edge].
// fog = three nebula tints, stars = [cool, warm, accent], dust = infalling specks.
const CLASSIC = [
  { name: 'Amber Classic',
    disk: [[1, .84, .56], [1, .52, .16], [.78, .18, .08]], ring: [1, .86, .62], glow: [1, .50, .26],
    fog: [[.36, .14, .46], [.09, .20, .42], [.46, .12, .26]], stars: [[.80, .74, 1], [1, .90, .78], [.80, .93, 1]], dust: [1, .80, .58] },
  { name: 'Blue Quasar',
    disk: [[.88, .96, 1], [.36, .62, 1], [.14, .20, .72]], ring: [.82, .92, 1], glow: [.32, .52, 1],
    fog: [[.08, .18, .50], [.05, .34, .52], [.22, .12, .52]], stars: [[.78, .88, 1], [1, .96, .90], [.66, .80, 1]], dust: [.72, .86, 1] },
  { name: 'Red Giant',
    disk: [[1, .84, .60], [1, .36, .12], [.56, .07, .04]], ring: [1, .74, .50], glow: [1, .32, .14],
    fog: [[.50, .10, .06], [.42, .20, .06], [.30, .06, .16]], stars: [[1, .82, .70], [1, .66, .50], [1, .94, .86]], dust: [1, .62, .40] },
  { name: 'Emerald Nebula',
    disk: [[.90, 1, .86], [.32, .94, .56], [.05, .40, .30]], ring: [.84, 1, .88], glow: [.24, .86, .52],
    fog: [[.04, .36, .24], [.08, .26, .36], [.22, .40, .10]], stars: [[.82, 1, .90], [.94, 1, .80], [.74, .92, 1]], dust: [.70, 1, .80] },
  { name: 'Violet Magnetar',
    disk: [[.96, .88, 1], [.70, .36, 1], [.34, .10, .62]], ring: [.92, .84, 1], glow: [.62, .30, 1],
    fog: [[.32, .08, .52], [.50, .10, .40], [.12, .10, .46]], stars: [[.86, .78, 1], [1, .80, .94], [.78, .82, 1]], dust: [.86, .72, 1] },
  { name: 'White Gold',
    disk: [[1, 1, .94], [1, .84, .48], [.68, .46, .18]], ring: [1, .97, .86], glow: [1, .78, .40],
    fog: [[.32, .24, .10], [.20, .16, .22], [.36, .28, .16]], stars: [[1, .96, .86], [1, .88, .66], [.90, .94, 1]], dust: [1, .92, .70] },
  { name: 'Deep Teal',
    disk: [[.86, 1, 1], [.20, .80, .86], [.04, .30, .46]], ring: [.80, 1, 1], glow: [.16, .70, .80],
    fog: [[.03, .26, .34], [.04, .14, .36], [.10, .34, .30]], stars: [[.80, .98, 1], [.92, 1, .94], [.70, .86, 1]], dust: [.66, .96, 1] },
  { name: 'Crimson and Ice',
    disk: [[.88, .96, 1], [.94, .24, .32], [.46, .05, .12]], ring: [.78, .92, 1], glow: [.90, .20, .30],
    fog: [[.44, .05, .12], [.10, .26, .50], [.30, .06, .24]], stars: [[.80, .92, 1], [1, .78, .80], [.86, .96, 1]], dust: [.90, .94, 1] },
];

// Seasonal families. Disk colours match seasonal.mjs so the low-tier fallback and
// the cinematic hole agree; the sector only turns the hue a little.
const SEASON_FAMILIES = {
  halloween: { name: 'Haunted',
    disk: [[1, .90, .62], [1, .48, .10], [.50, .16, .72]], ring: [1, .78, .44], glow: [1, .42, .12],
    fog: [[.40, .14, .60], [.16, .42, .14], [.56, .24, .05]], stars: [[.73, 1, .60], [1, .76, .48], [.90, .85, 1]], dust: [1, .72, .40] },
  thanksgiving: { name: 'Harvest',
    disk: [[1, .95, .80], [.98, .64, .20], [.60, .22, .08]], ring: [1, .88, .62], glow: [1, .58, .24],
    fog: [[.52, .24, .09], [.46, .36, .10], [.38, .10, .15]], stars: [[1, .85, .63], [1, .72, .42], [1, .94, .85]], dust: [1, .84, .56] },
  christmas: { name: 'Winter',
    disk: [[.95, .98, 1], [.50, .80, 1], [.20, .35, .85]], ring: [.86, .95, 1], glow: [.44, .70, 1],
    fog: [[.08, .42, .28], [.10, .28, .62], [.50, .10, .16]], stars: [[1, .60, .60], [.60, 1, .69], [.92, .96, 1]], dust: [.90, .96, 1] },
};

// Within a season family the sector turns the hue by at most 20 degrees.
const SEASON_HUE = [0, 14, -12, 20, -18, 8, -6, 16];
const SEASON_SATURATION = [1, 1.05, .94, 1.08, 1, .9, 1.04, 1];

export const MAX_SEASON_HUE_TURN = 20;

export function normalizeSector(value) {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n)) return 0;
  return ((n % SECTOR_COUNT) + SECTOR_COUNT) % SECTOR_COUNT;
}

// `?sector=3` style override. Pure, so it can be tested without a DOM.
export function sectorFromSearch(search) {
  const match = /[?&]sector=(-?\d+)/.exec(String(search ?? ''));
  return match ? normalizeSector(match[1]) : null;
}

// Engine value first, a dev-only URL override wins for QA, otherwise sector 0.
const DEV = typeof import.meta.env === 'object' && import.meta.env?.DEV === true;
export function resolveSector(value, { dev = DEV, search = globalThis.location?.search } = {}) {
  if (dev) {
    const override = sectorFromSearch(search);
    if (override !== null) return override;
  }
  return Number.isInteger(value) ? normalizeSector(value) : 0;
}

// --- small colour helpers (pure) ---------------------------------------------
const clamp01 = n => Math.min(1, Math.max(0, n));
function rgbToHsl([r, g, b]) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min, s = l > .5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hslToRgb([h, s, l]) {
  const hue = ((h % 360) + 360) % 360 / 360;
  if (s === 0) return [l, l, l];
  const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const channel = t => {
    t = ((t % 1) + 1) % 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [channel(hue + 1 / 3), channel(hue), channel(hue - 1 / 3)];
}
export function hueOf(rgb) { return rgbToHsl(rgb)[0]; }
function turn(rgb, degrees, saturation = 1) {
  const [h, s, l] = rgbToHsl(rgb);
  return hslToRgb([h + degrees, clamp01(s * saturation), l]).map(v => Math.round(clamp01(v) * 1000) / 1000);
}
const rotate = (list, n) => list.map((_, i) => list[(i + n) % list.length]);

function freeze(theme) {
  for (const value of Object.values(theme)) {
    if (Array.isArray(value)) { for (const item of value) if (Array.isArray(item)) Object.freeze(item); Object.freeze(value); }
  }
  return Object.freeze(theme);
}

const cache = new Map();

// Pure: the same (id, season) always yields the same frozen theme object.
export function sectorTheme(id, season = 'classic') {
  const sector = normalizeSector(id);
  const family = SEASON_FAMILIES[season] ? season : 'classic';
  const key = `${family}:${sector}`;
  if (cache.has(key)) return cache.get(key);
  const shape = SHAPES[sector];
  let colours;
  if (family === 'classic') {
    colours = CLASSIC[sector];
  } else {
    const base = SEASON_FAMILIES[family], hue = SEASON_HUE[sector], sat = SEASON_SATURATION[sector];
    const t = rgb => turn(rgb, hue, sat);
    colours = {
      name: `${base.name} ${sector + 1}`,
      disk: base.disk.map(t), ring: t(base.ring), glow: t(base.glow),
      fog: rotate(base.fog, sector % 3).map(t), stars: base.stars.map(t), dust: t(base.dust),
    };
  }
  const theme = freeze({
    sector, season: family, name: colours.name,
    disk: colours.disk.map(c => [...c]), ring: [...colours.ring], glow: [...colours.glow],
    fog: colours.fog.map(c => [...c]), stars: colours.stars.map(c => [...c]), dust: [...colours.dust],
    ...shape, weather: WEATHER[sector],
  });
  cache.set(key, theme);
  return theme;
}

// Low tier draws no fog, shader stars or disk shader, so a sector would only change the HUD
// accent there. Its baked sky sprites are tinted instead, and the baked hole gets a halo in
// the sector's glow colour. Tints are relative to sector 0 of the same season, so sector 0
// is exactly the untinted artwork (tint 1,1,1 and no halo).
export function lowTierLook(theme, software = false) {
  const base = sectorTheme(0, theme.season);
  const relative = (colour, reference) => {
    const ratio = colour.map((v, i) => v / Math.max(reference[i], .02)), top = Math.max(...ratio, 1e-6);
    return ratio.map(v => .15 + .85 * Math.min(1, v / top));
  };
  return { far: relative(theme.fog[0], base.fog[0]), near: relative(theme.fog[1], base.fog[1]),
    halo: [...theme.glow], haloAlpha: theme.sector === 0 || software ? 0 : .34 };
}

// --- geometry shared with the hole shader (kept in JS so tests can check it) ---

// Radius at which the shadow's edge and the photon ring sit (hole units).
export const SHADOW_RADIUS = .35;
export const DISK_INNER = .372;
// The lensed far side of the disk arcs over the shadow. For a screen point p
// above the hole, the light came from the unlensed sky point p * |p|^2 / (|p|^2 + K*p.y)
// (thin-lens point-mass deflection that grows with depth behind the hole, solved
// in closed form). K is chosen so the disk's inner edge hugs the photon ring.
const ARC_HUG = .364;
export function lensStrength(tilt) {
  return ARC_HUG * ARC_HUG / (DISK_INNER * tilt) - ARC_HUG;
}
// Screen radius, straight above the hole, of the lensed image of disk radius R.
export function lensedArcRadius(R, tilt) {
  const K = lensStrength(tilt), b = R * tilt;
  // Solve rho^2 / (rho + K) = b for rho > 0.
  return (b + Math.sqrt(b * b + 4 * b * K)) / 2;
}
// The shader multiplies all disk light by a screen-radius fade that reaches zero
// at `outer`, so this is the furthest radius any disk light can reach.
export function diskScreenExtent(theme) {
  return theme.outer;
}
