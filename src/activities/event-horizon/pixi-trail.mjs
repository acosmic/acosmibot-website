// Motion effects around the rocket: the ribbon trail, dash afterimages, speed streaks,
// and the hull light (disk light on the ship's underside plus heat shimmer).
//
// The ribbon is one triangle-strip mesh. Each sample becomes two vertices offset across
// the path; the shader paints a soft Gaussian body with a white-hot core, fading and
// cooling toward the tail. Boost widens and brightens it, the heat multiplier warms its
// colour, and Phase Shift turns it violet.
import { Container, Geometry, Mesh, Shader, Sprite, Texture } from 'pixi.js';
import { ribbonWidth, streakStrength, hexToRgb, mixRgb } from './lit-art.mjs';

const TAU = Math.PI * 2;
// Innermost speed-streak radius in hole radii (the first scoring lane is .465).
const STREAK_MIN_RADIUS = .5;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const noise = `
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
`;

// ---- Ribbon ----
const ribbonVertex = `
precision highp float;
attribute vec2 aPosition;
attribute vec4 aInfo;       // along (0 head .. 1 tail), side (-1/1), boost, phase
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
varying vec4 vInfo;
void main(){
  vInfo = aInfo;
  vec3 q = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.);
  gl_Position = vec4(q.xy, 0., 1.);
}`;
const ribbonFragment = `
precision highp float;
varying vec4 vInfo;
uniform vec3 uHead;
uniform vec3 uTail;
uniform vec3 uHot;
uniform vec3 uPhase;
uniform float uHeat;
uniform float uTime;
uniform float uIntensity;
${noise}
void main(){
  float along = clamp(vInfo.x, 0., 1.), across = vInfo.y, boost = vInfo.z, phase = vInfo.w;
  float body = exp(-across * across * 2.6);
  float core = exp(-across * across * 14.);
  // Plasma shimmer travelling down the ribbon.
  float n = vnoise(vec2(along * 18. - uTime * 9., across * 2. + uTime * 1.7));
  float fade = pow(1. - along, 1.35);
  vec3 head = mix(uHead, uHot, uHeat * .7);
  vec3 color = mix(head, uTail, smoothstep(0., .85, along));
  color = mix(color, uPhase, phase);
  float glow = body * (.55 + .45 * n) * (.45 + .55 * boost);
  vec3 c = color * glow + vec3(1., .97, .92) * core * (.25 + .75 * boost) * pow(1. - along, 2.2);
  float a = (glow * .7 + core * .5) * fade * uIntensity;
  gl_FragColor = vec4(c * fade * uIntensity, a * .35);
}`;

export function createRibbon(capacity = 96) {
  const vertices = capacity * 2;
  const positions = new Float32Array(vertices * 2), info = new Float32Array(vertices * 4);
  const indices = new Uint16Array(vertices);
  for (let i = 0; i < vertices; i++) indices[i] = i;
  const geometry = new Geometry({ attributes: {
    aPosition: { buffer: positions, format: 'float32x2' },
    aInfo: { buffer: info, format: 'float32x4' },
  }, indexBuffer: indices, topology: 'triangle-strip' });
  const shader = Shader.from({ gl: { vertex: ribbonVertex, fragment: ribbonFragment }, resources: { ribbon: {
    uHead: { value: new Float32Array([.3, .9, 1]), type: 'vec3<f32>' },
    uTail: { value: new Float32Array([.15, .3, 1]), type: 'vec3<f32>' },
    uHot: { value: new Float32Array([1, .72, .4]), type: 'vec3<f32>' },
    uPhase: { value: new Float32Array([.66, .55, 1]), type: 'vec3<f32>' },
    uHeat: { value: 0, type: 'f32' }, uTime: { value: 0, type: 'f32' }, uIntensity: { value: 1, type: 'f32' },
  } } });
  const mesh = new Mesh({ geometry, shader });
  mesh.blendMode = 'add';
  const u = shader.resources.ribbon.uniforms;
  const posBuffer = geometry.getBuffer('aPosition'), infoBuffer = geometry.getBuffer('aInfo');
  return {
    mesh, capacity,
    colors(head, tail) { u.uHead.set(head); u.uTail.set(tail); },
    // points: newest first, each {x, y, w, boost, phase}; `along` is derived from order.
    update(points, count, time, heat, intensity = 1) {
      u.uTime = time; u.uHeat = heat; u.uIntensity = intensity;
      const n = Math.min(count, capacity);
      mesh.visible = n >= 2;
      if (!mesh.visible) return;
      for (let i = 0; i < capacity; i++) {
        const k = Math.min(i, n - 1), p = points[k];
        const prev = points[Math.max(0, k - 1)], next = points[Math.min(n - 1, k + 1)];
        let tx = next.x - prev.x, ty = next.y - prev.y;
        const len = Math.hypot(tx, ty) || 1; tx /= len; ty /= len;
        const w = i < n ? p.w : 0, nx = -ty * w, ny = tx * w, along = k / (n - 1);
        positions[i * 4] = p.x + nx; positions[i * 4 + 1] = p.y + ny;
        positions[i * 4 + 2] = p.x - nx; positions[i * 4 + 3] = p.y - ny;
        const j = i * 8;
        info[j] = along; info[j + 1] = -1; info[j + 2] = p.boost; info[j + 3] = p.phase;
        info[j + 4] = along; info[j + 5] = 1; info[j + 6] = p.boost; info[j + 7] = p.phase;
      }
      posBuffer.update(); infoBuffer.update();
    },
    destroy() { mesh.destroy(); geometry.destroy(true); shader.destroy(); },
  };
}

