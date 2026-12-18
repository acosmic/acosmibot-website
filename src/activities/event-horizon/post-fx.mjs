// Screen-space presentation passes. These only change pixels; collision,
// replay, and simulation coordinates are never read back from the GPU.
import { Filter, Geometry, GlProgram, Mesh, Shader, Texture, TexturePool } from 'pixi.js';
import { KawaseBlurFilter } from 'pixi-filters/kawase-blur';
import { DOPPLER_ANGLE } from './juice.mjs';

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
uniform float uHdr;
uniform float uExposure;
uniform float uKnee;
uniform float uDither;
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
vec3 scene(vec2 p){ return texture2D(uScene,clamp(p/uScreen,uSceneClamp.xy,uSceneClamp.zw)).rgb; }
vec2 wave(vec2 p,vec4 w){
  if(w.w<=0.)return vec2(0.);
  vec2 d=p-w.xy;float dist=max(length(d),1.);
  float x=(dist-w.z)/38.;
  return d/dist*sin(x*3.14159)*exp(-x*x*1.6)*16.*w.w;
}
// Identity below the knee, then an exponential shoulder that approaches 1.
vec3 shoulder(vec3 c){
  vec3 over=max(c-uKnee,0.);
  vec3 rolled=uKnee+(1.-uKnee)*(1.-exp(-over/(1.-uKnee)));
  return mix(c,rolled,step(uKnee,c));
}
void main(){
  vec2 pos=vUV*uScreen;
  vec2 offset=wave(pos,uWave0)+wave(pos,uWave1);
  float rn=length(pos-uCenter)/max(uRadius,1.);
  float band=smoothstep(.44,.5,rn)*(1.-smoothstep(.62,.72,rn));
  offset+=vec2(sin(pos.y*.09+uTime*7.),cos(pos.x*.07-uTime*5.3))*uHaze*band;
  vec2 p=pos+offset;
  vec2 fromCenter=(pos-uScreen*.5)/max(uScreen.x,uScreen.y);
  vec2 ca=fromCenter*uChroma*14.;
  vec3 color;
  if(uChroma>.002){
    color=vec3(scene(p+ca).r,scene(p).g,scene(p-ca).b);
  }else color=scene(p);
  color*=uExposure;
  float waveGlow=0.;
  if(uWave0.w>0.)waveGlow+=exp(-pow((length(pos-uWave0.xy)-uWave0.z)/22.,2.))*uWave0.w;
  if(uWave1.w>0.)waveGlow+=exp(-pow((length(pos-uWave1.xy)-uWave1.z)/22.,2.))*uWave1.w;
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
      uWave0: ['vec4<f32>', new Float32Array(4)], uWave1: ['vec4<f32>', new Float32Array(4)],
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
      u.uRadius = s.r; u.uTime = s.time; u.uChroma = s.chroma; u.uGrain = s.grain; u.uVignette = s.vignette;
      u.uHeat = s.heat; u.uHaze = s.haze; u.uSaturation = grade.saturation * (s.saturation ?? 1);
      for (let i = 0; i < 3; i++) { u.uGain[i] = grade.gain[i] * (s.gain?.[i] ?? 1); u.uLift[i] = grade.lift[i]; }
      for (const [slot, w] of [[u.uWave0, s.waves[0]], [u.uWave1, s.waves[1]]]) {
        if (w) { slot[0] = w.x; slot[1] = w.y; slot[2] = w.radius; slot[3] = w.strength; } else slot[3] = 0;
      }
    },
    blendGrade(kinds, blend) {
      const targets = kinds.map(k => GRADES[k] ?? GRADES.orbit);
      const avg = key => [0, 1, 2].map(i => targets.reduce((sum, g) => sum + g[key][i], 0) / targets.length);
      const gain = avg('gain'), lift = avg('lift'), saturation = targets.reduce((sum, g) => sum + g.saturation, 0) / targets.length;
      for (let i = 0; i < 3; i++) { grade.gain[i] += (gain[i] - grade.gain[i]) * blend; grade.lift[i] += (lift[i] - grade.lift[i]) * blend; }
      grade.saturation += (saturation - grade.saturation) * blend;
    },
    destroy() { mesh.destroy(); geometry.destroy(); shader.destroy(); },
  };
}

