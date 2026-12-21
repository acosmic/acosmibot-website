// Screen-space presentation passes. These only change pixels; collision,
// replay, and simulation coordinates are never read back from the GPU.
import { Container, Filter, Geometry, Matrix, Mesh, RenderTexture, Shader, Sprite, Texture } from 'pixi.js';

// Standard v8 filter vertex stage (Filter.from does not supply one in this Pixi version).
const vertex = `
in vec2 aPosition;
out vec2 vTextureCoord;
uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;
vec4 filterVertexPosition(void){
  vec2 position=aPosition*uOutputFrame.zw+uOutputFrame.xy;
  position.x=position.x*(2.0/uOutputTexture.x)-1.0;
  position.y=position.y*(2.0*uOutputTexture.z/uOutputTexture.y)-uOutputTexture.z;
  return vec4(position,0.0,1.0);
}
vec2 filterTextureCoord(void){ return aPosition*(uOutputFrame.zw*uInputSize.zw); }
void main(void){ gl_Position=filterVertexPosition(); vTextureCoord=filterTextureCoord(); }
`;
const common = `
in vec2 vTextureCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform highp vec4 uInputSize;
uniform highp vec4 uOutputFrame;
uniform highp vec4 uInputClamp;
vec2 screenPos(){ return vTextureCoord*uInputSize.xy+uOutputFrame.xy; }
vec2 toUv(vec2 p){ return clamp((p-uOutputFrame.xy)*uInputSize.zw,uInputClamp.xy,uInputClamp.zw); }
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
`;

// Gravitational lensing of the far background only. Gameplay sprites are never
// distorted, so every hazard stays exactly where the simulation puts it.
const lensFragment = `${common}
uniform vec2 uCenter;
uniform float uEinstein;
uniform float uTide;
uniform float uTime;
uniform float uRing;
void main(){
  vec2 pos=screenPos();
  vec2 d=pos-uCenter;
  float dist=max(length(d),1.);
  vec2 dir=d/dist;
  float re=uEinstein;
  // Thin-lens equation: the observed point maps back to its unlensed source.
  float beta=dist-re*re/dist;
  beta+=uTide*sin(dist*.045-uTime*5.)*9.*exp(-pow(dist/(re*3.),2.));
  vec4 color=texture(uTexture,toUv(uCenter+dir*beta));
  float magnification=clamp(re*re/(dist*dist),0.,1.);
  color.rgb*=1.+magnification*.4;
  float ring=exp(-pow((dist-re*1.02)/(re*.03),2.));
  color.rgb+=vec3(1.,.84,.64)*ring*uRing;
  finalColor=vec4(color.rgb,1.);
}`;


// Pixi filters default to resolution 1. On a 2x/3x display that renders the whole
// scene at 1x and upscales it, so every pass inherits the target's density.
// Antialiasing stays off: multisampled filter targets cost 4x memory and rendered
// black on iOS Discord. Shader meshes are drawn smoothly without it.
function sharp(filter) {
  filter.resolution = 'inherit';
  return filter;
}
function uniforms(spec) {
  return Object.fromEntries(Object.entries(spec).map(([name, [type, value]]) => [name, { type, value }]));
}

export function createLensFilter() {
  const filter = sharp(Filter.from({ gl: { vertex, fragment: lensFragment }, resources: { lens: uniforms({
    uCenter: ['vec2<f32>', new Float32Array(2)], uEinstein: ['f32', 100], uTide: ['f32', 0],
    uTime: ['f32', 0], uRing: ['f32', .35],
  }) } }));
  const u = filter.resources.lens.uniforms;
  return { filter, update({ cx, cy, einstein, tide, time, ring }) {
    u.uCenter[0] = cx; u.uCenter[1] = cy; u.uEinstein = einstein; u.uTide = tide; u.uTime = time; u.uRing = ring;
  } };
}