// ---- Hull light ----
// Samples the rider artwork's alpha. Edges that face the hole pick up warm disk light;
// with heat the whole hull glows and shimmers like metal near a furnace.
const hullVertex = `
precision highp float;
attribute vec2 aPosition;
attribute vec2 aUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform float uSize;
varying vec2 vUV;
void main(){
  vUV = aUV;
  vec3 q = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition * uSize, 1.);
  gl_Position = vec4(q.xy, 0., 1.);
}`;
const hullFragment = `
precision highp float;
varying vec2 vUV;
uniform sampler2D uTexture;
uniform vec2 uLightDir;     // toward the hole, in texture space
uniform vec3 uKeyColor;
uniform vec3 uHotColor;
uniform float uRim;
uniform float uHeat;
uniform float uTime;
${noise}
void main(){
  float a = texture2D(uTexture, vUV).a;
  if (a < .02) discard;
  float ahead = texture2D(uTexture, vUV + uLightDir * .03).a;
  float ahead2 = texture2D(uTexture, vUV + uLightDir * .06).a;
  float rim = a * (1. - ahead * .6 - ahead2 * .4);
  float n = vnoise(vUV * 16. + vec2(uTime * 2.3, -uTime * 4.1));
  float m = vnoise(vUV * 5. - vec2(uTime * 1.1, uTime * .7));
  float hot = a * uHeat * (.18 + .5 * n * m) * (.6 + .4 * dot(vUV - .5, uLightDir) * 2.);
  vec3 color = uKeyColor * rim * uRim + uHotColor * hot;
  gl_FragColor = vec4(color, 0.);
}`;
export function createHullLight(quad) {
  const shader = Shader.from({ gl: { vertex: hullVertex, fragment: hullFragment }, resources: {
    uTexture: Texture.EMPTY.source,
    hull: {
      uSize: { value: 1, type: 'f32' },
      uLightDir: { value: new Float32Array([0, 1]), type: 'vec2<f32>' },
      uKeyColor: { value: new Float32Array([1, .7, .4]), type: 'vec3<f32>' },
      uHotColor: { value: new Float32Array([1, .45, .18]), type: 'vec3<f32>' },
      uRim: { value: .6, type: 'f32' }, uHeat: { value: 0, type: 'f32' }, uTime: { value: 0, type: 'f32' },
    },
  } });
  const mesh = new Mesh({ geometry: quad, shader });
  mesh.blendMode = 'add';
  const u = shader.resources.hull.uniforms;
  let source = null;
  return {
    mesh,
    update(texture, size, localAngle, key, rim, heat, time) {
      if (!texture || texture === Texture.EMPTY) { mesh.visible = false; return; }
      if (texture.source !== source) { source = texture.source; shader.resources.uTexture = source; }
      u.uSize = size; u.uLightDir[0] = Math.cos(localAngle); u.uLightDir[1] = Math.sin(localAngle);
      u.uKeyColor.set(key); u.uRim = rim; u.uHeat = heat; u.uTime = time;
      mesh.visible = rim > .01 || heat > .01;
    },
    destroy() { mesh.destroy(); shader.destroy(); source = null; },
  };
}

// ---- Streak texture ----
// A thin line, transparent at the tail (left) and brightest at the head (right).
export function drawStreak(ctx, w, h) {
  const g = ctx.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.75, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,1)');
  ctx.fillStyle = g;
  const v = ctx.createLinearGradient(0, 0, 0, h);
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'destination-in';
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(.5, 'rgba(0,0,0,1)'); v.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';
}

