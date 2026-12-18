// Atmosphere around the black hole: the sector colour script, nebula fog, deep
// starfield and infalling GPU dust, mounted with three calls from the renderer
// (create in its scene build, update once per frame, destroy in its scene clear).
//
// Layering: fog and deep stars go into the lensed background container right
// above the baked nebula sprites (which the fog replaces); dust goes into the
// world directly beneath the hole, so the shadow swallows it and every hazard,
// pickup and the ship draw above it.
//
// Tiers: low = all off (the baked nebula stays), medium/high/ultra scale fog
// resolution, star and dust counts. Reduced effects: no dust, the fog is drawn
// once and does not move, deep stars do not drift or twinkle.
import { Texture } from 'pixi.js';
import { resolveSector, sectorTheme } from './sectors.mjs';
import { tideStrength } from './tide-fx.mjs';
import { createDust } from './pixi-dust.mjs';
import { createFog } from './pixi-fog.mjs';
import { createStars } from './pixi-stars.mjs';

const ZERO = Object.freeze({ x: 0, y: 0 });

// nebula: the baked nebula sprites the fog replaces. retire(texture) frees one
// renderer-owned texture. sector: course.sector when the engine supplies it.
export function createAtmosphere({ renderer, bg, world, hole, holeGlow, nebula = [], retire,
  camera, width, height, reduced = false, season = 'classic', sector, tier = 'high' }) {
  let theme = sectorTheme(resolveSector(sector), season);
  hole?.setTheme?.(theme);
  hole?.setTier?.(tier);
  const fog = createFog({ renderer, width, height, theme, camera, tier, reduced });
  const stars = createStars({ width, height, theme, tier, reduced });
  const dust = createDust({ camera, theme, width, height, tier, reduced });
  const lastNebula = nebula.filter(Boolean).reduce((index, sprite) => Math.max(index, bg.getChildIndex(sprite)), 0);
  bg.addChildAt(fog.view, lastNebula + 1);
  bg.addChildAt(stars.mesh, lastNebula + 2);
  world.addChildAt(dust.mesh, world.getChildIndex(holeGlow));
  // When the fog starts visible the baked nebula textures are freed for good;
  // otherwise they stay as the low-tier sky.
  let nebulaFreed = false;
  function syncNebula() {
    for (const sprite of nebula) if (sprite) sprite.visible = !fog.visible;
    if (fog.visible && !nebulaFreed && retire) {
      nebulaFreed = true;
      for (const sprite of nebula) if (sprite && !sprite.destroyed) { const texture = sprite.texture; sprite.texture = Texture.EMPTY; retire(texture); }
    }
  }
  syncNebula();
  let currentTier = tier, lastTime = null;
  return {
    get theme() { return theme; },
    stats() {
      return { sector: theme.sector, season: theme.season, dust: dust.count, stars: stars.count,
        fog: fog.visible, fogTextureBytes: fog.textureBytes, drawCalls: (dust.count ? 1 : 0) + (stars.count ? 1 : 0) + (fog.visible ? 2 : 0) };
    },
    // t: renderer time (s). holeTime: the hole's (possibly time-warped) clock.
    update(t, { run, tier: nextTier, offset = ZERO, starDim = 0, holeDim = 0, holeTime = t } = {}) {
      if (nextTier && nextTier !== currentTier) {
        currentTier = nextTier;
        fog.setTier(nextTier); stars.setTier(nextTier); dust.setTier(nextTier); hole?.setTier?.(nextTier);
        syncNebula();
      }
      const dt = lastTime === null ? 0 : holeTime - lastTime;
      lastTime = holeTime;
      fog.update(t, { offset, dim: starDim * .6 });
      stars.update(t, { offset, dim: starDim });
      dust.update(dt, { tide: tideStrength(run, reduced), dim: holeDim });
    },
    // Switch sector or season without a rebuild (uniforms only).
    setTheme(next) {
      theme = next;
      hole?.setTheme?.(next); fog.setTheme(next); stars.setTheme(next); dust.setTheme(next);
    },
    // Output contract with the render pipeline (see pixi-shaders.mjs).
    setOutput(options) {
      hole?.setOutput?.(options); fog.setOutput(options); stars.setOutput(options); dust.setOutput(options);
    },
    destroy() {
      fog.destroy(); stars.destroy(); dust.destroy();
    },
  };
}
