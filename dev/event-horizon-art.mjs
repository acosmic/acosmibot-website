// Development-only art gallery for Event Horizon objects, lighting, and v13 entities.
// Vite's production entrypoints exclude this page (see rollupOptions.input).
// Open /dev/event-horizon-art.html on the dev server. Nothing here talks to a server.
import { Application, CanvasSource, Container, Graphics, ImageSource, Sprite, Text, Texture } from 'pixi.js';
import { drawObjectArt } from '../src/activities/event-horizon/object-art.mjs';
import { drawGlow, drawStar } from '../src/activities/event-horizon/vfx-art.mjs';
import { seasonTheme, hazardAura, SEASONS } from '../src/activities/event-horizon/seasonal.mjs';
import { lightRig, materialFor, keyDirection, diskFalloff, hexToRgb, isLitType, castsShadow, shadowShape } from '../src/activities/event-horizon/lit-art.mjs';
import { bakeLitTexture, createLitMesh, createUnitQuad } from '../src/activities/event-horizon/pixi-lighting.mjs';
import { createRibbon, createHullLight, drawStreak } from '../src/activities/event-horizon/pixi-trail.mjs';
import { bakeShadowTexture, drawForegroundDebris } from '../src/activities/event-horizon/pixi-depth.mjs';
import { GATE_EFFECTS, POWER_UPS, drawGate, drawPowerUp, drawCrystalRock, drawCrystalFragment, drawMine, drawMineHalo, drawCometHead } from '../src/activities/event-horizon/entity-art.mjs';
import { createGravityWellMesh, createPortalMesh, createHotLaneMesh, createFlareConeMesh, createJetMesh } from '../src/activities/event-horizon/pixi-entities.mjs';
import { ribbonWidth } from '../src/activities/event-horizon/lit-art.mjs';

const W = 1280, RATIO = Math.min(2, devicePixelRatio || 1);
// Game scale: the desktop camera radius at 1280x800 is 448 px.
const R = 448;
const params = new URLSearchParams(location.search);
const canvas = document.getElementById('gallery');
const app = new Application();
await app.init({ canvas, width: W, height: 4200, resolution: RATIO, autoDensity: true, background: 0x04060d, antialias: true, preference: 'webgl' });
canvas.style.width = '100%'; canvas.style.height = 'auto';
const quad = createUnitQuad();
const animated = [];
const T0 = performance.now();

function canvasTexture(w, h, draw, ratio = RATIO) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * ratio); c.height = Math.ceil(h * ratio);
  const ctx = c.getContext('2d'); ctx.scale(ratio, ratio); draw(ctx);
  return new Texture({ source: new CanvasSource({ resource: c, resolution: ratio }) });
}
const centredTexture = (size, draw) => canvasTexture(size, size, ctx => { ctx.translate(size / 2, size / 2); draw(ctx); });
function label(parent, text, x, y, size = 12, color = 0xbfd6e2) {
  const t = new Text({ text, style: { fontFamily: 'system-ui, sans-serif', fontSize: size, fill: color } });
  t.position.set(x, y); parent.addChild(t); return t;
}
const glowTexture = canvasTexture(64, 64, c => drawGlow(c, 64), 1);
const starTexture = canvasTexture(32, 32, c => drawStar(c, 32), 1);
const shadowTexture = bakeShadowTexture();

// A painted stand-in for the hole: dark core with a ring in the season's disk colours.
function fakeHole(parent, x, y, radius, disk) {
  const [hot, mid] = disk.map(c => `rgb(${c.map(v => Math.round(v * 255)).join(',')})`);
  const tex = centredTexture(radius * 3, c => {
    const g = c.createRadialGradient(0, 0, radius * .5, 0, 0, radius * 1.5);
    g.addColorStop(0, '#000000'); g.addColorStop(.32, '#000000'); g.addColorStop(.4, hot); g.addColorStop(.55, mid); g.addColorStop(.7, mid.replace('rgb', 'rgba').replace(')', ',.25)')); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, radius * 1.5, 0, Math.PI * 2); c.fill();
  });
  const s = new Sprite(tex); s.anchor.set(.5); s.position.set(x, y); parent.addChild(s);
}
function backdrop(parent, x, y, w, h, theme) {
  const { base, glows } = seasonTheme(theme).backdrop;
  const tex = canvasTexture(w, h, c => {
    c.fillStyle = base; c.fillRect(0, 0, w, h);
    for (const [gx, gy, gr, color] of glows) { const g = c.createRadialGradient(w * gx, h * gy, 0, w * gx, h * gy, w * gr); g.addColorStop(0, color); g.addColorStop(1, base + '00'); c.fillStyle = g; c.fillRect(0, 0, w, h); }
  }, 1);
  const s = new Sprite(tex); s.position.set(x, y); parent.addChild(s);
}