// ---- Final pass: grade, tone curve, dither ----
//
// The scene renders into one offscreen target (half-float where the GPU can
// render to it, otherwise 8-bit) and this single full-screen draw writes the
// canvas. It does everything the old combined post filter did (colour grade,
// vignette, heat edge glow, shockwaves, heat haze, aberration, grain), plus:
//   - a filmic shoulder: in HDR mode values above uKnee roll off smoothly
//     toward white instead of clipping, so additive glows keep their shape;
//   - triangular dither of one 8-bit step, which hides the banding of slow
//     gradients (the purple disk, nebulae) when the 8-bit canvas is written.
// It is a mesh rather than a filter because a filter would first copy the
// scene into another (8-bit) pool texture and lose the extra precision.
const presentVertex = `
precision highp float;
attribute vec2 aPosition;
uniform mat3 uProjectionMatrix;uniform mat3 uWorldTransformMatrix;uniform mat3 uTransformMatrix;
uniform vec2 uScreen;
varying vec2 vUV;
void main(){
  vUV=aPosition;
  vec3 p=uProjectionMatrix*uWorldTransformMatrix*uTransformMatrix*vec3(aPosition*uScreen,1.);
  gl_Position=vec4(p.xy,0.,1.);
}`;
const presentFragment = `
precision highp float;
varying vec2 vUV;
uniform sampler2D uScene;
uniform vec4 uSceneClamp;
uniform vec2 uScreen;
uniform vec2 uCenter;
uniform float uRadius;
uniform float uTime;
uniform float uChroma;
uniform float uGrain;
uniform float uVignette;
uniform float uHeat;
uniform float uHaze;
uniform vec3 uGain;
uniform vec3 uLift;
uniform float uSaturation;
uniform vec4 uWave0;
uniform vec4 uWave1;
uniform vec2 uWaveClear;
uniform float uWaveScale;
uniform float uHdr;
uniform float uExposure;
uniform float uKnee;
uniform float uDither;
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
vec3 scene(vec2 p){ return texture2D(uScene,clamp(p/uScreen,uSceneClamp.xy,uSceneClamp.zw)).rgb; }
// A wave leaves its own origin undistorted (radius clear): a shockwave from the pilot
// must not warp the ship, and one from the hole must not smear the text inside it.
float clearOf(vec2 p,vec4 w,float clear){ return smoothstep(clear*.7,clear*1.5,length(p-w.xy)); }
vec2 wave(vec2 p,vec4 w,float clear){
  if(w.w<=0.)return vec2(0.);
  vec2 d=p-w.xy;float dist=max(length(d),1.);
  float x=(dist-w.z)/(38.*uWaveScale);
  return d/dist*sin(x*3.14159)*exp(-x*x*1.6)*16.*uWaveScale*w.w*clearOf(p,w,clear);
}
// Identity below the knee, so sprites, text and the sky look exactly as
// authored. Above it the brightest channel rolls off along a long
// Reinhard-style shoulder (slope 1 at the knee, approaching 1 slowly, so light
// up to about 3x still has gradation) and the other channels scale with it:
// hot gas keeps its hue instead of clipping to yellow-white, and only very
// bright light bleaches toward white, as on film.
vec3 shoulder(vec3 c){
  float peak=max(c.r,max(c.g,c.b));
  if(peak<=uKnee)return c;
  float over=peak-uKnee;
  float rolled=uKnee+over/(1.+over/(1.-uKnee));
  return mix(c*(rolled/peak),vec3(rolled),clamp((peak-1.6)*.18,0.,.35));
}
void main(){
  vec2 pos=vUV*uScreen;
  vec2 offset=wave(pos,uWave0,uWaveClear.x)+wave(pos,uWave1,uWaveClear.y);
  float rn=length(pos-uCenter)/max(uRadius,1.);
  float band=smoothstep(.44,.5,rn)*(1.-smoothstep(.62,.72,rn));
  offset+=vec2(sin(pos.y*.09+uTime*7.),cos(pos.x*.07-uTime*5.3))*uHaze*band;
  vec2 p=pos+offset;
  // Chromatic aberration lives at the screen's edges: none in the middle of the frame,
  // where the hole, its text and the lane labels are, rising toward the corners.
  vec2 fromCenter=(pos-uScreen*.5)/max(uScreen.x,uScreen.y);
  vec2 uv0=pos/uScreen;
  float edge0=length((uv0-.5)*vec2(1.,uScreen.y/uScreen.x)*1.25);
  vec2 ca=fromCenter*uChroma*14.*smoothstep(.42,.85,edge0);
  vec3 color;
  if(uChroma>.002){
    color=vec3(scene(p+ca).r,scene(p).g,scene(p-ca).b);
  }else color=scene(p);
  // Exposure only exists in HDR mode (1 otherwise): see the output rule in pipeline.mjs.
  color*=uExposure;
  float waveGlow=0.;
  if(uWave0.w>0.)waveGlow+=exp(-pow((length(pos-uWave0.xy)-uWave0.z)/(22.*uWaveScale),2.))*uWave0.w*clearOf(pos,uWave0,uWaveClear.x);
  if(uWave1.w>0.)waveGlow+=exp(-pow((length(pos-uWave1.xy)-uWave1.z)/(22.*uWaveScale),2.))*uWave1.w*clearOf(pos,uWave1,uWaveClear.y);
  color+=vec3(1.,.8,.6)*waveGlow*.12;
  // The lift term assumes display-range colour; HDR highlights only get the gain.
  color=color*uGain+uLift*(1.-min(color,1.));
  float luma=dot(color,vec3(.2126,.7152,.0722));
  color=mix(vec3(luma),color,uSaturation);
  vec2 uv=pos/uScreen;
  float edge=length((uv-.5)*vec2(1.,uScreen.y/uScreen.x)*1.25);
  float vignette=smoothstep(.85,.25,edge);
  color*=mix(1.,.35+.65*vignette,uVignette);
  float rim=smoothstep(.45,.95,edge);
  color+=vec3(1.,.32,.12)*rim*uHeat*(.75+.25*sin(uTime*6.));
  color=max(color,0.);
  if(uHdr>.5)color=shoulder(color);
  vec2 seed=gl_FragCoord.xy+fract(uTime*7.)*91.;
  color+=(hash(seed)-.5)*uGrain;
  color+=(hash(seed+17.31)+hash(seed+59.7)-1.)*uDither;
  gl_FragColor=vec4(clamp(color,0.,1.),1.);
}`;

