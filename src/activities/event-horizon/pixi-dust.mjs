// GPU dust: tens of thousands of specks spiralling into the black hole.
//
// The look: a faint, glittering haze of matter drifting inward across the whole
// scene, too small and dim to compete with hazards out in the lanes, then
// heating up, brightening and stretching into short streaks as it falls toward
// the accretion disk, where it flattens into the disk's plane and vanishes.
//
// Cost model: one instanced draw call. Every speck is a 4-vertex quad whose
// motion is computed entirely in the vertex shader from four static per-speck
// numbers and one phase uniform. JavaScript does O(1) work per frame. The
// buffer is sized once for the largest budget; a tier change only changes
// `instanceCount`.
import { Geometry, Mesh, Shader } from 'pixi.js';
import { TIER_FEATURES, tierFeatures } from './pipeline.mjs';

// Specks per quality tier (pipeline.mjs, features.dust). Unknown tiers get the high budget.
export const DUST_BUDGET = Object.freeze(Object.fromEntries(Object.entries(TIER_FEATURES).map(([tier, f]) => [tier, f.dust])));
// The budgets are for a 1280x800 view; smaller screens get proportionally fewer
// specks (never under 30%) so a phone is not carpeted in dust.
export function dustBudget(tier, reduced = false, area = 1280 * 800) {
  if (reduced) return 0;
  const base = tierFeatures(tier).dust;
  return Math.round(base * Math.min(1, Math.max(.3, area / (1280 * 800))));
}
const CAPACITY = Math.max(...Object.values(DUST_BUDGET));

const vertex = `
precision highp float;
attribute vec2 aCorner;
attribute vec4 aSeed;
uniform mat3 uProjectionMatrix;uniform mat3 uWorldTransformMatrix;uniform mat3 uTransformMatrix;
uniform vec2 uCenter;uniform float uR;uniform float uPhase;uniform float uTilt;uniform float uSize;
varying vec2 vLocal;varying float vAlpha;varying float vHeat;
void main(){
  float r0=aSeed.x,th0=aSeed.y,rnd=aSeed.w;
  // Each speck lives 12-28 s: a slow drift for most of it, then a fast plunge.
  float rate=mix(.036,.083,fract(rnd*7.13));
  float life=fract(uPhase*rate+aSeed.z);
  const float REND=.355;
  float R=REND+(r0-REND)*pow(1.-life,.62);
  // Orbit (inner matter laps outer matter) plus the inspiral twist.
  float th=th0-uPhase*.05*pow(R,-1.5)-1.3*(1./R-1./r0);
  vec2 dir=vec2(cos(th),sin(th));
  // Close to the hole the specks settle into the tilted disk plane.
  float settle=smoothstep(.66,.42,R);
  vec2 p=dir*R;p.y*=mix(1.,uTilt,settle);
  // Velocity direction: mostly along the orbit, a little inward.
  vec2 vel=normalize(vec2(dir.y,-dir.x)*1.+(-dir)*.35);
  vel.y*=mix(1.,uTilt,settle);vel=normalize(vel);
  vec2 side=vec2(-vel.y,vel.x);
  // Specks only heat up once they are inside the disk, below the first lane.
  float heat=smoothstep(.52,.4,R);
  float size=uSize*mix(.7,1.5,fract(rnd*13.7));
  float len=size*(1.+2.5*heat);
  vec2 world=uCenter+p*uR+(vel*aCorner.x*len+side*aCorner.y*size)*.5;
  vec3 projected=uProjectionMatrix*uWorldTransformMatrix*uTransformMatrix*vec3(world,1.);
  gl_Position=vec4(projected.xy,0.,1.);
  vLocal=aCorner;
  // Faint in the lanes, bright as it heats; fades in at birth and inside the disk.
  float fade=smoothstep(0.,.08,life)*(1.-smoothstep(.97,1.,life))*smoothstep(REND+.01,REND+.09,R);
  float doppler=1.-.3*dir.x*settle;
  vAlpha=fade*mix(.1+.12*fract(rnd*31.1),.45,heat)*doppler;
  vHeat=heat;
}`;