// One object drawn the way the game draws it: shadow, aura, lit mesh (or sprite).
function gameObject(parent, o, rr, theme, x, y, hole, { engine = null, flare = null, rotation = o.spin ?? 0 } = {}) {
  const palette = seasonTheme(theme), rig = lightRig(theme, palette.disk);
  if (castsShadow(o.type)) {
    const dx = x - hole[0], dy = y - hole[1], radius = Math.hypot(dx, dy) / hole[2];
    const [length, breadth] = shadowShape(rr, radius);
    const s = new Sprite(shadowTexture); s.anchor.set(0, .5); s.position.set(x, y); s.rotation = Math.atan2(dy, dx);
    s.width = length; s.height = breadth; s.alpha = .42; parent.addChild(s);
  }
  const gem = o.type === 'shard' || o.type === 'resonance';
  if (gem || o.type === 'plasma') {
    const a = new Sprite(gem ? starTexture : glowTexture); a.anchor.set(.5); a.blendMode = 'add'; a.position.set(x, y);
    a.tint = gem ? 0xa6f7ff : hazardAura(o, theme); a.width = a.height = rr * (gem ? 3.2 : 2.6); a.alpha = gem ? .35 : .28; parent.addChild(a);
  }
  if (!isLitType(o.type, theme)) {
    const pad = Math.ceil(rr * 3 + 60);
    const s = new Sprite(centredTexture(pad, c => drawObjectArt(c, o, rr, false, theme))); s.anchor.set(.5); s.position.set(x, y); s.rotation = rotation; parent.addChild(s);
    return;
  }
  const material = materialFor(o.type, theme), size = Math.ceil(rr * (gem ? 3.4 : 2.6) + 6);
  const texture = bakeLitTexture(size, RATIO, gem ? rr * .9 : rr, c => drawObjectArt(c, o, rr, true, theme, { lit: true }), { relief: material.relief });
  litMesh(parent, texture, material, rig, x, y, rotation, hole, { engine, flare, glint: gem });
}
function litMesh(parent, texture, material, rig, x, y, rotation, hole, { engine = null, flare = null, glint = false } = {}) {
  const fx = createLitMesh(quad); fx.setTexture(texture); fx.mesh.position.set(x, y); fx.mesh.rotation = rotation;
  const dx = hole[0] - x, dy = hole[1] - y;
  fx.light(rotation, keyDirection(dx, dy), rig, diskFalloff(Math.hypot(dx, dy) / hole[2]), material);
  if (engine) fx.point(0, engine[0] - x, engine[1] - y, engine[2], 1.4, engine[3] * .35, engine[3] * 1.4); else fx.point(0, 0, 0, [0, 0, 0], 0);
  if (flare) fx.point(1, flare[0] - x, flare[1] - y, flare[2], 1.1, flare[3] * .8, flare[3] * 3.2); else fx.point(1, 0, 0, [0, 0, 0], 0);
  fx.glint(-2, .09, 0);
  if (glint) animated.push(t => fx.glint(((t / 2.1 + x * .001) % 1) * 4 - 1, .09, 1.4));
  parent.addChild(fx.mesh);
  return fx;
}

const stage = new Container(); app.stage.addChild(stage);
let y = 0;