// Per-phase grades. Gain multiplies, lift raises shadows, saturation mixes from grey.
export const GRADES = {
  orbit: { gain: [1, 1.01, 1.05], lift: [.004, .008, .02], saturation: 1.08 },
  asteroids: { gain: [1.1, .98, .86], lift: [.025, .012, 0], saturation: 1.12 },
  convoy: { gain: [1.02, .95, 1.1], lift: [.02, .006, .03], saturation: 1.05 },
  tide: { gain: [.92, 1.06, 1.06], lift: [0, .02, .02], saturation: 1.1 },
  pulsar: { gain: [.96, .96, 1.12], lift: [.01, .008, .035], saturation: .95 },
  inversion: { gain: [1.2, .84, .86], lift: [.04, 0, .008], saturation: .82 },
  breachstorm: { gain: [1.16, .88, .94], lift: [.035, 0, .016], saturation: 1 },
};

// Chromatic aberration never exceeds this (about 4 px at the corners, none mid-frame):
// above it, lane labels and hazards smear at a long chain of close calls.
export const CHROMA_MAX = .5;
// Where the shoulder starts: everything darker than this is untouched.
export const TONE_KNEE = .8;
// One 8-bit step, split between two uniform hashes (triangular noise).
const DITHER = .5 / 255;

