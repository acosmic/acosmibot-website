// Canvas artwork for the v13 entity kinds (wired into the renderer by a later step).
//
// Visual language, shared by every kind:
//   boons    cyan / green     (gates that help)
//   curses   magenta / red    (gates that pay points for a handicap)
//   hazards  warm             (mines, comets, flares, jets, gravity wells)
//   pickups  bright white-gold (timed power-ups)
// Everything draws centred on the origin. Hazard silhouettes stay inside `rr` (their
// collision radius), like the existing rocks. Functions marked "lit" are meant to be
// baked with bakeLitTexture (pixi-lighting.mjs) and drawn with the lit material named
// in ENTITY_ART; the rest are self-luminous and work as plain additive sprites.
import { seeded } from './vfx-art.mjs';
import { drawRockAlbedo } from './object-art.mjs';

const TAU = Math.PI * 2;
export const TONES = Object.freeze({
  boon: { core: '#effffb', main: '#4ff7e0', deep: '#0a7f8c', glow: '#5fffd0', hex: 0x4ff7e0 },
  curse: { core: '#ffe9f5', main: '#ff4fae', deep: '#7d0f4a', glow: '#ff3d7a', hex: 0xff4fae },
  hazard: { core: '#fff3dc', main: '#ff9a4a', deep: '#7a2610', glow: '#ff7a3a', hex: 0xff9a4a },
  pickup: { core: '#ffffff', main: '#ffe7a3', deep: '#a8741c', glow: '#fff0b8', hex: 0xffe7a3 },
});
export const GATE_EFFECTS = Object.freeze({
  boon: ['magnet', 'shield', 'overcharge', 'coolant', 'longchain', 'lens'],
  curse: ['glass', 'overdrive', 'blinddive', 'ballast'],
});
export const POWER_UPS = Object.freeze(['magnet', 'shield', 'slow', 'double']);
export const gateTone = effect => GATE_EFFECTS.curse.includes(effect) ? 'curse' : 'boon';

const disc = (ctx, x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); };
const poly = (ctx, points) => { ctx.beginPath(); points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); };
function line(ctx, ...points) { ctx.beginPath(); points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke(); }

