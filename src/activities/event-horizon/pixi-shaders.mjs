// Procedural GPU meshes: the cinematic black hole and the thruster flame.
// Both are retained geometry with uniforms only; nothing uploads per frame.
import { Geometry, Mesh, Shader } from 'pixi.js';
import { lensStrength, LANE_FADE } from './sectors.mjs';

const noise = `
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
`;
export const meshVertex = `
precision highp float;
attribute vec2 aPosition;attribute vec2 aUV;
uniform mat3 uProjectionMatrix;uniform mat3 uWorldTransformMatrix;uniform mat3 uTransformMatrix;
varying vec2 vUV;
void main(){vUV=aUV;vec3 p=uProjectionMatrix*uWorldTransformMatrix*uTransformMatrix*vec3(aPosition,1.);gl_Position=vec4(p.xy,0.,1.);}
`;
export function quad(x0, y0, x1, y1, u0, v0, u1, v1) {
  return new Geometry({ attributes: {
    aPosition: { buffer: new Float32Array([x0, y0, x1, y0, x1, y1, x0, y1]), format: 'float32x2' },
    aUV: { buffer: new Float32Array([u0, v0, u1, v0, u1, v1, u0, v1]), format: 'float32x2' },
  }, indexBuffer: new Uint16Array([0, 1, 2, 0, 2, 3]) });
}