export function createPresentPass() {
  const geometry = new Geometry({ attributes: {
    aPosition: { buffer: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), format: 'float32x2' },
  }, indexBuffer: new Uint16Array([0, 1, 2, 0, 2, 3]) });
  const shader = Shader.from({ gl: { vertex: presentVertex, fragment: presentFragment }, resources: {
    uScene: Texture.WHITE.source, uSceneSampler: Texture.WHITE.source.style,
    present: uniforms({
      uSceneClamp: ['vec4<f32>', new Float32Array([0, 0, 1, 1])],
      uScreen: ['vec2<f32>', new Float32Array([1, 1])], uCenter: ['vec2<f32>', new Float32Array(2)],
      uRadius: ['f32', 1], uTime: ['f32', 0], uChroma: ['f32', 0], uGrain: ['f32', .035], uVignette: ['f32', .9],
      uHeat: ['f32', 0], uHaze: ['f32', 0], uGain: ['vec3<f32>', new Float32Array([1, 1, 1])],
      uLift: ['vec3<f32>', new Float32Array(3)], uSaturation: ['f32', 1],
      uWave0: ['vec4<f32>', new Float32Array(4)], uWave1: ['vec4<f32>', new Float32Array(4)], uWaveClear: ['vec2<f32>', new Float32Array(2)], uWaveScale: ['f32', 1],
      uHdr: ['f32', 0], uExposure: ['f32', 1], uKnee: ['f32', TONE_KNEE], uDither: ['f32', DITHER],
    }),
  } });
  const mesh = new Mesh({ geometry, shader });
  const u = shader.resources.present.uniforms;
  const grade = { gain: [1, 1, 1], lift: [0, 0, 0], saturation: 1 };
  return { mesh, grade,
    // The offscreen scene target to present, and whether it holds HDR values.
    setSource(texture, { hdr = false, exposure = 1 } = {}) {
      shader.resources.uScene = texture.source;
      shader.resources.uSceneSampler = texture.source.style;
      const source = texture.source, w = texture.frame.width / source.width, h = texture.frame.height / source.height;
      u.uSceneClamp[0] = .5 / source.pixelWidth; u.uSceneClamp[1] = .5 / source.pixelHeight;
      u.uSceneClamp[2] = w - .5 / source.pixelWidth; u.uSceneClamp[3] = h - .5 / source.pixelHeight;
      u.uHdr = hdr ? 1 : 0; u.uExposure = exposure;
    },
    // Unbind before the scene target is destroyed or replaced.
    clearSource() { shader.resources.uScene = Texture.WHITE.source; shader.resources.uSceneSampler = Texture.WHITE.source.style; },
    update(s) {
      u.uScreen[0] = s.width; u.uScreen[1] = s.height; u.uCenter[0] = s.cx; u.uCenter[1] = s.cy;
      u.uRadius = s.r; u.uTime = s.time; u.uChroma = Math.min(CHROMA_MAX, s.chroma);
      // Shockwaves are sized for the desktop field (hole radius 448 px) and scale with it,
      // so on a phone a crash ripple does not swallow the whole hole.
      u.uWaveScale = Math.max(.35, Math.min(1.25, (s.r || 448) / 448)); u.uGrain = s.grain; u.uVignette = s.vignette;
      u.uHeat = s.heat; u.uHaze = s.haze; u.uSaturation = grade.saturation * (s.saturation ?? 1);
      for (let i = 0; i < 3; i++) { u.uGain[i] = grade.gain[i] * (s.gain?.[i] ?? 1); u.uLift[i] = grade.lift[i]; }
      [s.waves[0], s.waves[1]].forEach((w, i) => {
        const slot = i ? u.uWave1 : u.uWave0;
        if (w) { slot[0] = w.x; slot[1] = w.y; slot[2] = w.radius; slot[3] = w.strength; } else slot[3] = 0;
        u.uWaveClear[i] = w?.clear ?? 0;
      });
    },
    blendGrade(kinds, blend) {
      const targets = kinds.map(k => GRADES[k] ?? GRADES.orbit);
      const avg = key => [0, 1, 2].map(i => targets.reduce((sum, g) => sum + g[key][i], 0) / targets.length);
      const gain = avg('gain'), lift = avg('lift'), saturation = targets.reduce((sum, g) => sum + g.saturation, 0) / targets.length;
      for (let i = 0; i < 3; i++) { grade.gain[i] += (gain[i] - grade.gain[i]) * blend; grade.lift[i] += (lift[i] - grade.lift[i]) * blend; }
      grade.saturation += (saturation - grade.saturation) * blend;
    },
    destroy() { mesh.destroy(); geometry.destroy(true); shader.destroy(); },
  };
}


