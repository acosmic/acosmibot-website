// Procedural GPU meshes: the cinematic black hole and the thruster flame.
// Both are retained geometry with uniforms only; nothing uploads per frame.
import { Geometry, Mesh, Shader } from 'pixi.js';
import { lensStrength, LANE_FADE } from './sectors.mjs';
import { QUIET_Y, RIM_RADIUS, SPOT_SIGMA, PROMINENCE_GLOW, PROMINENCE_REACH, RIPPLE_GLOW, whitePalette } from './hole-weather.mjs';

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
// Exported for tests (hole-weather.test.mjs checks every event term is lane-faded).
export const holeFragment = `
precision highp float;
varying vec2 vUV;
uniform vec4 uColor;
uniform float uTime;uniform float uTide;uniform float uIntensity;
uniform vec3 uHot;uniform vec3 uMid;uniform vec3 uCool;uniform vec3 uRing;uniform vec3 uGlow;
uniform float uTilt;uniform float uOuter;uniform float uLens;uniform float uRingSharp;
uniform float uTurb;uniform float uFlow;uniform float uBeam;uniform float uStreaks;
uniform float uDetail;uniform float uPixel;uniform float uHdr;
// Weather (hole-weather.mjs): band motion, second band and events. uFx: 1 = events
// with cheaper detail (medium), 2 = full. Low tier never draws this mesh.
uniform float uRoll;uniform float uFalloff;uniform float uGain;uniform float uFlare;uniform float uFx;
uniform vec4 uGust;uniform vec4 uBand2;uniform vec4 uBand2B;
uniform vec4 uProm;uniform vec4 uPromB;uniform vec4 uSpot;uniform vec4 uSpotG;uniform vec4 uRipple;
// White-hole courses (0..1, cross-faded): a luminous core that streams light out.
uniform float uWhite;
// Lowest screen y of the text drawn inside the shadow (hole units; lower on small screens).
uniform float uQuietY;
const float RS=.35;
const float RIN=.372;
const float TAU=6.2831853;
const float PI=3.14159265;
float wrapA(float a){return mod(a+PI,TAU)-PI;}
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
  // The band breathes: its radial falloff (how far it spreads) drifts slowly.
  float profile=edge*pow(RIN/R,uFalloff)*(1.-smoothstep(.4,1.,x));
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
  float streak=pow(tnoise(vec2(sa/TAU*48.,log(R)*5.-uTime*(.55+.9*uWhite)),48.),7.)*uStreaks*(1.+.6*uWhite);
  // Plunging region between the inner edge and the shadow: faint streams.
  float plunge=(1.-edge)*smoothstep(RS,RIN,R)*(.25+1.6*streak);
  float lum=profile*(.12+2.4*g*g+2.*streak)+plunge*.6;
  // Weather: brighter and darker clumps travel along the disk at their own pace.
  // Two interfering waves (cheap trig, no noise lookups) so the clumps drift and
  // change shape instead of marching in step.
  if(uGust.y>0.){
    float lr=log(R/RIN);
    float gq=.6*sin(2.*th+uGust.x+lr*3.)+.4*sin(3.*th-1.37*uGust.x+lr*5.+uGust.z*6.);
    lum*=1.+uGust.y*gq;
  }
  // Event: a hotspot orbiting with the gas, shearing out into a trailing arc.
  float spot=0.;
  if(uSpot.z>0.){
    float dr=(R-uSpot.x)/${SPOT_SIGMA};
    float sa2=wrapA(th-uSpot.y)*R;
    float along=sa2<0.?exp(-sa2*sa2*5000.):exp(-sa2/uSpot.w);
    spot=uSpot.z*exp(-dr*dr)*along*edge;
    lum+=spot*(.7+.6*g);
  }
  lum*=uGain*(1.+1.2*uFlare);
  vec3 col=mix(uHot,uMid,smoothstep(0.,.16,x));
  col=mix(col,uCool,smoothstep(.16,.75,x));
  // The hotspot burns whiter than the gas around it.
  col=mix(col,vec3(1.),clamp(spot*.12,0.,.55));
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
  float ang=atan(p.y,p.x);
  // Approaching side (left) of everything glows a little more.
  float side=1.-.5*uBeam*dir.x;
  // Screen-space fade: no disk or event light reaches the first scoring lane.
  float laneFade=1.-smoothstep(uOuter-${LANE_FADE},uOuter,rho);
  // Inside the shadow, above QUIET_Y, sits text: extra light there is dimmed.
  float inShadow=1.-smoothstep(RS-.012,RS+.004,rho);
  float column=1.-smoothstep(.26,.34,abs(p.x));
  float quiet=mix(1.,mix(.18,1.,smoothstep(uQuietY+.035,uQuietY-.035,p.y)),inShadow*column);
  // 1. Halo: the hot inner disk lighting the surrounding gas (a white hole radiates more).
  float e=max(rho-RS,0.);
  float halo=(.7*exp(-e*20.)+.3*exp(-e*6.))*(1.-smoothstep(.5,.78,rho));
  vec3 back=uGlow*halo*side*.6*(1.+1.4*uFlare+.8*uWhite);
  // 2. Photon ring: a thin, sharp ring and a softer companion.
  float wr=max(.0042/uRingSharp,uPixel*.85);
  float ring=exp(-pow((rho-RS*1.012)/wr,2.))*(.9+.55*uRingSharp)+.22*exp(-pow((rho-RS*1.03)/.014,2.));
  // Event: brightness running around the photon ring from an origin, both ways.
  if(uRipple.z>0.){
    float d1=wrapA(ang-uRipple.x-uRipple.y)/uRipple.w,d2=wrapA(ang-uRipple.x+uRipple.y)/uRipple.w;
    float wave=uRipple.z*(exp(-d1*d1)+exp(-d2*d2));
    ring*=1.+wave;
    back+=mix(uRing,vec3(1.),.35)*wave*1.1*exp(-pow((rho-${RIPPLE_GLOW.radius.toFixed(5)})/${RIPPLE_GLOW.sigma.toFixed(4)},2.))*laneFade;
  }
  back+=uRing*ring*side*(.8+.4*uTide);
  // White hole: soft streamers flowing outward from the rim, fading before the lanes.
  if(uWhite>0.){
    float flow=tnoise(vec2(ang/TAU*36.,log(max(rho,RS)/RS)*7.-uTime*.9),36.);
    float rays=(.35+1.3*flow*flow)*exp(-e*16.)*smoothstep(RS-.004,RS+.01,rho);
    back+=mix(uGlow,vec3(1.),.5)*rays*uWhite*.55*laneFade;
  }
  // Event: a prominence. A soft loop of plasma arcs up from the rim and falls back.
  if(uProm.w>0.){
    vec2 c=vec2(cos(uProm.x),sin(uProm.x));
    vec2 q=p-c*${RIM_RADIUS.toFixed(5)};
    float qt=dot(q,vec2(-c.y,c.x)),qn=dot(q,c);
    float a=uProm.y,b=max(uProm.z,.002);
    float d=(length(vec2(qt/a,qn/b))-1.)*min(a,b);
    float w=uPromB.x;
    if(abs(d)<w*${PROMINENCE_REACH.toFixed(2)}&&qn>-.01){
      float along=atan(qn,qt*b/a);
      float core;
      if(uPromB.w>.5){
        // Two strands twisting around each other, knotted with brighter and darker plasma.
        float tw=along*6.+uPromB.z*1.3;
        float o1=d-w*.85*sin(tw),o2=d-w*.85*sin(tw+2.4);
        float knots=.45+1.1*tnoise(vec2(along*9.-uPromB.z*.8,uPromB.z*.15),64.);
        core=max(exp(-o1*o1/(w*w*.36)),.8*exp(-o2*o2/(w*w*.36)))*knots;
      }else core=exp(-d*d/(w*w));
      // Plasma is densest where the loop meets the rim.
      core*=1.+.7*pow(abs(cos(along)),4.);
      float glow=.3*exp(-d*d/(w*w*${(PROMINENCE_GLOW * PROMINENCE_GLOW).toFixed(2)}));
      // Falling back, the top of the loop empties first.
      float drain=mix(1.,pow(abs(cos(along)),.8),uPromB.y);
      float foot=smoothstep(-.006,.006,qn);
      back+=mix(mix(uHot,uRing,.35),vec3(1.),.2)*(core+glow)*drain*foot*uProm.w*laneFade;
    }
  }
  float farDens=0.,nearDens=0.;
  vec3 front=vec3(0.);
  // Precession: the disk's axis rolls a little; the disk is drawn in its own frame.
  float cr=cos(uRoll),sr=sin(uRoll);
  vec2 pd=vec2(cr*p.x+sr*p.y,cr*p.y-sr*p.x);
  if(rho<uOuter){
    if(pd.y>=0.){
      // 3. Far side, lensed up and over the shadow.
      float a=uLens*pd.y,s=rho*rho/(rho*rho+a);
      vec2 b=pd*s;
      vec2 d=vec2(b.x,b.y/uTilt);
      back+=disk(length(d),atan(d.y,d.x),farDens)*laneFade;
      farDens*=laneFade;
    }else{
      // 4. Near side, straight onto the plane, in front of the shadow.
      vec2 d=vec2(pd.x,pd.y/uTilt);
      front=disk(length(d),atan(d.y,d.x),nearDens)*laneFade;
      nearDens*=laneFade;
      // 5. Secondary image of the far side wrapping under the shadow.
      float w2=.026;
      float k=(rho-RS*1.01)/w2;
      if(k>0.&&k<1.){
        float d2;
        vec3 sec=disk(mix(RIN,.75,k),atan(-pd.y,pd.x),d2);
        back+=sec*.55*smoothstep(0.,.35,-pd.y/max(rho,1e-4))*(1.-k);
      }
    }
    // The hotspot's knot of light, a soft glow at its image (in front of the shadow).
    if(uSpotG.w>0.){
      vec2 ds=p-uSpotG.xy;
      front+=mix(uHot,vec3(1.),.5)*uSpotG.w*exp(-dot(ds,ds)/(uSpotG.z*uSpotG.z))*laneFade*quiet;
    }
    // Second band: a fainter ring of gas at another tilt that forms, lives a
    // while and dissolves back into clumps. Its far half passes behind the hole.
    if(uBand2.w>0.){
      float c2=cos(uBand2.y),s2=sin(uBand2.y);
      vec2 q=vec2(c2*p.x+s2*p.y,c2*p.y-s2*p.x);
      float k=(length(vec2(q.x,q.y/uBand2.x))-uBand2.z)/uBand2B.x;
      if(abs(k)<3.){
        float th2=atan(q.y/uBand2.x,q.x);
        float n=.62,form=1.;
        if(uFx>1.5){
          n=tnoise(vec2(th2/TAU*9.+uBand2B.z,k*.3+uBand2B.z*.5),9.);
          form=smoothstep(uBand2B.y,uBand2B.y+.3,n);
        }
        float lum2=exp(-k*k)*(.45+.9*n)*form*uBand2.w*(1.-.45*uBeam*cos(th2));
        vec3 c=mix(uMid,uHot,.4)*lum2*laneFade*uGain;
        if(q.y<0.)front+=c*quiet;else back+=c;
      }
    }
  }
  float shadow=1.-smoothstep(RS-aa,RS+aa,rho);
  back*=1.-shadow;
  farDens*=1.-shadow;
  // White hole: the shadow becomes a luminous core. Bright pale limb and a glowing
  // lower bowl; the upper part and the middle, where the title and callouts are
  // drawn, stay a deep translucent blue so light text keeps its contrast.
  if(uWhite>0.){
    float rr=clamp(rho/RS,0.,1.);
    float textZone=smoothstep(-.12,.06,p.y);
    float limb=pow(rr,8.)*mix(1.5,.18,textZone);
    float bowl=1.2*smoothstep(-.1,-.34,p.y)*(1.-.4*rr);
    float swirl=tnoise(vec2(ang/TAU*6.+uTime*.02,rho*9.-uTime*.3),6.);
    // Saturated blue reads luminous at a low relative luminance, so the text zone
    // can glow (about .1 luminance after tone mapping) and white text stays legible.
    // The callouts' column, down to the quiet line, stays deep blue (phones draw the
    // text further down the disc).
    float textCol=column*smoothstep(uQuietY-.07,uQuietY+.01,p.y);
    float coreL=(.3+.12*swirl+limb+bowl*(1.-.8*textCol))*(1.+.5*uFlare);
    vec3 deep=mix(vec3(.28,.46,1.),uGlow,.3);
    vec3 pale=mix(uRing,vec3(1.),.4);
    back+=mix(deep,pale,smoothstep(.35,1.3,coreL))*coreL*shadow*uWhite;
  }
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
  const vec4 = value => ({ value: new Float32Array(value), type: 'vec4<f32>' });
  const f32 = value => ({ value, type: 'f32' });
  const shader = Shader.from({ gl: { vertex: meshVertex, fragment: holeFragment }, resources: { hole: {
    uTime: f32(0), uTide: f32(0), uIntensity: f32(.85),
    uHot: vec3(theme.disk[0]), uMid: vec3(theme.disk[1]), uCool: vec3(theme.disk[2]),
    uRing: vec3(theme.ring), uGlow: vec3(theme.glow),
    uTilt: f32(theme.tilt), uOuter: f32(theme.outer), uLens: f32(lensStrength(theme.tilt)),
    uRingSharp: f32(theme.ringSharpness), uTurb: f32(theme.turbulence), uFlow: f32(theme.flow),
    uBeam: f32(theme.beam), uStreaks: f32(theme.streaks), uDetail: f32(detail),
    uPixel: f32(1 / (r * ratio)), uHdr: f32(0),
    uQuietY: f32(QUIET_Y), uRoll: f32(0), uFalloff: f32(3), uGain: f32(1), uFlare: f32(0), uFx: f32(2), uWhite: f32(0),
    uGust: vec4([0, 0, 0, 0]), uBand2: vec4([.45, 0, .4, 0]), uBand2B: vec4([.015, 1, 0, 0]),
    uProm: vec4([0, .04, 0, 0]), uPromB: vec4([.006, 0, 0, 0]), uSpot: vec4([.4, 0, 0, .04]), uSpotG: vec4([0, 0, .017, 0]), uRipple: vec4([0, 0, 0, .3]),
  } } });
  const mesh = new Mesh({ geometry, shader });
  const u = shader.resources.hole.uniforms;
  const set3 = (target, value) => { target[0] = value[0]; target[1] = value[1]; target[2] = value[2]; };
  const set4 = (target, value) => { target[0] = value[0]; target[1] = value[1]; target[2] = value[2]; target[3] = value[3]; };
  const mix3 = (target, a, b, k) => { for (let i = 0; i < 3; i++) target[i] = a[i] + (b[i] - a[i]) * k; };
  let current = theme, white = 0, pale = whitePalette(theme);
  // Colours cross-fade toward the white-hole palette (uniforms only).
  function colours() {
    const t = current;
    mix3(u.uHot, t.disk[0], pale.disk[0], white); mix3(u.uMid, t.disk[1], pale.disk[1], white); mix3(u.uCool, t.disk[2], pale.disk[2], white);
    mix3(u.uRing, t.ring, pale.ring, white); mix3(u.uGlow, t.glow, pale.glow, white);
  }
  return { mesh,
    update(time, tide, intensity = .85) { u.uTime = time; u.uTide = tide; u.uIntensity = intensity; },
    setTheme(t) {
      current = t; pale = whitePalette(t); colours();
      u.uTilt = t.tilt; u.uOuter = t.outer; u.uLens = lensStrength(t.tilt); u.uRingSharp = t.ringSharpness;
      u.uTurb = t.turbulence; u.uFlow = t.flow; u.uBeam = t.beam; u.uStreaks = t.streaks;
    },
    // White-hole look, 0 (black hole) .. 1.
    setWhite(k) { if (k === white) return; white = k; u.uWhite = k; colours(); },
    // Band motion and events from hole-weather.mjs (uniforms only).
    setWeather(w, fx) {
      u.uTilt = w.tilt; u.uLens = w.lens; u.uRoll = w.roll; u.uFalloff = w.falloff; u.uGain = w.gain; u.uFlare = w.flare; u.uFx = fx;
      set4(u.uGust, w.gust); set4(u.uBand2, w.band2); set4(u.uBand2B, w.band2b);
      set4(u.uProm, w.prom); set4(u.uPromB, w.promb); set4(u.uSpot, w.spot); set4(u.uSpotG, w.spotGlow); set4(u.uRipple, w.ripple);
    },
    // Where the in-hole text ends (pixi-hole.mjs derives it from the camera).
    setQuiet(y) { u.uQuietY = y; },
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
