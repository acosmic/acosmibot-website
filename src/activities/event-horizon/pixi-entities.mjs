// Animated GPU art for the v13 phase entities (wired up by a later step).
//
// Each factory returns { mesh, update(...), destroy() } like createDiskMesh. Meshes are
// unit quads scaled by their extent; add them to the world container. Field effects
// (hot lanes, flare cone, jets) are centred on the hole: position the mesh at
// (camera.cx, camera.cy). Angles use the game's convention: angle 0 points straight up
// from the hole and x = sin(angle) * radius, y = -cos(angle) * radius; radii are in
// orbit units (1 = camera.r).
//
// Colour language: hazards warm (wells, comets, flares, jets), portals cyan/green.
import { Geometry, Mesh, Shader } from 'pixi.js';
import { PORTAL_COLORS } from './entity-art.mjs';

const noise = `
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
float fbm(vec2 p){return vnoise(p)*.55+vnoise(p*2.1+3.7)*.3+vnoise(p*4.3+9.1)*.15;}
`;
// vLocal runs -1..1 across the quad; the mesh is scaled to the entity's extent.
const vertex = `
precision highp float;
attribute vec2 aPosition;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform float uExtent;
varying vec2 vLocal;
void main(){
  vLocal = aPosition;
  vec3 q = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition * uExtent, 1.);
  gl_Position = vec4(q.xy, 0., 1.);
}`;
function quad() {
  return new Geometry({ attributes: {
    aPosition: { buffer: new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), format: 'float32x2' },
  }, indexBuffer: new Uint16Array([0, 1, 2, 0, 2, 3]) });
}
function build(fragment, uniforms, extent, blend) {
  const geometry = quad();
  const shader = Shader.from({ gl: { vertex, fragment }, resources: { fx: {
    uExtent: { value: extent, type: 'f32' }, ...uniforms,
  } } });
  const mesh = new Mesh({ geometry, shader });
  mesh.blendMode = blend;
  return { mesh, u: shader.resources.fx.uniforms, destroy() { mesh.destroy(); geometry.destroy(true); shader.destroy(); } };
}
const f32 = value => ({ value, type: 'f32' });
const vec3 = v => ({ value: new Float32Array(v), type: 'vec3<f32>' });

// ---- Mini gravity well ----
// A tiny black hole riding a lane: a dark core, a thin photon ring, and a warm accretion
// swirl that winds inward. Normal blend, so the core really darkens what is behind it.
const wellFragment = `
precision highp float;
varying vec2 vLocal;
uniform float uTime;
uniform float uIntensity;
${noise}
void main(){
  float r = length(vLocal), a = atan(vLocal.y, vLocal.x);
  if (r > 1.) discard;
  float swirl = a + 2.2 * log(max(r, .05)) * -1. + uTime * 1.6;
  float arms = fbm(vec2(swirl * 1.6, r * 6. - uTime * .8));
  float disk = smoothstep(.24, .34, r) * (1. - smoothstep(.45, .95, r));
  vec3 hot = mix(vec3(1., .9, .7), vec3(1., .45, .2), smoothstep(.3, .6, r));
  hot = mix(hot, vec3(.7, .2, .55), smoothstep(.55, .9, r));
  float glow = disk * (.35 + .9 * arms) * uIntensity;
  float ring = exp(-pow((r - .255) / .018, 2.)) * 1.4 * uIntensity;
  float core = 1. - smoothstep(.2, .25, r);
  vec3 color = hot * glow + vec3(1., .92, .8) * ring;
  float alpha = clamp(glow * .9 + ring + core, 0., 1.);
  color *= 1. - core;
  gl_FragColor = vec4(color, alpha);
}`;
export function createGravityWellMesh(radius = 40) {
  const fx = build(wellFragment, { uTime: f32(0), uIntensity: f32(1) }, radius, 'normal');
  return { mesh: fx.mesh, update(time, intensity = 1, r = radius) { fx.u.uTime = time; fx.u.uIntensity = intensity; fx.u.uExtent = r; }, destroy: fx.destroy };
}

