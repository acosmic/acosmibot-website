// Retained black-hole GPU geometry. Static artwork is uploaded only on resize.
import { Application, Container, CanvasSource, Color, Geometry, Graphics, Mesh, Shader, Sprite, Texture } from 'pixi.js';
import { drawBlackHole } from './black-hole.mjs';
import { tideStrength, tideDust, TIDE_DUST_COUNT } from './tide-fx.mjs';
import { holeGeometry, CLASSIC_HOLE } from './render-cache.mjs';
import { DOPPLER_ANGLE } from './juice.mjs';
import { createHoleMesh } from './pixi-shaders.mjs';
import { resolveSector, sectorTheme } from './sectors.mjs';
import { seasonTheme } from './seasonal.mjs';
import { tierFeatures } from './pipeline.mjs';
import { holeWeather, createWeather, quietLine } from './hole-weather.mjs';
import { holeDevControls } from './hole-weather-dev.mjs';

const vertex = `
attribute vec2 aPosition;
attribute vec4 aEllipse;
attribute vec4 aStroke;
attribute vec4 aColor;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform vec2 uCenter;
uniform float uTime;
uniform float uTide;
uniform float uRoll;
uniform float uSquash;
varying vec4 vColor;
void main(){
  float angle=aEllipse.z+uTime*aEllipse.w;
  vec2 p=vec2(cos(angle),sin(angle))*aEllipse.xy;
  vec2 normal=normalize(vec2(cos(angle)/aEllipse.x,sin(angle)/aEllipse.y));
  p*=1.-uTide*.008;
  p+=normal*aPosition.y*aStroke.x*(1.+uTide*.35);
  // Hole weather on low tier: the disk streams (aStroke.z = 1) open and precess.
  p.y*=mix(1.,uSquash,aStroke.z);
  float c=cos(aStroke.y+uRoll*aStroke.z),s=sin(aStroke.y+uRoll*aStroke.z);
  p=mat2(c,s,-s,c)*p+uCenter;
  vec3 projected=uProjectionMatrix*uWorldTransformMatrix*uTransformMatrix*vec3(p,1.);
  gl_Position=vec4(projected.xy,0.,1.);
  // Doppler beaming: the approaching side of the disk burns brighter and whiter.
  float beam=1.+.55*cos(angle+aStroke.y-${DOPPLER_ANGLE.toFixed(6)});
  vec3 rgb=min(vec3(1.),aColor.rgb*(1.+uTide*.45)*(.75+.25*beam)+vec3(.12,.14,.18)*max(beam-1.,0.));
  float alpha=clamp(aColor.a*beam,0.,1.);
  vColor=vec4(rgb*alpha,alpha);
}`;
const fragment = `varying vec4 vColor; void main(){gl_FragColor=vColor;}`;

function arcMesh(arcs, camera, width, height, ratio) {
  // Sized up front and filled in place: built while a tier change is under way (low), so it
  // must stay well inside a frame on a slow CPU (array pushes took about 10 ms on an M2).
  // <= 1.5 physical pixels along each segment; no reduced detail or line-width scaling.
  const counts=arcs.map(arc=>Math.ceil(arc.span*arc.rx*ratio/1.5));
  const vertexCount=counts.reduce((sum,n)=>sum+(n+1)*2,0),indexCount=counts.reduce((sum,n)=>sum+n*6,0);
  const positions=new Float32Array(vertexCount*2),ellipses=new Float32Array(vertexCount*4),strokes=new Float32Array(vertexCount*4),colors=new Float32Array(vertexCount*4),indices=new Uint32Array(indexCount);
  let v=0,k=0;
  arcs.forEach((arc,n)=>{
    const segments=counts[n],first=v,rgba=new Color(arc.color).toArray();
    for(let i=0;i<=segments;i++)for(let side=-1;side<=1;side+=2){
      const e=v*4;positions[v*2+1]=side;
      ellipses[e]=arc.rx;ellipses[e+1]=arc.ry;ellipses[e+2]=arc.angle+arc.span*i/segments;ellipses[e+3]=arc.speed;
      strokes[e]=arc.width/2;strokes[e+1]=arc.rotation;strokes[e+2]=arc.breathe?1:0;
      colors[e]=rgba[0];colors[e+1]=rgba[1];colors[e+2]=rgba[2];colors[e+3]=rgba[3];v++;
    }
    for(let i=0;i<segments;i++){
      const a=first+i*2;indices[k++]=a;indices[k++]=a+1;indices[k++]=a+2;indices[k++]=a+1;indices[k++]=a+3;indices[k++]=a+2;
    }
  });
  const geometry=new Geometry({attributes:{
    aPosition:{buffer:positions,format:'float32x2'},
    aEllipse:{buffer:ellipses,format:'float32x4'},
    aStroke:{buffer:strokes,format:'float32x4'},
    aColor:{buffer:colors,format:'float32x4'},
  },indexBuffer:indices});
  const shader=Shader.from({gl:{vertex,fragment},resources:{scene:{
    uCenter:{value:new Float32Array([camera.cx,camera.cy]),type:'vec2<f32>'},
    uTime:{value:0,type:'f32'},
    uTide:{value:0,type:'f32'},
    uRoll:{value:0,type:'f32'},
    uSquash:{value:1,type:'f32'},
  }}});
  return {mesh:new Mesh({geometry,shader}),shader,geometry};
}

