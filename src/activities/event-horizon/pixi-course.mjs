// The v13 course layer of the WebGL flight renderer: course-aware lanes (white-hole and
// hot-zone layouts), the retro mirror, the sector look, and every v13 entity and field
// effect (gates, power-ups and their effects on the ship, crystal shatter, mines, the
// gravity well, portals, comets and hot lanes, the flare cone, the twin jets), and the
// ship abilities: the Breaker Shot's beam and shattered hazards, the Ice Shield.
//
// Mounted by pixi-renderer.mjs with a few calls:
//   createCourseLayer(...)   in resize(), after objectFx (so the lobby warm-up compiles
//                            every shader created here)
//   frameStart(options)      right after the world/ui transforms are set each frame:
//                            picks the look, applies the sector theme and the mirror
//   update(options)          after the ship is posed: draws everything for this frame
//   destroy()                in clearScene(), before the scene is destroyed
//
// Everything is derived from the (interpolated) run state alone. Events are used only as
// hints when present, so spectators (snapshots with no events) and the crash replay see
// the same picture. Presentation randomness uses Math.random; the sim is never written.
import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import {
  ENGINE, courseLook, laneMarks, lookKey, screenAngle, polarPoint, polarDistance, angleDiff,
  flareRegion, jetRegion, hotLaneRegion, flareEta, cometEta, wellPull, bentByWell, magnetReach,
  courseFxSettings, drawRadius, mirrorAnchor, runKey,
} from './course-geometry.mjs';
import { lowTierLook, resolveSector, sectorTheme } from './sectors.mjs';
import { LANE_COPY } from './course-copy.mjs';
import { pipeline } from './pipeline.mjs';
import {
  TONES, gateTone, drawGate, drawPowerUp, drawMine, drawMineHalo, drawCrystalFragment, drawCometHead,
  drawGravityWell, drawPortal, drawIcon, PORTAL_COLORS,
} from './entity-art.mjs';
import { createGravityWellMesh, createPortalMesh, createHotLaneMesh, createFlareConeMesh, createJetMesh } from './pixi-entities.mjs';
import { bakeLitTexture, createLitMesh, createUnitQuad } from './pixi-lighting.mjs';
import { lightRig, materialFor, keyDirection, diskFalloff } from './lit-art.mjs';
import { createAbilityMemo, trackAbilities, chargeView, shotView, shotFrame, shatterAge, wardView, laneOffset, SHOT_LANE, SHOT_LANES } from './ability-fx.mjs';

const TAU = Math.PI * 2;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const EMPTY = [];
const list = value => Array.isArray(value) ? value : EMPTY;
const rgbHex = ([r, g, b]) => (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);
// Ring tint per state: boons cyan-green, curses magenta, spent gates slate.
const SPENT = 0x5d6a7c, HOT = 0xff8a3d, DANGER = 0xff5a3c, SAFE = 0x8bd9ff, GOLD = 0xffd77a;
// Ability colours: the Kestrel's shot (its card colour, warm) and the Glacier's ice.
const SHOT = 0xffb35c, SHOT_CORE = 0xfff1d6, SHOT_HOT = 0xff8a1f, ICE = 0xbfe3ff, ICE_CORE = 0xeef9ff;
const TIMER_COLOR = { magnet: 0x5fffd0, slow: 0x7fc4ff, double: GOLD };

// Dashed arc in a Graphics path (screen angles). One stroke call per batch by the caller.
// Graphics.arc continues the current path, so a lone arc would get a stray line from
// wherever the previous shape ended: start each open arc with its own moveTo.
function openArc(gfx, cx, cy, radius, a0, a1) {
  return gfx.moveTo(cx + Math.cos(a0) * radius, cy + Math.sin(a0) * radius).arc(cx, cy, radius, a0, a1);
}
function dashedArc(gfx, cx, cy, radius, a0, a1, dash, gap, offset = 0) {
  if (radius <= 0) return;
  const step = (dash + gap) / radius, span = a1 - a0, len = dash / radius;
  for (let a = a0 + ((offset / radius) % step + step) % step - step; a < a0 + span; a += step) {
    const s = Math.max(a0, a), e = Math.min(a0 + span, a + len);
    if (e <= s) continue;
    gfx.moveTo(cx + Math.cos(s) * radius, cy + Math.sin(s) * radius).arc(cx, cy, radius, s, e);
  }
}
// Closed annular sector (screen angles), for fills.
function sector(gfx, cx, cy, r0, r1, a0, a1) {
  gfx.moveTo(cx + Math.cos(a0) * r1, cy + Math.sin(a0) * r1).arc(cx, cy, r1, a0, a1)
    .lineTo(cx + Math.cos(a1) * r0, cy + Math.sin(a1) * r0).arc(cx, cy, r0, a1, a0, true).closePath();
}
// Diagonal hatch lines clipped (approximately) to an annular sector around the pilot's
// column: the universal "do not be here" pattern, cheap and readable when small.
function hatch(gfx, cx, cy, r0, r1, a0, a1, spacing) {
  const mid = (a0 + a1) / 2, half = (a1 - a0) / 2;
  for (let r = r0 + spacing * .5; r < r1; r += spacing) {
    const w = Math.sin(half) * r;
    const x0 = cx + Math.cos(mid) * r, y0 = cy + Math.sin(mid) * r;
    const tx = -Math.sin(mid), ty = Math.cos(mid);
    const lift = Math.min(spacing * .9, r1 - r);
    gfx.moveTo(x0 - tx * w, y0 - ty * w).lineTo(x0 + tx * w + Math.cos(mid) * lift, y0 + ty * w + Math.sin(mid) * lift);
  }
}

