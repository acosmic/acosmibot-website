// Animated nebula fog, replacing the two baked full-screen nebula sprites.
//
// The look: two layers of slow, domain-warped gas. A far layer of broad, softly
// lit clouds with bright filament edges and dark dust lanes that eat into the
// backdrop, and a sparser near layer that drifts faster and shifts more with
// camera shake, which gives the background depth. Gas close to the black hole
// is lit by it. The colours come from the sector theme.
//
// Cost model: the noise runs into a small render texture (1/4 to 1/2 of the
// screen in each direction, by tier), then one full-screen textured quad
// upscales it with dithering so smooth gradients do not band. Two draw calls,
// a few hundred KB of texture instead of two full-screen baked bitmaps.
// Reduced effects: the fog is drawn once and never moves.
import { Container, Geometry, Mesh, RenderTexture, Shader } from 'pixi.js';
import { TIER_FEATURES, tierFeatures } from './pipeline.mjs';

// Linear downscale of the fog texture per tier (pipeline.mjs, features.fogScale; 0 = fog off).
export const FOG_SCALE = Object.freeze(Object.fromEntries(Object.entries(TIER_FEATURES).map(([tier, f]) => [tier, f.fogScale])));
export function fogScale(tier) { return tierFeatures(tier).fogScale; }

function rect(x0, y0, x1, y1, u0, v0, u1, v1) {
  return new Geometry({ attributes: {
    aPosition: { buffer: new Float32Array([x0, y0, x1, y0, x1, y1, x0, y1]), format: 'float32x2' },
    aUV: { buffer: new Float32Array([u0, v0, u1, v0, u1, v1, u0, v1]), format: 'float32x2' },
  }, indexBuffer: new Uint16Array([0, 1, 2, 0, 2, 3]) });
}
const vertex = `
precision highp float;
attribute vec2 aPosition;attribute vec2 aUV;
uniform mat3 uProjectionMatrix;uniform mat3 uWorldTransformMatrix;uniform mat3 uTransformMatrix;
varying vec2 vUV;
void main(){vUV=aUV;vec3 p=uProjectionMatrix*uWorldTransformMatrix*uTransformMatrix*vec3(aPosition,1.);gl_Position=vec4(p.xy,0.,1.);}
`;

// vUV is in screen CSS pixels.
const gasFragment = `
precision highp float;
varying vec2 vUV;
uniform float uTime;uniform vec2 uScreen;uniform vec2 uOffset;uniform vec2 uHole;uniform float uR;
uniform vec3 uFog0;uniform vec3 uFog1;uniform vec3 uFog2;uniform vec3 uGlow;uniform float uDensity;uniform float uWarp;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);
}
const mat2 ROT=mat2(.8,.6,-.6,.8);
float fbm(vec2 p){
  float v=0.,a=.5;
  for(int i=0;i<4;i++){v+=a*noise(p);p=ROT*p*2.03+vec2(1.7,9.2);a*=.5;}
  return v/.9375;
}
void main(){
  vec2 px=vUV;
  float s=1./max(uScreen.x,uScreen.y);
  float t=uTime;
  // Far layer: broad warped clouds.
  vec2 p1=(px+uOffset*.15+vec2(t*1.1,t*.35))*s*1.7;
  vec2 w=vec2(fbm(p1*1.2+3.1+t*.003),fbm(p1*1.2+7.7-t*.002));
  float n1=fbm(p1+(w-.5)*2.4*uWarp);
  // Near layer: sparser, drifts faster, moves more with the camera.
  vec2 p2=(px+uOffset*.55+vec2(t*3.2,-t*.9))*s*4.+11.;
  float n2=fbm(p2+(w-.5)*1.2);
  // Large-scale mask leaves stretches of clear, dark space.
  float mask=smoothstep(.3,.72,fbm(px*s*.85+vec2(5.3,1.1)+t*.0015));
  vec3 c=mix(uFog0,uFog1,smoothstep(.32,.68,w.x));
  c=mix(c,uFog2,smoothstep(.5,.8,w.y));
  float d1=smoothstep(.36,.8,n1);
  float ridge=pow(1.-abs(2.*n1-1.),10.)*smoothstep(.3,.6,n1);
  vec3 col=c*(d1*.85+ridge*.3)*(.25+.75*mask);
  col+=mix(uFog1,uFog2,.5)*smoothstep(.58,.95,n2)*.35*mask;
  // Gas near the hole is lit by the disk.
  float lit=exp(-length(px-uHole)/(uR*.75));
  col+=uGlow*d1*lit*.35;
  col*=uDensity;
  // Dark dust lanes absorb the backdrop behind them.
  float lane=smoothstep(.45,.25,n1)*smoothstep(.5,.8,w.y)*mask*.4;
  gl_FragColor=vec4(col,lane);
}`;