// ---------------------------------------------------------------------------
// Cinematic black hole. One shader on one quad around the hole draws, back to
// front: a soft halo, the far side of the accretion disk lensed into an arc over
// the top of the shadow (the "Gargantua" look), a thin photon ring, the clean
// dark shadow, and the near side of the disk crossing in front of it.
//
// Geometry (hole units, 1 = camera.r, y up inside the shader):
//   shadow radius .35, photon ring just outside it, disk from .372 to `outer`
//   (always < .465, the first scoring lane, so gameplay is never covered).
// The disk is a thin plane seen at inclination acos(uTilt). Near-side pixels map
// straight onto the plane. Far-side light is bent over the hole: a screen point p
// sees the sky point p*|p|^2/(|p|^2 + K*p.y) (point-mass lensing whose strength
// grows with depth behind the hole; closed form, no ray marching).
// The gas is turbulent value-noise fbm in log-polar coordinates, sheared by
// Keplerian rotation with two cross-faded time phases so the spiral never winds
// up into rings. Doppler beaming makes the approaching (left) side brighter and
// bluer. Output is premultiplied: emission is additive, the shadow and the
// optically thick gas occlude what is behind them.
// Output contract (pipeline.mjs): uHdr = 1 -> linear light that may exceed 1;
// the present pass applies exposure, the tone curve and dither once. uHdr = 0
// (8-bit scene) -> its own hue-preserving soft curve plus dither, as before.
// ---------------------------------------------------------------------------
export const HOLE_EXTENT = .8;
// Linear brightness of the hole in HDR mode (see the output contract above).
export const HOLE_HDR_LEVEL = .8;
const holeFragment = `
precision highp float;
varying vec2 vUV;
uniform vec4 uColor;
uniform float uTime;uniform float uTide;uniform float uIntensity;
uniform vec3 uHot;uniform vec3 uMid;uniform vec3 uCool;uniform vec3 uRing;uniform vec3 uGlow;
uniform float uTilt;uniform float uOuter;uniform float uLens;uniform float uRingSharp;
uniform float uTurb;uniform float uFlow;uniform float uBeam;uniform float uStreaks;
uniform float uDetail;uniform float uPixel;uniform float uHdr;
const float RS=.35;
const float RIN=.372;
const float TAU=6.2831853;
const float HDR_LEVEL=${HOLE_HDR_LEVEL.toFixed(3)};
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
// Value noise that tiles every period cells in x (the orbital direction).
float tnoise(vec2 p,float period){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  float x0=mod(i.x,period),x1=mod(i.x+1.,period);
  return mix(mix(hash(vec2(x0,i.y)),hash(vec2(x1,i.y)),f.x),mix(hash(vec2(x0,i.y+1.)),hash(vec2(x1,i.y+1.)),f.x),f.y);
}
float fbm(vec2 q,float period){
  float v=0.,amp=.5,sum=0.;
  for(int i=0;i<4;i++){
    if(float(i)>=uDetail)break;
    v+=amp*tnoise(q,period);sum+=amp;
    q=q*2.+vec2(0.,1.7);period*=2.;amp*=.5;
  }
  return v/sum;
}
// Plasma brightness at disk radius R, orbital angle a (already rotated), seed s.
float gas(float R,float a,vec2 s){
  float P=max(3.,floor(5.*uTurb+.5));
  vec2 q=vec2(a/TAU*P,log(R/RIN)*11.*uTurb)+s;
  q.x+=.6*(tnoise(q*vec2(1.,.35)+s.yx,P)-.5);
  float n=fbm(q,P);
  return smoothstep(.22,.88,n);
}
// Emission of the disk at radius R (in its own plane), azimuth th (0 right,
// +pi/2 far side, pi left). The disk is wide in its plane; the caller fades it
// out by screen radius before the first scoring lane. Density goes to dens.
const float RFAR=.8;
vec3 disk(float R,float th,out float dens){
  dens=0.;
  if(R<RS||R>RFAR)return vec3(0.);
  float x=clamp((R-RIN)/(RFAR-RIN),0.,1.);
  float edge=smoothstep(RIN-.004,RIN+.012,R);
  float profile=edge*pow(RIN/R,3.)*(1.-smoothstep(.4,1.,x));
  // Keplerian shear, bounded: rigid spin plus a sheared part that resets every T
  // seconds under a cross-fade, so filaments stay spirals instead of rings.
  float t=uTime*uFlow;
  float omega=.42*pow(RIN/R,1.5);
  float spin=.3*t;
  const float T=7.;
  float ph=t/T,f1=fract(ph),f2=fract(ph+.5);
  float w=abs(2.*f1-1.);
  float g1=gas(R,th+spin+(omega-.3)*T*f1,vec2(floor(ph)*3.1,0.));
  float g2=gas(R,th+spin+(omega-.3)*T*f2,vec2(floor(ph+.5)*3.1+1.3,5.));
  float g=mix(g1,g2,w);
  // Infall streaks: thin spiral filaments drifting inward.
  float sa=th+spin+2.2*log(R/RIN);
  float streak=pow(tnoise(vec2(sa/TAU*48.,log(R)*5.-uTime*.55),48.),7.)*uStreaks;
  // Plunging region between the inner edge and the shadow: faint streams.
  float plunge=(1.-edge)*smoothstep(RS,RIN,R)*(.25+1.6*streak);
  float lum=profile*(.12+2.4*g*g+2.*streak)+plunge*.6;
  vec3 col=mix(uHot,uMid,smoothstep(0.,.16,x));
  col=mix(col,uCool,smoothstep(.16,.75,x));
  // Doppler beaming: line-of-sight speed of gas orbiting so the left approaches.
  float sinI=sqrt(max(0.,1.-uTilt*uTilt));
  float beta=uBeam*.55*sqrt(RIN/R);
  float los=-cos(th)*sinI*beta;
  float D=1./max(.25,1.-los);
  lum*=min(pow(D,2.6),2.2);
  float peak=max(col.r,max(col.g,col.b));
  col=mix(col,vec3(.82,.9,1.)*peak,clamp((D-1.)*.9,0.,.55));
  col*=mix(vec3(1.),vec3(1.,.78,.62),clamp((1.-D)*1.4,0.,.6));
  dens=clamp(profile*(.3+g)*1.3,0.,1.);
  return col*lum;
}
void main(){
  vec2 p=vec2(vUV.x,-vUV.y);
  float rho=length(p);
  float aa=max(uPixel,.0006)*1.2;
  float tide=1.+.5*uTide;
  vec2 dir=p/max(rho,1e-4);
  // Approaching side (left) of everything glows a little more.
  float side=1.-.5*uBeam*dir.x;
  // 1. Halo: the hot inner disk lighting the surrounding gas.
  float e=max(rho-RS,0.);
  float halo=(.7*exp(-e*20.)+.3*exp(-e*6.))*(1.-smoothstep(.5,.78,rho));
  vec3 back=uGlow*halo*side*.6;
  // 2. Photon ring: a thin, sharp ring and a softer companion.
  float wr=max(.0042/uRingSharp,uPixel*.85);
  float ring=exp(-pow((rho-RS*1.012)/wr,2.))*(.9+.55*uRingSharp)+.22*exp(-pow((rho-RS*1.03)/.014,2.));
  back+=uRing*ring*side*(.8+.4*uTide);
  float farDens=0.,nearDens=0.;
  vec3 front=vec3(0.);
  // Screen-space fade: no disk light reaches the first scoring lane.
  float laneFade=1.-smoothstep(uOuter-${LANE_FADE},uOuter,rho);
  if(rho<uOuter){
    if(p.y>=0.){
      // 3. Far side, lensed up and over the shadow.
      float a=uLens*p.y,s=rho*rho/(rho*rho+a);
      vec2 b=p*s;
      vec2 d=vec2(b.x,b.y/uTilt);
      back+=disk(length(d),atan(d.y,d.x),farDens)*laneFade;
      farDens*=laneFade;
    }else{
      // 4. Near side, straight onto the plane, in front of the shadow.
      vec2 d=vec2(p.x,p.y/uTilt);
      front=disk(length(d),atan(d.y,d.x),nearDens)*laneFade;
      nearDens*=laneFade;
      // 5. Secondary image of the far side wrapping under the shadow.
      float w2=.026;
      float k=(rho-RS*1.01)/w2;
      if(k>0.&&k<1.){
        float d2;
        vec3 sec=disk(mix(RIN,.75,k),atan(-p.y,p.x),d2);
        back+=sec*.55*smoothstep(0.,.35,-dir.y)*(1.-k);
      }
    }
  }
  float shadow=1.-smoothstep(RS-aa,RS+aa,rho);
  back*=1.-shadow;
  farDens*=1.-shadow;
  vec3 col=(back+front)*uIntensity*tide;
  float alpha=max(shadow,max(nearDens*.85,farDens*.7));
  if(uHdr>.5){
    // Linear light, calibrated so mid-bright gas lands where the 8-bit curve
    // below puts it once the present pass's shoulder has rolled it off.
    col*=HDR_LEVEL;
  }else{
    // Hue-preserving soft shoulder: bright gas stays amber (or blue, or green)
    // instead of clipping to white; only the hottest cores bleach toward white.
    float peak=max(col.r,max(col.g,col.b));
    col*=(1.-exp(-peak*1.25))/max(peak,1e-4);
    col=mix(col,vec3(1.),clamp((peak-1.6)*.18,0.,.35));
    // Ordered (Bayer-like) plus hash dither breaks 8-bit banding in the halo.
    col+=(hash(gl_FragCoord.xy+fract(uTime*7.31)*97.)-.5)/180.;
    col=max(col,0.);
  }
  gl_FragColor=vec4(col*uColor.rgb,alpha*uColor.a);
}`;

