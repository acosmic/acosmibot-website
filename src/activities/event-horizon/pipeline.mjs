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

// What each tier turns on. Art modules should read features, not tier names,
// so a new tier or a retuned one needs no changes elsewhere.
//   post      combined grade/vignette/tone-map pass (otherwise the scene draws straight to the canvas)
//   lens      gravitational lensing of the background
//   bloom     bloom on the black hole; bloomScale is its render resolution (.5 = half)
//   disk      animated accretion-disk shader
//   hdr       half-float scene target where the GPU supports it (needs post)
//   bgHz      how often the cached background (stars, nebulae) is redrawn per second
//   particles multiplier for optional particle counts (dust, debris, sparks)
//   extras    headroom for richer effects: more particles, extra passes, longer trails
export const TIER_FEATURES = Object.freeze({
  low: Object.freeze({ post: false, lens: false, bloom: false, bloomScale: 0, disk: false, hdr: false, bgHz: 20, particles: .5, extras: false }),
  medium: Object.freeze({ post: true, lens: true, bloom: false, bloomScale: 0, disk: true, hdr: true, bgHz: 30, particles: .75, extras: false }),
  high: Object.freeze({ post: true, lens: true, bloom: true, bloomScale: .5, disk: true, hdr: true, bgHz: 30, particles: 1, extras: false }),
  ultra: Object.freeze({ post: true, lens: true, bloom: true, bloomScale: 1, disk: true, hdr: true, bgHz: 60, particles: 1.5, extras: true }),
});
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