// ---- The motion layer: ribbon + afterimages + streaks ----
// `layers` = {trail: container for the ribbon, ghosts: container for afterimages,
// streaks: container for speed streaks}. Owns its pools; the renderer only feeds it.
export function createMotionFx({ trailLayer, ghostLayer, streakLayer, streakTexture, settings }) {
  const ribbon = createRibbon(128);
  trailLayer.addChild(ribbon.mesh);
  const samples = [], points = [];
  for (let i = 0; i < ribbon.capacity; i++) points.push({ x: 0, y: 0, w: 0, boost: 0, phase: 0 });
  const ghosts = [];
  for (let i = 0; i < 12; i++) {
    const s = new Sprite(Texture.EMPTY); s.anchor.set(.5); s.blendMode = 'add'; s.visible = false;
    ghostLayer.addChild(s); ghosts.push(s);
  }
  let ghostData = [], lastGhost = -1, lastTime = 0, trailHex = null;
  const streaks = [];
  for (let i = 0; i < 36; i++) {
    const s = new Sprite(streakTexture); s.anchor.set(1, .5); s.blendMode = 'add'; s.visible = false;
    streakLayer.addChild(s);
    const r = Math.sin(i * 91.7 + 3.1) * 43758.5453;
    streaks.push({ s, seed: r - Math.floor(r), lane: Math.abs(Math.sin(i * 12.9898)) % 1, speed: .75 + (i * 7 % 11) / 22 });
  }
  return {
    ribbon,
    reset() { samples.length = 0; ghostData = []; lastGhost = -1; },
    // ship: {x, y, nx, ny, size, rotation, flying, boost (0..1), boosting, phase, heat (0..1),
    // multiplier, texture}; g = camera; palette for colours.
    update(ship, g, t, palette, cfg) {
      settings = cfg ?? settings;
      if (t < lastTime) this.reset();
      lastTime = t;
      const speed = g.r * .9, seconds = settings.trailSeconds;
      // Ribbon samples: stored as (time, y); x follows from age like the original trail,
      // since the world streams past the rocket at orbital speed.
      if (ship.flying && seconds > 0) samples.unshift({ t, y: ship.ny, boost: ship.boosting ? 1 : 0, phase: ship.phase ? 1 : 0 });
      while (samples.length && t - samples[samples.length - 1].t > seconds) samples.pop();
      if (!ship.flying || seconds <= 0) samples.length = 0;
      if (samples.length > ribbon.capacity) samples.length = ribbon.capacity;
      const n = samples.length;
      for (let i = 0; i < n; i++) {
        const sample = samples[i], p = points[i], u = n > 1 ? i / (n - 1) : 0;
        p.x = ship.nx - (t - sample.t) * speed; p.y = sample.y;
        p.boost = sample.boost * (1 - u * .4); p.phase = sample.phase;
        p.w = ribbonWidth(ship.size, u, Math.max(sample.boost, ship.boost * (1 - u)), ship.heat);
      }
      if (palette.trail !== trailHex) {
        trailHex = palette.trail;
        const head = hexToRgb(trailHex);
        ribbon.colors(head, mixRgb(head, [.12, .18, .7], .65));
      }
      ribbon.update(points, n, t, ship.heat, 1);

      // Afterimages during Phase Shift: a short chain of fading, slightly swelling copies.
      const count = settings.ghosts;
      if (ship.flying && count && ship.phase && ship.texture && t - lastGhost > .035) {
        lastGhost = t; ghostData.unshift({ x: ship.x, y: ship.y, rotation: ship.rotation, t0: t });
      }
      if (ghostData.length > count) ghostData.length = count;
      ghostData = ghostData.filter(gh => t - gh.t0 < .34);
      for (let i = 0; i < ghosts.length; i++) {
        const s = ghosts[i], gh = ghostData[i];
        s.visible = !!gh;
        if (!gh) continue;
        const age = (t - gh.t0) / .34, swell = 1 + age * .14;
        s.texture = ship.texture; s.width = s.height = ship.size * swell;
        s.position.set(gh.x - (t - gh.t0) * speed, gh.y);
        s.rotation = gh.rotation;
        s.tint = age < .5 ? 0xd6c8ff : 0x7a6bff;
        s.alpha = .55 * Math.pow(1 - age, 1.6);
      }

      // Speed streaks: thin lines on orbit arcs around the hole, streaming past the rocket
      // at depth (high multiplier) and under boost.
      const strength = settings.streaks ? streakStrength(ship.multiplier, ship.boost) : 0;
      const shown = Math.round(settings.streaks * clamp(strength * 1.6, 0, 1));
      const shipRadius = Math.hypot(ship.x - g.cx, ship.y - g.cy) / g.r;
      for (let i = 0; i < streaks.length; i++) {
        const k = streaks[i], s = k.s;
        s.visible = i < shown;
        if (!s.visible) continue;
        // Streak lanes never dip inside the first scoring lane: over the hole they
        // would draw lines across its shadow. A lane that would is reflected outward.
        let lane = shipRadius + (k.lane - .5) * .7;
        if (lane < STREAK_MIN_RADIUS) lane = STREAK_MIN_RADIUS + (STREAK_MIN_RADIUS - lane);
        const radius = lane * g.r;
        const omega = speed * (1.4 + strength * 1.6) * k.speed / Math.max(60, radius);
        const span = 2.6, angle = 1.3 - ((k.seed * span + t * omega) % span);
        const x = g.cx + Math.sin(angle) * radius, y = g.cy - Math.cos(angle) * radius;
        s.position.set(x, y);
        s.rotation = Math.atan2(-Math.sin(angle), -Math.cos(angle));
        s.width = 30 + strength * 150 * k.speed; s.height = 1.2 + strength * .8;
        s.tint = palette.trail;
        // Fade near the ends of the arc and keep the rocket's own lane quiet.
        const edge = Math.min(1, (1.3 - Math.abs(angle)) * 3);
        s.alpha = strength * .3 * edge;
      }
    },
    destroy() { ribbon.destroy(); },
  };
}