// detail: octaves of turbulence (1 cheap .. 4 full). ratio: device pixels per CSS pixel.
export function createHoleMesh(camera, theme, { ratio = 2, detail = 4 } = {}) {
  const { cx, cy, r } = camera, e = HOLE_EXTENT;
  const geometry = quad(cx - r * e, cy - r * e, cx + r * e, cy + r * e, -e, -e, e, e);
  const vec3 = value => ({ value: new Float32Array(value), type: 'vec3<f32>' });
  const f32 = value => ({ value, type: 'f32' });
  const shader = Shader.from({ gl: { vertex: meshVertex, fragment: holeFragment }, resources: { hole: {
    uTime: f32(0), uTide: f32(0), uIntensity: f32(.85),
    uHot: vec3(theme.disk[0]), uMid: vec3(theme.disk[1]), uCool: vec3(theme.disk[2]),
    uRing: vec3(theme.ring), uGlow: vec3(theme.glow),
    uTilt: f32(theme.tilt), uOuter: f32(theme.outer), uLens: f32(lensStrength(theme.tilt)),
    uRingSharp: f32(theme.ringSharpness), uTurb: f32(theme.turbulence), uFlow: f32(theme.flow),
    uBeam: f32(theme.beam), uStreaks: f32(theme.streaks), uDetail: f32(detail),
    uPixel: f32(1 / (r * ratio)), uHdr: f32(0),
  } } });
  const mesh = new Mesh({ geometry, shader });
  const u = shader.resources.hole.uniforms;
  const set3 = (target, value) => { target[0] = value[0]; target[1] = value[1]; target[2] = value[2]; };
  return { mesh,
    update(time, tide, intensity = .85) { u.uTime = time; u.uTide = tide; u.uIntensity = intensity; },
    setTheme(t) {
      set3(u.uHot, t.disk[0]); set3(u.uMid, t.disk[1]); set3(u.uCool, t.disk[2]); set3(u.uRing, t.ring); set3(u.uGlow, t.glow);
      u.uTilt = t.tilt; u.uOuter = t.outer; u.uLens = lensStrength(t.tilt); u.uRingSharp = t.ringSharpness;
      u.uTurb = t.turbulence; u.uFlow = t.flow; u.uBeam = t.beam; u.uStreaks = t.streaks;
    },
    setDetail(octaves) { u.uDetail = octaves; },
    // Exposure belongs to the present pass; only the HDR switch matters here.
    setOutput({ hdr = false } = {}) { u.uHdr = hdr ? 1 : 0; },
    destroy() { mesh.destroy(); geometry.destroy(true); shader.destroy(); } };
}