// ---- Bloom on the black hole ----
//
// Bloom stays on the black hole only (owner decision, October 2026): gameplay
// sprites and text are never blurred. The hole container is drawn a second
// time, at reduced resolution, into a source target of its own; bright light
// is extracted with a soft threshold, blurred down and up a short chain of
// ever smaller targets (the "dual filter" blur: 5 taps down, 8 taps up), and
// the result is drawn additively by a sprite placed right above the hole, so
// the glow sits under every hazard exactly like the old container filter did.
//
// Why not a Pixi filter on the hole container: filter textures come from
// TexturePool in its default 8-bit format, which would clip the hole's
// high-dynamic-range light before it reached the half-float scene target.
// These targets are half-float whenever the scene is (threshold in linear
// light); otherwise 8-bit, thresholding the hole's own tone-mapped output.
// The hole itself is drawn once, crisp and at full resolution, in the scene.
const passVertex = `
precision highp float;
attribute vec2 aPosition;
uniform mat3 uProjectionMatrix;uniform mat3 uWorldTransformMatrix;uniform mat3 uTransformMatrix;
uniform vec2 uSize;
varying vec2 vUV;
void main(){
  vUV=aPosition;
  vec3 p=uProjectionMatrix*uWorldTransformMatrix*uTransformMatrix*vec3(aPosition*uSize,1.);
  gl_Position=vec4(p.xy,0.,1.);
}`;
// Soft-knee threshold on the brightest channel, then a 4-tap box downsample.
const extractFragment = `
precision highp float;
varying vec2 vUV;
uniform sampler2D uInput;
uniform vec2 uTexel;
uniform float uThreshold;uniform float uKnee;
vec3 bright(vec2 uv){
  vec3 c=texture2D(uInput,uv).rgb;
  float peak=max(c.r,max(c.g,c.b));
  float soft=clamp(peak-uThreshold+uKnee,0.,2.*uKnee);
  soft=soft*soft/(4.*uKnee+1e-4);
  return c*max(soft,peak-uThreshold)/max(peak,1e-4);
}
void main(){
  vec2 o=uTexel*.5;
  vec3 c=bright(vUV+vec2(-o.x,-o.y))+bright(vUV+vec2(o.x,-o.y))+bright(vUV+vec2(-o.x,o.y))+bright(vUV+o);
  gl_FragColor=vec4(c*.25,0.);
}`;
const downFragment = `
precision highp float;
varying vec2 vUV;
uniform sampler2D uInput;
uniform vec2 uTexel;
void main(){
  vec2 o=uTexel*.5;
  vec3 c=texture2D(uInput,vUV).rgb*4.;
  c+=texture2D(uInput,vUV-o).rgb+texture2D(uInput,vUV+o).rgb;
  c+=texture2D(uInput,vUV+vec2(o.x,-o.y)).rgb+texture2D(uInput,vUV+vec2(-o.x,o.y)).rgb;
  gl_FragColor=vec4(c/8.,0.);
}`;
// Upsample the smaller level (8 taps) and add this level's downsample.
const upFragment = `
precision highp float;
varying vec2 vUV;
uniform sampler2D uInput;
uniform sampler2D uLevel;
uniform vec2 uTexel;
void main(){
  vec2 o=uTexel*.5;
  vec3 c=texture2D(uInput,vUV+vec2(-o.x*2.,0.)).rgb+texture2D(uInput,vUV+vec2(o.x*2.,0.)).rgb;
  c+=texture2D(uInput,vUV+vec2(0.,-o.y*2.)).rgb+texture2D(uInput,vUV+vec2(0.,o.y*2.)).rgb;
  c+=(texture2D(uInput,vUV+vec2(-o.x,o.y)).rgb+texture2D(uInput,vUV+vec2(o.x,o.y)).rgb
    +texture2D(uInput,vUV+vec2(-o.x,-o.y)).rgb+texture2D(uInput,vUV+vec2(o.x,-o.y)).rgb)*2.;
  gl_FragColor=vec4(c/12.+texture2D(uLevel,vUV).rgb,0.);
}`;