// ---- Section 1: hazards and pickups per season ----
const HAZARDS = [
  { type: 'rock', size: .036, shape: 1234, spin: .6 },
  { type: 'rock', size: .042, shape: 5871, spin: 2.2 },
  { type: 'crosser', size: .046, shape: 902, spin: 1.1 },
  { type: 'plasma', size: .046, shape: 4410, spin: .3 },
  { type: 'shard', size: .018, shape: 0, spin: 0, angle: .4 },
  { type: 'resonance', size: .029, shape: 0, spin: 0 },
];
label(stage, '1 · Hazards and pickups, lit, per season. Left: game scale on an orbit around a stand-in hole (engine light on the rock beside the rocket). Right: the same art at 4×.', 12, y + 6, 13, 0xffffff);
y += 28;
const rocketImage = new Image(); rocketImage.src = '/activities/event-horizon/assets/rocket-grip.png';
await rocketImage.decode().catch(() => {});
const rocketTexture = rocketImage.naturalWidth ? new Texture({ source: new ImageSource({ resource: rocketImage }) }) : Texture.WHITE;
const seasons = params.get('season') ? [params.get('season')] : SEASONS.map(s => s.id);
for (const theme of seasons) {
  const palette = seasonTheme(theme), rig = lightRig(theme, palette.disk), H = 300;
  const row = new Container(); row.position.set(0, y); stage.addChild(row);
  backdrop(row, 0, 0, W, H, theme);
  label(row, theme.toUpperCase(), 10, 8, 13, 0xffffff);
  // Game-scale orbit: hole below the strip, objects on an arc like the playfield.
  const hx = 250, hy = 380, ring = 250;
  fakeHole(row, hx, hy, 130, palette.disk);
  const holeInfo = [hx, hy, ring / .8];
  const arc = [...HAZARDS, { type: 'shard', size: .018, shape: 0, spin: 0, angle: .5 }, { type: 'shard', size: .018, shape: 0, spin: 0, angle: .6 }];
  const engineAt = [hx + 40, hy - ring - 16];
  arc.forEach((o, i) => {
    const a = -1.05 + i * 2.1 / (arc.length - 1), x = hx + Math.sin(a) * ring, yy = hy - Math.cos(a) * ring * (i % 2 ? .92 : 1);
    const rr = R * o.size;
    const plasmaIndex = arc.findIndex(p => p.type === 'plasma');
    const pa = -1.05 + plasmaIndex * 2.1 / (arc.length - 1);
    const flarePos = [hx + Math.sin(pa) * ring, hy - Math.cos(pa) * ring, hexToRgb(hazardAura(arc[plasmaIndex], theme)), R * .046];
    gameObject(row, o, rr, theme, x, yy, holeInfo, { engine: Math.hypot(x - engineAt[0], yy - engineAt[1]) < 120 ? [...engineAt, hexToRgb(palette.engine), 70] : null, flare: Math.abs(i - plasmaIndex) === 1 ? flarePos : null });
  });
  // The rocket, with the hull light, near the top of the orbit.
  const rocket = new Container(); rocket.position.set(hx + 70, hy - ring - 30); row.addChild(rocket);
  const turn = new Container(); turn.rotation = Math.PI * .23; rocket.addChild(turn);
  const ship = new Sprite(rocketTexture); ship.anchor.set(.5); ship.width = ship.height = 70; turn.addChild(ship);
  const hull = createHullLight(quad); turn.addChild(hull.mesh);
  animated.push(t => hull.update(rocketTexture, 70, Math.PI / 2 - turn.rotation, rig.key, .6, .55, t));
  // 4x column, lit from the lower left.
  const big = [HAZARDS[0], HAZARDS[2], HAZARDS[3], HAZARDS[4], HAZARDS[5]];
  big.forEach((o, i) => {
    const rr = R * o.size * 4, x = 560 + i * 150 + (o.type === 'shard' ? 0 : 0), yy = 150;
    gameObject(row, o, rr, theme, x, yy, [x - 260, yy + 320, 400]);
    label(row, `${o.type} 4×`, x - 30, H - 22, 11);
  });
  y += H + 8;
}