// A flickering plasma plume: white-hot core, cyan body, blue tips.
const flameFragment = `
precision highp float;
varying vec2 vUV;
uniform float uTime;uniform float uAlpha;uniform vec3 uTint;
${noise}
void main(){
  float x=vUV.x,y=vUV.y;
  float n=vnoise(vec2(x*7.-uTime*22.,y*2.5+uTime*3.))*.6+vnoise(vec2(x*15.-uTime*35.,y*5.))*.4;
  float w=mix(.95,.1,pow(x,.75))*(.82+.36*n);
  float body=1.-smoothstep(w*.5,w,abs(y));
  float fade=pow(1.-x,1.3)*smoothstep(-.02,.08,x);
  float core=(1.-smoothstep(0.,w*.38,abs(y)))*pow(1.-x,3.2);
  vec3 color=mix(uTint*vec3(.4,.6,1.),uTint,body)*body*fade+vec3(1.)*core;
  float alpha=clamp(body*fade*(.5+.5*n)+core,0.,1.)*uAlpha;
  gl_FragColor=vec4(color*alpha,alpha);
}`;

export function createFlameMesh() {
  const geometry = quad(0, -.5, 1, .5, 0, -1, 1, 1);
  const shader = Shader.from({ gl: { vertex: meshVertex, fragment: flameFragment }, resources: { flame: {
    uTime: { value: 0, type: 'f32' }, uAlpha: { value: 1, type: 'f32' },
    uTint: { value: new Float32Array([.35, .95, 1]), type: 'vec3<f32>' },
  } } });
  const mesh = new Mesh({ geometry, shader }); mesh.blendMode = 'add';
  const u = shader.resources.flame.uniforms;
  return { mesh, update(time, alpha, tint) {
    u.uTime = time; u.uAlpha = alpha; if (tint) { u.uTint[0] = tint[0]; u.uTint[1] = tint[1]; u.uTint[2] = tint[2]; }
  }, destroy() { mesh.destroy(); geometry.destroy(true); shader.destroy(); } };
}
