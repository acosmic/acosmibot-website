// One mount point for the object, lighting, and motion effects in the flight renderer.
//
// The renderer creates this once per scene build (resize, season change, context
// restore) and destroys it in clearScene. Per frame it calls:
//   begin(frameInfo)            before drawing objects
//   object(item, o, x, y, rr, rotation, t)   per drawn object; true = lit art shown
//   frame(shipInfo)             after the ship is posed
// Everything here is tier-aware (low / medium / high / ultra) and respects reduced effects.
import { CanvasSource, Container, Texture } from 'pixi.js';
import { objectFxSettings, lightRig, materialFor, isLitType, castsShadow, keyDirection, diskFalloff, hexToRgb } from './lit-art.mjs';
import { bakeLitTexture, createLitMesh, createUnitQuad } from './pixi-lighting.mjs';
import { createMotionFx, createHullLight, drawStreak } from './pixi-trail.mjs';
import { createDepthFx } from './pixi-depth.mjs';
import { drawObjectArt } from './object-art.mjs';
import { hazardAura } from './seasonal.mjs';

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

// hullGeometry: the rider's mesh (pixi-cape.mjs), so the hull light follows the moving cape;
// without it the hull light draws on a plain quad.
export function createObjectFx({ scene, world, objects, ui, ship, shipTurn, rocketSprite, config, theme, palette, hullGeometry = null }) {
  const { ratio, camera: g, width, height } = config;
  const quad = createUnitQuad();
  const rig = lightRig(theme, palette.disk);
  const engineColor = hexToRgb(palette.engine ?? 0x59e8ff);

  // Layers, inserted relative to the renderer's own containers so draw order is:
  // ... hole, [shadows], [streaks], objects, ..., [ribbon], [afterimages], ship ...
  const shadowLayer = new Container(), streakLayer = new Container();
  world.addChildAt(shadowLayer, world.getChildIndex(objects));
  world.addChildAt(streakLayer, world.getChildIndex(objects));
  const trailLayer = new Container(), ghostLayer = new Container();
  world.addChildAt(trailLayer, world.getChildIndex(ship));
  world.addChildAt(ghostLayer, world.getChildIndex(ship));
  const foregroundLayer = new Container();
  scene.addChildAt(foregroundLayer, scene.getChildIndex(ui));

  const streakCanvas = document.createElement('canvas');
  streakCanvas.width = 128; streakCanvas.height = 8;
  drawStreak(streakCanvas.getContext('2d', { willReadFrequently: true }), 128, 8);
  const streakTexture = new Texture({ source: new CanvasSource({ resource: streakCanvas }) });

  let settings = objectFxSettings('high', config.reduced);
  const motion = createMotionFx({ trailLayer, ghostLayer, streakLayer, streakTexture, settings });
  const depth = createDepthFx({ shadowLayer, foregroundLayer, width, height });
  const hull = createHullLight(hullGeometry ?? quad);
  shipTurn.addChildAt(hull.mesh, shipTurn.getChildIndex(rocketSprite) + 1);

  // Lit bakes are cached by object identity and dropped a few seconds after last use.
  const bakes = new Map();
  let frame = 0;
  const litItems = new Set();
  let touched = new Set();
  let flares = [], engine = { x: -1e4, y: -1e4, on: 0 }, t = 0, smoothBoost = 0;

  // Bakes are shared: the seeded shape is folded into SHAPES variants and the radius is
  // rounded down to whole pixels (never larger than the collision radius), so after the
  // first few waves almost every object reuses an existing bake instead of painting and
  // deriving a normal map on the frame it spawns.
  const SHAPES = 60, MAX_BAKES = 160;
  // Painting a bake and deriving its normal map costs a few milliseconds on the
  // CPU, and a new wave brings many shapes at once. Each frame may make at most
  // settings.bakesPerFrame new bakes within BAKE_BUDGET_MS; an object whose bake
  // is not ready yet shows its sprite art for a frame or two instead.
  const BAKE_BUDGET_MS = 4;
  let bakesThisFrame = 0, bakeMsThisFrame = 0;
  function bakeAllowed() {
    return bakesThisFrame < settings.bakesPerFrame && (bakesThisFrame === 0 || bakeMsThisFrame < BAKE_BUDGET_MS);
  }
  function litTexture(o, rr) {
    const gem = o.type === 'shard' || o.type === 'resonance';
    const radius = gem ? rr : Math.max(1, Math.floor(rr));
    const shape = gem ? 0 : Math.abs(Math.floor(o.shape ?? 0)) % SHAPES;
    const key = `${o.type}:${shape}:${radius.toFixed(2)}`;
    let entry = bakes.get(key);
    if (!entry) {
      if (!bakeAllowed()) return null;
      const started = performance.now();
      const material = materialOf(o.type);
      const size = Math.ceil(radius * (gem ? 3.4 : 2.6) + 6);
      // Seasonal art picks variants by `shape` modulo 2, 3 or 4; 60 is a multiple of all
      // three, so the folded shape shows the same variant as the sprite fallback.
      const art = { ...o, shape };
      const texture = bakeLitTexture(size, ratio, gem ? radius * .9 : radius,
        ctx => drawObjectArt(ctx, art, radius, true, theme, { lit: true }), { relief: material.relief });
      entry = { texture, used: frame };
      bakes.set(key, entry);
      bakesThisFrame++; bakeMsThisFrame += performance.now() - started;
    }
    entry.used = frame;
    return entry.texture;
  }
  const materials = new Map();
  function materialOf(type) {
    let m = materials.get(type);
    if (!m) { m = materialFor(type, theme); materials.set(type, m); }
    return m;
  }
  function litFor(item) {
    if (!item.litFx) {
      item.litFx = createLitMesh(quad);
      item.node.addChildAt(item.litFx.mesh, item.node.getChildIndex(item.art) + 1);
      litItems.add(item);
    }
    return item.litFx;
  }

  // The first bake of a session is several times slower than later ones (cold
  // JIT, first canvas draw of the art). Pay that once here, while the lobby is
  // showing, with a throwaway bake that nothing displays.
  if (settings.lit && isLitType('rock', theme)) {
    bakeLitTexture(24, ratio, 8, ctx => drawObjectArt(ctx, { type: 'rock', shape: 0 }, 8, true, theme, { lit: true }),
      { relief: materialOf('rock').relief }).destroy(true);
  }

  return {
    get settings() { return settings; },
    resetPreview() { motion.reset(); },
    begin({ t: time, tier, run }) {
      frame++; t = time;
      settings = objectFxSettings(tier, config.reduced);
      touched = new Set();
      bakesThisFrame = 0; bakeMsThisFrame = 0;
      depth.begin();
      // Plasma flares double as point lights for the rocks around them.
      flares = [];
      if (settings.pointLights && run) for (const o of run.objects) if (o.type === 'plasma') {
        flares.push({ x: g.cx + Math.sin(o.angle) * o.radius * g.r, y: g.cy - Math.cos(o.angle) * o.radius * g.r,
          rr: g.r * o.size, color: hexToRgb(hazardAura(o, theme)) });
      }
    },
    object(item, o, x, y, rr, rotation, time) {
      const solid = castsShadow(o.type);
      if (settings.shadows && solid) depth.shadow(x, y, rr, g, .42 * item.node.alpha);
      if (!settings.lit || !isLitType(o.type, theme)) return false;
      const texture = litTexture(o, rr);
      if (!texture) return false;
      const fx = litFor(item);
      touched.add(item);
      fx.mesh.visible = true;
      fx.setTexture(texture);
      // Gems stay upright and only sway, so the cut always reads as a gem (the sim's spin
      // is presentation-only for pickups).
      const gem = o.type === 'shard' || o.type === 'resonance';
      if (gem) rotation = Math.sin(o.spin ?? 0) * .22;
      fx.mesh.rotation = rotation;
      const dx = g.cx - x, dy = g.cy - y, radius = Math.hypot(dx, dy) / g.r;
      const material = materialOf(o.type);
      fx.light(rotation, keyDirection(dx, dy), rig, diskFalloff(radius), material);
      // Engine light: brighter under boost, reaching about two rocket lengths.
      if (settings.pointLights && engine.on > 0) {
        fx.point(0, engine.x - x, engine.y - y, engineColor, engine.on * 1.6, engine.size * .35, engine.size * 1.4);
      } else fx.point(0, 0, 0, engineColor, 0);
      let best = null, bestD = Infinity;
      for (const f of flares) {
        const d = Math.hypot(f.x - x, f.y - y);
        if (d > 1 && d < bestD && d < f.rr * 7) { best = f; bestD = d; }
      }
      if (best) fx.point(1, best.x - x, best.y - y, best.color, 1.1, best.rr * .8, best.rr * 3.2);
      else fx.point(1, 0, 0, engineColor, 0);
      // Gems: a glint sweeps across every couple of seconds (static when reduced).
      if (gem && settings.glint) {
        const phase = (time / 2.1 + (o.angle ?? 0) * 1.7) % 1;
        fx.glint(phase * 4 - 1, .09, 1.4);
      } else fx.glint(-2, .08, gem ? .15 : 0);
      return true;
    },
    // ship: {x, y, size, rotation, worldRotation, nozzle:[nx,ny] (rider-normalized),
    // flying, boost (bool), run, texture, mode}
    frame(ship) {
      // Hide lit meshes whose objects were not drawn this frame (warnings, despawns).
      for (const item of litItems) if (!touched.has(item)) item.litFx.mesh.visible = false;
      depth.end();
      if (bakes.size > MAX_BAKES || frame % 120 === 0) {
        for (const [key, entry] of bakes) if (frame - entry.used > (bakes.size > MAX_BAKES ? 30 : 1800)) { entry.texture.destroy(true); bakes.delete(key); }
      }

      const { run, size, rotation } = ship;
      const [nzx, nzy] = ship.nozzle;
      const nx = ship.x + (Math.cos(rotation) * nzx - Math.sin(rotation) * nzy) * size;
      const ny = ship.y + (Math.sin(rotation) * nzx + Math.cos(rotation) * nzy) * size;
      smoothBoost += ((ship.boost && ship.flying ? 1 : 0) - smoothBoost) * (1 - Math.exp(-(ship.dt ?? 1 / 60) * 12));
      engine = { x: nx, y: ny, size, on: ship.flying && ship.visible ? .35 + .65 * smoothBoost : 0 };
      const heat = clamp((run.heat - 30) / 70, 0, 1);
      motion.update({ x: ship.x, y: ship.y, nx, ny, size, rotation, flying: ship.flying && ship.visible,
        boosting: ship.boost, boost: smoothBoost, phase: run.phase > 0, heat: clamp((run.multiplier - 1.5) / 3, 0, 1),
        multiplier: run.multiplier, texture: ship.texture }, g, t, palette, settings);

      // Disk light on the ship's underside and heat shimmer on the hull.
      if (settings.hullLight && ship.visible) {
        const toHole = Math.atan2(g.cy - ship.y, g.cx - ship.x);
        hull.update(ship.texture, size, toHole - rotation - (ship.worldRotation ?? 0), rig.key,
          .55 * diskFalloff(Math.hypot(g.cx - ship.x, g.cy - ship.y) / g.r), config.reduced ? heat * .6 : heat, config.reduced ? 0 : t);
      } else hull.mesh.visible = false;

      if (settings.foreground) depth.foreground(t, settings.foreground, ship.mode === 'intro' ? .6 : 1, g);
      else depth.hideForeground();
    },
    stats() { return { litBakes: bakes.size, litMeshes: litItems.size }; },
    destroy() {
      for (const item of litItems) { item.litFx.destroy(); item.litFx = null; }
      litItems.clear();
      for (const entry of bakes.values()) entry.texture.destroy(true);
      bakes.clear();
      motion.destroy(); hull.destroy(); depth.destroy();
      streakTexture.destroy(true);
      quad.destroy(true);
    },
  };
}