// The fog is part of the cached background, which is an 8-bit texture in every
// mode, so it always dithers here and never tone maps: its values stay well
// below 1 and the present pass's tone curve leaves them untouched.
const displayFragment = `
precision highp float;
varying vec2 vUV;
uniform sampler2D uFog;
uniform vec4 uColor;uniform float uTime;uniform float uDim;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
void main(){
  vec4 f=texture2D(uFog,vUV);
  f*=uDim;
  // Dither at full resolution: the upscaled fog would otherwise band.
  f.rgb=max(f.rgb+(hash(gl_FragCoord.xy+fract(uTime*3.7)*61.)-.5)/160.,0.);
  gl_FragColor=f*uColor.a;
}`;

const targetSize = (width, height, scale) => [Math.max(8, Math.ceil(width / scale)), Math.max(8, Math.ceil(height / scale))];

export function createFog({ renderer, width, height, theme, camera, tier = 'high', reduced = false }) {
  // The fog texture follows the tier's resolution (features.fogScale); a tier
  // without fog keeps the last texture but hides the view.
  let features = tierFeatures(tier), scale = features.fogScale || FOG_SCALE.medium;
  let [tw, th] = targetSize(width, height, scale);
  const target = RenderTexture.create({ width: tw, height: th, resolution: 1 });
  const f32 = value => ({ value, type: 'f32' });
  const vec3 = value => ({ value: new Float32Array(value), type: 'vec3<f32>' });
  // The gas quad covers the target; its UVs are screen CSS pixels.
  const gasGeometry = rect(0, 0, 1, 1, 0, 0, width, height);
  const gasShader = Shader.from({ gl: { vertex, fragment: gasFragment }, resources: { gas: {
    uTime: f32(0), uScreen: { value: new Float32Array([width, height]), type: 'vec2<f32>' },
    uOffset: { value: new Float32Array(2), type: 'vec2<f32>' },
    uHole: { value: new Float32Array([camera.cx, camera.cy]), type: 'vec2<f32>' }, uR: f32(camera.r),
    uFog0: vec3(theme.fog[0]), uFog1: vec3(theme.fog[1]), uFog2: vec3(theme.fog[2]), uGlow: vec3(theme.glow),
    uDensity: f32(theme.fogDensity), uWarp: f32(theme.warp),
  } } });
  const gas = new Mesh({ geometry: gasGeometry, shader: gasShader });
  gas.scale.set(tw, th);
  const gasStage = new Container();
  gasStage.addChild(gas);
  const displayGeometry = rect(0, 0, width, height, 0, 0, 1, 1);
  const displayShader = Shader.from({ gl: { vertex, fragment: displayFragment }, resources: {
    uFog: target.source, uFogSampler: target.source.style,
    display: { uTime: f32(0), uDim: f32(1) },
  } });
  const view = new Mesh({ geometry: displayGeometry, shader: displayShader });
  const g = gasShader.resources.gas.uniforms, d = displayShader.resources.display.uniforms;
  let frame = 0, drawn = false, visible = features.fogScale > 0;
  // A random start so each flight's sky is a little different.
  const start = Math.random() * 600;
  view.visible = visible;
  function draw(time) {
    g.uTime = start + time;
    renderer.render({ container: gasStage, target, clear: true, clearColor: [0, 0, 0, 0] });
    drawn = true;
  }
  return {
    view,
    get visible() { return visible; },
    get textureBytes() { return tw * th * 4; },
    setTier(next) {
      features = tierFeatures(next);
      visible = features.fogScale > 0; view.visible = visible;
      if (visible && features.fogScale !== scale) {
        scale = features.fogScale;
        [tw, th] = targetSize(width, height, scale);
        target.resize(tw, th, 1);
        gas.scale.set(tw, th);
        drawn = false;
      }
    },
    // time in seconds; offset = camera shake/kick in CSS px; dim 0..1 (Darkn1de).
    update(time, { offset, dim = 0 } = {}) {
      if (!visible) return;
      d.uDim = 1 - dim;
      // Reduced effects: a still sky, drawn once (again after a tier or theme change).
      if (reduced) { if (!drawn) draw(0); return; }
      d.uTime = time;
      if (offset) { g.uOffset[0] = offset.x; g.uOffset[1] = offset.y; }
      if (!drawn || ++frame % features.fogEvery === 0) draw(time);
    },
    setTheme(t) {
      for (const [key, value] of [['uFog0', t.fog[0]], ['uFog1', t.fog[1]], ['uFog2', t.fog[2]], ['uGlow', t.glow]])
        for (let i = 0; i < 3; i++) g[key][i] = value[i];
      g.uDensity = t.fogDensity; g.uWarp = t.warp; drawn = false;
    },
    // Output contract (see pipeline.mjs): the fog lives in the 8-bit background
    // cache, so it ignores the scene's HDR mode and always dithers.
    setOutput() {},
    destroy() {
      view.destroy(); gasStage.destroy({ children: true });
      gasGeometry.destroy(true); displayGeometry.destroy(true); gasShader.destroy(); displayShader.destroy();
      target.destroy(true);
    },
  };
}
