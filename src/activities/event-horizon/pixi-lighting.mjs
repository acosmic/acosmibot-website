// Lit objects: canvas artwork plus a procedural normal map, shaded on the GPU.
//
// Each lit object is a small quad mesh whose texture is an atlas: the painted albedo on
// the left, and on the right a normal map derived from it at bake time (see
// buildNormalMap in lit-art.mjs). The shader lights it with:
//   - a warm key light from the direction of the hole (the accretion disk),
//   - a cool rim light that catches the far edge so silhouettes stay readable,
//   - up to two coloured point lights (the rocket's engine, a nearby plasma flare),
//   - a material term (gloss, emissive glow for lanterns and bulbs, a glint sweep).
// The object's own rotation rotates its normals, so shading moves as it tumbles.
import { CanvasSource, Geometry, Mesh, Shader, Texture } from 'pixi.js';
import { buildNormalMap } from './lit-art.mjs';

const vertex = `
precision highp float;
attribute vec2 aPosition;
attribute vec2 aUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform float uSize;
uniform vec2 uRot;
varying vec2 vUV;
varying vec2 vWorld;
void main(){
  vUV = aUV;
  vec2 p = aPosition * uSize;
  // Offset from the object centre in world axes (the mesh itself is rotated).
  vWorld = vec2(uRot.x * p.x - uRot.y * p.y, uRot.y * p.x + uRot.x * p.y);
  vec3 q = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(p, 1.);
  gl_Position = vec4(q.xy, 0., 1.);
}`;

const fragment = `
precision highp float;
varying vec2 vUV;
varying vec2 vWorld;
uniform sampler2D uTexture;
uniform vec4 uColor;        // Pixi tint * alpha, premultiplied
uniform vec4 uAtlas;        // albedo u scale, normal u offset, u clamp min, u clamp max
uniform vec2 uRot;          // cos/sin of the object rotation
uniform vec3 uKeyDir;       // unit vector toward the disk light (x right, y down, z viewer)
uniform vec3 uKeyColor;
uniform vec3 uRimColor;
uniform vec3 uAmbient;
uniform vec4 uPoint;        // engine light: xy offset from centre (px), z height, w radius
uniform vec3 uPointColor;
uniform vec4 uPoint2;       // flare light, same layout
uniform vec3 uPoint2Color;
uniform vec4 uMaterial;     // gloss, specular, emissive luminance threshold, emissive gain
uniform vec4 uGlint;        // sweep position (-1..2), width, strength, lighting mix
uniform float uTime;

vec3 pointLight(vec4 light, vec3 color, vec3 n){
  vec3 d = vec3(light.xy - vWorld, light.z);
  float d2 = dot(d, d);
  float lambert = max(dot(n, d * inversesqrt(d2)), 0.);
  return color * lambert / (1. + d2 / (light.w * light.w));
}

void main(){
  float u = clamp(vUV.x, uAtlas.z, uAtlas.w);
  vec4 albedo = texture2D(uTexture, vec2(u * uAtlas.x, vUV.y));
  if (albedo.a < .004) discard;
  vec3 base = albedo.rgb / albedo.a;
  vec4 nm = texture2D(uTexture, vec2(uAtlas.y + u * uAtlas.x, vUV.y));
  vec2 nxy = nm.xy * 2. - 1.;
  vec3 n = vec3(nxy, sqrt(max(0., 1. - dot(nxy, nxy))));
  n.xy = vec2(uRot.x * n.x - uRot.y * n.y, uRot.y * n.x + uRot.x * n.y);
  float cavity = nm.b;

  // Wrapped Lambert keeps the terminator soft, like light scattered by dusty regolith.
  float key = max((dot(n, uKeyDir) + .3) / 1.3, 0.);
  vec3 light = uAmbient * cavity + uKeyColor * key * key * mix(1., cavity, .6);
  // Cool rim on the side facing away from the disk, strongest at grazing angles.
  vec2 away = -normalize(uKeyDir.xy + vec2(1e-5));
  float rim = pow(1. - n.z, 1.2) * smoothstep(-.2, .7, dot(normalize(n.xy + vec2(1e-5)), away));
  light += uRimColor * rim * 1.9;
  light += pointLight(uPoint, uPointColor, n);
  light += pointLight(uPoint2, uPoint2Color, n);

  vec3 h = normalize(uKeyDir + vec3(0., 0., 1.));
  float spec = pow(max(dot(n, h), 0.), uMaterial.x) * uMaterial.y * cavity;
  vec3 color = base * light + uKeyColor * spec;

  // Self-luminous paint (lantern faces, bulbs, gem cores) ignores the light rig.
  float lum = dot(base, vec3(.299, .587, .114));
  float emit = smoothstep(uMaterial.z, uMaterial.z + .14, lum) * uMaterial.w;
  color = mix(color, base * 1.18, clamp(emit, 0., 1.));
  // Partly self-lit materials (pickups, plasma skins) blend toward the flat paint.
  color = mix(base, color, uGlint.w);

  // Glint sweep: a bright diagonal band that crosses gems now and then.
  if (uGlint.z > 0.) {
    float s = (vUV.x + vUV.y) * .5 - uGlint.x;
    float band = exp(-s * s / (uGlint.y * uGlint.y));
    color += vec3(1., .98, .92) * band * uGlint.z * (.45 + .55 * lum);
  }
  gl_FragColor = vec4(color * albedo.a, albedo.a) * uColor;
}`;