// ---- Section 2: v13 entity kinds ----
label(stage, '2 · v13 entity kinds. Boons cyan/green, curses magenta/red, hazards warm, pickups white-gold. Game scale then 4×.', 12, y + 6, 13, 0xffffff);
y += 30;
{
  const panel = new Container(); panel.position.set(0, y); stage.addChild(panel);
  backdrop(panel, 0, 0, W, 1270, 'classic');
  const effects = [...GATE_EFFECTS.boon, ...GATE_EFFECTS.curse];
  label(panel, 'Ring gates (game scale, about 0.12 r)', 12, 8);
  effects.forEach((e, i) => {
    const size = R * .12, s = new Sprite(centredTexture(size, c => drawGate(c, size, e)));
    s.anchor.set(.5); s.position.set(50 + i * 72, 60); panel.addChild(s);
    label(panel, e, 24 + i * 72, 92, 10);
  });
  label(panel, 'Ring gates at 4×', 12, 112);
  effects.forEach((e, i) => {
    const size = R * .12 * 4, s = new Sprite(centredTexture(size, c => drawGate(c, size, e)));
    s.anchor.set(.5); s.position.set(130 + (i % 5) * 245, 250 + Math.floor(i / 5) * 230); s.scale.set(.95); panel.addChild(s);
  });
  let py = 600;
  label(panel, 'Power-ups (game scale and 4×, lit "pickup" material with glint)', 12, py);
  const hole = [W / 2, py + 900, 600], rig = lightRig('classic');
  POWER_UPS.forEach((k, i) => {
    const size = R * .075;
    const tex = bakeLitTexture(size, RATIO, size * .38, c => drawPowerUp(c, size, k), { relief: .8 });
    litMesh(panel, tex, materialFor('pickup'), rig, 40 + i * 60, py + 50, 0, hole, { glint: true });
    const big = size * 4, tex4 = bakeLitTexture(big, RATIO, big * .38, c => drawPowerUp(c, big, k), { relief: .8 });
    litMesh(panel, tex4, materialFor('pickup'), rig, 340 + i * 150, py + 70, 0, hole, { glint: true });
    label(panel, k, 320 + i * 150, py + 140, 11);
  });
  py += 170;
  label(panel, 'Crystal rock, homing mine (idle / armed), mine halo, crystal shards (game scale, then 4×)', 12, py);
  const crystalRR = R * .04, mineRR = R * .035;
  const items = [
    ['crystal', crystalRR, (c, rr) => drawCrystalRock(c, rr, 77)],
    ['mine', mineRR, (c, rr) => drawMine(c, rr, false)],
    ['mine', mineRR, (c, rr) => drawMine(c, rr, true)],
  ];
  items.forEach(([kind, rr, draw], i) => {
    const size = Math.ceil(rr * 2.6 + 6), x = 40 + i * 55;
    litMesh(panel, bakeLitTexture(size, RATIO, rr, c => draw(c, rr), { relief: 1 }), materialFor(kind), rig, x, py + 50, .4, hole);
    const rr4 = rr * 4, size4 = Math.ceil(rr4 * 2.6 + 6), x4 = 420 + i * 175;
    litMesh(panel, bakeLitTexture(size4, RATIO, rr4, c => draw(c, rr4), { relief: 1 }), materialFor(kind), rig, x4, py + 90, .4, hole);
  });
  const halo = new Sprite(centredTexture(R * .1, c => drawMineHalo(c, R * .1))); halo.anchor.set(.5); halo.blendMode = 'add'; halo.position.set(205, py + 50); panel.addChild(halo);
  for (let i = 0; i < 4; i++) { const s = new Sprite(centredTexture(16, c => drawCrystalFragment(c, 16, i))); s.anchor.set(.5); s.position.set(260 + i * 20, py + 50); panel.addChild(s); }
  for (let i = 0; i < 4; i++) { const s = new Sprite(centredTexture(64, c => drawCrystalFragment(c, 64, i))); s.anchor.set(.5); s.position.set(990 + (i % 2) * 70, py + 55 + Math.floor(i / 2) * 70); panel.addChild(s); }
  py += 200;
  label(panel, 'Gravity well and portal pair (animated shaders), comet head: game scale then 4×', 12, py);
  const wellA = createGravityWellMesh(R * .06); wellA.mesh.position.set(50, py + 60); panel.addChild(wellA.mesh);
  const wellB = createGravityWellMesh(R * .24); wellB.mesh.position.set(380, py + 130); panel.addChild(wellB.mesh);
  const portals = [0, 1].map(p => { const m = createPortalMesh(p, R * .055); m.mesh.position.set(120 + p * 60, py + 60); panel.addChild(m.mesh); return m; });
  const portals4 = [0, 1].map(p => { const m = createPortalMesh(p, R * .22); m.mesh.position.set(620 + p * 210, py + 130); panel.addChild(m.mesh); return m; });
  const comet = new Sprite(centredTexture(R * .09, c => drawCometHead(c, R * .09))); comet.anchor.set(.5); comet.blendMode = 'add'; comet.position.set(250, py + 60); panel.addChild(comet);
  const comet4 = new Sprite(centredTexture(R * .36, c => drawCometHead(c, R * .36))); comet4.anchor.set(.5); comet4.blendMode = 'add'; comet4.position.set(1110, py + 130); panel.addChild(comet4);
  animated.push(t => { wellA.update(t); wellB.update(t); for (const p of [...portals, ...portals4]) p.update(t, 1); });
  y += 1270;
}