// Bloom look per output mode. HDR thresholds linear light (the disk runs to
// about 3); 8-bit thresholds the hole's own tone-mapped colours, like the old filter.
// Half-size of the hole shader's quad in hole radii (pixi-shaders.mjs, HOLE_EXTENT).
const HOLE_QUAD = .8;
export const BLOOM_LOOK = Object.freeze({
  hdr: Object.freeze({ threshold: .7, knee: .35, strength: .55 }),
  sdr: Object.freeze({ threshold: .55, knee: .15, strength: .55 }),
});
// How far past the hole quad the glow may spread, in hole radii.
const BLOOM_MARGIN = .14;

function passMesh(fragment, resources) {
  const geometry = new Geometry({ attributes: {
    aPosition: { buffer: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), format: 'float32x2' },
  }, indexBuffer: new Uint16Array([0, 1, 2, 0, 2, 3]) });
  const shader = Shader.from({ gl: { vertex: passVertex, fragment }, resources: {
    uInput: Texture.WHITE.source, uInputSampler: Texture.WHITE.source.style, ...resources,
    pass: uniforms({ uSize: ['vec2<f32>', new Float32Array([1, 1])], uTexel: ['vec2<f32>', new Float32Array([1, 1])],
      uThreshold: ['f32', 1], uKnee: ['f32', .5] }),
  } });
  const mesh = new Mesh({ geometry, shader });
  const root = new Container();
  root.addChild(mesh);
  return { mesh, shader, root, u: shader.resources.pass.uniforms,
    destroy() { root.destroy({ children: true }); geometry.destroy(true); shader.destroy(); } };
}