// ---- Icons ----
// Effect icons in a unit box (about -1..1), filled/stroked in `color`. Bold and simple
// so they read at 20-30 px on a phone.
const ICONS = {
  magnet(ctx, color) {
    ctx.lineWidth = .36; ctx.strokeStyle = color; ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.moveTo(-.55, -.7); ctx.lineTo(-.55, .05); ctx.arc(0, .05, .55, Math.PI, 0, true); ctx.lineTo(.55, -.7); ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.fillRect(-.73, -.86, .36, .3); ctx.fillRect(.37, -.86, .36, .3);
  },
  shield(ctx, color) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(0, -.86); ctx.lineTo(.72, -.58); ctx.quadraticCurveTo(.72, .45, 0, .9); ctx.quadraticCurveTo(-.72, .45, -.72, -.58); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffffff88'; ctx.beginPath(); ctx.moveTo(0, -.62); ctx.lineTo(0, .64); ctx.quadraticCurveTo(-.5, .3, -.5, -.42); ctx.closePath(); ctx.fill();
  },
  overcharge(ctx, color) {
    ctx.fillStyle = color; poly(ctx, [[.18, -.95], [-.5, .12], [-.05, .12], [-.2, .95], [.52, -.18], [.06, -.18], [.3, -.95]]); ctx.fill();
  },
  coolant(ctx, color) {
    ctx.strokeStyle = color; ctx.lineWidth = .16; ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI / 3, x = Math.cos(a) * .85, y = Math.sin(a) * .85;
      line(ctx, [-x, -y], [x, y]);
      for (const s of [-1, 1]) for (const turn of [-.55, .55]) {
        const bx = x * .55 * s, by = y * .55 * s;
        line(ctx, [bx, by], [bx + Math.cos(a + turn) * .28 * s, by + Math.sin(a + turn) * .28 * s]);
      }
    }
  },
  longchain(ctx, color) {
    ctx.strokeStyle = color; ctx.lineWidth = .2;
    const link = (x, y, rot) => { ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-.48, -.24, .96, .48, .24) : ctx.rect(-.48, -.24, .96, .48); ctx.stroke(); ctx.restore(); };
    link(-.32, .32, -Math.PI / 4); link(.32, -.32, -Math.PI / 4);
  },
  lens(ctx, color) {
    ctx.strokeStyle = color; ctx.lineWidth = .16;
    ctx.beginPath(); ctx.ellipse(0, 0, .86, .5, 0, 0, TAU); ctx.stroke();
    ctx.fillStyle = color; disc(ctx, 0, 0, .3); ctx.fill();
    ctx.fillStyle = '#ffffff'; disc(ctx, -.1, -.1, .1); ctx.fill();
  },
  glass(ctx, color) {
    ctx.strokeStyle = color; ctx.lineWidth = .14; ctx.lineJoin = 'round';
    poly(ctx, [[0, -.9], [.7, 0], [0, .9], [-.7, 0]]); ctx.stroke();
    ctx.lineWidth = .08; line(ctx, [-.1, -.5], [.08, -.1], [-.18, .2], [.05, .62]); line(ctx, [.08, -.1], [.42, .02]);
  },
  overdrive(ctx, color) {
    ctx.fillStyle = color;
    for (const x of [-.5, .1]) poly(ctx, [[x - .1, -.72], [x + .42, 0], [x - .1, .72], [x + .1, 0]]), ctx.fill();
  },
  blinddive(ctx, color) {
    ctx.strokeStyle = color; ctx.lineWidth = .15;
    ctx.beginPath(); ctx.moveTo(-.85, 0); ctx.quadraticCurveTo(0, -.75, .85, 0); ctx.quadraticCurveTo(0, .75, -.85, 0); ctx.stroke();
    ctx.fillStyle = color; disc(ctx, 0, 0, .22); ctx.fill();
    ctx.lineWidth = .17; ctx.lineCap = 'round'; line(ctx, [-.7, .7], [.7, -.7]);
  },
  ballast(ctx, color) {
    ctx.fillStyle = color;
    poly(ctx, [[-.42, -.3], [.42, -.3], [.74, .82], [-.74, .82]]); ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = .17; ctx.beginPath(); ctx.arc(0, -.48, .3, Math.PI * .85, Math.PI * .15, false); ctx.stroke();
  },
  slow(ctx, color) {
    ctx.fillStyle = color; ctx.strokeStyle = color; ctx.lineWidth = .12;
    ctx.fillRect(-.6, -.92, 1.2, .16); ctx.fillRect(-.6, .76, 1.2, .16);
    ctx.beginPath(); ctx.moveTo(-.48, -.76); ctx.lineTo(.48, -.76); ctx.lineTo(.08, 0); ctx.lineTo(.48, .76); ctx.lineTo(-.48, .76); ctx.lineTo(-.08, 0); ctx.closePath(); ctx.stroke();
    poly(ctx, [[-.3, .7], [.3, .7], [0, .3]]); ctx.fill();
  },
  double(ctx, color) {
    ctx.strokeStyle = color; ctx.lineWidth = .2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    line(ctx, [-.82, -.36], [-.22, .36]); line(ctx, [-.22, -.36], [-.82, .36]);
    // The "2": an arc and a base stroke.
    ctx.beginPath(); ctx.arc(.38, -.24, .3, Math.PI * 1.05, Math.PI * .3, false); ctx.lineTo(.08, .5); ctx.lineTo(.72, .5); ctx.stroke();
  },
};
export const iconNames = Object.freeze(Object.keys(ICONS));
export function drawIcon(ctx, name, radius, color) {
  const icon = ICONS[name];
  if (!icon) return false;
  ctx.save(); ctx.scale(radius, radius); icon(ctx, color); ctx.restore();
  return true;
}

