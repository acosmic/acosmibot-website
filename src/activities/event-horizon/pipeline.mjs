// The render pipeline descriptor: one small shared object other modules read to
// match their work to the current quality level. It has no Pixi or DOM
// dependency, so shader and art modules (and their node tests) can import it.
//
//   import { pipeline, tierFeatures, onPipelineChange } from './pipeline.mjs';
//   if (pipeline.ultra) spawnExtraDust();
//   uniforms.uHdr = pipeline.hdr ? 1 : 0; uniforms.uExposure = pipeline.exposure;
//
// Only the renderer writes it (through updatePipeline). Everything here is
// presentation: nothing may feed back into the simulation.

export const TIERS = Object.freeze(['low', 'medium', 'high', 'ultra']);

// What each tier turns on and how much it may spend. This is the one budget
// table for every module: art modules read features, never tier names, so a
// new tier or a retuned one needs no changes elsewhere. Reduced effects is a
// separate switch each module applies on top (no motion-only extras).
//
// Frame passes
//   post         scene target + present pass (grade, vignette, tone curve, dither);
//                without it the scene draws straight to the canvas
//   hdr          half-float scene target where the GPU can render to one (needs post)
//   lens         gravitational lensing of the cached background
//   bgHz         redraws per second of the cached background (fog, stars, nebula)
//   bgEvery      ...and at most once per this many rendered frames, so a slow
//                device (software rendering at 12 fps) does not redraw the
//                whole sky every frame
//   bloom        bloom on the black hole only; bloomScale is the resolution of
//                its source relative to the scene, bloomLevels the blur depth
// Black hole and atmosphere
//   disk         cinematic hole shader (otherwise the original baked artwork)
//   holeDetail   turbulence octaves in the hole shader (1..4)
//   fogScale     fog texture downscale per axis (0 = no fog, the baked nebula shows)
//   fogEvery     redraw the fog every Nth frame
//   stars        dim deep-field stars (the bright ones and galaxies come with them)
//   dust         GPU dust specks at 1280x800 (fewer on smaller screens)
//   holeFx       hole weather (hole-weather.mjs): 0 = band motion only, as uniforms on
//                the low-tier arcs (no extra pass or draw call); 1 = second band and
//                eruptions with cheaper detail; 2 = full detail. All in the one hole shader.
// Objects and motion
//   lit          normal-mapped lit hazards (otherwise the baked sprite art)
//   pointLights  engine and plasma-flare lights on lit objects
//   shadows      long radial shadows behind solid objects
//   hullLight    disk light and heat shimmer on the rocket
//   foreground   blurred foreground debris silhouettes
//   streaks      world-space speed streaks
//   ghosts       Phase Shift afterimages
//   trailSeconds ribbon trail length
//   glint        light sweep over gems
//   bakesPerFrame  new lit bakes allowed per frame (others show the sprite art until baked)
//   entityShaders  v13 entities (wells, portals, hot lanes, flares, jets) use their
//                  GPU meshes; otherwise their canvas-baked fallback art
//   particles    multiplier on the particle cap (sparks, rings, debris bits)
//   extras       headroom for richer optional effects
// v13 course entities (pixi-course.mjs reads these through course-geometry courseFxSettings;
// entityShaders and lit above also switch its meshes)
//   courseSparks shatter / pickup / flash sprites alive at once
//   fieldLines   magnet pull lines (gravity-well bend arrows are a telegraph: every tier)
//   slowTint     full-screen slow-time tint (the ring on the ship always shows)
//   whiteGlow    the white-hole core glow
const LOW = Object.freeze({
  post: false, hdr: false, lens: false, bgHz: 10, bgEvery: 4, bloom: false, bloomScale: 0, bloomLevels: 0,
  disk: false, holeDetail: 1, fogScale: 0, fogEvery: 0, stars: 0, dust: 0,
  holeFx: 0,
  lit: false, pointLights: false, shadows: false, hullLight: false, foreground: 0, streaks: 0, ghosts: 6,
  trailSeconds: .32, glint: false, bakesPerFrame: 0, entityShaders: false, particles: .5, extras: false,
  courseSparks: 8, fieldLines: false, slowTint: true, whiteGlow: false,
});
export const TIER_FEATURES = Object.freeze({
  low: LOW,
  medium: Object.freeze({ ...LOW,
    post: true, hdr: true, lens: true, bgHz: 30, bgEvery: 1,
    disk: true, holeDetail: 3, fogScale: 4, fogEvery: 2, stars: 700, dust: 4000,
    holeFx: 1,
    lit: true, pointLights: true, shadows: true, hullLight: true, streaks: 14, ghosts: 10,
    trailSeconds: .5, glint: true, bakesPerFrame: 2, entityShaders: true, particles: .75,
    courseSparks: 16, fieldLines: true, whiteGlow: true }),
  high: Object.freeze({ ...LOW,
    post: true, hdr: true, lens: true, bgHz: 30, bgEvery: 1, bloom: true, bloomScale: .5, bloomLevels: 3,
    disk: true, holeDetail: 4, fogScale: 3, fogEvery: 1, stars: 1500, dust: 16000,
    holeFx: 2,
    lit: true, pointLights: true, shadows: true, hullLight: true, foreground: 3, streaks: 26, ghosts: 10,
    trailSeconds: .5, glint: true, bakesPerFrame: 3, entityShaders: true, particles: 1,
    courseSparks: 28, fieldLines: true, whiteGlow: true }),
  ultra: Object.freeze({ ...LOW,
    post: true, hdr: true, lens: true, bgHz: 60, bgEvery: 1, bloom: true, bloomScale: .5, bloomLevels: 4,
    disk: true, holeDetail: 4, fogScale: 2, fogEvery: 1, stars: 2600, dust: 40000,
    holeFx: 2,
    lit: true, pointLights: true, shadows: true, hullLight: true, foreground: 5, streaks: 36, ghosts: 12,
    trailSeconds: .62, glint: true, bakesPerFrame: 4, entityShaders: true, particles: 1.5, extras: true,
    courseSparks: 40, fieldLines: true, whiteGlow: true }),
});
// Unknown tier names (a future one) get the high budgets.
export const tierFeatures = tier => TIER_FEATURES[tier] ?? TIER_FEATURES.high;

// The live descriptor. Fields:
//   tier       'low' | 'medium' | 'high' | 'ultra' (after reduced-effects and fallback caps)
//   ultra      tier === 'ultra'
//   scale      scene resolution as a fraction of the reference (.5 to 1)
//   resolution device pixels per CSS pixel the scene renders at right now
//   hdr        true when the scene renders into a half-float target and is tone mapped
//   exposure   linear multiplier applied before the tone curve (1 = unchanged)
//   features   tierFeatures(tier)
//   refresh    detected display refresh rate (Hz); target: '60' | '120' | 'max'
//   software   the GPU is a software rasterizer
export const pipeline = {
  tier: 'high', ultra: false, scale: 1, resolution: 1, hdr: false, exposure: 1,
  features: TIER_FEATURES.high, refresh: 60, target: 'max', software: false,
};

const listeners = new Set();
// Called after any field changes. Returns an unsubscribe function.
export function onPipelineChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function updatePipeline(changes) {
  let changed = false;
  for (const [key, value] of Object.entries(changes)) {
    if (pipeline[key] !== value) { pipeline[key] = value; changed = true; }
  }
  if ('tier' in changes) { pipeline.ultra = pipeline.tier === 'ultra'; pipeline.features = tierFeatures(pipeline.tier); }
  if (changed) for (const listener of listeners) {
    try { listener(pipeline); } catch { /* a listener must never break the frame */ }
  }
  return changed;
}