export function createHoleBloom(renderer) {
  const extract = passMesh(extractFragment, {});
  const down = passMesh(downFragment, {});
  const up = passMesh(upFragment, { uLevel: Texture.WHITE.source, uLevelSampler: Texture.WHITE.source.style });
  const passes = [extract, down, up];
  let source = null, levels = [], ups = [], display = null;
  let enabled = false, hdr = false, scale = .5, depth = 3, resolution = 1;
  let rect = { x: 0, y: 0, width: 1, height: 1 };
  const transform = new Matrix();

  function release() {
    // Unbind before destroying, so no shader keeps a dead texture or sampler.
    for (const pass of passes) {
      const r = pass.shader.resources;
      r.uInput = Texture.WHITE.source; r.uInputSampler = Texture.WHITE.source.style;
      if (r.uLevel) { r.uLevel = Texture.WHITE.source; r.uLevelSampler = Texture.WHITE.source.style; }
    }
    if (display && !display.destroyed) display.texture = Texture.EMPTY;
    for (const target of [source, ...levels, ...ups]) target?.destroy(true);
    source = null; levels = []; ups = [];
  }
  // Allocate the chain for the current size, format and depth.
  function allocate() {
    release();
    const format = hdr ? 'rgba16float' : 'rgba8unorm';
    const res = Math.max(.25, resolution * scale);
    source = RenderTexture.create({ width: rect.width, height: rect.height, resolution: res, format });
    let w = rect.width, h = rect.height;
    for (let i = 0; i < depth; i++) {
      w /= 2; h /= 2;
      levels.push(RenderTexture.create({ width: Math.max(1, w), height: Math.max(1, h), resolution: res, format }));
    }
    // ups[i] has the size of levels[i]; the last level needs no upsample.
    for (let i = 0; i < depth - 1; i++) ups.push(RenderTexture.create({ width: levels[i].width, height: levels[i].height, resolution: res, format }));
    if (display && !display.destroyed) setDisplayTexture();
  }
  function setDisplayTexture() {
    const result = ups[0] ?? levels[0];
    display.texture = result;
    display.position.set(rect.x, rect.y);
    display.width = rect.width; display.height = rect.height;
  }
  function run(pass, input, target, level) {
    const r = pass.shader.resources;
    r.uInput = input.source; r.uInputSampler = input.source.style;
    if (level) { r.uLevel = level.source; r.uLevelSampler = level.source.style; }
    pass.u.uSize[0] = target.width; pass.u.uSize[1] = target.height;
    pass.u.uTexel[0] = 1 / input.source.pixelWidth; pass.u.uTexel[1] = 1 / input.source.pixelHeight;
    renderer.render({ container: pass.root, target, clear: true });
  }
  function ready() { return enabled && display && !display.destroyed; }

  return {
    // features: the tier's bloom switches; hdr: whether the scene target is half-float.
    configure({ enabled: on, hdr: floatTargets, scale: bloomScale = .5, levels: count = 3, resolution: res = 1 }) {
      const changed = on !== enabled || floatTargets !== hdr || bloomScale !== scale || count !== depth || res !== resolution;
      enabled = on; hdr = floatTargets; scale = bloomScale; depth = Math.max(2, count); resolution = res;
      const look = hdr ? BLOOM_LOOK.hdr : BLOOM_LOOK.sdr;
      extract.u.uThreshold = look.threshold; extract.u.uKnee = look.knee;
      if (!enabled) { release(); if (display && !display.destroyed) display.visible = false; return; }
      if (changed || !source) allocate();
    },
    // Called once per scene build: the glow sprite goes right above the hole
    // container. `hole` = {cx, cy, r} in the container's (world) coordinates.
    attach(world, holeContainer, hole) {
      const half = hole.r * (HOLE_QUAD + BLOOM_MARGIN);
      rect = { x: hole.cx - half, y: hole.cy - half, width: half * 2, height: half * 2 };
      display = new Sprite(Texture.EMPTY);
      display.blendMode = 'add';
      display.label = 'hole-bloom';
      world.addChildAt(display, world.getChildIndex(holeContainer) + 1);
      if (enabled) allocate(); else display.visible = false;
      return display;
    },
    // The scene is being destroyed with its children (the sprite among them).
    detach() { display = null; },
    // Draw the bloom for this frame. Call before the scene itself is drawn.
    render(holeContainer) {
      if (!ready() || !holeContainer.visible || holeContainer.alpha <= .004) { if (display) display.visible = false; return; }
      display.visible = true;
      display.alpha = BLOOM_LOOK[hdr ? 'hdr' : 'sdr'].strength * holeContainer.alpha;
      // The source is the hole at full opacity; the sprite carries the fade.
      const alpha = holeContainer.alpha;
      holeContainer.alpha = 1;
      transform.set(1, 0, 0, 1, -rect.x, -rect.y);
      renderer.render({ container: holeContainer, target: source, clear: true, transform });
      holeContainer.alpha = alpha;
      run(extract, source, levels[0]);
      for (let i = 1; i < levels.length; i++) run(down, levels[i - 1], levels[i]);
      for (let i = levels.length - 2; i >= 0; i--) run(up, i === levels.length - 2 ? levels[i + 1] : ups[i + 1], ups[i], levels[i]);
    },
    get textureBytes() {
      const bytes = t => t ? t.source.pixelWidth * t.source.pixelHeight * (t.source.format === 'rgba16float' ? 8 : 4) : 0;
      return [source, ...levels, ...ups].reduce((sum, t) => sum + bytes(t), 0);
    },
    get enabled() { return enabled; },
    // Compile the three pass programs whatever the tier, so a later switch to a
    // tier with bloom does not stall. `target` is any small render texture.
    warmUp(target) {
      run(extract, Texture.WHITE, target);
      run(down, Texture.WHITE, target);
      run(up, Texture.WHITE, target, Texture.WHITE);
      for (const pass of passes) {
        const r = pass.shader.resources;
        r.uInput = Texture.WHITE.source; r.uInputSampler = Texture.WHITE.source.style;
      }
    },
    destroy() { release(); for (const pass of passes) pass.destroy(); display = null; },
  };
}