// ---- Ring gates ----
// A glowing torus with running lights and a dark glass medallion carrying the effect
// icon. Boons are cyan/green, curses magenta/red. Self-luminous: draw additively over a
// normal-blend copy, or as one normal sprite (the glow is baked in).
export function drawGate(ctx, size, effect) {
  const tone = TONES[gateTone(effect)], R = size * .39, tube = size * .05;
  ctx.save();
  // Outer haze.
  const haze = ctx.createRadialGradient(0, 0, R - tube * 3, 0, 0, R + tube * 2.2);
  haze.addColorStop(0, tone.glow + '00'); haze.addColorStop(.5, tone.glow + '55'); haze.addColorStop(1, tone.glow + '00');
  ctx.fillStyle = haze; disc(ctx, 0, 0, R + tube * 2.2); ctx.fill();
  // The tube: dark edges, bright crest, so it reads as a lit torus.
  const ring = ctx.createRadialGradient(0, 0, R - tube, 0, 0, R + tube);
  ring.addColorStop(0, tone.deep); ring.addColorStop(.38, tone.main); ring.addColorStop(.55, tone.core);
  ring.addColorStop(.75, tone.main); ring.addColorStop(1, tone.deep + '00');
  ctx.strokeStyle = ring; ctx.lineWidth = tube * 2; disc(ctx, 0, 0, R); ctx.stroke();
  // Running lights.
  for (let i = 0; i < 12; i++) {
    const a = i * TAU / 12, x = Math.cos(a) * R, y = Math.sin(a) * R;
    const g = ctx.createRadialGradient(x, y, 0, x, y, tube * 1.6);
    g.addColorStop(0, '#ffffff'); g.addColorStop(.4, tone.core + 'aa'); g.addColorStop(1, tone.main + '00');
    ctx.fillStyle = g; disc(ctx, x, y, tube * 1.6); ctx.fill();
  }
  // Curses also differ in shape, not only colour: six outward teeth on the ring, so a
  // colour-blind pilot (or a tiny phone gate) still tells a handicap from a boon.
  if (gateTone(effect) === 'curse') {
    ctx.fillStyle = tone.main;
    for (let i = 0; i < 6; i++) {
      ctx.save(); ctx.rotate(i * TAU / 6 + TAU / 12);
      poly(ctx, [[R + tube * .6, -tube * 1.1], [R + tube * 2, 0], [R + tube * .6, tube * 1.1]]); ctx.fill();
      ctx.restore();
    }
  }
  // Medallion: large enough that the effect icon reads at phone size (about 14 px).
  const m = size * .25;
  const glass = ctx.createRadialGradient(-m * .3, -m * .35, 0, 0, 0, m);
  glass.addColorStop(0, '#2a3348'); glass.addColorStop(1, '#070a14');
  ctx.fillStyle = glass; disc(ctx, 0, 0, m); ctx.fill();
  ctx.strokeStyle = tone.main; ctx.lineWidth = size * .012; disc(ctx, 0, 0, m); ctx.stroke();
  ctx.shadowColor = tone.glow; ctx.shadowBlur = size * .03;
  drawIcon(ctx, effect, m * .68, tone.core);
  ctx.restore();
}