// ---- Section 3: field effects (hole-centred shaders) ----
label(stage, '3 · Field effects at game scale: comet hot lane, rotating flare cone (left telegraph, right firing), twin jets (telegraph, firing).', 12, y + 6, 13, 0xffffff);
y += 30;
{
  const panelH = 360, cam = { cx: 0, cy: 0, r: 150 };
  const panels = [
    ['Comet hot lane', (p, c) => { const m = createHotLaneMesh(c); p.addChild(m.mesh); const head = new Sprite(centredTexture(40, x => drawCometHead(x, 40))); head.anchor.set(.5); head.blendMode = 'add'; p.addChild(head);
      animated.push(t => { const end = .9 - (t * .4 % 1.8); m.update(t, .82, .05, end + 1.2, end, 1); head.position.set(c.cx + Math.sin(end) * .82 * c.r, c.cy - Math.cos(end) * .82 * c.r); head.rotation = Math.atan2(-Math.sin(end), -Math.cos(end)); }); }],
    ['Flare cone · telegraph', (p, c) => { const m = createFlareConeMesh(c); p.addChild(m.mesh); animated.push(t => m.update(t, .25 * Math.sin(t * .5), .2, .86, 1, 0)); }],
    ['Flare cone · firing', (p, c) => { const m = createFlareConeMesh(c); p.addChild(m.mesh); animated.push(t => m.update(t, .25 * Math.sin(t * .5), .2, .86, .4, 1)); }],
    ['Twin jets · telegraph / firing', (p, c) => { const a = createJetMesh(c); p.addChild(a.mesh); const b = createJetMesh(c); p.addChild(b.mesh);
      animated.push(t => { a.update(t, .15, .42, .7, .05, 1, 0); b.update(t, .15, .72, 1.02, .05, 0, 1); }); }],
  ];
  panels.forEach(([name, make], i) => {
    const p = new Container(); p.position.set(i * 320, y); stage.addChild(p);
    backdrop(p, 0, 0, 312, panelH, 'classic');
    const c = { cx: 156, cy: 250, r: cam.r };
    fakeHole(p, c.cx, c.cy, c.r * .42, seasonTheme('classic').disk);
    const lanes = new Graphics(); for (const r of [.57, .7, .83, 1.01]) lanes.circle(c.cx, c.cy, r * c.r).stroke({ color: 0x6a86a0, alpha: .22, width: 1 }); p.addChild(lanes);
    make(p, c);
    label(p, name, 8, 8);
  });
  y += panelH + 10;
}

