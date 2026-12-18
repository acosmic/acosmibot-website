// Depth cues: long soft shadows cast away from the hole, and big out-of-focus debris
// drifting across the foreground.
//
// Shadows: the accretion disk is the scene's light, so every solid object throws a faint
// tapered shadow radially outward, like a shaft of missing light through dust. One
// shared gradient texture, one pooled sprite per object.
//
// Foreground: a few huge, heavily blurred, near-black rock silhouettes pass slowly in
// front of the playfield, as if very close to the camera. They are kept faint and favour
// the screen's top and bottom bands so they never hide a hazard, and they fade out over
// the black hole: a dark slab or its disk-lit rim drawn over the shadow would lift the
// shadow's clean black to brown (this is what washed out the merged v13 picture).
import { CanvasSource, Container, Geometry, Mesh, Shader, Sprite, Texture } from 'pixi.js';
import { shadowShape } from './lit-art.mjs';
import { seeded } from './vfx-art.mjs';

const TAU = Math.PI * 2;

// Shadow wedge along +X from the object centre: darkest just behind the object, fading
// with distance while the penumbra widens. Drawn per pixel for a smooth falloff.
export function paintShadow(data, w, h) {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x / (w - 1), v = (y + .5) / h * 2 - 1;
    const spread = .34 + .42 * u, across = Math.exp(-(v * v) / (spread * spread) * 2.2);
    const along = Math.pow(1 - u, 1.5) * Math.min(1, u * 9 + .25);
    const a = across * along, i = (y * w + x) * 4;
    data[i] = 4; data[i + 1] = 5; data[i + 2] = 14; data[i + 3] = Math.round(a * 255);
  }
  return data;
}
function canvasTexture(w, h, paint, resolution = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * resolution); canvas.height = Math.ceil(h * resolution);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  paint(ctx, canvas.width, canvas.height);
  return new Texture({ source: new CanvasSource({ resource: canvas, resolution }) });
}
export function bakeShadowTexture() {
  return canvasTexture(128, 32, (ctx, w, h) => {
    const image = ctx.createImageData(w, h);
    paintShadow(image.data, w, h);
    ctx.putImageData(image, 0, 0);
  });
}

// A blurred dark silhouette. The shape is drawn far off-canvas and only its shadow lands
// on the bitmap, so the blur works everywhere (no ctx.filter dependency).
function debrisShape(size, seed) {
  const rand = seeded(seed * 97 + 11), points = [], n = 9 + Math.floor(rand() * 5);
  for (let i = 0; i < n; i++) {
    const a = i * TAU / n + (rand() - .5) * .3, r = size * (.26 + rand() * .14);
    points.push([Math.cos(a) * r * (1.2 + rand() * .2), Math.sin(a) * r * .8]);
  }
  const a = rand() * TAU;
  return { points, chunk: [Math.cos(a) * size * .36, Math.sin(a) * size * .25, size * .07] };
}
function blurredShape(ctx, size, shape, color, blur, dx = 0, dy = 0) {
  const off = size * 4;
  ctx.save();
  ctx.shadowColor = color; ctx.shadowBlur = blur; ctx.shadowOffsetX = off;
  ctx.translate(size / 2 - off + dx, size / 2 + dy);
  ctx.fillStyle = '#000';
  ctx.beginPath(); shape.points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.fill();
  const [cx, cy, cr] = shape.chunk;
  ctx.beginPath(); ctx.arc(cx, cy, cr, 0, TAU); ctx.fill();
  ctx.restore();
}
export function drawForegroundDebris(ctx, size, seed) {
  blurredShape(ctx, size, debrisShape(size, seed), 'rgba(6,7,14,1)', size * .07);
}
// The disk-lit edge of the same silhouette: a blurred crescent on local +Y. Rotate the
// sprite so +Y faces the hole and draw it additively over the dark body.
export function drawForegroundRim(ctx, size, seed) {
  const shape = debrisShape(size, seed);
  blurredShape(ctx, size, shape, 'rgba(255,170,110,1)', size * .05);
  ctx.globalCompositeOperation = 'destination-out';
  blurredShape(ctx, size, shape, 'rgba(0,0,0,1)', size * .06, 0, -size * .045);
  ctx.globalCompositeOperation = 'source-over';
}