export function createCourseLayer({ scene, world, ui, overlay, objects, holeGlow, hole, atmosphere, ship,
  config, theme, palette, bake, text, tex, retire, font = 'system-ui' }) {
  const { camera: g, ratio, width, height } = config;
  const reducedScene = !!config.reduced;
  const R = g.r;

  // ---- Layers (draw order inside world) -------------------------------------------
  // [hole] [laneLayer: rings, white-hole glow, labels] [fieldBack: hot lanes, cone, jets,
  // wells, telegraph fills] [objects] [entities: gates, pick-ups, mines, portals, comet
  // heads] ... [shipBack] [ship] [shipFront] [sparks] ; overlay: slow-time tint.
  const laneLayer = new Container(), fieldBack = new Container(), entities = new Container();
  const shipBack = new Container(), shipFront = new Container(), sparks = new Container();
  world.addChildAt(laneLayer, world.getChildIndex(holeGlow) + 1);
  world.addChildAt(fieldBack, world.getChildIndex(objects));
  world.addChildAt(entities, world.getChildIndex(objects) + 1);
  world.addChildAt(shipBack, world.getChildIndex(ship));
  world.addChildAt(shipFront, world.getChildIndex(ship) + 1);
  // Sparks (shatters, pick-up pops, icons flying in) pass behind the ship, never over it.
  world.addChildAt(sparks, world.getChildIndex(shipBack));
  // The hole's own static lane art assumes a plain course; this layer replaces it.
  if (hole?.laneLayer) hole.laneLayer.visible = false;

  const lanes = new Graphics();
  const whiteGlow = new Sprite(tex.glow), whiteRings = [new Sprite(tex.ring), new Sprite(tex.ring)];
  // Low tier only: a halo in the sector's glow colour over the baked hole (see lowTierLook).
  const sectorHalo = new Sprite(tex.glow);
  for (const s of [whiteGlow, sectorHalo, ...whiteRings]) { s.anchor.set(.5); s.blendMode = 'add'; s.position.set(g.cx, g.cy); s.visible = false; }
  whiteGlow.tint = 0xe4f4ff;
  for (const s of whiteRings) s.tint = 0xcfeaff;
  const title = new Sprite(Texture.EMPTY); title.anchor.set(.5); title.position.set(g.cx, g.cy);
  const laneLabels = Array.from({ length: 6 }, () => { const s = new Sprite(Texture.EMPTY); s.anchor.set(.5); return s; });
  // The halo sits behind the hole, so the shadow stays black and the colour rings it.
  world.addChildAt(sectorHalo, world.getChildIndex(holeGlow));
  laneLayer.addChild(whiteGlow, ...whiteRings, lanes, title, ...laneLabels);

  const fieldGfx = new Graphics();        // telegraph fills and lines under the objects
  const overGfx = new Graphics();         // crisp outlines and countdowns above them
  const shipGfx = new Graphics();         // timers and pull arrows around the ship
  const beamGfx = new Graphics(); beamGfx.blendMode = 'add'; // laser light (Breaker Shot): adds to the scene
  fieldBack.addChild(fieldGfx);

  // ---- Baked art (renderer-owned textures; freed by its clearScene) ----------------
  const cache = new Map();
  function baked(key, size, draw) {
    let texture = cache.get(key);
    if (!texture) {
      const box = Math.max(4, Math.ceil(size));
      texture = bake(box, box, c => { c.translate(box / 2, box / 2); draw(c, box); }).texture;
      texture.boxSize = box;
      cache.set(key, texture);
    }
    return texture;
  }
  // Sizes in pixels for this camera. Gates draw their ring where the pilot's centre must
  // pass (size + hull): fly the ship's centre through the ring and the gate is yours.
  const gateBox = rr => Math.ceil(rr * 2 / .78);
  // The bubble is a rim: its middle stays clear so the ship inside always reads.
  const shieldTexture = baked('shield-bubble', R * .42, (c, s) => {
    const r = s * .44;
    const grad = c.createRadialGradient(0, 0, r * .8, 0, 0, r);
    grad.addColorStop(0, 'rgba(255,240,190,0)'); grad.addColorStop(.6, 'rgba(255,232,170,.16)'); grad.addColorStop(1, 'rgba(255,246,214,.75)');
    c.fillStyle = grad; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(255,244,206,.5)'; c.lineWidth = Math.max(1, s * .012);
    for (let i = 0; i < 12; i++) { // a short lattice in the rim so it reads as a force field
      const a = i * TAU / 12; c.beginPath(); c.moveTo(Math.cos(a) * r * .84, Math.sin(a) * r * .84); c.lineTo(Math.cos(a) * r * .97, Math.sin(a) * r * .97); c.stroke();
    }
  });
  // The Ice Shield: a faceted ring of ice (six panes) with a clear middle.
  const iceTexture = baked('ice-shield', R * .42, (c, s) => {
    const r = s * .44, hex = k => { c.beginPath(); for (let i = 0; i <= 6; i++) { const a = i * TAU / 6 + Math.PI / 6; c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r * k, Math.sin(a) * r * k); } };
    const grad = c.createRadialGradient(0, 0, r * .55, 0, 0, r);
    grad.addColorStop(0, 'rgba(200,236,255,0)'); grad.addColorStop(.7, 'rgba(200,236,255,.18)'); grad.addColorStop(1, 'rgba(236,250,255,.7)');
    hex(1); c.fillStyle = grad; c.fill();
    c.lineJoin = 'round'; c.strokeStyle = 'rgba(240,252,255,.9)'; c.lineWidth = Math.max(1.2, s * .02); hex(.98); c.stroke();
    c.strokeStyle = 'rgba(200,236,255,.45)'; c.lineWidth = Math.max(1, s * .01); hex(.8); c.stroke();
    for (let i = 0; i < 6; i++) { // facet seams from the inner to the outer pane
      const a = i * TAU / 6 + Math.PI / 6; c.beginPath(); c.moveTo(Math.cos(a) * r * .8, Math.sin(a) * r * .8); c.lineTo(Math.cos(a) * r * .98, Math.sin(a) * r * .98); c.stroke();
    }
  });
  const fieldRingTexture = baked('magnet-ring', R * .42, (c, s) => {
    const r = s * .44; c.lineWidth = Math.max(1.2, s * .02); c.strokeStyle = '#ffffff';
    for (let i = 0; i < 12; i++) { const a = i * TAU / 12; c.beginPath(); c.arc(0, 0, r, a, a + TAU / 24); c.stroke(); }
  });
  const clockTexture = baked('slow-clock', R * .42, (c, s) => {
    const r = s * .44; c.strokeStyle = '#ffffff'; c.lineCap = 'round';
    for (let i = 0; i < 12; i++) {
      const a = i * TAU / 12, inner = i % 3 ? .86 : .76; c.lineWidth = Math.max(1, s * (i % 3 ? .012 : .022));
      c.beginPath(); c.moveTo(Math.cos(a) * r * inner, Math.sin(a) * r * inner); c.lineTo(Math.cos(a) * r, Math.sin(a) * r); c.stroke();
    }
  });
  const vignette = bake(256, 160, c => {
    const grad = c.createRadialGradient(128, 80, 40, 128, 80, 150);
    grad.addColorStop(0, 'rgba(255,255,255,0)'); grad.addColorStop(.55, 'rgba(255,255,255,.12)'); grad.addColorStop(1, 'rgba(255,255,255,.85)');
    c.fillStyle = grad; c.fillRect(0, 0, 256, 160);
  }, 1).texture;
  const fragmentTextures = [0, 1, 2, 3].map(v => baked(`frag:${v}`, 24, (c, s) => drawCrystalFragment(c, s, v)));
  const iconTexture = name => baked(`icon:${name}`, 40, (c, s) => {
    c.fillStyle = 'rgba(8,12,22,.78)'; c.beginPath(); c.arc(0, 0, s * .46, 0, TAU); c.fill();
    drawIcon(c, name, s * .3, '#ffffff');
  });

  // ---- Lit meshes for mines (medium and up) ----------------------------------------
  const quad = createUnitQuad();
  const rig = lightRig(theme, palette.disk);
  const mineMaterial = materialFor('mine', theme), pickupMaterial = materialFor('pickup', theme);
  const litBakes = new Map();
  function litTexture(key, rr, draw, material) {
    let texture = litBakes.get(key);
    if (!texture) {
      texture = bakeLitTexture(Math.ceil(rr * 2.6 + 6), ratio, rr, draw, { relief: material.relief });
      litBakes.set(key, texture);
    }
    return texture;
  }
  // `upright` meshes are flipped back inside a mirrored world (they carry an icon), so
  // their light must come from the mirrored side to still face the hole on screen.
  function light(fx, x, y, rotation, material, upright = false) {
    const dx = (g.cx - x) * (upright && mirror ? -1 : 1), dy = g.cy - y;
    fx.light(rotation, keyDirection(dx, dy), rig, diskFalloff(Math.hypot(dx, dy) / R), material);
    fx.point(0, 0, 0, [0, 0, 0], 0); fx.point(1, 0, 0, [0, 0, 0], 0);
  }

  // ---- Pools -------------------------------------------------------------------------
  function gateNode() {
    const node = new Container(), glow = new Sprite(tex.glow), ring = new Sprite(Texture.EMPTY);
    glow.anchor.set(.5); glow.blendMode = 'add'; ring.anchor.set(.5);
    node.addChild(glow, ring); entities.addChild(node); node.visible = false;
    return { node, glow, ring };
  }
  const gates = Array.from({ length: 3 }, gateNode);
  function pickupNode() {
    const node = new Container(), halo = new Sprite(tex.glow), art = new Sprite(Texture.EMPTY), glint = new Sprite(tex.star);
    for (const s of [halo, art, glint]) s.anchor.set(.5);
    halo.blendMode = glint.blendMode = 'add'; halo.tint = GOLD;
    const lit = createLitMesh(quad);
    node.addChild(halo, art, lit.mesh, glint); entities.addChild(node); node.visible = false;
    return { node, halo, art, glint, lit };
  }
  const pickups = Array.from({ length: 2 }, pickupNode);
  function mineNode() {
    const node = new Container(), halo = new Sprite(Texture.EMPTY), art = new Sprite(Texture.EMPTY), lit = createLitMesh(quad);
    halo.anchor.set(.5); halo.blendMode = 'add'; art.anchor.set(.5);
    node.addChild(halo, art, lit.mesh); entities.addChild(node); node.visible = false;
    return { node, halo, art, lit };
  }
  const mines = Array.from({ length: 2 }, mineNode);
  const wellFx = { mesh: createGravityWellMesh(20), sprite: new Sprite(Texture.EMPTY) };
  wellFx.sprite.anchor.set(.5);
  fieldBack.addChild(wellFx.mesh.mesh, wellFx.sprite);
  const portalFx = Array.from({ length: 4 }, (_, i) => {
    const mesh = createPortalMesh(i % 2, 20), sprite = new Sprite(Texture.EMPTY);
    sprite.anchor.set(.5); entities.addChild(mesh.mesh, sprite);
    return { mesh, sprite, role: i % 2 };
  });
  const cometFx = Array.from({ length: 2 }, () => {
    const lane = createHotLaneMesh(g), head = new Sprite(Texture.EMPTY);
    head.anchor.set(.5); head.blendMode = 'add';
    fieldBack.addChild(lane.mesh); entities.addChild(head);
    return { lane, head };
  });
  const flareFx = createFlareConeMesh(g), jetFx = createJetMesh(g);
  fieldBack.addChild(flareFx.mesh, jetFx.mesh);
  fieldBack.addChild(overGfx, beamGfx); // outlines above the field meshes, still under the objects

  // Ship effects.
  const ice = new Sprite(iceTexture);
  ice.anchor.set(.5); ice.visible = false;
  const shield = new Sprite(shieldTexture), magnetRings = [new Sprite(fieldRingTexture), new Sprite(fieldRingTexture), new Sprite(fieldRingTexture)];
  const clock = new Sprite(clockTexture), aura = new Sprite(tex.glow), orbiters = [new Sprite(tex.star), new Sprite(tex.star)];
  for (const s of [shield, ...magnetRings, clock, aura, ...orbiters]) { s.anchor.set(.5); s.visible = false; }
  for (const s of [...magnetRings, clock, aura, ...orbiters]) s.blendMode = 'add';
  for (const s of magnetRings) s.tint = TIMER_COLOR.magnet;
  clock.tint = TIMER_COLOR.slow; aura.tint = GOLD; for (const s of orbiters) s.tint = 0xfff2c0;
  const chargeGlow = new Sprite(tex.glow); chargeGlow.anchor.set(.5); chargeGlow.blendMode = 'add'; chargeGlow.tint = SHOT; chargeGlow.visible = false; // Breaker Shot charging
  shipBack.addChild(aura, ...magnetRings, clock, chargeGlow, shipGfx);
  shipFront.addChild(ice, shield, ...orbiters);
  const tint = new Sprite(vignette); tint.width = width; tint.height = height; tint.tint = 0x5aa8ff; tint.visible = false;
  overlay.addChildAt(tint, 0);

  // Sparks: a fixed pool, recycled oldest-first. Positions are world coordinates.
  const MAX_SPARKS = 48;
  const sparkPool = Array.from({ length: MAX_SPARKS }, () => {
    const s = new Sprite(tex.glow); s.anchor.set(.5); s.visible = false; sparks.addChild(s);
    return { s, life: 0, max: 1, x: 0, y: 0, vx: 0, vy: 0, size: 1, grow: 0, spin: 0, kind: 'glow' };
  });
  let sparkCursor = 0;
  function spark(kind, x, y, { vx = 0, vy = 0, life = .5, size = 8, grow = 0, color = 0xffffff, texture, spin = 0, blend = 'add' } = {}) {
    if (live.sparkBudget <= 0) return;
    live.sparkBudget--;
    const p = sparkPool[sparkCursor]; sparkCursor = (sparkCursor + 1) % MAX_SPARKS;
    p.kind = kind; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = p.max = life; p.size = size; p.grow = grow; p.spin = spin;
    p.s.texture = texture ?? (kind === 'ring' ? tex.ring : kind === 'streak' ? tex.spark : tex.glow);
    p.s.tint = color; p.s.blendMode = blend; p.s.rotation = kind === 'streak' ? Math.atan2(vy, vx) : Math.random() * TAU; p.s.visible = true;
  }
  function burst(x, y, color, count, speed, size, extra = {}) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU, v = speed * (.4 + Math.random() * .8);
      spark(extra.texture ? 'frag' : 'streak', x, y, { vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: .35 + Math.random() * .35, size, color, ...extra,
        texture: extra.texture?.[i % extra.texture.length] ?? extra.texture, spin: extra.texture ? (Math.random() - .5) * 14 : 0 });
    }
  }
  function stepSparks(dt) {
    for (const p of sparkPool) {
      if (p.life <= 0) { p.s.visible = false; continue; }
      p.life -= dt;
      if (p.life <= 0) { p.s.visible = false; continue; }
      const k = p.life / p.max, drag = Math.exp(-dt * 3);
      p.vx *= drag; p.vy *= drag; p.x += p.vx * dt; p.y += p.vy * dt;
      p.s.position.set(p.x, p.y);
      if (p.kind === 'ring') { const d = p.size + p.grow * (1 - k) ; p.s.width = p.s.height = d; p.s.alpha = k * .9; }
      else if (p.kind === 'streak') { const v = Math.hypot(p.vx, p.vy); p.s.width = Math.max(p.size * 1.5, v * .06); p.s.height = p.size * .5; p.s.alpha = k; }
      else if (p.kind === 'frag') { p.s.width = p.s.height = p.size; p.s.rotation += p.spin * dt; p.s.alpha = Math.min(1, k * 2); }
      else { p.s.width = p.s.height = p.size * (1 + (1 - k) * p.grow); p.s.alpha = k; }
    }
  }

  // ---- Per-run memory (to resolve state changes without events) ---------------------
  let memo = null;
  function memoFor(run) {
    const key = runKey(run);
    if (!memo || memo.key !== key || run.tick < memo.tick) {
      // fresh: the first frame of this flight on this screen (a new run, the crash replay or
      // a watcher joining mid-flight). Whatever is already spent then is not a new event.
      memo = { key, tick: run.tick, gates: new Map(), pickup: null, crystals: new Map(), shield: run.shield ?? 0,
        portals: new Map(), timers: {}, jetShot: null, effects: [], used: new Map(), fresh: true, ability: createAbilityMemo(), shotSeen: -1e9 };
    } else memo.fresh = false;
    memo.tick = run.tick;
    return memo;
  }

  // ---- Look: lanes, labels, sector ---------------------------------------------------
  let look = null, builtKey = '', mirror = false;
  const live = { settings: courseFxSettings('high', reducedScene), sparkBudget: 0, t: 0 };
  function buildLanes(marks) {
    lanes.clear();
    const { cx, cy } = g;
    // Heat zone: a faint warm wash between the deadly edge and the heat edge.
    const [h0, h1] = marks.heat;
    lanes.circle(cx, cy, (h0 + h1) / 2 * R).stroke({ width: (h1 - h0) * R, color: 0xff6134, alpha: marks.whitehole ? .07 : .045 });
    // Multiplier thresholds: barely-there dotted rings so depth reads without clutter.
    for (const band of marks.bands) {
      dashedArc(lanes, cx, cy, band.radius * R, 0, TAU, 1.5, 9);
      lanes.stroke({ width: 1, color: 0xffd9b0, alpha: .16 });
    }
    dashedArc(lanes, cx, cy, marks.heatEdge * R, 0, TAU, 3, 12);
    lanes.stroke({ width: 1, color: 0xffb279, alpha: .3 });
    if (!marks.whitehole) {
      lanes.circle(cx, cy, marks.deadly * R).stroke({ width: 5, color: 0xff7a50, alpha: .07 });
      lanes.circle(cx, cy, marks.deadly * R).stroke({ width: 1.2, color: 0xff9265, alpha: .38 });
      lanes.circle(cx, cy, marks.safe * R).stroke({ width: 1, color: SAFE, alpha: .21 });
    } else {
      // White hole: the OUTER edge kills. A hot red rim with teeth pointing outward, a
      // haze beyond it, and a cool solid inner wall the pilot can lean on.
      const edge = marks.deadly * R;
      for (const [grow, w, a] of [[14, 16, .05], [7, 9, .1], [3, 4, .22]]) lanes.circle(cx, cy, edge + grow * .5).stroke({ width: w, color: DANGER, alpha: a });
      lanes.circle(cx, cy, edge).stroke({ width: 2.2, color: 0xff6a48, alpha: .9 });
      const teeth = Math.round(TAU * edge / 26), depth = Math.max(4, R * .014);
      for (let i = 0; i < teeth; i++) {
        const a = i * TAU / teeth, w = TAU / teeth * .28;
        lanes.moveTo(cx + Math.cos(a - w) * edge, cy + Math.sin(a - w) * edge)
          .lineTo(cx + Math.cos(a) * (edge + depth), cy + Math.sin(a) * (edge + depth))
          .lineTo(cx + Math.cos(a + w) * edge, cy + Math.sin(a + w) * edge).closePath();
      }
      lanes.fill({ color: 0xff7a5a, alpha: .75 });
      lanes.circle(cx, cy, marks.safe * R).stroke({ width: 6, color: SAFE, alpha: .08 });
      lanes.circle(cx, cy, marks.safe * R).stroke({ width: 1.8, color: 0xa9e6ff, alpha: .6 });
    }
    // The curved title on the hole's rim, upright on both layouts.
    const label = marks.whitehole ? LANE_COPY.title.white : LANE_COPY.title.black;
    const key = `title:${label}`;
    if (!cache.has(key)) {
      const size = Math.ceil(R * .72);
      cache.set(key, bake(size, size, c => {
        c.translate(size / 2, size / 2);
        c.fillStyle = marks.whitehole ? '#e6f4ff' : '#d6b8bb'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.font = `600 ${Math.max(9, R * .028)}px system-ui`;
        const radius = R * .30, tracking = Math.max(.6, R * .002), advances = Array.from(label, ch => c.measureText(ch).width + tracking);
        let angle = -Math.PI / 2 - advances.reduce((sum, w) => sum + w, 0) / (2 * radius);
        Array.from(label).forEach((ch, i) => {
          const half = advances[i] / (2 * radius); angle += half;
          c.save(); c.translate(Math.cos(angle) * radius, Math.sin(angle) * radius); c.rotate(angle + Math.PI / 2); c.fillText(ch, 0, 0); c.restore();
          angle += half;
        });
      }).texture);
    }
    title.texture = cache.get(key);
  }
  function placeLaneLabels(marks) {
    const small = `600 ${Math.max(9, Math.min(12, R * .026))}px ${font}`, tiny = `700 ${Math.max(9, Math.min(11, R * .024))}px ${font}`;
    const at = (sprite, value, f, color, radius, angle, alpha = 1) => {
      const p = polarPoint(g, radius, angle);
      text(sprite, value, f, color, p.x, p.y); sprite.alpha = alpha;
    };
    if (!marks.whitehole) {
      // Under the hole, in the middle of the heat band (it moves out with the hot zone).
      text(laneLabels[0], LANE_COPY.hot, `500 ${Math.max(9, R * .025)}px ${font}`, '#ffcca9', g.cx, g.cy + (marks.heat[0] + marks.heat[1]) / 2 * R);
      laneLabels[0].alpha = 1;
      laneLabels[1].visible = laneLabels[2].visible = false;
    } else {
      at(laneLabels[0], LANE_COPY.hot, small, '#ffcca9', (marks.heat[0] + marks.heat[1]) / 2, .78, .9);
      at(laneLabels[1], LANE_COPY.deadly, `700 ${Math.max(10, Math.min(13, R * .028))}px ${font}`, '#ff9c84', marks.deadly + .05, -.78);
      at(laneLabels[2], LANE_COPY.safe, small, '#bfe9ff', marks.safe + .045, -.9, .85);
    }
    marks.bands.forEach((band, i) => at(laneLabels[3 + i], `×${band.multiplier}`, tiny, '#ffd9b0', band.radius, -.5, .6));
  }
  function applyLook(next) {
    const key = lookKey(next);
    if (key !== builtKey) {
      builtKey = key;
      const marks = laneMarks(next);
      buildLanes(marks);
      live.marks = marks;
    }
    placeLaneLabels(live.marks);
    // Sector look (dev ?sector=N wins in development builds, inside resolveSector).
    if (atmosphere) {
      const sector = resolveSector(next.sector);
      const current = atmosphere.theme;
      if (current?.sector !== sector || current?.season !== theme) atmosphere.setTheme(sectorTheme(sector, theme));
    }
  }

  // Keep glyphs readable in a mirrored world: flip the sprite back and mirror its anchor.
  function upright(sprite, anchorX = .5) {
    if (!sprite) return;
    sprite.scale.x = (mirror ? -1 : 1) * Math.abs(sprite.scale.x);
    if (anchorX !== .5) sprite.anchor.x = mirrorAnchor(anchorX, mirror);
  }

  // ---- Frame -------------------------------------------------------------------------
  function frameStart(options) {
    const { run, mode, course, lobby } = options;
    look = courseLook(run, mode, course, lobby ?? undefined);
    applyLook(look);
    mirror = look.mirror;
    // World mirrors about the hole's vertical axis (the pivot sits on it: x = cx).
    if (mirror) world.scale.x = -Math.abs(world.scale.x);
    return look;
  }

  function update(options) {
    const { run, mode, t, dt = 1 / 60, x: sx, y: sy, size, tier, warningText, textLayout } = options;
    const settings = live.settings = courseFxSettings(tier, reducedScene);
    live.t = t; live.sparkBudget = settings.particles - sparkPool.reduce((n, p) => n + (p.life > 0 ? 1 : 0), 0);
    const flying = mode !== 'intro';
    const pulse = settings.pulse ? t : 0;
    fieldGfx.clear(); overGfx.clear(); shipGfx.clear(); beamGfx.clear();

    // Text that lives in the (possibly mirrored) world stays upright.
    title.scale.x = mirror ? -1 : 1;
    // The rim title gives way while Darkn1de fills the hole (phases-fx.mjs holeTextLayout).
    title.visible = textLayout?.arc ?? true;
    for (const s of laneLabels) upright(s);
    upright(warningText);
    // Crosser captions ("INCOMING") are the last child of each pooled object node.
    // drawObject sets their anchor from the crosser's direction every frame, so mirroring
    // it here once per frame keeps the text on the inward side of the warning chevron.
    for (const node of objects.children) {
      const caption = node.children[node.children.length - 1];
      if (!node.visible || !caption?.visible) continue;
      caption.scale.x = mirror ? -1 : 1;
      if (mirror) caption.anchor.x = 1 - caption.anchor.x;
    }

    // White-hole core: a cool glow and rings pushing outward.
    const white = look.whitehole && flying;
    // The hole shader draws its own luminous white-hole core where it can; the
    // sprite glow stays as the fallback for holes without one.
    atmosphere?.setCourse?.({ whitehole: white });
    whiteGlow.visible = white && settings.whiteGlow && !hole?.whiteCore;
    whiteRings.forEach((s, i) => {
      s.visible = white;
      if (!white) return;
      const k = settings.pulse ? (t * .45 + i * .5) % 1 : .5;
      s.width = s.height = R * (.75 + k * .5); s.alpha = (1 - k) * .35;
    });
    // The baked hole (no disk shader) keeps its season colours; the halo carries the sector.
    // Not on a software renderer: there the halo's blended pixels cost a frame step (33 -> 50 ms
    // on SwiftShader), so the sector shows in the sky tint alone.
    const baked = !!hole?.disk && !hole.disk.mesh.visible, lowLook = baked && atmosphere?.theme ? lowTierLook(atmosphere.theme, pipeline.software) : null;
    sectorHalo.visible = !!lowLook && lowLook.haloAlpha > 0 && !white;
    if (sectorHalo.visible) { sectorHalo.tint = rgbHex(lowLook.halo); sectorHalo.width = sectorHalo.height = R * 3.6; sectorHalo.alpha = lowLook.haloAlpha * 1.5; }
    // Over the baked hole the glow is the whole white core, so it is larger and brighter there.
    if (whiteGlow.visible) { whiteGlow.width = whiteGlow.height = R * (baked ? 1.3 : 1.05) * (1 + (settings.pulse ? .04 * Math.sin(t * 2) : 0)); whiteGlow.alpha = baked ? .9 : .42; }

    if (!flying || !run) { hideAll(); stepSparks(dt); return; }
    const m = memoFor(run), Rp = drawRadius(run, mode);
    const shipX = sx, shipY = sy;

    drawGates(run, m, t, Rp, shipX, shipY, settings);
    drawPickups(run, m, t, settings);
    drawCrystals(run, m);
    drawMines(run, m, t, Rp, settings);
    drawWells(run, t, Rp, settings);
    drawPortals(run, m, t, shipX, shipY, settings);
    drawComets(run, t, settings);
    drawFlare(run, t, settings);
    drawJets(run, m, t, settings);
    drawShipEffects(run, m, t, shipX, shipY, size, settings, pulse);
    drawAbilities(run, m, t, shipX, shipY, size, settings);
    stepSparks(dt);
  }

  function hideAll() {
    for (const p of gates) p.node.visible = false;
    for (const p of pickups) p.node.visible = false;
    for (const p of mines) p.node.visible = false;
    wellFx.mesh.mesh.visible = wellFx.sprite.visible = false;
    for (const p of portalFx) p.mesh.mesh.visible = p.sprite.visible = false;
    for (const c of cometFx) { c.lane.mesh.visible = false; c.head.visible = false; }
    flareFx.mesh.visible = jetFx.mesh.visible = false;
    for (const s of [ice, shield, ...magnetRings, clock, aura, ...orbiters]) s.visible = false;
    tint.visible = false;
  }

  // ---- Gates --------------------------------------------------------------------------
  // open: bright ring with the effect icon. Taken: the chosen ring flares and collapses
  // into the ship; the other two go slate and fall away. Missed: all three go slate.
  function resolveTrio(run, trio, Rp, m) {
    const members = list(run.gates).filter(h => h.trio === trio);
    const hinted = list(run.events).find(e => e.type === 'gate-pass' && e.trio === trio);
    let taken = hinted ? members.find(h => h.id === hinted.id) : null;
    if (!taken) {
      let best = Infinity;
      for (const h of members) {
        const d = polarDistance(h.radius, Rp, h.angle) - (h.size + ENGINE.HULL);
        if (Math.abs(h.angle) < ENGINE.CONTACT_ANGLE + .1 && d < .03 && d < best) { best = d; taken = h; }
      }
    }
    for (const h of members) {
      const status = !taken ? 'missed' : h === taken ? 'taken' : 'void';
      m.gates.set(h.id, { status, t0: live.t });
    }
    return taken;
  }
  function drawGates(run, m, t, Rp, shipX, shipY, settings) {
    const list0 = list(run.gates);
    let i = 0;
    for (const gate of list0) {
      if (i >= gates.length) break;
      let state = m.gates.get(gate.id);
      if (!state) { state = { status: gate.done ? 'void' : 'open', t0: t }; m.gates.set(gate.id, state); }
      if (state.status === 'open' && gate.done) {
        const taken = resolveTrio(run, gate.trio, Rp, m);
        state = m.gates.get(gate.id);
        if (taken) {
          const p = polarPoint(g, taken.radius, taken.angle), color = TONES[gateTone(taken.effect)].hex;
          spark('ring', p.x, p.y, { life: .55, size: R * .06, grow: R * .22, color });
          burst(p.x, p.y, color, 10, R * .9, 5);
          spark('ring', shipX, shipY, { life: .6, size: R * .1, grow: R * .12, color });
          m.effects.push({ kind: 'absorb', effect: taken.effect, x: p.x, y: p.y, t0: t });
        } else {
          for (const h of list0) if (h.trio === gate.trio) { const p = polarPoint(g, h.radius, h.angle); burst(p.x, p.y, SPENT, 3, R * .3, 4); }
        }
      }
      const pool = gates[i++], p = polarPoint(g, gate.radius, gate.angle);
      const rr = (gate.size + ENGINE.HULL) * R, tone = TONES[gateTone(gate.effect)];
      const box = gateBox(rr);
      pool.ring.texture = baked(`gate:${gate.effect}:${box}`, box, (c, s) => drawGate(c, s, gate.effect));
      pool.node.visible = true; pool.node.position.set(p.x, p.y);
      const age = t - state.t0;
      let scale = 1;
      if (state.status === 'open') {
        const near = clamp(1 - gate.angle / 1.2, 0, 1);
        pool.ring.alpha = 1; pool.ring.tint = 0xffffff;
        pool.glow.visible = true; pool.glow.tint = tone.hex;
        pool.glow.width = pool.glow.height = box * (1.5 + (settings.pulse ? .1 * Math.sin(t * 5 + gate.id) : 0));
        pool.glow.alpha = .22 + .3 * near;
      } else if (state.status === 'taken') {
        const k = clamp(age / .45, 0, 1);
        scale = 1 + .9 * k; pool.ring.alpha = 1 - k; pool.ring.tint = 0xffffff;
        pool.glow.visible = true; pool.glow.alpha = (1 - k) * .9; pool.glow.width = pool.glow.height = box * (1.6 + 2 * k);
      } else {
        // missed or void: slate, dimmer, and sinking away; the effect is gone.
        const k = clamp(age / (state.status === 'missed' ? .8 : .4), 0, 1);
        scale = 1 - .2 * k; pool.ring.tint = SPENT; pool.ring.alpha = .75 - .55 * k;
        pool.glow.visible = false;
      }
      pool.ring.width = pool.ring.height = box * scale;
      // Medallion icons stay upright and unmirrored.
      pool.ring.scale.x = (mirror ? -1 : 1) * Math.abs(pool.ring.scale.x);
    }
    for (; i < gates.length; i++) gates[i].node.visible = false;
    // Forget gates that left the field.
    if (m.gates.size > 12) for (const id of m.gates.keys()) if (!list0.some(h => h.id === id)) m.gates.delete(id);
  }

  // ---- Power-ups ------------------------------------------------------------------------
  function drawPickups(run, m, t, settings) {
    const items = list(run.powerups), reach = magnetReach(run);
    let i = 0;
    for (const item of items) {
      if (i >= pickups.length) break;
      const pool = pickups[i++], p = polarPoint(g, item.radius, item.angle);
      const rr = (item.size + ENGINE.HULL * .6) * R, box = Math.ceil(rr * 2 / .76);
      pool.node.visible = true; pool.node.position.set(p.x, p.y);
      const useLit = settings.lit;
      pool.art.visible = !useLit; pool.lit.mesh.visible = useLit;
      const rotation = settings.pulse ? Math.sin(t * 1.3 + item.id) * .18 : 0;
      if (useLit) {
        pool.lit.setTexture(litTexture(`pickup:${item.kind}:${box}`, box * .38, c => drawPowerUp(c, box, item.kind), pickupMaterial));
        pool.lit.mesh.rotation = rotation; light(pool.lit, p.x, p.y, rotation, pickupMaterial, true);
        pool.lit.mesh.scale.x = mirror ? -1 : 1;
        pool.lit.glint(settings.pulse ? ((t / 1.8 + item.id * .3) % 1) * 4 - 1 : -2, .09, 1.4);
      } else {
        pool.art.texture = baked(`pickup:${item.kind}:${box}`, box, (c, s) => drawPowerUp(c, s, item.kind));
        pool.art.width = pool.art.height = box; pool.art.rotation = rotation;
        pool.art.scale.x = (mirror ? -1 : 1) * Math.abs(pool.art.scale.x);
      }
      pool.halo.width = pool.halo.height = (rr + reach * R) * 3.2 * (1 + (settings.pulse ? .08 * Math.sin(t * 4) : 0));
      pool.halo.alpha = .35;
      pool.glint.visible = settings.pulse;
      if (pool.glint.visible) { pool.glint.rotation = t * .9; pool.glint.width = pool.glint.height = rr * 2.6; pool.glint.alpha = .45 + .25 * Math.sin(t * 6); }
      m.pickup = { id: item.id, kind: item.kind, x: p.x, y: p.y, angle: item.angle };
    }
    for (; i < pickups.length; i++) pickups[i].node.visible = false;
    // A pick-up that vanished near the pilot was collected: gold burst and its icon pops.
    if (m.pickup && !items.some(item => item.id === m.pickup.id)) {
      if (m.pickup.angle > -.6) {
        burst(m.pickup.x, m.pickup.y, GOLD, 10, R * .8, 5);
        spark('ring', m.pickup.x, m.pickup.y, { life: .5, size: R * .05, grow: R * .16, color: GOLD });
        m.effects.push({ kind: 'absorb', effect: m.pickup.kind, x: m.pickup.x, y: m.pickup.y, t0: t, pickup: true });
      }
      m.pickup = null;
    }
  }

  // ---- Crystal shatter -----------------------------------------------------------------
  // Crystal rocks themselves are drawn by the object pass (lit, material "crystal"). A
  // crystal that disappears while near the pilot was shattered by a Phase Shift.
  function drawCrystals(run, m) {
    const seen = new Set();
    for (const o of list(run.objects)) {
      if (o.type !== 'crystal') continue;
      seen.add(o.id);
      const p = polarPoint(g, o.radius, o.angle);
      m.crystals.set(o.id, { x: p.x, y: p.y, angle: o.angle, rr: o.size * R });
    }
    for (const [id, c] of m.crystals) {
      if (seen.has(id)) continue;
      m.crystals.delete(id);
      if (c.angle < -.6) continue;
      spark('ring', c.x, c.y, { life: .45, size: c.rr * 2, grow: R * .14, color: 0xc9a6ff });
      spark('glow', c.x, c.y, { life: .3, size: c.rr * 3, grow: 1.5, color: 0xe9dcff });
      burst(c.x, c.y, 0xb58cff, 9, R * .75, c.rr * 1.1, { texture: fragmentTextures, blend: 'normal' });
      burst(c.x, c.y, 0xe8fbff, 5, R * .9, 4);
    }
  }

  // ---- Homing mines --------------------------------------------------------------------
  // Homing (before commit): dashed halo turning, plus a chevron showing which way it is
  // drifting. Committed: lights blaze, the halo tightens to the mine and its lane is
  // marked where it will cross the pilot's column.
  function drawMines(run, m, t, Rp, settings) {
    let i = 0;
    for (const mine of list(run.mines)) {
      if (i >= mines.length) break;
      const pool = mines[i++], p = polarPoint(g, mine.radius, mine.angle), rr = mine.size * R;
      const committed = !(mine.angle > mine.commit);
      pool.node.visible = true; pool.node.position.set(p.x, p.y);
      const useLit = settings.lit;
      pool.art.visible = !useLit; pool.lit.mesh.visible = useLit;
      const rotation = settings.pulse ? t * (committed ? 1.8 : .6) : 0;
      if (useLit) {
        pool.lit.setTexture(litTexture(`mine:${committed}:${Math.floor(rr)}`, Math.floor(rr), c => drawMine(c, Math.floor(rr), committed), mineMaterial));
        pool.lit.mesh.rotation = rotation; light(pool.lit, p.x, p.y, rotation, mineMaterial);
      } else {
        pool.art.texture = baked(`mine:${committed}:${Math.ceil(rr)}`, rr * 2.4, (c) => drawMine(c, rr, committed));
        pool.art.rotation = rotation;
      }
      const haloBox = Math.ceil(rr * 4);
      pool.halo.texture = baked(`mine-halo:${haloBox}`, haloBox, (c, s) => drawMineHalo(c, s));
      const lock = committed ? 1 : 0;
      pool.halo.width = pool.halo.height = haloBox * (lock ? 1 : 1.35 + (settings.pulse ? .1 * Math.sin(t * 6) : 0));
      pool.halo.rotation = settings.pulse ? t * (lock ? -2.4 : 1.2) : 0;
      pool.halo.tint = lock ? 0xff5a3c : 0xffffff; pool.halo.alpha = lock ? .95 : .6;
      if (!committed) {
        // Drift chevron toward the pilot's radius.
        const dir = Math.sign(Rp - mine.radius);
        if (dir) {
          const out = { x: Math.sin(mine.angle), y: -Math.cos(mine.angle) }, base = rr * 2.1 * dir, tip = rr * 2.9 * dir;
          const side = { x: -out.y * rr * .55, y: out.x * rr * .55 };
          overGfx.moveTo(p.x + out.x * base + side.x, p.y + out.y * base + side.y).lineTo(p.x + out.x * tip, p.y + out.y * tip)
            .lineTo(p.x + out.x * base - side.x, p.y + out.y * base - side.y);
          overGfx.stroke({ width: 2, color: HOT, alpha: .8 });
        }
      } else if (mine.angle > -.05) {
        // Impact marker at the pilot's column: the band the mine will sweep.
        const span = (mine.size + ENGINE.HULL) / Math.max(.2, mine.radius), a0 = screenAngle(-span), a1 = screenAngle(span);
        const r0 = (mine.radius - mine.size) * R, r1 = (mine.radius + mine.size) * R;
        sector(fieldGfx, g.cx, g.cy, r0, r1, a0, a1);
        fieldGfx.fill({ color: DANGER, alpha: .18 + .17 * clamp(1 - mine.angle / mine.commit, 0, 1) });
        sector(overGfx, g.cx, g.cy, r0, r1, a0, a1);
        overGfx.stroke({ width: 1.5, color: DANGER, alpha: .85 });
      }
    }
    for (; i < mines.length; i++) mines[i].node.visible = false;
  }

  // ---- Gravity well --------------------------------------------------------------------
  function drawWells(run, t, Rp, settings) {
    const well = list(run.wells)[0] ?? null;
    wellFx.mesh.mesh.visible = wellFx.sprite.visible = false;
    if (!well) return;
    const p = polarPoint(g, well.radius, well.angle), body = well.size * R;
    // The lethal body is `size`; the swirl around it is the pull, drawn wider and softer.
    if (settings.shaders) {
      const mesh = wellFx.mesh;
      mesh.mesh.visible = true; mesh.mesh.position.set(p.x, p.y);
      mesh.update(settings.pulse ? t : 0, 1, body * 2.6);
    } else {
      const box = Math.ceil(body * 5.2);
      wellFx.sprite.visible = true; wellFx.sprite.position.set(p.x, p.y);
      wellFx.sprite.texture = baked(`well:${box}`, box, (c, s) => drawGravityWell(c, s));
    }
    overGfx.circle(p.x, p.y, body).stroke({ width: 1.5, color: 0xffcf8a, alpha: .9 });
    // Its lane, ahead of it, is deadly when it arrives: a dashed warm arc down to the pilot.
    if (well.angle > 0) {
      dashedArc(overGfx, g.cx, g.cy, well.radius * R, screenAngle(-.08), screenAngle(well.angle - well.size * 1.5), 6, 7, settings.pulse ? -t * 30 : 0);
      overGfx.stroke({ width: 2, color: HOT, alpha: .55 });
    }
    // Its reach: the window in which it bends rocks toward its lane (angle +- WELL_BEND_ANGLE,
    // radius +- WELL_BEND_RANGE), a warm field with a dashed rim that travels with it.
    const reach0 = Math.max(.3, well.radius - ENGINE.WELL_BEND_RANGE) * R, reach1 = (well.radius + ENGINE.WELL_BEND_RANGE) * R;
    const ra0 = screenAngle(well.angle - ENGINE.WELL_BEND_ANGLE), ra1 = screenAngle(well.angle + ENGINE.WELL_BEND_ANGLE);
    sector(fieldGfx, g.cx, g.cy, reach0, reach1, ra0, ra1);
    fieldGfx.fill({ color: 0xff9a50, alpha: .07 });
    for (const rr of [reach0, reach1]) dashedArc(overGfx, g.cx, g.cy, rr, ra0, ra1, 5, 6, settings.pulse ? t * 18 : 0);
    overGfx.stroke({ width: 1.2, color: 0xffb070, alpha: .45 });
    // Rocks inside its reach bend toward its lane: a curved arrow from each rock to where
    // the well is pulling it, brighter the closer it is to the lane.
    for (const o of list(run.objects)) {
      if (!bentByWell(o, well)) continue;
      const k = 1 - Math.abs(well.radius - o.radius) / ENGINE.WELL_BEND_RANGE, q = polarPoint(g, o.radius, o.angle);
      const towards = polarPoint(g, o.radius + (well.radius - o.radius) * .8, o.angle - .12);
      const mid = polarPoint(g, o.radius + (well.radius - o.radius) * .2, o.angle - .08);
      overGfx.moveTo(q.x, q.y).quadraticCurveTo(mid.x, mid.y, towards.x, towards.y);
      const dx = towards.x - mid.x, dy = towards.y - mid.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, s = 5;
      overGfx.moveTo(towards.x - ux * s - uy * s * .6, towards.y - uy * s + ux * s * .6).lineTo(towards.x, towards.y).lineTo(towards.x - ux * s + uy * s * .6, towards.y - uy * s - ux * s * .6);
      overGfx.stroke({ width: settings.fieldLines ? 2 : 1.5, color: 0xffc080, alpha: .45 + .5 * k });
    }
    // The pilot feels it too: arrows by the ship toward the well's radius.
    const pull = wellPull(well, run);
    if (pull) {
      const base = polarPoint(g, Rp, 0);
      for (const side of [-1, 1]) {
        const x = base.x + side * R * .07, y0 = base.y, y1 = y0 - pull * R * .05;
        overGfx.moveTo(x, y0).lineTo(x, y1).moveTo(x - 4, y1 + pull * 4).lineTo(x, y1).lineTo(x + 4, y1 + pull * 4);
      }
      overGfx.stroke({ width: 2, color: 0xffcf8a, alpha: .7 });
    }
  }

  // ---- Portals ---------------------------------------------------------------------------
  // Entry cyan, exit green, linked by a flowing dashed line. When a pair is ridden it
  // flashes at both ends and collapses (the engine closes it so it cannot be reused).
  function drawPortals(run, m, t, shipX, shipY, settings) {
    const items = list(run.portals);
    let i = 0;
    for (const portal of items) {
      if (i >= portalFx.length) break;
      const fx = portalFx[i++], p = polarPoint(g, portal.radius, portal.angle), rr = portal.size * R;
      if (portal.used && !m.used.has(portal.id) && m.fresh) m.used.set(portal.id, -Infinity); // closed before we joined
      if (portal.used && !m.used.has(portal.id)) {
        m.used.set(portal.id, t);
        const color = rgbHex(PORTAL_COLORS[portal.exit ? 1 : 0]);
        spark('ring', p.x, p.y, { life: .5, size: rr * 2, grow: R * .18, color });
        spark('glow', p.x, p.y, { life: .35, size: rr * 3, grow: 1, color: 0xffffff });
        if (!portal.exit) spark('ring', shipX, shipY, { life: .4, size: R * .08, grow: R * .1, color: 0xffffff });
      }
      const usedAt = m.used.get(portal.id);
      const open = usedAt === undefined ? 1 : clamp(1 - (t - usedAt) / .45, 0, 1);
      const role = portal.exit ? 1 : 0;
      fx.mesh.mesh.visible = fx.sprite.visible = false;
      if (open <= 0) continue;
      if (settings.shaders) {
        if (fx.role !== role) { fx.mesh.setPair(role); fx.role = role; }
        fx.mesh.mesh.visible = true; fx.mesh.mesh.position.set(p.x, p.y); fx.mesh.update(settings.pulse ? t : 0, open, rr * 1.25);
      } else {
        const box = Math.ceil(rr * 2.6);
        fx.sprite.visible = true; fx.sprite.position.set(p.x, p.y); fx.sprite.scale.set(1);
        fx.sprite.texture = baked(`portal:${role}:${box}`, box, (c, s) => drawPortal(c, s, role));
        fx.sprite.width = fx.sprite.height = box * open;
      }
    }
    for (; i < portalFx.length; i++) { portalFx[i].mesh.mesh.visible = portalFx[i].sprite.visible = false; }
    // Link each live pair: a flowing dashed line from the entry to the exit.
    for (const a of items) {
      if (a.exit || a.used) continue;
      const b = items.find(q => q.pair === a.pair && q !== a);
      if (!b) continue;
      const pa = polarPoint(g, a.radius, a.angle), pb = polarPoint(g, b.radius, b.angle);
      const dx = pb.x - pa.x, dy = pb.y - pa.y, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
      const start = a.size * R * 1.1, end = len - b.size * R * 1.1, shift = settings.pulse ? (t * 40) % 12 : 0;
      for (let d = start + shift; d < end - 6; d += 12) overGfx.moveTo(pa.x + ux * d, pa.y + uy * d).lineTo(pa.x + ux * Math.min(end, d + 6), pa.y + uy * Math.min(end, d + 6));
      overGfx.stroke({ width: 2, color: 0xa8fff0, alpha: .75 });
      const tip = { x: pa.x + ux * end, y: pa.y + uy * end }, s = 6;
      overGfx.moveTo(tip.x - ux * s - uy * s * .7, tip.y - uy * s + ux * s * .7).lineTo(tip.x, tip.y).lineTo(tip.x - ux * s + uy * s * .7, tip.y - uy * s - ux * s * .7);
      overGfx.stroke({ width: 2, color: rgbHex(PORTAL_COLORS[1]), alpha: .95 });
    }
    if (m.used.size > 16) for (const id of m.used.keys()) if (!items.some(q => q.id === id)) m.used.delete(id);
  }

  // ---- Comets ------------------------------------------------------------------------------
  // Warning: the lane it will run is bracketed at the pilot's column with a countdown arc
  // (the comet itself waits behind the hole, usually off screen). Running: the head races
  // along the lane. Hot: the lane glows behind it; sitting in it heats the ship fast.
  function drawComets(run, t, settings) {
    const items = list(run.comets);
    cometFx.forEach((fx, i) => {
      const c = items[i];
      fx.lane.mesh.visible = false; fx.head.visible = false;
      if (!c) return;
      const radius = c.radius * R, hot = hotLaneRegion(c);
      const eta = cometEta(c), total = ENGINE.COMET_ANGLE / ENGINE.COMET_SPEED + 1.2;
      const blink = settings.pulse ? .65 + .35 * Math.sin(t * 12) : 1;
      if (c.angle > 0) {
        // Lane brackets around the pilot's column and a countdown arc.
        const a0 = screenAngle(-.2), a1 = screenAngle(.2), half = ENGINE.HOT_HALF * R;
        dashedArc(fieldGfx, g.cx, g.cy, radius, screenAngle(-.55), screenAngle(Math.min(c.angle, ENGINE.COMET_ANGLE) - .05), 8, 8, settings.pulse ? -t * 60 : 0);
        fieldGfx.stroke({ width: 2, color: HOT, alpha: .45 });
        sector(fieldGfx, g.cx, g.cy, radius - half, radius + half, a0, a1);
        fieldGfx.fill({ color: HOT, alpha: .1 + .15 * (1 - eta / total) });
        openArc(overGfx, g.cx, g.cy, radius - half, a0, a1).stroke({ width: 2, color: HOT, alpha: .9 * blink });
        openArc(overGfx, g.cx, g.cy, radius + half, a0, a1).stroke({ width: 2, color: HOT, alpha: .9 * blink });
        const left = polarPoint(g, c.radius, -.24), right = polarPoint(g, c.radius, .24);
        openArc(overGfx, right.x, right.y, R * .03, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(eta / total, 0, 1)).stroke({ width: 3, color: 0xfff2c8, alpha: .95 });
        overGfx.circle(left.x, left.y, R * .012).fill({ color: HOT, alpha: blink });
      }
      // The head runs while it is in view; it keeps lapping in the sim while the lane is hot.
      if (!(c.warning > 0) && c.angle > -1.2) {
        const p = polarPoint(g, c.radius, c.angle), box = Math.ceil(c.size * R * 4);
        fx.head.visible = true; fx.head.position.set(p.x, p.y);
        fx.head.texture = baked(`comet:${box}`, box, (cc, s) => drawCometHead(cc, s));
        fx.head.width = fx.head.height = box;
        fx.head.rotation = Math.atan2(-Math.sin(c.angle), -Math.cos(c.angle));
      }
      // Burned lane: warm trail behind a running head, full heat once it has passed.
      const running = !(c.warning > 0);
      if (running) {
        const end = Math.max(c.angle, -1.4), start = Math.min(ENGINE.COMET_ANGLE, end + 3);
        const heat = hot ? .45 + .55 * hot.heat : .3;
        if (settings.shaders) {
          fx.lane.mesh.visible = true;
          fx.lane.update(settings.pulse ? t : 0, c.radius, ENGINE.HOT_HALF * (hot ? 1.1 : .7), start, end, heat);
        } else {
          dashedArc(fieldGfx, g.cx, g.cy, radius, screenAngle(end), screenAngle(start), 1e6, 0);
          fieldGfx.stroke({ width: ENGINE.HOT_HALF * 2 * R, color: HOT, alpha: .18 + .3 * (hot ? hot.heat : 0) });
        }
      }
      if (hot) {
        // Crisp edges of the band that heats, around the pilot's column.
        const a0 = screenAngle(-.5), a1 = screenAngle(.5);
        openArc(overGfx, g.cx, g.cy, hot.from * R, a0, a1).stroke({ width: 1.5, color: 0xffb070, alpha: .5 + .4 * hot.heat });
        openArc(overGfx, g.cx, g.cy, hot.to * R, a0, a1).stroke({ width: 1.5, color: 0xffb070, alpha: .5 + .4 * hot.heat });
      }
    });
  }

  // ---- Flare cone --------------------------------------------------------------------------
  // The lighthouse always turns. Unarmed it is a faint stub. Armed (half a turn before it
  // reaches the pilot) it shows its reach: edges and a dashed reach arc, plus a hatched
  // danger zone at the pilot's column that fills as the cone closes in.
  function drawFlare(run, t, settings) {
    const region = flareRegion(run.flare ?? null);
    flareFx.mesh.visible = false;
    if (!region) return;
    const eta = flareEta(run.flare), close = clamp(1 - eta / 1.6, 0, 1), show = region.lethal;
    // Unarmed (or a harmless pass) it is a short faint stub turning by the hole.
    const from = show ? region.from : .34, to = show ? region.to : .44;
    const warn = show ? 1 : .3, fire = show ? .35 + .65 * close : 0;
    if (settings.shaders) {
      flareFx.update(settings.pulse ? t : 0, region.angle, region.half, Math.max(to, .34), warn, fire, from);
    } else {
      const a0 = screenAngle(region.angle - region.half), a1 = screenAngle(region.angle + region.half);
      sector(fieldGfx, g.cx, g.cy, Math.max(.34, from) * R, Math.max(.36, to) * R, a0, a1);
      fieldGfx.fill({ color: 0xffa050, alpha: .12 + .3 * fire });
    }
    if (!region.lethal) return;
    // Danger zone at the pilot's column: what the cone will burn when it gets here.
    const lo = Math.max(region.from, ENGINE.LANE_MIN - .03), hi = Math.min(region.to, ENGINE.LANE_MAX + .03);
    if (hi <= lo) return;
    const a0 = screenAngle(-region.half), a1 = screenAngle(region.half);
    sector(fieldGfx, g.cx, g.cy, lo * R, hi * R, a0, a1);
    fieldGfx.fill({ color: DANGER, alpha: .06 + .22 * close });
    hatch(overGfx, g.cx, g.cy, lo * R, hi * R, a0, a1, Math.max(7, R * .022));
    overGfx.stroke({ width: 1, color: 0xffb08a, alpha: .25 + .45 * close });
    // The lethal edge, the one facing the safe lanes, is the brightest line.
    const edge = region.from > .5 ? region.from : region.to;
    openArc(overGfx, g.cx, g.cy, edge * R, screenAngle(-region.half - .12), screenAngle(region.half + .12))
      .stroke({ width: 2.5, color: 0xffe0b0, alpha: .6 + .4 * close });
  }

  // ---- Twin jets --------------------------------------------------------------------------
  // The half of the lanes that will fire is hatched at the pilot's column during the warning
  // with a countdown ring; when it fires the jet beam covers it.
  function drawJets(run, m, t, settings) {
    const region = jetRegion(run.jets ?? null);
    jetFx.mesh.visible = false;
    if (!region) return;
    const lo = Math.max(region.from, ENGINE.LANE_MIN - .03), hi = Math.min(region.to, ENGINE.LANE_MAX + .03);
    const shotKey = `${region.id}:${region.shot}`;
    if (!m.jetShot || m.jetShot.key !== shotKey) m.jetShot = { key: shotKey, warn: Math.max(region.eta, .01) };
    const progress = region.mode === 'warn' ? clamp(1 - region.eta / m.jetShot.warn, 0, 1) : 1;
    if (settings.shaders) {
      jetFx.update(settings.pulse ? t : 0, 0, Math.max(region.from, .34), Math.min(region.to, 1.25), .085,
        region.mode === 'warn' ? 1 : .25, region.mode === 'fire' ? 1 : 0);
    }
    const a0 = screenAngle(-.17), a1 = screenAngle(.17);
    if (region.mode === 'warn') {
      sector(fieldGfx, g.cx, g.cy, lo * R, hi * R, a0, a1);
      fieldGfx.fill({ color: DANGER, alpha: .08 + .2 * progress });
      hatch(overGfx, g.cx, g.cy, lo * R, hi * R, a0, a1, Math.max(7, R * .022));
      overGfx.stroke({ width: 1, color: 0xffb08a, alpha: .35 + .4 * progress });
      sector(overGfx, g.cx, g.cy, lo * R, hi * R, a0, a1);
      overGfx.stroke({ width: 2, color: HOT, alpha: settings.pulse ? .6 + .4 * Math.sin(t * 14) : .9 });
      // Countdown ring at the band's middle, beside the column.
      const mid = polarPoint(g, (lo + hi) / 2, .24);
      openArc(overGfx, mid.x, mid.y, R * .028, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - progress)).stroke({ width: 3, color: 0xfff2c8, alpha: .95 });
    } else {
      if (!settings.shaders) {
        sector(fieldGfx, g.cx, g.cy, lo * R, hi * R, screenAngle(-.1), screenAngle(.1));
        fieldGfx.fill({ color: 0xfff0d0, alpha: .75 });
      }
      sector(overGfx, g.cx, g.cy, lo * R, hi * R, a0, a1);
      overGfx.stroke({ width: 2, color: 0xffe0b0, alpha: .9 });
    }
  }

  // ---- Effects on the ship ------------------------------------------------------------------
  function drawShipEffects(run, m, t, x, y, size, settings, pulse) {
    const timers = run.timers ?? {};
    // Shield: a gold force bubble; it pops into shards when it breaks.
    const shieldOn = (run.shield ?? 0) > 0;
    if (!shieldOn && m.shield > 0) {
      burst(x, y, GOLD, 12, R * .9, 5);
      spark('ring', x, y, { life: .45, size: size * 1.1, grow: R * .14, color: 0xfff0c0 });
    } else if (shieldOn && !(m.shield > 0)) spark('ring', x, y, { life: .4, size: size * 1.6, grow: -size * .4, color: GOLD });
    m.shield = run.shield ?? 0;
    const guard = (run.guard ?? 0) > 0 && !shieldOn;
    shield.visible = shieldOn || guard;
    if (shield.visible) {
      shield.position.set(x, y); shield.width = shield.height = size * 1.45 * (1 + (settings.pulse ? .03 * Math.sin(t * 3) : 0));
      shield.rotation = pulse * .25; shield.alpha = shieldOn ? .85 : (settings.pulse ? .25 + .2 * Math.sin(t * 40) : .3);
    }
    // Magnet: rings flowing inward and lines pulling shards in.
    const magnet = (timers.magnet ?? 0) > 0, gateMagnet = (run.rules?.magnet ?? 0) > 0;
    magnetRings.forEach((s, i) => {
      s.visible = magnet || (gateMagnet && i === 0);
      if (!s.visible) return;
      const k = magnet ? (settings.pulse ? (t * .8 + i / 3) % 1 : .5) : .55;
      s.position.set(x, y); s.width = s.height = size * (2.6 - 1.4 * k); s.rotation = pulse * (i % 2 ? -.6 : .6);
      s.alpha = magnet ? Math.sin(k * Math.PI) * .7 : .25;
    });
    if ((magnet || gateMagnet) && settings.fieldLines) {
      for (const o of list(run.objects)) {
        if (o.type !== 'shard' || !(o.angle < 1 && o.angle > -.2)) continue;
        const q = polarPoint(g, o.radius, o.angle);
        shipGfx.moveTo(q.x, q.y).lineTo(x + (q.x - x) * .25, y + (q.y - y) * .25);
      }
      shipGfx.stroke({ width: 1.2, color: TIMER_COLOR.magnet, alpha: magnet ? .45 : .2 });
    }
    // Slow time: a cool vignette over the field and a clock ring on the ship.
    const slow = timers.slow ?? 0;
    const slowFade = clamp(slow / .4, 0, 1);
    tint.visible = slow > 0 && settings.tint;
    if (tint.visible) tint.alpha = .3 * slowFade;
    clock.visible = slow > 0;
    if (clock.visible) { clock.position.set(x, y); clock.width = clock.height = size * 2.2; clock.rotation = pulse * -.5; clock.alpha = .75 * slowFade; }
    // Double score: a gold aura with two orbiting sparks.
    const double = (timers.double ?? 0) > 0;
    aura.visible = double;
    if (double) { aura.position.set(x, y); aura.width = aura.height = size * (2.3 + (settings.pulse ? .15 * Math.sin(t * 5) : 0)); aura.alpha = .4; }
    orbiters.forEach((s, i) => {
      s.visible = double;
      if (!double) return;
      const a = (settings.pulse ? t * 3.2 : 0) + i * Math.PI;
      s.position.set(x + Math.cos(a) * size * .7, y + Math.sin(a) * size * .7); s.width = s.height = size * .35; s.alpha = .9;
    });
    // Remaining time arcs, one ring per timed power-up (full length = when it started).
    let ring = 0;
    for (const kind of ['magnet', 'slow', 'double']) {
      const left = timers[kind] ?? 0;
      if (left <= 0) { m.timers[kind] = 0; continue; }
      if (!(m.timers[kind] >= left)) m.timers[kind] = left;
      const frac = clamp(left / m.timers[kind], 0, 1), radius = size * (.72 + ring * .09);
      openArc(shipGfx, x, y, radius, -Math.PI / 2, -Math.PI / 2 + TAU * frac).stroke({ width: 2.5, color: TIMER_COLOR[kind], alpha: .85 });
      ring++;
    }
    // Icon pop: a gate or pick-up icon flies into the ship.
    for (let i = m.effects.length - 1; i >= 0; i--) {
      const e = m.effects[i], k = (t - e.t0) / .5;
      if (k >= 1 || k < 0) { e.sprite && (e.sprite.visible = false, e.sprite.destroy()); m.effects.splice(i, 1); continue; }
      if (!e.sprite) { e.sprite = new Sprite(iconTexture(e.effect)); e.sprite.anchor.set(.5); sparks.addChild(e.sprite); }
      const ease = 1 - (1 - k) * (1 - k);
      e.sprite.position.set(e.x + (x - e.x) * ease, e.y + (y - e.y) * ease - Math.sin(k * Math.PI) * size * .4);
      e.sprite.width = e.sprite.height = size * (.55 - .25 * k); e.sprite.alpha = 1 - k * k;
      e.sprite.scale.x = (mirror ? -1 : 1) * Math.abs(e.sprite.scale.x);
    }
  }

  // ---- Ship abilities ------------------------------------------------------------------------
  // Breaker Shot: while it charges, three aiming lines run straight out ahead of the ship
  // and light gathers at it; then three laser beams fire down those lines (together exactly
  // as wide as the band they clear), race to their reach and fade; each hazard they
  // shattered bursts where it was. The shot is straight: the orbit curves away under it. Ice
  // Shield: panes snap in around the ship, hold with a draining time arc, and burst into
  // ice when they absorb a hit (or melt away when the time runs out).
  const scratch = { x: 0, y: 0 }, toScreen = (radius, angle) => polarPoint(g, radius, angle, scratch);
  function drawAbilities(run, m, t, x, y, size, settings) {
    const a = trackAbilities(m.ability, run, t, toScreen, R), reduced = !settings.pulse;
    const charge = chargeView(run), shot = shotView(a, t, reduced), lane = SHOT_LANE * R;
    // One straight line per beam in `gfx`, from `from` to `to` px along the shot (stroked by the caller).
    const beamLines = (gfx, f, from, to) => {
      for (let i = 0; i < SHOT_LANES; i++) {
        const ox = f.x + f.nx * laneOffset(i) * R, oy = f.y + f.ny * laneOffset(i) * R;
        gfx.moveTo(ox + f.tx * from, oy + f.ty * from).lineTo(ox + f.tx * to, oy + f.ty * to);
      }
    };
    chargeGlow.visible = !!charge;
    if (charge) {
      // Aiming lines: they run out to the full reach in the first half of the charge and
      // brighten until it fires; they follow the pilot, who is still free to aim.
      const k = charge.k, f = shotFrame(toScreen, charge.radius), from = size * .35, to = from + (charge.reach * R - from) * Math.min(1, .15 + k * 1.7);
      beamLines(beamGfx, f, from, to);
      beamGfx.stroke({ width: Math.max(5, lane * .7), color: SHOT_HOT, alpha: .08 + .2 * k, cap: 'round' });
      beamLines(overGfx, f, from, to);
      overGfx.stroke({ width: 1.2 + 1.6 * k, color: SHOT_CORE, alpha: .3 + .6 * k, cap: 'round' });
      // Light gathers at the ship: a glow that swells and quivers, rings closing in, sparks drawn inward.
      const beat = settings.pulse ? .5 + .5 * Math.sin(t * 46) : 1;
      chargeGlow.position.set(x, y); chargeGlow.width = chargeGlow.height = size * (1.6 + 2.2 * k) * (.92 + .08 * beat); chargeGlow.alpha = .35 + .6 * k;
      for (const lag of [0, .5]) { const kk = (k + lag) % 1; shipGfx.circle(x, y, size * (1.3 - .9 * kk)).stroke({ width: 1.5 + kk, color: SHOT, alpha: (.2 + .7 * k) * kk }); }
      if (!reduced && t - (m.chargeSpark ?? -1) > .025) {
        m.chargeSpark = t;
        const d = Math.random() * TAU, far = size * (1.1 + Math.random() * .7);
        spark('streak', x + Math.cos(d) * far, y + Math.sin(d) * far, { vx: -Math.cos(d) * far * 5, vy: -Math.sin(d) * far * 5, life: .18, size: 5, color: SHOT_CORE });
      }
    }
    if (shot) {
      const f = shotFrame(toScreen, shot.radius), from = size * .3, to = from + (shot.reach * R - from) * shot.front;
      // One laser per beam: a wide halo of light (the halos meet, so together they fill
      // the band the shot clears), a hot solid body and a white core that flickers; all
      // of it thins as the beams burn out.
      beamLines(beamGfx, f, from, to);
      beamGfx.stroke({ width: lane * 1.9, color: SHOT_HOT, alpha: (settings.fieldLines ? .3 : .2) * shot.alpha, cap: 'round' });
      beamLines(beamGfx, f, from, to);
      beamGfx.stroke({ width: lane * 1.05 * shot.width, color: SHOT_HOT, alpha: .45 * shot.alpha, cap: 'round' });
      beamLines(overGfx, f, from, to);
      overGfx.stroke({ width: Math.max(5, lane * .55) * shot.width, color: SHOT_HOT, alpha: Math.min(1, 1.5 * shot.alpha), cap: 'round' });
      const flicker = settings.pulse ? .82 + .18 * Math.sin(t * 95) : 1;
      beamLines(overGfx, f, from, to);
      overGfx.stroke({ width: Math.max(2.5, lane * .24) * shot.width * flicker, color: SHOT_CORE, alpha: Math.min(1, 2 * shot.alpha), cap: 'round' });
      if (m.shotSeen !== a.shot.t0) {
        // Once per shot: a muzzle flash and ring, a flare at the end of each beam and
        // sparks thrown off along them.
        m.shotSeen = a.shot.t0;
        const fx = f.x, fy = f.y, tx = f.tx, ty = f.ty, nx = f.nx, ny = f.ny, len = shot.reach * R;
        spark('glow', x, y, { life: .28, size: size * 2.2, grow: 1.5, color: SHOT_CORE });
        spark('ring', x, y, { life: .4, size: size * .6, grow: size * 2.6, color: SHOT });
        for (let i = 0; i < SHOT_LANES; i++) {
          const off = laneOffset(i) * R;
          spark('glow', fx + nx * off + tx * len, fy + ny * off + ty * len, { life: .4, size: size * .55, grow: 1.3, color: SHOT_CORE });
        }
        if (!reduced) for (let i = 0; i < 15; i++) {
          const off = (laneOffset(i % SHOT_LANES) + (Math.random() - .5) * SHOT_LANE * .5) * R, d = len * (i + Math.random()) / 15;
          spark('streak', fx + nx * off + tx * d, fy + ny * off + ty * d, { vx: (Math.random() - .5) * R * .35, vy: (Math.random() - .5) * R * .35, life: .32, size: 4, color: SHOT_CORE });
        }
      }
    }
    // Shattered hazards: started once (sparks are pooled), then they run on their own.
    for (const s of a.shatters) {
      if (s.spawned === s.t0 || shatterAge(s, t) < 0) continue;
      s.spawned = s.t0;
      const rr = Math.max(4, s.size);
      spark('ring', s.x, s.y, { life: .4, size: rr * 2, grow: R * .1, color: s.kind === 'mine' ? DANGER : s.ice ? ICE : SHOT });
      spark('glow', s.x, s.y, { life: .25, size: rr * 3, grow: 1.4, color: s.ice ? ICE_CORE : SHOT_CORE });
      burst(s.x, s.y, s.ice ? ICE : s.kind === 'comet' ? 0xffd2a0 : 0xd8c2a8, reduced ? 3 : 7, R * .7, rr * .9, { texture: fragmentTextures, blend: 'normal' });
    }
    // Ice Shield.
    const w = wardView(a, run, t, reduced);
    ice.visible = w.hold || w.ended >= 0;
    if (ice.visible) {
      const grow = w.raise >= 0 ? 1.7 - .7 * (1 - (1 - w.raise) * (1 - w.raise)) : w.ended >= 0 ? 1 + .25 * w.ended : 1;
      ice.position.set(x, y); ice.width = ice.height = size * 1.5 * grow;
      ice.rotation = settings.pulse ? t * .2 : 0;
      ice.alpha = w.raise >= 0 ? .3 + .65 * w.raise : w.ended >= 0 ? .8 * (1 - w.ended) : .85 + (settings.pulse ? .08 * Math.sin(t * 5) : 0);
    }
    if (w.hold) openArc(shipGfx, x, y, size * .9, -Math.PI / 2, -Math.PI / 2 + TAU * w.left).stroke({ width: 2.5, color: ICE, alpha: .9 });
    if (w.broke >= 0 && m.iceBroke !== a.wardBreak) {
      m.iceBroke = a.wardBreak;
      spark('ring', x, y, { life: .5, size: size * 1.2, grow: R * .18, color: ICE_CORE });
      spark('glow', x, y, { life: .3, size: size * 2, grow: 1.2, color: ICE });
      burst(x, y, ICE, reduced ? 4 : 10, R * .9, size * .18, { texture: fragmentTextures, blend: 'normal' });
      if (w.burst >= 0) {
        // Ice burst, once: a white flash, a shock ring out to the burst's reach and a
        // spray of ice (fewer pieces with reduced motion).
        const reach = w.reach * R;
        spark('glow', x, y, { life: .28, size: reach * 1.2, grow: .5, color: ICE_CORE });
        spark('ring', x, y, { life: .45, size: reach * .6, grow: reach * 1.8, color: ICE });
        burst(x, y, ICE_CORE, reduced ? 6 : 16, reach * 4, size * .22, { texture: fragmentTextures, blend: 'normal' });
      }
    }
    if (w.burst >= 0) {
      // The burst's reach, honest to the engine: everything this ring touches is shattered.
      const p = polarPoint(g, a.burst.radius, 0, scratch), k = w.burst, fade = (1 - k) * (1 - k);
      const r = w.reach * R * w.front;
      overGfx.circle(p.x, p.y, r).fill({ color: ICE, alpha: .3 * fade });
      if (settings.fieldLines) overGfx.circle(p.x, p.y, r).stroke({ width: Math.max(10, R * .03), color: ICE, alpha: .35 * fade });
      overGfx.circle(p.x, p.y, r).stroke({ width: 4, color: ICE_CORE, alpha: fade });
      // Eight icicles thrown out to the edge.
      const turn = reduced ? 0 : k * .6;
      for (let i = 0; i < 8; i++) {
        const d = turn + i * TAU / 8, c = Math.cos(d), s = Math.sin(d), r0 = r * (.35 + .3 * k), r1 = r * (.75 + .25 * k);
        overGfx.moveTo(p.x + c * r0, p.y + s * r0).lineTo(p.x + c * r1, p.y + s * r1);
      }
      overGfx.stroke({ width: 3, color: ICE_CORE, alpha: fade });
    }
  }

  return {
    frameStart,
    resetPreview() {
      // A cut can interrupt an absorb animation before its sprite retires.
      for (const effect of memo?.effects ?? []) effect.sprite?.destroy();
      memo = null;
      for (const p of sparkPool) { p.life = 0; p.s.visible = false; }
      chargeGlow.visible = false;
    },
    update,
    get look() { return look; },
    stats() {
      return { sparks: sparkPool.filter(p => p.life > 0).length, bakes: cache.size, litBakes: litBakes.size, look: builtKey };
    },
    destroy() {
      if (hole?.laneLayer && !hole.laneLayer.destroyed) hole.laneLayer.visible = true;
      for (const e of memo?.effects ?? []) e.sprite?.destroy();
      wellFx.mesh.destroy();
      for (const p of portalFx) p.mesh.destroy();
      for (const c of cometFx) c.lane.destroy();
      flareFx.destroy(); jetFx.destroy();
      for (const p of [...pickups, ...mines]) p.lit.destroy();
      for (const texture of litBakes.values()) texture.destroy(true);
      litBakes.clear();
      quad.destroy(true); // Geometry.destroy() keeps its GL buffers unless told otherwise
      // context: true frees each Graphics' own context (and its GPU buffers); see clearScene.
      for (const layer of [laneLayer, fieldBack, entities, shipBack, shipFront, sparks]) layer.destroy({ children: true, context: true });
      tint.destroy();
      cache.clear();
      memo = null;
    },
  };
}