// ---- Section 4: motion ----
label(stage, '4 · Motion: ribbon trail (cruise, boost + heat, Phase Shift), afterimages, speed streaks, foreground debris, long shadows.', 12, y + 6, 13, 0xffffff);
y += 30;
{
  const panel = new Container(); panel.position.set(0, y); stage.addChild(panel);
  backdrop(panel, 0, 0, W, 420, 'classic');
  const variants = [['cruise', 0, 0, 0], ['boost + heat', 1, 1, 0], ['phase shift', 1, .3, 1]];
  variants.forEach(([name, boost, heat, phase], i) => {
    const ribbon = createRibbon(96); ribbon.mesh.blendMode = 'add'; panel.addChild(ribbon.mesh);
    const head = hexToRgb(seasonTheme('classic').trail); ribbon.colors(head, [head[0] * .4 + .07, head[1] * .4 + .1, head[2] * .4 + .42]);
    const pts = Array.from({ length: 40 }, () => ({ x: 0, y: 0, w: 0, boost, phase }));
    const ox = 380, oy = 70 + i * 110;
    const ship = new Sprite(rocketTexture); ship.anchor.set(.5); ship.width = ship.height = 70; ship.rotation = Math.PI * .23; ship.position.set(ox + 20, oy); panel.addChild(ship);
    animated.push(t => {
      pts.forEach((p, k) => { const u = k / (pts.length - 1); p.x = ox - 10 - u * 330; p.y = oy + 14 + Math.sin(t * 2 + u * 4) * 10 * u; p.w = ribbonWidth(70, u, boost, heat); });
      ribbon.update(pts, pts.length, t, heat, 1);
    });
    label(panel, name, 12, oy - 8, 11);
  });
  // Afterimages: fading, swelling copies behind a phasing rocket.
  for (let k = 5; k >= 0; k--) {
    const s = new Sprite(rocketTexture); s.anchor.set(.5); s.width = s.height = 70 * (1 + k * .03); s.rotation = Math.PI * .23;
    s.position.set(560 - k * 24, 290); s.blendMode = 'add'; s.tint = k < 3 ? 0xd6c8ff : 0x7a6bff; s.alpha = k ? .55 * Math.pow(1 - k / 6, 1.6) : 1; if (!k) s.blendMode = 'normal'; panel.addChild(s);
  }
  label(panel, 'afterimages', 470, 330, 11);
  // Speed streaks on orbit arcs.
  const streakTex = canvasTexture(128, 8, c => drawStreak(c, 128, 8), 1);
  for (let i = 0; i < 26; i++) {
    const s = new Sprite(streakTex); s.anchor.set(1, .5); s.blendMode = 'add'; s.tint = seasonTheme('classic').trail; panel.addChild(s);
    const seed = (Math.sin(i * 91.7) * 43758.5453) % 1, lane = Math.abs(Math.sin(i * 12.9898)) % 1;
    animated.push(t => { const radius = 260 + lane * 120, angle = .55 - ((Math.abs(seed) * 1.1 + t * 1.2 * (.75 + (i % 5) * .1)) % 1.1);
      s.position.set(820 + Math.sin(angle) * radius, 460 - Math.cos(angle) * radius); s.rotation = Math.atan2(-Math.sin(angle), -Math.cos(angle)); s.width = 120; s.height = 1.8; s.alpha = .35; });
  }
  label(panel, 'speed streaks', 760, 340, 11);
  // Foreground debris sample, at the opacity used in flight, over a field of rocks.
  const fgX = 1040;
  for (let i = 0; i < 5; i++) gameObject(panel, { type: 'rock', size: .036, shape: 300 + i * 77, spin: i }, R * .036, 'classic', fgX + (i % 3) * 60, 120 + i * 55, [fgX + 60, 520, 400]);
  const debris = new Sprite(canvasTexture(256, 256, c => drawForegroundDebris(c, 256, 2), 1)); debris.anchor.set(.5); debris.position.set(fgX + 60, 210); debris.width = 380; debris.height = 250; debris.alpha = .32; panel.addChild(debris);
  label(panel, 'foreground debris over hazards', fgX - 30, 395, 11);
  y += 430;
}

app.renderer.resize(W, y + 10);
// autoDensity sets a fixed CSS size on resize; let the page scale the gallery to fit.
canvas.style.width = '100%'; canvas.style.height = 'auto';
document.getElementById('status').textContent = 'Ready.';
window.__artGalleryReady = true;
app.ticker.add(() => { const t = params.has('t') ? +params.get('t') : (performance.now() - T0) / 1000; for (const f of animated) f(t); });