// Debris quad: samples its silhouette and fades with screen distance from the hole.
const debrisVertex = `
precision highp float;
attribute vec2 aPosition;attribute vec2 aUV;
uniform mat3 uProjectionMatrix;uniform mat3 uWorldTransformMatrix;uniform mat3 uTransformMatrix;
varying vec2 vUV;varying vec2 vScreen;
void main(){
  vUV=aUV;
  vec3 s=uWorldTransformMatrix*uTransformMatrix*vec3(aPosition,1.);
  vScreen=s.xy;
  vec3 p=uProjectionMatrix*s;
  gl_Position=vec4(p.xy,0.,1.);
}`;
const debrisFragment = `
precision highp float;
varying vec2 vUV;varying vec2 vScreen;
uniform sampler2D uTexture;
uniform vec4 uColor;
uniform vec3 uHole;   // screen x, y and radius (CSS px)
void main(){
  float d=length(vScreen-uHole.xy)/uHole.z;
  gl_FragColor=texture2D(uTexture,vUV)*smoothstep(HOLE_CLEAR,HOLE_FADE,d)*uColor;
}`;
// Inside HOLE_CLEAR hole radii the debris is invisible (the shadow is .35, the disk
// fades out by .465); it reaches full strength at HOLE_FADE.
export const HOLE_CLEAR = .5, HOLE_FADE = .78;
function debrisMesh(geometry, texture) {
  const shader = Shader.from({ gl: { vertex: debrisVertex,
    fragment: debrisFragment.replace('HOLE_CLEAR', HOLE_CLEAR.toFixed(3)).replace('HOLE_FADE', HOLE_FADE.toFixed(3)) },
  resources: { uTexture: texture.source, uTextureSampler: texture.source.style,
    debris: { uHole: { value: new Float32Array([0, 0, 1]), type: 'vec3<f32>' } } } });
  const mesh = new Mesh({ geometry, shader });
  mesh.visible = false;
  return mesh;
}

export function createDepthFx({ shadowLayer, foregroundLayer, width, height }) {
  const shadowTexture = bakeShadowTexture();
  const debrisTextures = [0, 1, 2].map(i => canvasTexture(256, 256, ctx => drawForegroundDebris(ctx, 256, i + 1), 1));
  const rimTextures = [0, 1, 2].map(i => canvasTexture(256, 256, ctx => drawForegroundRim(ctx, 256, i + 1), 1));
  const shadows = [];
  const debris = [];
  const quad = new Geometry({ attributes: {
    aPosition: { buffer: new Float32Array([-.5, -.5, .5, -.5, .5, .5, -.5, .5]), format: 'float32x2' },
    aUV: { buffer: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), format: 'float32x2' },
  }, indexBuffer: new Uint16Array([0, 1, 2, 0, 2, 3]) });
  for (let i = 0; i < 5; i++) {
    const s = debrisMesh(quad, debrisTextures[i % 3]);
    const rim = debrisMesh(quad, rimTextures[i % 3]); rim.blendMode = 'add';
    foregroundLayer.addChild(s, rim);
    const rand = seeded(i * 31 + 5);
    // Alternate top and bottom bands; each pass crosses the screen in 50-90 seconds.
    debris.push({ s, rim, band: i % 2 ? .06 + rand() * .16 : .8 + rand() * .16, phase: rand(), speed: 1 / (50 + rand() * 40),
      scale: .55 + rand() * .5, spin: (rand() - .5) * .05, tilt: rand() * TAU });
  }
  let used = 0;
  return {
    begin() { used = 0; },
    // Shadow for an object at (x, y) with radius rr, given the hole centre and radius.
    shadow(x, y, rr, g, alpha) {
      let s = shadows[used];
      if (!s) { s = new Sprite(shadowTexture); s.anchor.set(0, .5); shadowLayer.addChild(s); shadows.push(s); }
      used++;
      const dx = x - g.cx, dy = y - g.cy, radius = Math.hypot(dx, dy) / g.r;
      const [length, breadth] = shadowShape(rr, radius);
      s.visible = true; s.position.set(x, y); s.rotation = Math.atan2(dy, dx);
      s.width = length; s.height = breadth; s.alpha = alpha;
    },
    end() { for (let i = used; i < shadows.length; i++) shadows[i].visible = false; },
    // hole = {cx, cy} in screen space, so each rim faces the disk.
    foreground(t, count, darkness = 1, hole = null) {
      const size = Math.min(width, height);
      for (let i = 0; i < debris.length; i++) {
        const d = debris[i], s = d.s;
        s.visible = d.rim.visible = i < count;
        if (!s.visible) continue;
        const span = width + size * 1.6, p = (d.phase + t * d.speed) % 1;
        const x = width + size * .8 - p * span, y = height * d.band + Math.sin(t * .05 + i) * size * .04;
        const w = size * 1.15 * d.scale * 1.5, h = size * 1.15 * d.scale;
        // Keep the rotation small so the stretched silhouette stays a wide slab.
        const toHole = hole ? Math.atan2(hole.cy - y, hole.cx - x) - Math.PI / 2 : 0;
        for (const mesh of [s, d.rim]) {
          mesh.position.set(x, y); mesh.scale.set(w, h); mesh.rotation = toHole;
          const u = mesh.shader.resources.debris.uniforms.uHole;
          if (hole) { u[0] = hole.cx; u[1] = hole.cy; u[2] = hole.r; } else u[2] = 1e-3;
        }
        s.alpha = .5 * darkness;
        d.rim.alpha = .22 * darkness;
      }
    },
    hideForeground() { for (const d of debris) d.s.visible = d.rim.visible = false; },
    destroy() {
      for (const d of debris) for (const mesh of [d.s, d.rim]) { mesh.shader.destroy(); mesh.destroy(); }
      quad.destroy(true);
      shadowTexture.destroy(true);
      for (const t of [...debrisTextures, ...rimTextures]) t.destroy(true);
    },
  };
}
