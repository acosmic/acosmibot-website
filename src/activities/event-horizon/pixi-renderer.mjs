import { seasonalCopy, seasonTheme, hazardAura, hazardRotation, ambientPose } from './seasonal.mjs';
import { drawSeasonBit, drawAmbient, AMBIENT_VARIANTS } from './seasonal-art.mjs';
import {darkn1deView,createDarkMemory,trackDark} from './darkn1de-fx.mjs';
import {createDarkScene} from './pixi-darkn1de.mjs';
import {isInverted,resonanceReady} from './sim.mjs';
import { debrisOpacity, tideStrength } from './tide-fx.mjs';
import {createHeatMesh} from './pixi-heat.mjs';
import {riderArt} from './rocket-art.mjs';
import { Application, CanvasSource, Container, Graphics, ImageSource, Rectangle, Sprite, Texture } from 'pixi.js';
import { createHoleScene } from './pixi-hole.mjs';
import { createAtmosphere } from './pixi-atmosphere.mjs';
import { drawObjectArt } from './object-art.mjs';
import { drawPhaseReady, rocketTremble, visualHeat } from './heat-fx.mjs';
import { rocketSize, obstacleSize } from './camera.mjs';
import { phaseNames } from './phases-fx.mjs';
import { createLensFilter } from './post-fx.mjs';
import { createRenderPipeline, detectCaps } from './render-pipeline.mjs';
import { TIERS, tierFeatures, updatePipeline } from './pipeline.mjs';
import { createFlameMesh } from './pixi-shaders.mjs';
import { drawChevron, drawCone, drawGalaxy, drawGlow, drawNebula, drawReticle, drawRim, drawRing, drawSpark, drawSpeedLines, drawStar, seeded } from './vfx-art.mjs';
import { easeInCubic, easeOutCubic, popScale, shakeOffset } from './juice.mjs';
import { createObjectFx } from './pixi-object-fx.mjs';
const palettes={inversion:[70,10,22],breachstorm:[62,8,30],orbit:[9,25,48],asteroids:[85,40,20],convoy:[49,40,74],tide:[12,65,65],pulsar:[30,24,61]};
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const TAU=Math.PI*2;
export const FONT='"Chakra Petch", system-ui, sans-serif';
// Rider-local exhaust direction; each rider's artwork supplies its own nozzle.
const FLAME_ANGLE=2.547;
// Soft gradients are baked near display density: an upscaled low-res bake magnifies
// the browser's gradient dithering into a visible grid on high-DPI screens.
const NEBULA_RES=1.5;
const TRAIL_SECONDS=.5,GHOST_SECONDS=.32,DIVE_SECONDS=1.1;