// ---- Bloom on the black hole, at reduced resolution ----
//
// Bright pixels are extracted and downsampled in one pass, blurred at
// `scale` resolution (half by default: a quarter of the pixels per blur pass),
// and added back over the full-resolution hole. Only the blurred glow is low
// resolution; the hole itself is composited at full resolution, so nothing
// sharp gets soft. Same look as the AdvancedBloomFilter it replaces
// (threshold .55, bloom .8, Kawase blur 7 with quality 3).
const extractFragment = `
in vec2 vTextureCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform vec4 uInputClamp;
uniform vec2 uTap;
uniform float uThreshold;
vec4 bright(vec2 uv){
  vec4 c=texture(uTexture,clamp(uv,uInputClamp.xy,uInputClamp.zw));
  float hi=max(max(c.r,c.g),c.b),lo=min(min(c.r,c.g),c.b);
  return (hi+lo)*.5>uThreshold?c:vec4(0.);
}
void main(){
  finalColor=.25*(bright(vTextureCoord-uTap)+bright(vTextureCoord+uTap)
    +bright(vTextureCoord+vec2(uTap.x,-uTap.y))+bright(vTextureCoord+vec2(-uTap.x,uTap.y)));
}`;
const combineFragment = `
in vec2 vTextureCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform sampler2D uMapTexture;
uniform vec2 uMapScale;
uniform vec4 uMapClamp;
uniform float uBloomScale;
uniform float uBrightness;
void main(){
  vec4 color=texture(uTexture,vTextureCoord);
  color.rgb*=uBrightness;
  vec3 glow=texture(uMapTexture,clamp(vTextureCoord*uMapScale,uMapClamp.xy,uMapClamp.zw)).rgb;
  finalColor=color+vec4(glow*uBloomScale,0.);
}`;

class ScaledBloomFilter extends Filter {
  constructor({ threshold = .55, bloomScale = .8, brightness = 1, blur = 7, quality = 3, scale = .5 } = {}) {
    super({ glProgram: GlProgram.from({ vertex, fragment: combineFragment, name: 'eh-bloom-combine' }), resources: {
      bloom: uniforms({ uMapScale: ['vec2<f32>', new Float32Array([1, 1])], uMapClamp: ['vec4<f32>', new Float32Array([0, 0, 1, 1])],
        uBloomScale: ['f32', bloomScale], uBrightness: ['f32', brightness] }),
      uMapTexture: Texture.WHITE.source,
    } });
    this.scale = scale;
    this.extract = Filter.from({ gl: { vertex, fragment: extractFragment }, resources: { extract: uniforms({
      uTap: ['vec2<f32>', new Float32Array(2)], uThreshold: ['f32', threshold] }) } });
    this.blur = new KawaseBlurFilter({ strength: blur, quality });
  }
  apply(filterManager, input, output, clearMode) {
    // Kawase offsets are in CSS pixels, so the blur spreads the same distance at any resolution.
    const low = TexturePool.getOptimalTexture({ width: input.frame.width, height: input.frame.height,
      resolution: input.source._resolution * this.scale });
    const tap = Math.max(0, .5 / this.scale - .5);
    const e = this.extract.resources.extract.uniforms;
    e.uTap[0] = tap / input.source.pixelWidth; e.uTap[1] = tap / input.source.pixelHeight;
    this.extract.apply(filterManager, input, low, true);
    const glow = TexturePool.getSameSizeTexture(low);
    this.blur.apply(filterManager, low, glow, true);
    const u = this.resources.bloom.uniforms;
    u.uMapScale[0] = input.source.width / glow.source.width; u.uMapScale[1] = input.source.height / glow.source.height;
    u.uMapClamp[0] = .5 / glow.source.pixelWidth; u.uMapClamp[1] = .5 / glow.source.pixelHeight;
    u.uMapClamp[2] = glow.frame.width / glow.source.width - u.uMapClamp[0];
    u.uMapClamp[3] = glow.frame.height / glow.source.height - u.uMapClamp[1];
    this.resources.uMapTexture = glow.source;
    filterManager.applyFilter(this, input, output, clearMode);
    TexturePool.returnTexture(glow);
    TexturePool.returnTexture(low);
  }
  destroy() { this.extract.destroy(); this.blur.destroy(); super.destroy(); }
}

// `scale` is the blur resolution relative to the scene (1 = the old full-resolution bloom).
export function createBloomFilter(scale = .5) {
  const bloom = new ScaledBloomFilter({ scale });
  // Hole-only container: give the blur room to spread past its bounds.
  bloom.padding = 48;
  return sharp(bloom);
}

export { DOPPLER_ANGLE };