// ---- Power-ups ----
// A precious white-gold gem orb: faceted rim, bright core, dark-gold icon on top. Lit
// with the "pickup" material for a glint sweep; also fine as a plain sprite.
export function drawPowerUp(ctx, size, kind) {
  const R = size * .38, tone = TONES.pickup;
  ctx.save();
  const halo = ctx.createRadialGradient(0, 0, R * .6, 0, 0, R * 1.3);
  halo.addColorStop(0, tone.glow + 'aa'); halo.addColorStop(1, tone.glow + '00');
  ctx.fillStyle = halo; disc(ctx, 0, 0, R * 1.3); ctx.fill();
  // Twelve-sided gem with alternating facet brightness.
  const n = 12;
  for (let i = 0; i < n; i++) {
    const a0 = i * TAU / n - Math.PI / 2, a1 = (i + 1) * TAU / n - Math.PI / 2;
    const lightSide = Math.cos((a0 + a1) / 2 + 2.3) * .5 + .5;
    ctx.fillStyle = i % 2 ? mix(tone.deep, tone.main, .35 + lightSide * .6) : mix(tone.deep, tone.core, .25 + lightSide * .7);
    poly(ctx, [[0, 0], [Math.cos(a0) * R, Math.sin(a0) * R], [Math.cos(a1) * R, Math.sin(a1) * R]]); ctx.fill();
  }
  const core = ctx.createRadialGradient(-R * .2, -R * .25, 0, 0, 0, R * .72);
  core.addColorStop(0, '#ffffff'); core.addColorStop(.6, '#fff4d0'); core.addColorStop(1, '#f2c25a');
  ctx.fillStyle = core; disc(ctx, 0, 0, R * .7); ctx.fill();
  ctx.strokeStyle = '#fffbe8'; ctx.lineWidth = size * .02; poly(ctx, Array.from({ length: n }, (_, i) => [Math.cos(i * TAU / n - Math.PI / 2) * R, Math.sin(i * TAU / n - Math.PI / 2) * R])); ctx.stroke();
  drawIcon(ctx, kind, R * .56, '#7a4a08');
  ctx.restore();
}
function mix(a, b, t) {
  const p = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(',')})`;
}

// ---- Crystal rocks (lit, material "crystal") ----
// A rock body with violet-cyan crystal spires breaking out of it. The crystals are
// bright enough to self-illuminate (emissive threshold) so they read as "breakable".
export function drawCrystalRock(ctx, rr, shape = 0) {
  drawRockAlbedo(ctx, rr * .92, shape + 7);
  const rand = seeded(Math.floor(Math.abs(shape)) * 13 + 5), spires = 4 + Math.floor(rand() * 3);
  for (let i = 0; i < spires; i++) {
    const a = rand() * TAU, base = rr * (.05 + rand() * .3), len = rr * (.45 + rand() * .45), w = rr * (.12 + rand() * .1);
    // Keep the tip inside the collision radius.
    const reach = Math.min(base + len, rr * .97);
    ctx.save(); ctx.rotate(a);
    const pts = [[base, -w], [reach - w * 1.2, -w], [reach, 0], [reach - w * 1.2, w], [base, w]];
    const g = ctx.createLinearGradient(base, -w, base, w);
    g.addColorStop(0, '#f2e8ff'); g.addColorStop(.45, '#b58cff'); g.addColorStop(.55, '#7a5cff'); g.addColorStop(1, '#3a1e8a');
    ctx.fillStyle = g; poly(ctx, pts); ctx.fill();
    ctx.strokeStyle = '#e8fbff'; ctx.lineWidth = Math.max(.5, rr * .03); line(ctx, [base, 0], [reach, 0]);
    ctx.restore();
  }
  ctx.fillStyle = '#e6fbff'; for (let i = 0; i < 3; i++) { disc(ctx, (rand() - .5) * rr, (rand() - .5) * rr, rr * .04); ctx.fill(); }
}
// Shatter debris for crystal rocks: small prisms in four variants.
export function drawCrystalFragment(ctx, size, variant = 0) {
  const rand = seeded(variant * 17 + 3), r = size * .45;
  const n = 4 + variant % 3;
  const pts = Array.from({ length: n }, (_, i) => {
    const a = i * TAU / n + rand() * .5; return [Math.cos(a) * r * (.5 + rand() * .5), Math.sin(a) * r * (.5 + rand() * .5)];
  });
  const g = ctx.createLinearGradient(-r, -r, r, r);
  g.addColorStop(0, '#f6efff'); g.addColorStop(.5, '#9f7bff'); g.addColorStop(1, '#3a1e8a');
  ctx.fillStyle = g; poly(ctx, pts); ctx.fill();
  ctx.strokeStyle = '#e8fbff'; ctx.lineWidth = Math.max(.5, size * .04); poly(ctx, pts); ctx.stroke();
}

// ---- Homing mines (lit, material "mine") ----
// A dark armoured sphere with eight spikes and a ring of warm indicator lights. `armed`
// brightens the lights; the spikes stay inside `rr`.
export function drawMine(ctx, rr, armed = false) {
  const body = rr * .6;
  ctx.save();
  ctx.fillStyle = '#4a4650'; ctx.strokeStyle = '#6d6774'; ctx.lineWidth = Math.max(.6, rr * .03);
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8 + Math.PI / 8;
    ctx.save(); ctx.rotate(a);
    poly(ctx, [[body * .8, -rr * .1], [rr * .97, 0], [body * .8, rr * .1]]); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = '#3c3944'; disc(ctx, 0, 0, body); ctx.fill();
  ctx.strokeStyle = '#2a2730'; ctx.lineWidth = rr * .05; disc(ctx, 0, 0, body * .72); ctx.stroke();
  // Panel seams.
  ctx.strokeStyle = '#5c5866'; ctx.lineWidth = Math.max(.5, rr * .025);
  line(ctx, [-body, 0], [body, 0]); line(ctx, [0, -body], [0, body]);
  // Warm indicator lights (emissive in the lit material).
  const lights = armed ? '#ffd2a0' : '#ff8a4a';
  for (let i = 0; i < 6; i++) {
    const a = i * TAU / 6, x = Math.cos(a) * body * .72, y = Math.sin(a) * body * .72;
    ctx.fillStyle = lights; disc(ctx, x, y, rr * (armed ? .085 : .065)); ctx.fill();
  }
  const eye = ctx.createRadialGradient(0, 0, 0, 0, 0, body * .38);
  eye.addColorStop(0, armed ? '#ffffff' : '#ffe2c0'); eye.addColorStop(.5, armed ? '#ff9a4a' : '#ff6a2a'); eye.addColorStop(1, '#5a1608');
  ctx.fillStyle = eye; disc(ctx, 0, 0, body * .38); ctx.fill();
  ctx.restore();
}
// Telegraph ring around a mine: dashed warm circle, drawn in a `size` box.
export function drawMineHalo(ctx, size) {
  const r = size * .44;
  ctx.save(); ctx.strokeStyle = TONES.hazard.main; ctx.lineWidth = size * .025; ctx.setLineDash([size * .06, size * .045]);
  ctx.shadowColor = TONES.hazard.glow; ctx.shadowBlur = size * .05; disc(ctx, 0, 0, r); ctx.stroke(); ctx.restore();
}

// ---- Gravity wells (static fallback; the animated version is a shader) ----
export function drawGravityWell(ctx, size) {
  const R = size * .46;
  const g = ctx.createRadialGradient(0, 0, R * .18, 0, 0, R);
  g.addColorStop(0, '#000000'); g.addColorStop(.3, '#05030a'); g.addColorStop(.38, '#ffcf8a');
  g.addColorStop(.5, '#ff7a3acc'); g.addColorStop(.75, '#a02a7a55'); g.addColorStop(1, '#40104000');
  ctx.fillStyle = g; disc(ctx, 0, 0, R); ctx.fill();
  ctx.strokeStyle = '#ffe2b866'; ctx.lineWidth = size * .01;
  for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(0, 0, R * (.45 + i * .1), i, i + 2.2); ctx.stroke(); }
}

// ---- Portals (static fallback; the animated version is a shader) ----
// Pair 0 is cyan (entry), pair 1 green (exit): both boon-toned, distinct at a glance.
export const PORTAL_COLORS = Object.freeze([[.35, .95, 1], [.45, 1, .62]]);
export function drawPortal(ctx, size, pair = 0) {
  const [r, gg, b] = PORTAL_COLORS[pair % 2].map(v => Math.round(v * 255)), R = size * .44;
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
  g.addColorStop(0, '#02040a'); g.addColorStop(.55, '#050a14');
  g.addColorStop(.78, `rgba(${r},${gg},${b},.9)`); g.addColorStop(.88, '#ffffff'); g.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  ctx.fillStyle = g; disc(ctx, 0, 0, R); ctx.fill();
  ctx.strokeStyle = `rgba(${r},${gg},${b},.8)`; ctx.lineWidth = size * .015;
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(0, 0, R * (.3 + i * .1), i * 1.7, i * 1.7 + 2.4); ctx.stroke(); }
}

// ---- Comets ----
// The head: white-hot nucleus inside an orange coma, with a short bright tail along
// local -X (rotate the sprite to the direction of travel). Self-luminous.
export function drawCometHead(ctx, size) {
  const R = size * .5;
  const tail = ctx.createLinearGradient(-R, 0, R * .2, 0);
  tail.addColorStop(0, 'rgba(255,120,50,0)'); tail.addColorStop(.7, 'rgba(255,170,90,.55)'); tail.addColorStop(1, 'rgba(255,240,210,.9)');
  ctx.fillStyle = tail; ctx.beginPath(); ctx.moveTo(-R, 0); ctx.quadraticCurveTo(-R * .2, -R * .42, R * .2, -R * .26); ctx.lineTo(R * .2, R * .26); ctx.quadraticCurveTo(-R * .2, R * .42, -R, 0); ctx.fill();
  const coma = ctx.createRadialGradient(R * .2, 0, 0, R * .2, 0, R * .5);
  coma.addColorStop(0, '#ffffff'); coma.addColorStop(.25, '#fff2c8'); coma.addColorStop(.6, '#ff9a4acc'); coma.addColorStop(1, '#ff6a2a00');
  ctx.fillStyle = coma; disc(ctx, R * .2, 0, R * .5); ctx.fill();
}

// ---- Shared registry ----
// kind -> how to bake it. `lit` names the material for bakeLitTexture + createLitMesh;
// `radius` is the art radius as a fraction of the bake box for normal mapping.
export const ENTITY_ART = Object.freeze({
  gate: { draw: drawGate, variants: [...GATE_EFFECTS.boon, ...GATE_EFFECTS.curse], lit: null, blend: 'normal' },
  powerup: { draw: drawPowerUp, variants: POWER_UPS, lit: 'pickup', blend: 'normal' },
  crystal: { draw: (ctx, size, shape) => drawCrystalRock(ctx, size * .4, shape), lit: 'crystal', blend: 'normal' },
  crystalFragment: { draw: drawCrystalFragment, variants: [0, 1, 2, 3], lit: null, blend: 'normal' },
  mine: { draw: (ctx, size, armed) => drawMine(ctx, size * .4, armed), variants: [false, true], lit: 'mine', blend: 'normal' },
  mineHalo: { draw: drawMineHalo, lit: null, blend: 'add' },
  well: { draw: drawGravityWell, lit: null, blend: 'normal', shader: 'createGravityWellMesh' },
  portal: { draw: drawPortal, variants: [0, 1], lit: null, blend: 'normal', shader: 'createPortalMesh' },
  comet: { draw: drawCometHead, lit: null, blend: 'add', shader: 'createHotLaneMesh' },
  flare: { draw: null, lit: null, shader: 'createFlareConeMesh' },
  jets: { draw: null, lit: null, shader: 'createJetMesh' },
});