// Raster artwork is baked once and moved as retained GPU sprites. Animated
// arcs, disk, flame, and nose heat use retained GPU geometry; no per-frame
// bitmap uploads. Post-processing is tiered and only ever changes pixels.
export async function createFlightRenderer(canvas,{onLost=()=>{},onRestored=()=>{},onBlackFrames=()=>{}}={}){
  const app=new Application();
  await app.init({canvas,preference:'webgl',autoStart:false,antialias:true,
    autoDensity:false,background:0x050812,resolution:1});
  app.stage.eventMode='none';app.stage.interactiveChildren=false;
  const lens=createLensFilter();
  // Quality is chosen by the frame loop (quality.mjs) and applied through setQuality.
  let tier='high',scale=1,forcedLow=false,lastStarDim=0;
  const caps=detectCaps(app);
  const pipe=createRenderPipeline(app,caps,{onBlack(){forcedLow=true;applyTier();console.warn('Event Horizon: black frames detected, effects disabled');onBlackFrames();}});
  // The final pass keeps the old post filter's update/blendGrade interface.
  const post=pipe.present;
  // bg is drawn into a cache (render-pipeline.mjs) shown by bgView; bgLive holds
  // background art that moves too fast for the cache (seasonal drifters).
  let bgView,bgLive;
  let config,scene,hole,holeGlow,bg,world,ui,overlay,background,nebulaFar,nebulaNear,comet,starSprites=[],objectPool=[],particlePool=[];
  let dark,darkBack,darkFront,darkUi,darkView=null,phaseGraphics,phaseLabels,godRays,beamGlow,storm,ship,shipTurn,rocketSprite,rocketFallback,heat,ready,shield,warning,you,flame,engineGlow,border,combo,trail,ghosts,speedLines,flash;
  let tex={},rocketTexture=null,theme='classic',palette=seasonTheme('classic'),rider=riderArt(palette.rider),ambient=[];
  const pose={};
  let textures=[],objectTextures=new Map(),labels=new Map(),sourceImages=new WeakMap();
  let tint=[...palettes.orbit],frame=0,lost=false,destroyed=false;
  const darkMemory=createDarkMemory();
  let trailPoints=[],ghostData=[],lastGhost=0,boostLevel=0,prevMode='intro',diveStart=-10,nextComet=12,cometStart=-10,cometPath=null;
  let objectFx=null;
  let atmosphere=null;
  const makeTexture=(buffer,resolution=1)=>{
    const texture=new Texture({source:new CanvasSource({resource:buffer,resolution})});textures.push(texture);return texture;
  };
  function bake(w,h,draw,ratio=config.ratio){
    const buffer=document.createElement('canvas');
    buffer.width=Math.max(1,Math.ceil(w*ratio));buffer.height=Math.max(1,Math.ceil(h*ratio));
    const ctx=buffer.getContext('2d');ctx.scale(ratio,ratio);draw(ctx);
    return {buffer,ctx,texture:makeTexture(buffer,ratio)};
  }
  function sprite(texture,parent=world){const s=new Sprite(texture);parent.addChild(s);return s;}
  function centered(w,h,draw,parent=world){const image=bake(w,h,c=>{c.translate(w/2,h/2);draw(c);});const s=sprite(image.texture,parent);s.anchor.set(.5);return {s,...image};}
  function label(text,font,color,maxWidth){
    const key=JSON.stringify([text,font,color,maxWidth]);let entry=labels.get(key);if(entry){entry.used=frame;return entry.texture;}
    const c=document.createElement('canvas').getContext('2d');c.font=font;
    const size=Number(font.match(/([\d.]+)px/)[1]),w=Math.max(1,Math.min(c.measureText(text).width,maxWidth??Infinity));
    const image=bake(w+12,size*2,c=>{c.textAlign='center';c.textBaseline='middle';c.font=font;c.shadowColor='rgba(0,0,0,.65)';c.shadowBlur=6;c.fillStyle=color;c.fillText(text,(w+12)/2,size,maxWidth);});
    labels.set(key,{texture:image.texture,used:frame});return image.texture;
  }
  function text(node,value,font,color,x,y,maxWidth){node.texture=label(value,font,color,maxWidth);node.anchor.set(.5);node.position.set(x,y);node.visible=!!value;}
  function clearScene(){
    heat?.destroy();heat=null;flame?.destroy();flame=null;dark?.destroy();dark=null;
    atmosphere?.destroy();atmosphere=null;
    objectFx?.destroy();objectFx=null;
    pipe.bloom.detach();
    if(scene){hole?.destroy();scene.filters=null;bg.filters=null;scene.destroy({children:true});bg.destroy({children:true});scene=null;}
    for(const texture of textures)texture.destroy(true);
    textures=[];labels.clear();objectTextures.clear();sourceImages=new WeakMap();objectPool=[];particlePool=[];rocketTexture=null;
    trailPoints=[];ghostData=[];
  }
  // Quality tiers and what they enable: pipeline.mjs (TIER_FEATURES). Reduced
  // effects caps the tier at medium; a black-frame fallback forces low. The
  // black-frame watchdog itself lives in render-pipeline.mjs.
  function effectiveTier(){
    const max=forcedLow?'low':config.reduced?'medium':'ultra';
    return TIERS[Math.min(TIERS.indexOf(tier),TIERS.indexOf(max))];
  }
  function applyTier(){
    if(!scene)return;
    const effective=effectiveTier(),features=tierFeatures(effective);
    scene.filters=null;
    bg.filters=features.lens?[lens.filter]:null;
    // Bloom is reserved for the black hole (pipe.bloom draws it); gameplay sprites stay crisp.
    if(hole.disk)hole.disk.mesh.visible=features.disk;
    setNebula(!features.fogScale);
    scene.tier=effective;
    const resolution=pipe.configure({width:config.width,height:config.height,ratio:config.ratio,deviceRatio:config.deviceRatio,tier:effective,scale,features,reduced:config.reduced});
    // One output rule for every shader that draws into the scene (pipeline.mjs).
    atmosphere?.setOutput(pipe.output);
    pipe.invalidateBackground();
    updatePipeline({tier:effective,scale,resolution,hdr:pipe.hdr,software:caps.software});
  }
  // Called by the frame loop's quality controller.
  function setQuality(next){
    if(next.tier===tier&&next.scale===scale)return;
    tier=next.tier;scale=next.scale;applyTier();
  }
  function resize(next){
    if(destroyed||next.width<1||next.height<1)return;
    // The season is part of the baked scene: switching it rebuilds the artwork once.
    theme=next.season??theme;palette=seasonTheme(theme);rider=riderArt(palette.rider);config={...next,season:theme};if(lost)return;
    clearScene();
    const {width,height,ratio,camera,reduced,backdrop,stars}=config;
    const screenArea=new Rectangle(0,0,width,height);
    scene=new Container();app.stage.addChild(scene);scene.filterArea=screenArea;
    bg=new Container();bg.filterArea=screenArea;
    bgView=sprite(pipe.background,scene);bgLive=new Container();scene.addChild(bgLive);
    world=new Container();scene.addChild(world);
    ui=new Container();scene.addChild(ui);
    overlay=new Container();scene.addChild(overlay);
    tex.glow=bake(64,64,c=>drawGlow(c,64),1).texture;
    tex.spark=bake(64,12,c=>drawSpark(c,64,12),1).texture;
    tex.star=bake(32,32,c=>drawStar(c,32),1).texture;
    tex.ring=bake(256,256,c=>drawRing(c,256),1).texture;
    tex.cone=bake(256,64,c=>drawCone(c,256,64),1).texture;
    tex.chevron=bake(40,40,c=>drawChevron(c,40)).texture;
    tex.reticle=bake(48,48,c=>drawReticle(c,48)).texture;
    tex.bits=Array.from({length:palette.bits},(_,i)=>bake(24,24,c=>drawSeasonBit(c,theme,i,24)).texture);
    // Background (lensed): base gradient, two drifting painted nebulae, galaxies, stars, comet.
    background=sprite(makeTexture(backdrop),bg);background.width=width;background.height=height;
    // The painted nebula is the sky of tiers without fog; it is baked on demand (setNebula).
    nebulaFar=sprite(Texture.EMPTY,bg);nebulaNear=sprite(Texture.EMPTY,bg);nebulaNear.blendMode='add';nebulaNear.alpha=.5;
    for(const n of [nebulaFar,nebulaNear])n.anchor.set(.5);
    starSprites=stars.map((star,i)=>{const s=sprite(tex.star,bg);s.anchor.set(.5);s.blendMode='add';
      const bright=!reduced&&i%17===0;s.tint=palette.stars[star.layer===3?0:i%5===0?1:2];s.width=s.height=star.size*(bright?9:4.2);s.bright=bright;return s;});
    comet=sprite(tex.spark,bg);comet.anchor.set(1,.5);comet.blendMode='add';comet.visible=false;comet.tint=palette.comet;
    // Seasonal drifters live behind the hole, so they never cover a hazard.
    ambient=[];
    if(palette.ambient&&!reduced){const {kind,count}=palette.ambient,variants=Array.from({length:AMBIENT_VARIANTS[kind]},(_,i)=>bake(32,32,c=>drawAmbient(c,kind,i,32)).texture);
      for(let i=0;i<count;i++){const s=sprite(variants[i%variants.length],bgLive);s.anchor.set(.5);ambient.push(s);}}
    const wash=bake(width,height,c=>{const g=c.createRadialGradient(width*.6,height*.5,0,width*.6,height*.5,Math.max(width,height)*.8);g.addColorStop(0,'#ffffff');g.addColorStop(1,'#ffffff00');c.fillStyle=g;c.fillRect(0,0,width,height);},NEBULA_RES);
    scene.wash=sprite(wash.texture,bg);scene.wash.width=width;scene.wash.height=height;scene.wash.alpha=.22;
    // World: god rays, bloomed hole, objects, trail, ship, particles.
    godRays=new Container();world.addChild(godRays);
    for(let i=0;i<3;i++){const s=sprite(tex.cone,godRays);s.anchor.set(0,.5);s.blendMode='add';s.tint=0xfff0c8;}
    godRays.position.set(camera.cx,camera.cy);godRays.visible=false;
    holeGlow=new Container();world.addChild(holeGlow);
    hole=createHoleScene({width,height,ratio,camera,reduced,palette:palette.hole,disk:palette.disk});holeGlow.addChild(hole.stage);
    atmosphere=createAtmosphere({renderer:app.renderer,bg,world,hole,holeGlow,nebula:[nebulaFar,nebulaNear],camera,width,height,reduced,season:theme,sector:config.sector,tier:effectiveTier()});
    pipe.bloom.attach(world,holeGlow,camera);
    beamGlow=sprite(tex.ring,world);beamGlow.anchor.set(.5);beamGlow.blendMode='add';beamGlow.tint=0xffd98f;beamGlow.position.set(camera.cx,camera.cy);beamGlow.visible=false;
    // Darkn1de sits behind the debris so hazards always read; his attacks draw above it.
    darkBack=new Container();world.addChild(darkBack);
    scene.objects=new Container();world.addChild(scene.objects);
    darkFront=new Container();world.addChild(darkFront);
    phaseGraphics=new Graphics();world.addChild(phaseGraphics);
    trail=new Graphics();trail.blendMode='add';world.addChild(trail);
    ghosts=new Container();world.addChild(ghosts);
    for(let i=0;i<10;i++){const s=sprite(Texture.EMPTY,ghosts);s.anchor.set(.5);s.blendMode='add';s.tint=0xa98bff;s.visible=false;}
    ship=new Container();world.addChild(ship);shipTurn=new Container();
    const size=rocketSize(camera.r),pad=Math.ceil(size*2+60);
    ready=centered(pad,pad,c=>drawPhaseReady(c,size,100,0,1/2.4,reduced),ship).s;
    warning=new Container();ship.addChild(warning);
    const warningArt=centered(pad,pad,c=>{c.strokeStyle='#ffbc86';c.lineWidth=2;c.beginPath();c.moveTo(-7,-size*.65);c.lineTo(0,-size*.78);c.lineTo(7,-size*.65);c.stroke();},warning).s;
    warningArt.visible=true;
    const warningText=sprite(Texture.EMPTY,warning);text(warningText,'BOOST TO COOL',`700 10px ${FONT}`,'#ffcca7',0,size*.78+10-3);
    shield=centered(pad,pad,c=>{c.strokeStyle='#beacff';c.lineWidth=2;c.shadowColor='#a18aff';c.shadowBlur=reduced?0:22;c.beginPath();c.arc(0,0,size*.48,0,TAU);c.stroke();},ship).s;
    ship.addChild(shipTurn);
    const [nozzleX,nozzleY]=rider.nozzle;
    engineGlow=sprite(tex.glow,shipTurn);engineGlow.anchor.set(.5);engineGlow.blendMode='add';engineGlow.tint=palette.engine;engineGlow.position.set(nozzleX*size,nozzleY*size);
    flame=createFlameMesh();shipTurn.addChild(flame.mesh);flame.mesh.position.set(nozzleX*size,nozzleY*size);flame.mesh.rotation=FLAME_ANGLE;
    rocketFallback=new Graphics().poly([size*.4,0,-size*.3,-size*.2,-size*.2,size*.2],true).fill(0x75efff);shipTurn.addChild(rocketFallback);
    rocketSprite=sprite(Texture.EMPTY,shipTurn);rocketSprite.anchor.set(.5);
    heat=createHeatMesh(rider.nose);shipTurn.addChild(heat.mesh);
    scene.particles=new Container();world.addChild(scene.particles);
    storm=new Container();world.addChild(storm);storm.visible=false;
    for(let i=0;i<24;i++){const s=sprite(tex.spark,storm);s.anchor.set(.5);s.blendMode='add';s.tint=0xffb27a;}
    // UI (unbloomed, follows world shake): persistent phase label, combo, YOU marker.
    phaseLabels=new Container();ui.addChild(phaseLabels);for(let i=0;i<3;i++)sprite(Texture.EMPTY,phaseLabels);
    darkUi=new Container();ui.addChild(darkUi);
    dark=createDarkScene({back:darkBack,front:darkFront,ui:darkUi,tex,bake,text,font:FONT,track:texture=>textures.push(texture)});
    you=sprite(Texture.EMPTY,ui);text(you,'YOU',`700 11px ${FONT}`,'#d6faff',0,0);
    combo=new Container();ui.addChild(combo);for(let i=0;i<2;i++){const s=sprite(Texture.EMPTY,combo);s.anchor.set(.5);}
    // Overlay (screen space): speed lines, flash, low-tier heat border.
    speedLines=sprite(bake(width,height,c=>drawSpeedLines(c,width,height),.5).texture,overlay);speedLines.anchor.set(.5);speedLines.position.set(width/2,height/2);speedLines.blendMode='add';speedLines.visible=false;
    flash=sprite(Texture.WHITE,overlay);flash.width=width;flash.height=height;flash.blendMode='add';flash.visible=false;
    border=new Graphics().rect(3,3,width-6,height-6).stroke({color:0xff7556,width:6});overlay.addChild(border);
    objectFx=createObjectFx({scene,world,objects:scene.objects,ui,trail,shipTurn,rocketSprite,config,theme,palette});
    applyTier();
    if(!pipe.failed&&scene.tier!=='low')pipe.probe.arm();
    scene.warmupMs=pipe.warmUp(scene);
  }
  // Tiers with fog do not need the two full-screen nebula bakes (about 14 MB each
  // at 1280x800); tiers without it (low) show them. Baked on first need, freed when fog returns.
  function setNebula(on){
    if(!scene||on===!!nebulaFar.baked)return;
    if(on){
      const {width,height}=config,nw=width*1.25,nh=height*1.25;
      nebulaFar.texture=bake(nw,nh,c=>{drawNebula(c,nw,nh,11,palette.nebula[0],1);const rand=seeded(5);for(let i=0;i<3;i++){c.save();c.translate(rand()*nw,rand()*nh);drawGalaxy(c,40+rand()*50,i+3);c.restore();}},NEBULA_RES).texture;
      nebulaNear.texture=bake(nw,nh,c=>drawNebula(c,nw,nh,29,palette.nebula[1],.6),NEBULA_RES).texture;
      nebulaFar.baked=true;
    }else{
      for(const n of [nebulaFar,nebulaNear]){const texture=n.texture;n.texture=Texture.EMPTY;retire(texture);}
      nebulaFar.baked=false;
    }
    nebulaFar.visible=nebulaNear.visible=on;
  }
  function objectTexture(key,size,draw){
    let entry=objectTextures.get(key);
    if(!entry){const image=bake(size,size,c=>{c.translate(size/2,size/2);draw(c);});entry={texture:image.texture,used:frame};objectTextures.set(key,entry);}
    entry.used=frame;return entry.texture;
  }
  function objectNode(index){
    if(objectPool[index])return objectPool[index];
    const node=new Container(),trailSprite=sprite(Texture.EMPTY,node),aura=sprite(Texture.EMPTY,node),art=sprite(Texture.EMPTY,node),rim=sprite(Texture.EMPTY,node);
    const warningLine=new Graphics(),chevron=new Sprite(tex.chevron),reticle=new Sprite(tex.reticle),caption=new Sprite(Texture.EMPTY);
    for(const s of [art,aura,rim,chevron,reticle])s.anchor.set(.5);
    aura.blendMode=rim.blendMode='add';
    node.addChild(warningLine,chevron,reticle,caption);scene.objects.addChild(node);
    return objectPool[index]={node,trail:trailSprite,aura,art,rim,warningLine,chevron,reticle,caption};
  }
  function drawObject(o,index,t){
    const item=objectNode(index),{node,trail:streak,aura,art,rim,warningLine,chevron,reticle,caption}=item,{camera:g,width,height,reduced}=config;
    const crossing=o.type==='crosser',rr=obstacleSize(g.r,o.size);
    const x=crossing?g.cx+o.x*g.r:g.cx+Math.sin(o.angle)*o.radius*g.r;
    const y=crossing?g.cy+o.y*g.r:g.cy-Math.cos(o.angle)*o.radius*g.r;
    const warn=crossing&&o.warning>0;
    node.visible=true;node.alpha=debrisOpacity(o);node.position.set(x,y);
    art.visible=!warn;streak.visible=crossing&&!warn;warningLine.visible=chevron.visible=reticle.visible=caption.visible=warn;
    if(warn){
      const ex=clamp(x,22,width-22)-x,ey=clamp(y,110,height-105)-y,tx=g.cx-x,ty=g.cy+o.targetY*g.r-y;
      const dx=tx-ex,dy=ty-ey,length=Math.hypot(dx,dy),pulse=reduced?1:.65+.35*Math.sin(t*14);warningLine.clear();
      for(let d=0;d<length;d+=14){const end=Math.min(d+5,length);warningLine.moveTo(ex+dx*d/length,ey+dy*d/length).lineTo(ex+dx*end/length,ey+dy*end/length).stroke({color:0xffbf85,alpha:.42,width:1.5});}
      chevron.position.set(ex,ey);chevron.rotation=Math.atan2(o.vy,o.vx);chevron.alpha=pulse;chevron.scale.set(reduced?1:1+.12*Math.sin(t*14));
      reticle.position.set(tx,ty);reticle.rotation=reduced?0:t*2.2;reticle.scale.set(1+Math.min(o.warning,1.2)*.55);reticle.alpha=.55+.45*pulse;
      caption.texture=label('INCOMING',`700 11px ${FONT}`,'#ffe2bd');caption.anchor.set(o.vx>0?0:1,.5);caption.position.set(ex+(o.vx>0?16:-16),ey-17);
      aura.visible=rim.visible=false;return;
    }
    const pad=Math.ceil(rr*3+60);
    art.texture=objectTexture(`${theme}:${o.type}:${o.size}:${o.shape}`,pad,c=>drawObjectArt(c,o,rr,config.reduced,theme));art.rotation=hazardRotation(o,theme);
    const rock=o.type!=='shard'&&o.type!=='resonance'&&o.type!=='plasma';
    rim.visible=rock;aura.visible=!rock;
    if(rock){rim.texture=objectTexture(`rim:${theme}:${rr}`,Math.ceil(rr*2.6+8),c=>drawRim(c,rr,palette.rim));rim.rotation=Math.atan2(g.cy-y,g.cx-x);rim.alpha=.55;}
    else if(o.type==='shard'||o.type==='resonance'){aura.texture=tex.star;aura.tint=0xa6f7ff;const s=rr*3.2*(reduced?1:.85+.25*Math.sin(t*6+o.shape*10));aura.width=aura.height=s;aura.rotation=reduced?0:t*.8;aura.alpha=.35;}
    else{aura.texture=tex.glow;aura.tint=hazardAura(o,theme);const s=rr*2.6*(reduced?1:1+.1*Math.sin(t*5+o.shape));aura.width=aura.height=s;aura.alpha=.28;}
    if(objectFx.object(item,o,x,y,rr,art.rotation,t)){art.visible=false;rim.visible=false;}
    if(streak.visible){
      const length=reduced?rr*3:rr*7,key=`trail:${theme}:${rr}:${length}`;let entry=objectTextures.get(key);
      if(!entry){const pad=rr*1.2+4,image=bake(length+pad,pad,c=>{const gr=c.createLinearGradient(pad/2,0,length+pad/2,0);gr.addColorStop(0,palette.streak[0]);gr.addColorStop(.7,palette.streak[1]);gr.addColorStop(1,palette.streak[2]);c.strokeStyle=gr;c.lineWidth=rr*1.2;c.lineCap='round';c.beginPath();c.moveTo(pad/2,pad/2);c.lineTo(length+pad/2,pad/2);c.stroke();});entry={texture:image.texture,used:frame,pad,length};objectTextures.set(key,entry);}
      entry.used=frame;streak.texture=entry.texture;streak.anchor.set((entry.length+entry.pad/2)/(entry.length+entry.pad),.5);streak.rotation=Math.atan2(o.vy,o.vx);streak.blendMode='add';
    }
  }
  function drawPhase(run,state,show,t){
    const {camera:g,reduced}=config;phaseGraphics.clear();phaseGraphics.position.set(g.cx,g.cy);phaseLabels.position.set(g.cx,g.cy);phaseLabels.visible=show&&!!run.specials.length&&!darkView?.captionGlitch;phaseLabels.alpha=darkView?.sight>=0?1-.7*darkView.opacity:darkView?.defeating?.25:1;
    const pulsar=show&&!reduced&&state.kinds?.includes('pulsar');
    godRays.visible=pulsar;
    if(pulsar)godRays.children.forEach((s,i)=>{s.rotation=t*.18+i*TAU/3;s.width=g.r*1.7;s.height=g.r*.5;s.alpha=.10+.04*Math.sin(t*2+i);});
    beamGlow.visible=show&&state.beam!==null;
    if(!run.specials.length)return;
    if(state.beam!==null){
      const d=state.beam*g.r*2*1.13;beamGlow.width=beamGlow.height=d;beamGlow.alpha=reduced?.3:.32+.08*Math.sin(t*9);
      phaseGraphics.beginPath().circle(0,0,state.beam*g.r).stroke({color:0xffe2a3,width:g.r*.036});phaseGraphics.beginPath().arc(0,0,g.r*.98,-Math.PI*.85,-Math.PI*.15).stroke({color:0xcab987,alpha:.4,width:1});
    }
    if(show){const stacked=state.kinds.length>1,parts=stacked?state.kinds.map(k=>phaseNames[k]):phaseNames[state.kind].split(' ');
      const font=`700 ${Math.max(12,Math.min(stacked?18:24,g.r*.064))}px ${FONT}`;
      text(phaseLabels.children[0],seasonalCopy(parts[0],theme),font,'#eee7da',0,-18,g.r*.72);text(phaseLabels.children[1],seasonalCopy(parts.slice(1).join(' '),theme),font,'#eee7da',0,2,g.r*.72);
      const cue=state.beam!==null?'CLIMB OUTWARD':state.gravity>1?'STRONG PULL +15%':stacked?'DOUBLE PRESSURE':state.kind==='convoy'?'RIDE THE STAIRCASE':'NORMAL PULL';
      text(phaseLabels.children[2],cue,`${state.gravity>1?700:600} ${Math.max(11,Math.min(18,g.r*.052))}px ${FONT}`,state.gravity>1?'#ffd099':'#b9cbd5',0,30,g.r*.72);
    }
  }
  function drawBackground(t,dt,offset,reduced,kinds,starDim=0){
    const {width,height,stars}=config;
    bgView.position.set(offset.x*.25,offset.y*.25);bgLive.position.copyFrom(bgView.position);
    const drift=reduced?0:t;
    nebulaFar.position.set(width/2+Math.sin(drift*.011)*width*.08,height/2+Math.cos(drift*.008)*height*.06);
    nebulaNear.position.set(width/2+Math.sin(drift*.019+1)*width*.11,height/2+Math.cos(drift*.015+2)*height*.08);
    for(let i=0;i<stars.length;i++){const star=stars[i],s=starSprites[i],d=reduced?0:t*star.layer*1.6;s.position.set((star.x*width-d%width+width)%width,star.y*height);
      s.alpha=Math.min(1,.35+Math.sin(t*.7+star.phase)*.18+star.layer*.11+(s.bright?.2:0))*(1-starDim);if(s.bright&&!reduced)s.rotation=Math.sin(t*.3+i)*.3;}
    if(!reduced&&t>nextComet&&!cometPath){const rand=Math.random;cometStart=t;cometPath={x0:width*(.4+rand()*.7),y0:-40,x1:-width*.2,y1:height*(.3+rand()*.5)};nextComet=t+18+rand()*20;}
    if(cometPath){const p=(t-cometStart)/2.6;if(p>=1){cometPath=null;comet.visible=false;}else{
      const e=easeOutCubic(p)*.3+p*.7,x=cometPath.x0+(cometPath.x1-cometPath.x0)*e,y=cometPath.y0+(cometPath.y1-cometPath.y0)*e;
      comet.visible=true;comet.position.set(x,y);comet.rotation=Math.atan2(cometPath.y1-cometPath.y0,cometPath.x1-cometPath.x0);comet.width=Math.min(width*.22,180);comet.height=3;comet.alpha=Math.sin(p*Math.PI)*.85;}}
    if(ambient.length){const kind=palette.ambient.kind;for(let i=0;i<ambient.length;i++){const s=ambient[i];ambientPose(kind,i,t,width,height,pose);
      s.position.set(pose.x,pose.y);s.rotation=pose.rotation;s.width=pose.size*pose.squash;s.height=pose.size;s.scale.x=Math.abs(s.scale.x)*pose.flip;s.alpha=pose.alpha*(1-starDim);}}
    const target=kinds.map(k=>palettes[k]??palettes.orbit),blend=reduced?1:1-Math.exp(-dt*.9);
    for(let i=0;i<3;i++)tint[i]+=(target.reduce((s,c)=>s+c[i],0)/target.length-tint[i])*blend;
    scene.wash.tint=(Math.round(tint[0])<<16)|(Math.round(tint[1])<<8)|Math.round(tint[2]);
    post.blendGrade(kinds,blend);
  }
  function drawTrail(t,flying,boost,run,x,y,size,rotation){
    const {camera:g,reduced}=config,[nozzleX,nozzleY]=rider.nozzle;
    const nx=x+(Math.cos(rotation)*nozzleX-Math.sin(rotation)*nozzleY)*size,ny=y+(Math.sin(rotation)*nozzleX+Math.cos(rotation)*nozzleY)*size;
    if(flying&&!reduced)trailPoints.push({y:ny,t,boost:boost?1:0,phase:run.phase>0});
    while(trailPoints.length&&t-trailPoints[0].t>TRAIL_SECONDS)trailPoints.shift();
    if(!flying)trailPoints.length=0;
    trail.clear();if(trailPoints.length<2)return;
    const speed=g.r*.9;
    for(let i=trailPoints.length-1;i>0;i--){
      const a=trailPoints[i],b=trailPoints[i-1],ageA=(t-a.t)/TRAIL_SECONDS,ageB=(t-b.t)/TRAIL_SECONDS;
      const ax=nx-(t-a.t)*speed,bx=nx-(t-b.t)*speed,wa=size*.11*(1-ageA),wb=size*.11*(1-ageB);
      const alpha=(1-ageA)*(.18+.4*a.boost);if(alpha<=.01)continue;
      trail.poly([ax,a.y-wa,bx,b.y-wb,bx,b.y+wb,ax,a.y+wa]).fill({color:a.phase?0xa98bff:palette.trail,alpha});
    }
  }
  function drawGhosts(t,run,flying,x,y,rotation,size){
    const {camera:g,reduced}=config;
    if(flying&&!reduced&&run.phase>0&&rocketTexture&&t-lastGhost>.045){lastGhost=t;ghostData.push({x,y,rotation,t0:t});if(ghostData.length>ghosts.children.length)ghostData.shift();}
    ghostData=ghostData.filter(gh=>t-gh.t0<GHOST_SECONDS);
    ghosts.children.forEach((s,i)=>{const gh=ghostData[i];s.visible=!!gh;if(!gh)return;const age=(t-gh.t0)/GHOST_SECONDS;
      s.texture=rocketTexture;s.width=s.height=size;s.position.set(gh.x-(t-gh.t0)*g.r*.9,gh.y);s.rotation=gh.rotation;s.alpha=.5*(1-age);});
  }
  function drawParticles(particles){
    for(let i=0;i<particles.length;i++){
      const p=particles[i];let s=particlePool[i];if(!s){s=sprite(tex.glow,scene.particles);s.anchor.set(.5);particlePool.push(s);}
      const life=Math.max(0,p.life/p.max),kind=p.kind||'glow';s.visible=true;s.position.set(p.x,p.y);s.tint=p.color;
      if(kind==='spark'){s.texture=tex.spark;s.blendMode='add';s.rotation=Math.atan2(p.vy,p.vx);const speed=Math.hypot(p.vx,p.vy);s.width=Math.max(p.size*2.5,speed*.07);s.height=p.size*1.3;s.alpha=life;}
      else if(kind==='ring'){s.texture=tex.ring;s.blendMode='add';s.rotation=0;const d=p.size*easeOutCubic(1-life);s.width=s.height=d;s.alpha=life*.9;}
      else if(kind==='bit'&&tex.bits.length){s.texture=tex.bits[p.variant%tex.bits.length];s.tint=0xffffff;s.blendMode='normal';s.rotation=p.rot+(p.max-p.life)*p.spin;s.width=s.height=p.size;s.alpha=Math.min(1,life*2.5);}
      else if(kind==='smoke'){s.texture=tex.glow;s.blendMode='normal';s.rotation=0;s.width=s.height=p.size*(1+(1-life)*1.5);s.alpha=life*.35;}
      else{s.texture=tex.glow;s.blendMode='add';s.rotation=0;s.width=s.height=p.size*2.2;s.alpha=life*.8;}
    }
    for(let i=particles.length;i<particlePool.length;i++)particlePool[i].visible=false;
  }
  function render({run,mode,watching,boost,flying,t,dt,frameMs=16.7,phase,particles,comboUntil,comboText,comboTitle='CLOSE CALL',rocket,darkImages,juice,death,season='classic'}){
    if(season!==theme&&config&&!lost&&!destroyed)resize({...config,season});
    if(lost||destroyed||!scene)return;frame++;
    const {camera:g,width,height,reduced}=config;
    if(mode==='ready'&&(prevMode==='intro'||prevMode==='dead'))diveStart=t;
    prevMode=mode;
    const offset=juice?shakeOffset(juice,t,reduced):{x:0,y:0,rotation:0};
    // Darkn1de's staging is derived from the run alone, so it adds to juice rather than using it.
    const showDark=mode!=='intro';
    darkView=darkn1deView(run,reduced,trackDark(darkMemory,run));
    const darkFx=showDark?darkView.fx:null;
    if(darkFx?.shake){const s=darkFx.shake*g.r*.03;offset.x+=s*Math.sin(t*61)*Math.cos(t*23);offset.y+=s*Math.sin(t*53+1.7)*Math.cos(t*29);offset.rotation+=darkFx.shake*.012*Math.sin(t*47);}
    const kinds=phase.kinds.length?phase.kinds:[phase.kind];
    drawBackground(t,dt,offset,reduced,kinds,showDark?darkView.starDim:0);
    const x=g.cx,size=rocketSize(g.r);let y=g.cy-run.radius*g.r;
    // Camera: lobby wide shot, dive into orbit on launch, punch toward the ship.
    const dive=reduced?0:1-easeOutCubic((t-diveStart)/DIVE_SECONDS);
    const intro=mode==='intro'&&!reduced?.92+.012*Math.sin(t*.25):1;
    const scale=(mode==='intro'?intro:1-.08*dive)+(juice&&!reduced?juice.zoom:0)+(darkFx?.zoom??0);
    const pivotX=dive>.01||mode==='intro'?g.cx:x,pivotY=dive>.01||mode==='intro'?g.cy:y;
    for(const layer of [world,ui]){layer.pivot.set(pivotX,pivotY);layer.position.set(pivotX+offset.x,pivotY+offset.y);layer.scale.set(scale);layer.rotation=offset.rotation;}
    hole.render(t-(showDark?darkView.holeTime:0),run);holeGlow.alpha=1-(showDark?darkView.holeDim:0);
    atmosphere?.update(t,{run,tier:scene.tier,offset,starDim:showDark?darkView.starDim:0,holeDim:showDark?darkView.holeDim:0,holeTime:t-(showDark?darkView.holeTime:0)});
    dark.ensure(darkImages);
    dark.update({view:darkView,run,g,t,reduced,tier:scene.tier,show:showDark,shipX:x,shipY:y,labelGlitch:showDark&&darkView.captionGlitch});
    objectFx.begin({t,tier:scene.tier,run});
    let index=0;if(mode!=='intro'){for(const o of run.objects)drawObject(o,index++,t);for(const o of run.crossers)drawObject(o,index++,t);}
    for(let i=index;i<objectPool.length;i++)objectPool[i].node.visible=false;
    drawPhase(run,phase,mode!=='intro',t);phaseGraphics.visible=mode!=='intro';
    storm.visible=mode!=='intro'&&!reduced&&kinds.includes('asteroids');
    if(storm.visible)storm.children.forEach((s,i)=>{const r=seeded(i*7+1),speed=width*(.9+r()*.8),span=width+300,px=width+150-((r()*span+t*speed)%span),py=((r()*height+t*speed*.35)%(height+100))-50;
      s.position.set(px,py);s.rotation=Math.atan2(.35,-1);s.width=30+r()*60;s.height=1.6;s.alpha=.22;});
    // Ship, including the death sequence: spaghettification into the hole, or a hard break-up.
    let deathProgress=0;
    if(mode==='dead'&&death)deathProgress=clamp((t-death.t0)/.95,0,1);
    const spaghetti=mode==='dead'&&death?.fell&&deathProgress<1&&!reduced;
    ship.visible=spaghetti||!(mode==='dead'||(watching&&!run.alive));
    if(spaghetti){const e=easeInCubic(deathProgress);y=death.y+(g.cy-death.y)*e*.82;}
    ship.position.set(x,y);
    ship.rotation=0;ship.scale.set(1);ship.alpha=1;
    const pulse=reduced?0:(1+Math.sin(t*Math.PI*1.2))/2;
    ready.visible=!spaghetti&&(run.energy>=100||resonanceReady(run))&&run.phase<=0;ready.scale.set(reduced?1:(.59+pulse*.025)/.615);ready.alpha=.8+pulse*.2;
    warning.visible=!spaghetti&&run.heat>=65;shield.visible=!spaghetti&&run.phase>0;
    text(warning.children[1],isInverted(run)?'RELEASE TO COOL':'BOOST TO COOL',`700 10px ${FONT}`,'#ffcca7',0,size*.78+7);
    text(you,'YOU',`700 11px ${FONT}`,'#d6faff',0,0);
    const tremble=rocketTremble(run.multiplier,run.time,reduced);shipTurn.position.set(tremble.x,tremble.y);shipTurn.rotation=Math.PI*.23-run.velocity*.6+tremble.angle;
    if(spaghetti){const e=easeInCubic(deathProgress);ship.rotation=Math.PI/2;shipTurn.rotation+=e*6;ship.scale.set(1+e*2.6,1-e*.8);ship.alpha=1-e;}
    boostLevel+=((boost&&flying?1:0)-boostLevel)*(1-Math.exp(-dt*14));
    const flicker=reduced?1:.92+.08*Math.sin(t*61)+.05*Math.sin(t*37);
    const flameOn=flying||mode==='ready';
    flame.mesh.visible=flameOn&&!spaghetti;
    flame.mesh.scale.set(size*(.2+.48*boostLevel)*flicker,size*(.2+.12*boostLevel));
    flame.update(reduced?0:t,.55+.45*boostLevel,run.phase>0?[.7,.55,1]:palette.flame);
    engineGlow.visible=flame.mesh.visible;engineGlow.width=engineGlow.height=size*(.45+.55*boostLevel)*flicker;engineGlow.alpha=.1+.28*boostLevel;
    rocketFallback.visible=!(rocket.complete&&rocket.naturalWidth);
    if(rocket.complete&&rocket.naturalWidth){let texture=sourceImages.get(rocket);if(!texture){texture=new Texture({source:new ImageSource({resource:rocket})});textures.push(texture);sourceImages.set(rocket,texture);}rocketTexture=texture;rocketSprite.texture=texture;rocketSprite.width=rocketSprite.height=size;}
    heat.update(size,visualHeat(run.heat,run.multiplier),run.time,reduced);
    objectFx.frame({x,y,size,rotation:shipTurn.rotation,worldRotation:ship.rotation,nozzle:rider.nozzle,flying,boost,run,dt,texture:rocketTexture,visible:ship.visible&&!spaghetti,mode});
    you.visible=flying&&run.time<8&&ship.visible;you.position.set(x,y-size*.55-5);
    drawParticles(particles);
    // Screen-space overlays and post-processing.
    const effective=scene.tier;
    border.visible=effective==='low'&&flying&&run.heat>65;border.alpha=(run.heat-65)/90;
    speedLines.visible=!reduced&&!!juice&&juice.speedLines>.02;
    if(speedLines.visible){speedLines.alpha=juice.speedLines*.6;speedLines.scale.set(1+(1-juice.speedLines)*.08);}
    const darkFlash=darkFx?.flash??0,juiceFlash=juice?juice.flash*.5:0,flashColor=darkFlash>juiceFlash?darkFx.flashColor:juice?.flashColor;
    flash.visible=Math.max(darkFlash,juiceFlash)>.005;
    if(flash.visible){flash.alpha=Math.max(darkFlash,juiceFlash);flash.tint=((flashColor[0]*255)<<16)|((flashColor[1]*255)<<8)|(flashColor[2]*255);}
    combo.visible=mode==='playing'&&t<comboUntil;
    if(combo.visible){const fontSize=Math.min(28,g.r*.045),cy=g.cy-g.r*.20,font=`700 ${fontSize}px ${FONT}`,age=t-(comboUntil-1.3);
      text(combo.children[0],comboTitle,font,'#9af3ff',g.cx,cy-fontSize*.55,g.r*.48);text(combo.children[1],comboText,font,'#f3f7fa',g.cx,cy+fontSize*.55,g.r*.48);
      const s=reduced?1:popScale(age);for(const child of combo.children)child.scale.set(s);combo.alpha=Math.min(1,(comboUntil-t)/.25);}
    if(effective!=='low'){
      lens.update({cx:g.cx,cy:g.cy,einstein:g.r*.4,tide:reduced?0:tideStrength(run,reduced),time:t,ring:.3});
      const waves=(juice?.waves??[]).map(w=>{const age=t-w.t0;return {x:w.x,y:w.y,radius:age*720,strength:reduced?0:w.strength*(1-age/1.4)};});
      // His shockwaves radiate from the hole and take priority over the two juice slots.
      if(darkFx?.waves.length)waves.unshift(...darkFx.waves.slice(-2).map(w=>({x:g.cx,y:g.cy,radius:w.age*720,strength:w.strength})));
      post.update({width,height,cx:g.cx+offset.x,cy:g.cy+offset.y,r:g.r*scale,time:t,chroma:reduced?0:Math.max(juice?.chroma??0,darkFx?.chroma??0),grain:reduced?0:.032,vignette:.9,saturation:darkFx?.saturation??1,gain:darkFx?.gain,
        heat:flying&&run.heat>65?clamp((run.heat-65)/35,0,1)*.55:0,haze:0,waves});
    }
    // Fast background motion (a comet, the tide ripple, Darkn1de dimming the stars) redraws the cache every frame.
    const starDim=showDark?darkView.starDim:0,features=tierFeatures(effective);
    const bgMoving=!!cometPath||(effective!=='low'&&!reduced&&tideStrength(run,reduced)>0)||Math.abs(starDim-lastStarDim)>.004;
    if(pipe.refreshBackground(bg,t,features,bgMoving))lastStarDim=starDim;
    pipe.bloom.render(holeGlow);
    pipe.draw(scene,features);
    // Drop artwork after it leaves the scene; no unbounded per-run texture cache.
    for(const [key,entry] of objectTextures)if(entry.used!==frame){objectTextures.delete(key);retire(entry.texture);}
    for(const [key,entry] of labels)if(frame-entry.used>600){labels.delete(key);retire(entry.texture);}
  }
  function retire(texture){const index=textures.indexOf(texture);if(index>=0)textures.splice(index,1);texture.destroy(true);}
  const contextLost=e=>{e.preventDefault();lost=true;onLost();};
  const contextRestored=()=>{if(destroyed)return;lost=false;pipe.probe.reset();if(config)resize(config);onRestored();};
  canvas.addEventListener('webglcontextlost',contextLost);canvas.addEventListener('webglcontextrestored',contextRestored);
  return {app,resize,render,setQuality,caps,pipe,applyTier,
    // Internals for local visual QA (the dev hook); nothing in the game reads them.
    debug:()=>({scene,bg,world,ui,overlay,holeGlow,hole,atmosphere,objectFx,config}),
    resetTransient(time=0){trailPoints=[];ghostData=[];lastGhost=time;boostLevel=0;cometPath=null;nextComet=time+12;if(comet)comet.visible=false;},get tier(){return scene?.tier??tier;},stats(){return {tier:scene?.tier??tier,textures:textures.length,objects:objectPool.length,particles:particlePool.length,stageChildren:app.stage.children.length,textureBytes:textures.reduce((sum,t)=>sum+t.source.pixelWidth*t.source.pixelHeight*4,0)+(hole?.textureBytes??0),targetBytes:pipe.textureBytes,scale,resolution:pipe.resolution,hdr:pipe.hdr,probeReads:pipe.probe.reads,warmupMs:scene?.warmupMs};},get lost(){return lost;},destroy(){if(destroyed)return;destroyed=true;canvas.removeEventListener('webglcontextlost',contextLost);canvas.removeEventListener('webglcontextrestored',contextRestored);clearScene();lens.filter.destroy();pipe.destroy();app.destroy({removeView:false,releaseGlobalResources:true});}};
}
