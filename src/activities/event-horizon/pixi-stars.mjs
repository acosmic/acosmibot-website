// Deep starfield: depth behind the game's existing star sprites.
//
// The look: three parallax depths of tiny, slightly coloured stars (the far ones
// barely move, the nearer ones drift and shift with camera shake), a handful of
// bright stars with soft halos and four-point diffraction spikes, and three
// distant spiral galaxies (they used to be painted into the baked nebula). The
// background lens filter bends all of it around the hole.
//
// Cost model: one instanced draw call; each star is a quad whose position,
// twinkle and shape come from static per-star numbers and a time uniform.
// A tier change only changes `instanceCount` (bright stars and galaxies are
// stored first so they survive every budget).
import { Geometry, Mesh, Shader } from 'pixi.js';
import { TIER_FEATURES, tierFeatures } from './pipeline.mjs';

// Dim stars per tier (pipeline.mjs, features.stars).
export const STAR_BUDGET = Object.freeze(Object.fromEntries(Object.entries(TIER_FEATURES).map(([tier, f]) => [tier, f.stars])));
export const BRIGHT_STARS = 14, GALAXIES = 3;
export function starBudget(tier) {
  const dim = tierFeatures(tier).stars;
  return dim ? dim + BRIGHT_STARS + GALAXIES : 0;
}
const CAPACITY = Math.max(...Object.values(STAR_BUDGET)) + BRIGHT_STARS + GALAXIES;

// aStar: x, y (0..1 of the screen), size (CSS px), kind + random (kind 0 dim, 1 bright, 2 galaxy).
// aLook: depth (0 far .. 1 near), twinkle phase, colour pick, rotation.
const vertex = `
precision highp float;
attribute vec2 aCorner;attribute vec4 aStar;attribute vec4 aLook;
uniform mat3 uProjectionMatrix;uniform mat3 uWorldTransformMatrix;uniform mat3 uTransformMatrix;
uniform vec2 uScreen;uniform float uTime;uniform vec2 uOffset;uniform float uMotion;
uniform vec3 uStar0;uniform vec3 uStar1;uniform vec3 uStar2;
varying vec2 vLocal;varying vec3 vColor;varying float vKind;
void main(){
  float kind=floor(aStar.w),rnd=fract(aStar.w);
  float depth=aLook.x;
  // Same slow leftward drift as the sprite stars, scaled by depth; wraps around.
  float margin=aStar.z*2.;
  float span=uScreen.x+margin*2.;
  float x=mod(aStar.x*span-uTime*uMotion*(.4+depth*3.2),span)-margin;
  vec2 pos=vec2(x,aStar.y*uScreen.y)+uOffset*(.08+depth*.35);
  float c=cos(aLook.w),s=sin(aLook.w);
  vec2 corner=aCorner*aStar.z*.5;
  if(kind>1.5)corner=mat2(c,s,-s,c)*(corner*vec2(1.,.45));
  vec3 projected=uProjectionMatrix*uWorldTransformMatrix*uTransformMatrix*vec3(pos+corner,1.);
  gl_Position=vec4(projected.xy,0.,1.);
  vLocal=aCorner;vKind=kind;
  vec3 col=aLook.z<.55?uStar0:aLook.z<.85?uStar1:uStar2;
  col=mix(vec3(1.),col,.75);
  float twinkle=1.-uMotion*.35*(.5+.5*sin(uTime*(.8+rnd*2.6)+aLook.y*40.));
  float bright=kind<.5?mix(.18,.7,rnd*rnd)*mix(.6,1.,depth):kind<1.5?1.:.55;
  vColor=col*bright*(kind<1.5?twinkle:1.);
}`;