// A unit quad shared by every lit mesh of one scene; size comes from a uniform.
// The owner destroys it with the scene (Mesh.destroy leaves geometry alone).
export function createUnitQuad() {
  return new Geometry({ attributes: {
    aPosition: { buffer: new Float32Array([-.5, -.5, .5, -.5, .5, .5, -.5, .5]), format: 'float32x2' },
    aUV: { buffer: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), format: 'float32x2' },
  }, indexBuffer: new Uint16Array([0, 1, 2, 0, 2, 3]) });
}

const GAP = 4;
// Bakes `draw` (centred, in CSS pixels) into an albedo + normal atlas texture.
// `size` is the square tile in CSS pixels; `radius` the object radius in CSS pixels.
export function bakeLitTexture(size, ratio, radius, draw, { relief = 1, dome = 1 } = {}) {
  const tile = Math.max(2, Math.ceil(size * ratio));
  const canvas = document.createElement('canvas');
  canvas.width = tile * 2 + GAP; canvas.height = tile;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.save(); ctx.scale(ratio, ratio); ctx.translate(size / 2, size / 2); draw(ctx); ctx.restore();
  const art = ctx.getImageData(0, 0, tile, tile);
  const normals = buildNormalMap(art.data, tile, tile, { radius: radius * ratio, relief, dome });
  ctx.putImageData(new ImageData(normals, tile, tile), tile + GAP, 0);
  const texture = new Texture({ source: new CanvasSource({ resource: canvas, resolution: ratio }) });
  // Atlas mapping for the shader: albedo occupies [0, tile) of the width.
  const width = canvas.width, half = .5 / tile;
  texture.litAtlas = [tile / width, (tile + GAP) / width, half, 1 - half];
  texture.litSize = size;
  return texture;
}

// A pooled lit mesh. `update` takes per-frame lighting; `setTexture` swaps the bake.
export function createLitMesh(quad) {
  const shader = Shader.from({ gl: { vertex, fragment }, resources: {
    uTexture: Texture.EMPTY.source,
    lit: {
      uSize: { value: 1, type: 'f32' },
      uRot: { value: new Float32Array([1, 0]), type: 'vec2<f32>' },
      uAtlas: { value: new Float32Array([.5, .5, 0, 1]), type: 'vec4<f32>' },
      uKeyDir: { value: new Float32Array([0, 1, .5]), type: 'vec3<f32>' },
      uKeyColor: { value: new Float32Array([1, .8, .6]), type: 'vec3<f32>' },
      uRimColor: { value: new Float32Array([.4, .6, 1]), type: 'vec3<f32>' },
      uAmbient: { value: new Float32Array([.2, .2, .3]), type: 'vec3<f32>' },
      uPoint: { value: new Float32Array([0, 0, 40, 1]), type: 'vec4<f32>' },
      uPointColor: { value: new Float32Array([0, 0, 0]), type: 'vec3<f32>' },
      uPoint2: { value: new Float32Array([0, 0, 40, 1]), type: 'vec4<f32>' },
      uPoint2Color: { value: new Float32Array([0, 0, 0]), type: 'vec3<f32>' },
      uMaterial: { value: new Float32Array([18, .2, 2, 0]), type: 'vec4<f32>' },
      uGlint: { value: new Float32Array([-2, .08, 0, 1]), type: 'vec4<f32>' },
      uTime: { value: 0, type: 'f32' },
    },
  } });
  const mesh = new Mesh({ geometry: quad, shader });
  const u = shader.resources.lit.uniforms;
  let current = null;
  const set3 = (target, v, k = 1) => { target[0] = v[0] * k; target[1] = v[1] * k; target[2] = v[2] * k; };
  return {
    mesh, uniforms: u,
    setTexture(texture) {
      if (texture === current) return;
      current = texture; shader.resources.uTexture = texture.source;
      u.uAtlas.set(texture.litAtlas); u.uSize = texture.litSize;
    },
    // rig: {key, rim, ambient}; light: {dir:[x,y,z], strength}; material from lit-art.
    light(rotation, keyDir, rig, strength, material) {
      u.uRot[0] = Math.cos(rotation); u.uRot[1] = Math.sin(rotation);
      u.uKeyDir.set(keyDir);
      set3(u.uKeyColor, rig.key, strength * material.light);
      set3(u.uRimColor, rig.rim, material.light);
      set3(u.uAmbient, rig.ambient, .55 + .45 * material.light);
      u.uMaterial[0] = material.gloss; u.uMaterial[1] = material.spec;
      u.uMaterial[2] = material.emitAt; u.uMaterial[3] = material.emit;
      u.uGlint[3] = Math.min(1, material.light + .35);
    },
    // Point light offset (px, relative to the object centre), colour, height, radius.
    point(slot, dx, dy, color, intensity, height = 30, radius = 120) {
      const p = slot ? u.uPoint2 : u.uPoint, c = slot ? u.uPoint2Color : u.uPointColor;
      p[0] = dx; p[1] = dy; p[2] = height; p[3] = radius;
      set3(c, color, intensity);
    },
    glint(position, strength, width = .08) { u.uGlint[0] = position; u.uGlint[1] = width; u.uGlint[2] = strength; },
    destroy() { mesh.destroy(); shader.destroy(); current = null; },
  };
}
