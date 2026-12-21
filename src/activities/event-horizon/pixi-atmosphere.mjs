// Atmosphere around the black hole: the sector colour script, nebula fog, deep
// starfield and infalling GPU dust, mounted with three calls from the renderer
// (create in its scene build, update once per frame, destroy in its scene clear).
//
// Layering: fog and deep stars go into the lensed background container right
// above the baked nebula sprites (which the fog replaces); dust goes into the
// world directly beneath the hole, so the shadow swallows it and every hazard,
// pickup and the ship draw above it.
//
// Tiers (pipeline.mjs, TIER_FEATURES): low = all off (the renderer shows its
// baked nebula instead), medium/high/ultra scale fog resolution, star and dust counts. Reduced effects: no dust, the fog is drawn
// once and does not move, deep stars do not drift or twinkle.
import { lowTierLook, resolveSector, sectorTheme } from './sectors.mjs';
import { tideStrength } from './tide-fx.mjs';
import { createDust } from './pixi-dust.mjs';
import { createFog } from './pixi-fog.mjs';
import { createStars } from './pixi-stars.mjs';


// nebula: the renderer's nebula sprites; the fog and stars are layered right above
// them (the renderer shows those sprites only on tiers without fog).
// sector: course.sector when the engine supplies it.
export function createAtmosphere({ renderer, bg, world, hole, holeGlow, nebula = [],
  camera, width, height, reduced = false, season = 'classic', sector, tier = 'high' }) {
  let theme = sectorTheme(resolveSector(sector), season);
  hole?.setTheme?.(theme);
  hole?.setTier?.(tier);
  // The baked sky (low tier) takes the sector's colour as a tint; sector 0 is untinted.
  const hex = ([r, g, b]) => (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);
  const tintSky = () => { const look = lowTierLook(theme); if (nebula[0]) nebula[0].tint = hex(look.far); if (nebula[1]) nebula[1].tint = hex(look.near); };
  tintSky();
  const fog = createFog({ renderer, width, height, theme, camera, tier, reduced });
  const stars = createStars({ width, height, theme, tier, reduced });
  const dust = createDust({ camera, theme, width, height, tier, reduced });
  const lastNebula = nebula.filter(Boolean).reduce((index, sprite) => Math.max(index, bg.getChildIndex(sprite)), 0);
  bg.addChildAt(fog.view, lastNebula + 1);
  bg.addChildAt(stars.mesh, lastNebula + 2);
  world.addChildAt(dust.mesh, world.getChildIndex(holeGlow));
  let currentTier = tier, lastTime = null;
  return {
    get theme() { return theme; },
    stats() {
      return { sector: theme.sector, season: theme.season, dust: dust.count, stars: stars.count,
        fog: fog.visible, fogTextureBytes: fog.textureBytes, drawCalls: (dust.count ? 1 : 0) + (stars.count ? 1 : 0) + (fog.visible ? 2 : 0) };
    },
    // t: renderer time (s). holeTime: the hole's (possibly time-warped) clock.
    update(t, { run, tier: nextTier, starDim = 0, holeDim = 0, holeTime = t } = {}) {
      if (nextTier && nextTier !== currentTier) {
        currentTier = nextTier;
        fog.setTier(nextTier); stars.setTier(nextTier); dust.setTier(nextTier); hole?.setTier?.(nextTier);
      }
      const dt = lastTime === null ? 0 : holeTime - lastTime;
      lastTime = holeTime;
      // Fog and deep stars live in the cached background, which is redrawn only a
      // few dozen times a second; the cached view itself follows camera shake every
      // frame (pixi-renderer.mjs), so they get no per-frame offset of their own
      // (it would step visibly during a shake).
      fog.update(t, { dim: starDim * .6 });
      stars.update(t, { dim: starDim });
      dust.update(dt, { tide: tideStrength(run, reduced), dim: holeDim });
    },
    // Switch sector or season without a rebuild (uniforms only).
    setTheme(next) {
      theme = next;
      hole?.setTheme?.(next); fog.setTheme(next); stars.setTheme(next); dust.setTheme(next);
      tintSky();
    },
    // Course look on the hole (white-hole courses invert it). Cheap and idempotent:
    // the course layer may call it every frame with the flight's anomalies.
    setCourse(course) { hole?.setCourse?.(course); },
    // Output contract with the render pipeline (see pixi-shaders.mjs).
    setOutput(options) {
      hole?.setOutput?.(options); fog.setOutput(options); stars.setOutput(options); dust.setOutput(options);
    },
    destroy() {
      fog.destroy(); stars.destroy(); dust.destroy();
    },
  };
}