const fragment = `
precision highp float;
varying vec2 vLocal;varying vec3 vColor;varying float vKind;
uniform vec4 uColor;uniform float uDim;
void main(){
  float d=length(vLocal);
  float a;
  if(vKind<.5){
    a=exp(-d*d*9.);
  }else if(vKind<1.5){
    // Core, soft halo and four diffraction spikes.
    vec2 q=abs(vLocal);
    float spikes=exp(-q.x*55.)*exp(-q.y*4.5)+exp(-q.y*55.)*exp(-q.x*4.5);
    a=exp(-d*d*260.)*1.6+exp(-d*d*28.)*.35+spikes*.55;
  }else{
    // A distant spiral galaxy: bright bulge, two dusty arms.
    float r=d,ang=atan(vLocal.y,vLocal.x);
    float arms=.5+.5*sin(2.*ang-log(r+.02)*5.);
    a=(exp(-r*r*60.)*1.2+exp(-r*4.5)*(.25+.55*arms*arms))*(1.-smoothstep(.75,1.,r))*.7;
  }
  a*=(1.-smoothstep(.8,1.,d))*uDim;
  gl_FragColor=vec4(vColor*a,0.)*uColor.a;
}`;

function starData(random) {
  const star = new Float32Array(CAPACITY * 4), look = new Float32Array(CAPACITY * 4);
  for (let i = 0; i < CAPACITY; i++) {
    const kind = i < GALAXIES ? 2 : i < GALAXIES + BRIGHT_STARS ? 1 : 0;
    const depth = kind === 2 ? 0 : kind === 1 ? .3 + random() * .5 : Math.pow(random(), 1.6);
    star[i * 4] = random(); star[i * 4 + 1] = random();
    star[i * 4 + 2] = kind === 2 ? 70 + random() * 50 : kind === 1 ? 26 + random() * 26 : 2.2 + depth * 2.4 + random() * 1.2;
    star[i * 4 + 3] = kind + Math.min(.999, random());
    look[i * 4] = depth; look[i * 4 + 1] = random(); look[i * 4 + 2] = random(); look[i * 4 + 3] = random() * Math.PI;
  }
  return { star, look };
}

export function createStars({ width, height, theme, tier = 'high', reduced = false, random = Math.random }) {
  const { star, look } = starData(random);
  const geometry = new Geometry({
    attributes: {
      aCorner: { buffer: new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), format: 'float32x2' },
      aStar: { buffer: star, format: 'float32x4', instance: true },
      aLook: { buffer: look, format: 'float32x4', instance: true },
    },
    indexBuffer: new Uint16Array([0, 1, 2, 0, 2, 3]),
    instanceCount: Math.max(1, starBudget(tier)),
  });
  const f32 = value => ({ value, type: 'f32' });
  const vec3 = value => ({ value: new Float32Array(value), type: 'vec3<f32>' });
  const shader = Shader.from({ gl: { vertex, fragment }, resources: { stars: {
    uScreen: { value: new Float32Array([width, height]), type: 'vec2<f32>' },
    uTime: f32(0), uOffset: { value: new Float32Array(2), type: 'vec2<f32>' }, uMotion: f32(reduced ? 0 : 1),
    uStar0: vec3(theme.stars[0]), uStar1: vec3(theme.stars[1]), uStar2: vec3(theme.stars[2]),
    uDim: f32(1),
  } } });
  const mesh = new Mesh({ geometry, shader });
  mesh.blendMode = 'add';
  const u = shader.resources.stars.uniforms;
  let count = starBudget(tier);
  mesh.visible = count > 0;
  return {
    mesh,
    get count() { return mesh.visible ? count : 0; },
    setTier(next) {
      count = starBudget(next);
      mesh.visible = count > 0;
      if (count > 0) geometry.instanceCount = count;
    },
    update(time, { offset, dim = 0 } = {}) {
      if (!mesh.visible) return;
      u.uTime = time; u.uDim = 1 - dim;
      if (offset && !reduced) { u.uOffset[0] = offset.x; u.uOffset[1] = offset.y; }
    },
    setTheme(t) {
      for (const [key, value] of [['uStar0', t.stars[0]], ['uStar1', t.stars[1]], ['uStar2', t.stars[2]]])
        for (let i = 0; i < 3; i++) u[key][i] = value[i];
    },
    // Output contract (pipeline.mjs): faint additive light, never above 1;
    // exposure and the tone curve belong to the present pass.
    setOutput() {},
    destroy() { mesh.destroy(); geometry.destroy(true); shader.destroy(); },
  };
}