// ---- Portals ----
// A bright rim and a spiralling tunnel with a faint star field beyond. `open` (0..1)
// grows the portal in and out. Pair 0 cyan, pair 1 green.
const portalFragment = `
precision highp float;
varying vec2 vLocal;
uniform float uTime;
uniform float uOpen;
uniform vec3 uTint;
${noise}
void main(){
  float r = length(vLocal) / max(uOpen, .001), a = atan(vLocal.y, vLocal.x);
  if (r > 1.) discard;
  float spiral = fbm(vec2(a * 2. + r * 7. - uTime * 2.4, r * 3. - uTime * .6));
  float tunnel = smoothstep(.15, .8, r) * (.3 + .7 * spiral);
  float rim = exp(-pow((r - .8) / .07, 2.));
  float edge = 1. - smoothstep(.86, 1., r);
  float stars = step(.985, hash(floor(vLocal * 40. + vec2(uTime * .3, 0.)))) * (1. - smoothstep(.2, .7, r));
  vec3 color = uTint * tunnel * .8 + mix(uTint, vec3(1.), .55) * rim * 1.6 + vec3(.9, .95, 1.) * stars;
  float alpha = clamp((.82 + tunnel * .2) * edge + rim, 0., 1.);
  gl_FragColor = vec4(color * edge, alpha);
}`;
export function createPortalMesh(pair = 0, radius = 40) {
  const fx = build(portalFragment, { uTime: f32(0), uOpen: f32(1), uTint: vec3(PORTAL_COLORS[pair % 2]) }, radius, 'normal');
  return { mesh: fx.mesh, update(time, open = 1, r = radius) { fx.u.uTime = time; fx.u.uOpen = open; fx.u.uExtent = r; },
    // Pooled meshes switch role (entry/exit colour) without a rebuild.
    setPair(next) { const c = PORTAL_COLORS[next % 2]; fx.u.uTint[0] = c[0]; fx.u.uTint[1] = c[1]; fx.u.uTint[2] = c[2]; },
    destroy: fx.destroy };
}

// Shared polar helpers for the hole-centred field effects. vLocal * uExtent is in
// pixels from the hole; divide by uR for orbit units.
const polar = `
uniform float uR;
float gameAngle(vec2 p){ return atan(p.x, -p.y); }
float angleDiff(float a, float b){ float d = mod(a - b + 3.14159265, 6.28318531) - 3.14159265; return d; }
`;

// ---- Comet hot lane ----
// After a comet runs a lane the lane stays hot for a few seconds: a shimmering warm band
// along the orbit, fading from the comet's position backwards. uArc = (start, end)
// angles (end = comet head), uLane/uWidth in orbit units, uHeat 0..1 fades it out.
const laneFragment = `
precision highp float;
varying vec2 vLocal;
uniform float uExtent;
uniform float uTime;
uniform float uLane;
uniform float uWidth;
uniform vec2 uArc;
uniform float uHeat;
${noise}
${polar}
void main(){
  vec2 p = vLocal * uExtent / uR;
  float r = length(p), a = gameAngle(p);
  float d = (r - uLane) / uWidth;
  float band = exp(-d * d * 2.5);
  if (band < .01) discard;
  float span = angleDiff(uArc.y, uArc.x);
  float s = angleDiff(a, uArc.x) / (abs(span) > .001 ? span : .001);
  float inside = smoothstep(-.02, .06, s) * (1. - smoothstep(.98, 1.02, s));
  float fresh = mix(.35, 1., clamp(s, 0., 1.));
  float shimmer = fbm(vec2(a * 30. - uTime * 3., d * 2. + uTime * 1.3));
  float heat = band * inside * fresh * (.45 + .75 * shimmer) * uHeat;
  vec3 color = mix(vec3(1., .3, .1), vec3(1., .85, .55), band * shimmer);
  gl_FragColor = vec4(color * heat, 0.);
}`;
export function createHotLaneMesh(camera) {
  const extent = camera.r * 1.25;
  const fx = build(laneFragment, { uTime: f32(0), uR: f32(camera.r), uLane: f32(.8), uWidth: f32(.04),
    uArc: { value: new Float32Array([-1, 0]), type: 'vec2<f32>' }, uHeat: f32(1) }, extent, 'add');
  fx.mesh.position.set(camera.cx, camera.cy);
  return { mesh: fx.mesh, update(time, lane, width, startAngle, endAngle, heat) {
    const u = fx.u; u.uTime = time; u.uLane = lane; u.uWidth = width; u.uArc[0] = startAngle; u.uArc[1] = endAngle; u.uHeat = heat;
    fx.mesh.visible = heat > .005;
  }, destroy: fx.destroy };
}