// The hole scene. On medium and higher tiers one cinematic shader (pixi-shaders.mjs)
// draws the disk, lensed arc, photon ring and shadow. The original artwork (baked
// bloom and core, orbiting arcs, embers) is the low-tier fallback; it is built on
// first use, or ahead a piece per frame (prepareFallback, while the renderer runs at
// medium, one step above low), so the cinematic path does not pay for its textures. The renderer
// toggles `disk.mesh.visible` per tier; the fallback follows that switch.
// Tide feedback (rim and dust) and the lane markings are drawn in every tier.
const SEASON_IDS=['classic','halloween','thanksgiving','christmas'];
// One visual seed per page: rebuilds (resize, season, context restore) keep the same sky.
const seed=(Math.random()*0x7fffffff)|0;
const seasonOf=palette=>SEASON_IDS.find(id=>seasonTheme(id).hole===palette)??'classic';
export function createHoleScene({width,height,ratio=2,camera,reduced=false,palette=CLASSIC_HOLE,disk:diskColors,season,sector,theme}){
  const stage=new Container();stage.eventMode='none';
  const textures=[],meshes=[],embers=[],dust=[];
  const mote={};
  let textureBytes=0,fallback=null,fallbackShown=null,fallbackSteps=null,fallbackReady=false;
  theme??=sectorTheme(resolveSector(sector),season??seasonOf(palette));
  function staticLayer(name,extent,parent=stage){
    const {cx,cy,r}=camera;
    const left=Math.max(0,Math.floor((cx-r*extent)*ratio)/ratio);
    const top=Math.max(0,Math.floor((cy-r*extent)*ratio)/ratio);
    const right=Math.min(width,Math.ceil((cx+r*extent)*ratio)/ratio);
    const bottom=Math.min(height,Math.ceil((cy+r*extent)*ratio)/ratio);
    const buffer=document.createElement('canvas');
    buffer.width=Math.max(1,Math.round((right-left)*ratio));buffer.height=Math.max(1,Math.round((bottom-top)*ratio));
    const ctx=buffer.getContext('2d',{willReadFrequently:true});ctx.scale(ratio,ratio);ctx.translate(-left,-top);
    const layers={bloom:false,streams:false,core:false,photons:false,embers:false,lane:false};layers[name]=true;
    drawBlackHole(ctx,0,camera,reduced,{},layers,0,0,palette);
    const texture=new Texture({source:new CanvasSource({resource:buffer,resolution:ratio})});
    textures.push(texture);textureBytes+=buffer.width*buffer.height*4;
    const sprite=new Sprite(texture);sprite.position.set(left,top);parent.addChild(sprite);
    return sprite;
  }
  function arcs(data,parent){const item=arcMesh(data,camera,width,height,ratio);meshes.push(item);parent.addChild(item.mesh);}
  // Low-tier artwork, in the original draw order, under everything else. Hidden until
  // complete; each yield ends one piece (a baked layer or an arc mesh, a few ms each).
  function* fallbackParts(){
    fallback=new Container();fallback.visible=false;fallbackShown=false;stage.addChildAt(fallback,0);
    const geometry=holeGeometry(camera.r,reduced,palette);
    staticLayer('bloom',.77,fallback);yield;
    arcs(geometry.streams.map(({i,k,rr,ry,color,width})=>({rx:rr,ry,angle:i*2.39,span:1.8+i%3,speed:.08+k*.12,rotation:-.28,color,width,breathe:true})),fallback);yield;
    staticLayer('core',.36,fallback);yield;
    arcs(geometry.photons.flatMap(({i,rr,span,strokes})=>strokes.map(({j,color,width})=>({rx:rr,ry:rr,
      angle:i*2.399-span+j*span/12,span:span/12+.002,speed:reduced?0:.18+i*.027,rotation:0,color,width}))),fallback);yield;
    if(!reduced)for(let i=0;i<60;i++){
      const sprite=new Sprite(Texture.WHITE);sprite.tint=palette.ember[i%3?0:1];sprite.alpha=i%3?.6:.8;
      sprite.width=sprite.height=.8+i%2;fallback.addChild(sprite);embers.push(sprite);
    }
  }
  // Builds `pieces` more of the fallback; true once it is complete.
  function buildFallback(pieces=Infinity){
    fallbackSteps??=fallbackParts();
    for(let i=0;i<pieces&&!fallbackReady;i++)fallbackReady=!!fallbackSteps.next().done;
    return fallbackReady;
  }
  const disk=createHoleMesh(camera,theme,{ratio,detail:tierFeatures('high').holeDetail});
  stage.addChild(disk.mesh);
  disk.setQuiet(quietLine(camera.r));
  if(!reduced)for(let i=0;i<TIDE_DUST_COUNT;i++){
    const sprite=new Sprite(Texture.WHITE);sprite.anchor.set(.5);sprite.tint=0xffd5a2;
    sprite.height=Math.max(1,camera.r*.0018);stage.addChild(sprite);dust.push(sprite);
  }
  const tideRim=new Graphics().circle(0,0,camera.r*.354)
    .stroke({color:0xffc285,width:10,alpha:.3})
    .circle(0,0,camera.r*.354).stroke({color:0xffdcaa,width:3,alpha:.95});
  tideRim.position.set(camera.cx,camera.cy);stage.addChild(tideRim);
  // The v13 course layer (pixi-course.mjs) draws course-aware lanes and hides this one.
  const laneLayer=staticLayer('lane',1.07);
  let tier='high',fx=tierFeatures('high').holeFx;
  // Hole weather (hole-weather.mjs): pure in (sector, visual seed, weather time).
  // The only memory here is presentation: a smoothed dive depth, the last combo
  // milestone and the white-hole cross-fade. Nothing is read from or written to
  // the simulation beyond plain numbers every client (spectators too) has.
  const weather=createWeather(),react={depth:0,combo:0,pulse:null,last:null};
  let white=0,whiteTarget=0,courseSet=false;
  const dev=holeDevControls();
  function weatherFrame(time,run,cinematic){
    const dt=react.last===null?0:Math.min(.25,Math.max(0,time-react.last));react.last=time;
    // Weather time: reduced effects runs it at a third of the speed.
    const tw=dev?dev.time(time,reduced):reduced?time*.33:time;
    const lane=run?.radius,alive=run&&run.alive!==false;
    const deep=alive&&Number.isFinite(lane)?Math.min(1,Math.max(0,(.62-lane)/.14)):0;
    react.depth+=(deep-react.depth)*(1-Math.exp(-dt*(deep>react.depth?.9:.35)));
    // A growing combo now and then sends a pulse around the ring (5, 10, then every 10).
    const combo=alive&&Number.isFinite(run?.combo)?run.combo|0:0;
    const mark=n=>n<5?0:n<10?1:1+Math.floor(n/10);
    if(mark(combo)>mark(react.combo))react.pulse={t0:tw,intensity:Math.min(1,.35+combo/40),angle:-Math.PI/2+(combo%7-3)*.5};
    if(react.pulse&&tw<react.pulse.t0)react.pulse=null;
    react.combo=combo;
    if(dev?.white!=null)whiteTarget=dev.white;
    if(whiteTarget!==white){white+=(whiteTarget-white)*(1-Math.exp(-dt*2.2));if(Math.abs(whiteTarget-white)<.004)white=whiteTarget;}
    const level=dev?.fx??fx;
    holeWeather(tw,theme,{seed:dev?.seed??seed,reduced,fx:cinematic?level:0,depth:react.depth,pulse:react.pulse,
      forced:dev?.forced??null,band2:dev?.band2??'auto',white:white>.5},weather);
    if(cinematic){disk.setWeather(weather,level);disk.setWhite(white);}
    dev?.report(tw,weather,react);
  }
  const render=(time,run)=>{
    const strength=tideStrength(run,reduced);
    tideRim.alpha=strength;tideRim.visible=strength>0;
    const cinematic=disk.mesh.visible;
    if(!cinematic&&!fallbackReady)buildFallback();
    if(fallbackReady&&fallbackShown!==!cinematic){fallbackShown=!cinematic;fallback.visible=fallbackShown;}
    // Reduced effects: the plasma still drifts, at a third of the speed.
    // The disk flares a little as the pilot's heat climbs (presentation only).
    const heat=Math.min(1,Math.max(0,(run?.heat??0)/100));
    if(cinematic)disk.update(reduced?time*.33:time,strength,.85+.22*heat);
    weatherFrame(time,run,cinematic);
    if(fallbackShown){
      for(const {shader} of meshes){
        const u=shader.resources.scene.uniforms;
        u.uTime=time;u.uTide=strength;u.uRoll=weather.roll;u.uSquash=weather.squash;
      }
      for(let i=0;i<embers.length;i++){
        const angle=i*2.399+time*(.06+i%4*.025),r=camera.r*(.37+i%13*.006);
        embers[i].position.set(camera.cx+Math.cos(angle)*r,camera.cy+Math.sin(angle)*r);
      }
    }
    for(let i=0;i<dust.length;i++){
      const sprite=dust[i];sprite.visible=strength>0;
      if(!sprite.visible)continue;
      tideDust(i,run.time,mote);
      sprite.position.set(camera.cx+mote.x*camera.r,camera.cy+mote.y*camera.r);
      sprite.width=mote.length*camera.r;sprite.rotation=mote.angle;sprite.alpha=mote.alpha*strength;
    }
  };
  render(0);
  return {stage,render,disk,laneLayer,get theme(){return theme;},get textureBytes(){return textureBytes;},
    // Course look. White-hole courses turn the shadow into a pale radiant core and
    // stream the disk's light outward. Cheap and idempotent: call it every frame.
    // The first call after a build snaps; later changes cross-fade over ~1 s.
    setCourse({whitehole=false}={}){whiteTarget=whitehole?1:0;if(!courseSet){courseSet=true;white=whiteTarget;}},
    // True while the cinematic shader draws the white-hole core (course art can skip its own glow).
    get whiteCore(){return disk.mesh.visible&&whiteTarget>0;},
    get weather(){return weather;},
    // Sector/season colour script and shape; uniforms only, no rebuild.
    setTheme(next){theme=next;disk.setTheme(next);},
    // Turbulence octaves follow the quality tier (low hides the mesh entirely).
    setTier(next){if(next===tier)return;tier=next;fx=tierFeatures(next).holeFx;disk.setDetail(tierFeatures(next).holeDetail);},
    // Output contract with the render pipeline: HDR target and exposure.
    setOutput(options){disk.setOutput(options);},
    // Builds the low-tier artwork ahead of need, `pieces` per call. Once it is complete,
    // returns its container and textures (to upload and compile before the first low frame).
    prepareFallback(pieces=1){return buildFallback(pieces)?{root:fallback,textures}:null;},
    destroy(){
      disk.destroy();
      // Pixi 8 Graphics keep their context unless told to drop it; none is shared here.
      stage.destroy({children:true,context:true});
      for(const {geometry,shader} of meshes){geometry.destroy(true);shader.destroy();}
      for(const texture of textures)texture.destroy(true);
    }};
}

export async function createPixiHole(options){
  const app=new Application();
  await app.init({...options,resolution:options.ratio??2,autoDensity:true,antialias:true,
    preference:'webgl',autoStart:false,backgroundAlpha:0});
  const scene=createHoleScene(options);app.stage.addChild(scene.stage);
  const render=t=>{scene.render(t);app.render();};render(0);
  return {app,render,get textureBytes(){return scene.textureBytes;},destroy(){
    scene.destroy();app.destroy({removeView:false,releaseGlobalResources:true});
  }};
}