const fragment = `
precision highp float;
varying vec2 vLocal;varying float vAlpha;varying float vHeat;
uniform vec4 uColor;uniform vec3 uDust;uniform vec3 uHot;uniform float uDim;
void main(){
  float d=length(vLocal);
  float a=vAlpha*(1.-smoothstep(.25,1.,d))*uDim;
  vec3 c=mix(uDust,uHot,vHeat);
  gl_FragColor=vec4(c*a,a)*uColor.a;
}`;

function seeds(count, random) {
  const data = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    // Uniform over area between radius .55 and 1.9 of the hole radius.
    data[i * 4] = Math.sqrt(.3 + random() * 3.3);
    data[i * 4 + 1] = random() * Math.PI * 2;
    data[i * 4 + 2] = random();
    data[i * 4 + 3] = random();
  }
  return data;
}

// camera: {cx, cy, r}. theme: sectorTheme(...). random: presentation RNG.
export function createDust({ camera, theme, width = 1280, height = 800, tier = 'high', reduced = false, random = Math.random }) {
  const area = width * height;
  const geometry = new Geometry({
    attributes: {
      aCorner: { buffer: new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), format: 'float32x2' },
      aSeed: { buffer: seeds(CAPACITY, random), format: 'float32x4', instance: true },
    },
    indexBuffer: new Uint16Array([0, 1, 2, 0, 2, 3]),
    instanceCount: Math.max(1, dustBudget(tier, reduced, area)),
  });
  const f32 = value => ({ value, type: 'f32' });
  const shader = Shader.from({ gl: { vertex, fragment }, resources: { dust: {
    uCenter: { value: new Float32Array([camera.cx, camera.cy]), type: 'vec2<f32>' },
    uR: f32(camera.r), uPhase: f32(0), uTilt: f32(theme.tilt),
    // Speck width in CSS pixels, from about 1 on phones to 1.6 on large screens.
    uSize: f32(Math.min(1.6, Math.max(.9, camera.r / 300))),
    uDust: { value: new Float32Array(theme.dust), type: 'vec3<f32>' },
    uHot: { value: new Float32Array(theme.disk[0]), type: 'vec3<f32>' },
    uDim: f32(1),
  } } });
  const mesh = new Mesh({ geometry, shader });
  mesh.blendMode = 'add';
  const u = shader.resources.dust.uniforms;
  let phase = random() * 400, count = dustBudget(tier, reduced, area);
  mesh.visible = count > 0;
  return {
    mesh,
    get count() { return mesh.visible ? count : 0; },
    setTier(next) {
      count = dustBudget(next, reduced, area);
      mesh.visible = count > 0;
      if (count > 0) geometry.instanceCount = count;
    },
    // dt in seconds; tide (0..1) pulls the dust in faster and brighter.
    update(dt, { tide = 0, dim = 0 } = {}) {
      if (!mesh.visible) return;
      phase += Math.min(.1, Math.max(0, dt)) * (1 + tide * 1.6);
      u.uPhase = phase;
      u.uDim = (1 - dim) * (1 + tide * .6);
    },
    setTheme(t) {
      u.uTilt = t.tilt;
      u.uDust[0] = t.dust[0]; u.uDust[1] = t.dust[1]; u.uDust[2] = t.dust[2];
      u.uHot[0] = t.disk[0][0]; u.uHot[1] = t.disk[0][1]; u.uHot[2] = t.disk[0][2];
    },
    // Output contract (pipeline.mjs): faint additive light, never above 1;
    // exposure and the tone curve belong to the present pass.
    setOutput() {},
    destroy() { mesh.destroy(); geometry.destroy(true); shader.destroy(); },
  };
}