// ---- Rotating flare cone ----
// A lighthouse beam from the hole. While telegraphing (uWarn) only its edges and the
// reach arc glow; when it fires (uFire) the wedge fills with streaming plasma. The
// wedge covers radii uFrom..uReach (orbit units): uFrom is the hole side on a normal
// course; on a white-hole course the engine's band sits at the outer edge instead, so
// both ends are uniforms and both get a reach arc when they lie in the playfield.
const flareFragment = `
precision highp float;
varying vec2 vLocal;
uniform float uExtent;
uniform float uTime;
uniform float uAngle;
uniform float uHalf;
uniform float uFrom;
uniform float uReach;
uniform float uWarn;
uniform float uFire;
${noise}
${polar}
void main(){
  vec2 p = vLocal * uExtent / uR;
  float r = length(p), a = angleDiff(gameAngle(p), uAngle);
  float edgeDist = abs(abs(a) - uHalf) * r;
  float inside = 1. - smoothstep(uHalf - .006, uHalf + .006, abs(a));
  float start = max(uFrom, .33);
  float radial = smoothstep(start - .01, start + .01, r) * (1. - smoothstep(uReach - .006, uReach + .006, r));
  float edges = exp(-pow(edgeDist / .006, 2.)) * smoothstep(start - .01, start + .03, r) * (1. - smoothstep(uReach, uReach + .01, r));
  float dash = .6 + .4 * step(.5, fract(a * 40. - uTime * 2.));
  float arc = (exp(-pow((r - uReach) / .006, 2.)) + step(.4, uFrom) * exp(-pow((r - uFrom) / .006, 2.))) * inside * dash;
  float rays = fbm(vec2(a * 22., r * 5. - uTime * 6.));
  float fill = inside * radial * (.35 + .9 * rays) * (1. - smoothstep(.3, 1., abs(a) / max(uHalf, .01)) * .5);
  vec3 warm = vec3(1., .62, .3), white = vec3(1., .93, .8);
  vec3 color = warm * (edges + arc) * uWarn * 1.2 + mix(warm, white, rays * .6) * fill * uFire * 1.3;
  color += warm * inside * radial * uWarn * .06;
  if (dot(color, color) < 1e-5) discard;
  gl_FragColor = vec4(color, 0.);
}`;
export function createFlareConeMesh(camera) {
  const extent = camera.r * 1.3;
  const fx = build(flareFragment, { uTime: f32(0), uR: f32(camera.r), uAngle: f32(0), uHalf: f32(.16),
    uFrom: f32(.36), uReach: f32(.8), uWarn: f32(0), uFire: f32(0) }, extent, 'add');
  fx.mesh.position.set(camera.cx, camera.cy);
  return { mesh: fx.mesh, update(time, angle, halfWidth, reach, warn, fire, from = .36) {
    const u = fx.u; u.uTime = time; u.uAngle = angle; u.uHalf = halfWidth; u.uReach = reach; u.uWarn = warn; u.uFire = fire; u.uFrom = from;
    fx.mesh.visible = warn > .005 || fire > .005;
  }, destroy: fx.destroy };
}

// ---- Twin jets ----
// Two opposite beams along `axis` (a game angle) covering radii uInner..uOuter, with a
// half-width in orbit units. Telegraph shows dashed outlines; firing fills with a
// white-hot core and warm sheath.
const jetFragment = `
precision highp float;
varying vec2 vLocal;
uniform float uExtent;
uniform float uTime;
uniform float uAxis;
uniform float uInner;
uniform float uOuter;
uniform float uWidth;
uniform float uWarn;
uniform float uFire;
${noise}
${polar}
void main(){
  vec2 p = vLocal * uExtent / uR;
  vec2 dir = vec2(sin(uAxis), -cos(uAxis));
  float along = dot(p, dir), across = dot(p, vec2(-dir.y, dir.x));
  // One beam, on the pilot's side of the hole: the far side never fires.
  float dist = along;
  float span = smoothstep(uInner - .01, uInner + .01, dist) * (1. - smoothstep(uOuter - .01, uOuter + .01, dist));
  float x = across / uWidth;
  float body = exp(-x * x * 1.6) * span;
  float flow = fbm(vec2(dist * 14. - uTime * 9., x * 1.5));
  float core = exp(-x * x * 9.) * span;
  float outline = exp(-pow((abs(x) - 1.) / .08, 2.)) * span * step(.45, fract(dist * 18. - uTime * 1.5));
  vec3 warm = vec3(1., .55, .25);
  vec3 color = warm * outline * uWarn + (warm * body * (.5 + .7 * flow) + vec3(1., .95, .88) * core) * uFire * 1.2;
  if (dot(color, color) < 1e-5) discard;
  gl_FragColor = vec4(color, 0.);
}`;
export function createJetMesh(camera) {
  const extent = camera.r * 1.3;
  const fx = build(jetFragment, { uTime: f32(0), uR: f32(camera.r), uAxis: f32(0), uInner: f32(.5), uOuter: f32(.8),
    uWidth: f32(.05), uWarn: f32(0), uFire: f32(0) }, extent, 'add');
  fx.mesh.position.set(camera.cx, camera.cy);
  return { mesh: fx.mesh, update(time, axis, inner, outer, width, warn, fire) {
    const u = fx.u; u.uTime = time; u.uAxis = axis; u.uInner = inner; u.uOuter = outer; u.uWidth = width; u.uWarn = warn; u.uFire = fire;
    fx.mesh.visible = warn > .005 || fire > .005;
  }, destroy: fx.destroy };
}
