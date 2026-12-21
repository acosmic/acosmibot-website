import { drawSeasonalObject } from './seasonal.mjs';
import { seeded } from './vfx-art.mjs';
// v13 crystal rocks (entity-art imports drawRockAlbedo back; the cycle is call-time only).
import { drawCrystalRock } from './entity-art.mjs';
// Local artwork is shared by the retained GPU sprites and Canvas rollback renderer.
// Silhouettes stay within the collision radius `rr`; detail is seeded by shape.
// `lit` asks for albedo only (no painted light): the GPU light rig shades it instead.
const TAU = Math.PI * 2;
export function drawObjectArt(ctx,o,rr,reduced,theme='classic',{lit=false}={}){
  if(drawSeasonalObject(ctx,o,rr,theme,reduced||lit))return;
  if(o.type==='resonance'){
    ctx.save();ctx.strokeStyle='#8afff5';ctx.lineWidth=Math.max(1,rr*.12);ctx.shadowColor='#62fff0';ctx.shadowBlur=reduced||lit?0:rr*.5;
    ctx.beginPath();for(let i=0;i<6;i++){const a=i*Math.PI/3;const x=Math.cos(a)*rr,y=Math.sin(a)*rr;if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);}ctx.closePath();ctx.fillStyle='#123b4b';ctx.fill();ctx.stroke();
    ctx.scale(.5,.5);drawShard(ctx,rr,reduced||lit);ctx.restore();
  }else if(o.type==='shard') drawShard(ctx,rr,reduced||lit);
  else if(o.type==='plasma') drawPlasma(ctx,rr,reduced,o.shape);
  else if(o.type==='crystal') drawCrystalRock(ctx,rr,o.shape);
  else if(lit) drawRockAlbedo(ctx,rr,o.shape);
  else drawRock(ctx,rr,o.shape);
}
// A brilliant-cut gem: crown facets catch the light top-left and a white table glint sits
// near the top. Every facet stays a bright cyan, never a dark tone, so a shard cannot be
// mistaken for a hazard on any quality tier or in any season.
export function drawShard(ctx,rr,reduced){
  ctx.save();
  ctx.shadowColor='#00d9ff';ctx.shadowBlur=reduced?0:rr*.6;
  const T=[0,-rr*1.5],R=[rr,0],B=[0,rr*1.5],L=[-rr,0];
  ctx.fillStyle='#4fdcf7';ctx.beginPath();ctx.moveTo(...T);ctx.lineTo(...R);ctx.lineTo(...B);ctx.lineTo(...L);ctx.closePath();ctx.fill();
  ctx.shadowBlur=0;
  const TL=[-rr*.48,-rr*.42],TR=[rr*.48,-rr*.42],BL=[-rr*.42,rr*.5],BR=[rr*.42,rr*.5],C=[rr*.06,-rr*.12],K=[0,rr*.62];
  const facets=[
    [T,TL,C,'#f4ffff'],[T,C,TR,'#d2fbff'],[T,L,TL,'#b6f7ff'],[T,TR,R,'#84ecff'],
    [L,TL,C,'#8ff1ff'],[R,C,TR,'#4fdcf7'],[L,C,BL,'#5fe2fa'],[R,BR,C,'#34c9ee'],
    [BL,C,K,'#52daf6'],[C,BR,K,'#30c2ea'],[L,BL,B,'#3ccff2'],[R,B,BR,'#28b6e2'],[BL,K,B,'#38c8ee'],[K,BR,B,'#22aadb'],
  ];
  for(const [a,b,c,color] of facets){ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.lineTo(...c);ctx.closePath();ctx.fill();}
  ctx.strokeStyle='rgba(235,255,255,.55)';ctx.lineWidth=Math.max(.5,rr*.05);ctx.lineJoin='round';
  for(const [a,b] of [[TL,C],[C,TR],[C,BL],[C,BR],[TL,L],[TR,R],[BL,K],[BR,K],[C,K]]){ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();}
  ctx.strokeStyle='#f2feff';ctx.lineWidth=Math.max(.8,rr*.07);
  ctx.beginPath();ctx.moveTo(...T);ctx.lineTo(...R);ctx.lineTo(...B);ctx.lineTo(...L);ctx.closePath();ctx.stroke();
  ctx.globalAlpha=.95;ctx.fillStyle='#ffffff';ctx.beginPath();ctx.moveTo(-rr*.22,-rr*.9);ctx.lineTo(rr*.06,-rr*1.02);ctx.lineTo(-rr*.06,-rr*.4);ctx.closePath();ctx.fill();
  ctx.restore();
}
function drawPlasma(ctx,rr,reduced,shape=0){
  const rand=seeded(Math.floor(Math.abs(shape)*1000)+17);
  ctx.save();
  const halo=ctx.createRadialGradient(0,0,0,0,0,rr*1.35);
  halo.addColorStop(0,'rgba(255,240,235,.9)');halo.addColorStop(.28,'rgba(255,120,150,.6)');
  halo.addColorStop(.62,'rgba(255,60,110,.14)');halo.addColorStop(1,'rgba(255,40,90,0)');
  ctx.fillStyle=halo;ctx.beginPath();ctx.arc(0,0,rr*1.35,0,TAU);ctx.fill();
  ctx.shadowColor='#ff6b8c';ctx.shadowBlur=reduced?0:rr*.35;
  ctx.strokeStyle='#ffc1c9';ctx.lineWidth=Math.max(1.5,rr*.16);ctx.beginPath();ctx.arc(0,0,rr*.92,0,TAU);ctx.stroke();
  ctx.shadowBlur=0;ctx.strokeStyle='#fff3f0';ctx.lineWidth=Math.max(1,rr*.06);
  for(let arc=0;arc<5;arc++){
    let a=rand()*TAU,r=rr*.25;ctx.beginPath();ctx.moveTo(Math.cos(a)*r,Math.sin(a)*r);
    for(let k=0;k<4;k++){a+=(rand()-.5)*.9;r+=rr*.17;ctx.lineTo(Math.cos(a)*r,Math.sin(a)*r);}
    ctx.stroke();
  }
  ctx.fillStyle='#ffffff';ctx.beginPath();ctx.arc(0,0,rr*.24,0,TAU);ctx.fill();
  ctx.restore();
}
// The rock outline: a seeded lumpy polygon. Every vertex stays inside `rr`.
export function rockOutline(rr,shape=0){
  const rand=seeded(Math.floor(Math.abs(shape)*1000)+3),points=14,outline=[];
  for(let i=0;i<points;i++){const a=i*TAU/points,r=rr*(.82+.12*Math.sin(shape+i*7)+rand()*.06);outline.push([Math.cos(a)*r,Math.sin(a)*r]);}
  return {outline,rand};
}
function drawRock(ctx,rr,shape=0){
  const {outline,rand}=rockOutline(rr,shape);
  ctx.save();
  ctx.beginPath();outline.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();
  const body=ctx.createRadialGradient(-rr*.35,-rr*.4,rr*.1,0,0,rr*1.05);
  body.addColorStop(0,'#c7a9a5');body.addColorStop(.35,'#7c6676');body.addColorStop(.75,'#3a2e44');body.addColorStop(1,'#1a1626');
  ctx.fillStyle=body;ctx.fill();
  ctx.clip();
  for(let i=0;i<Math.round(rr*1.8);i++){
    const x=(rand()-.5)*rr*1.8,y=(rand()-.5)*rr*1.8,s=.5+rand()*Math.max(1,rr*.05);
    ctx.fillStyle=rand()<.5?'rgba(20,14,30,.35)':'rgba(240,210,200,.18)';ctx.fillRect(x,y,s,s);
  }
  for(let i=0;i<3;i++){
    const a=rand()*TAU,d=rand()*rr*.5,cr=rr*(.12+rand()*.16),x=Math.cos(a)*d,y=Math.sin(a)*d;
    ctx.fillStyle='rgba(18,12,28,.55)';ctx.beginPath();ctx.arc(x,y,cr,0,TAU);ctx.fill();
    ctx.strokeStyle='rgba(240,205,190,.35)';ctx.lineWidth=Math.max(.8,cr*.22);
    ctx.beginPath();ctx.arc(x,y,cr,Math.PI*.15,Math.PI*1.05);ctx.stroke();
  }
  const shade=ctx.createLinearGradient(-rr,-rr,rr,rr);
  shade.addColorStop(0,'rgba(0,0,0,0)');shade.addColorStop(.55,'rgba(0,0,0,.05)');shade.addColorStop(1,'rgba(6,4,16,.55)');
  ctx.fillStyle=shade;ctx.fillRect(-rr*1.2,-rr*1.2,rr*2.4,rr*2.4);
  ctx.restore();
  ctx.strokeStyle='rgba(225,195,195,.7)';ctx.lineWidth=Math.max(1,rr*.06);ctx.lineJoin='round';
  ctx.beginPath();outline.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.stroke();
}

// ---- Lit rock albedo ----
// Unlit surface colour only. The normal map derived from this painting turns dark bowls
// into craters and pale ridges into raised rims, so the paint doubles as a height sketch.
// Three mineral palettes (basalt mauve, iron rust, slate) keep a field of rocks varied.
const ROCK_PALETTES=[
  ['#8b7781','#5f4f5c','#b49aa0','#3a2d3d'],
  ['#8d7767','#5f4a40','#b79c84','#3b2a24'],
  ['#7a7486','#4d4a5c','#a8a2b6','#2c2a3a'],
];
// Midpoint-smoothed closed curve: rounds the polygon corners and stays inside it.
function smoothPath(ctx,points){
  const n=points.length,mid=i=>[(points[i%n][0]+points[(i+1)%n][0])/2,(points[i%n][1]+points[(i+1)%n][1])/2];
  ctx.beginPath();ctx.moveTo(...mid(0));
  for(let i=1;i<=n;i++){const [mx,my]=mid(i);ctx.quadraticCurveTo(points[i%n][0],points[i%n][1],mx,my);}
  ctx.closePath();
}
// Chunkier asteroid silhouette for the lit path: fewer, more varied vertices (8-12) and
// one flattened facet, then rounded by the midpoint curve. Every vertex stays inside rr.
export function litRockOutline(rr,shape=0){
  const rand=seeded(Math.floor(Math.abs(shape)*1000)+3),points=8+Math.abs(Math.floor(shape))%5,outline=[],flat=rand()*TAU;
  for(let i=0;i<points;i++){
    const a=i*TAU/points+(rand()-.5)*.35,lump=.78+.12*Math.sin(shape*.7+i*2.3)+rand()*.1;
    const facet=Math.cos(a-flat)>.75?.86:1;
    outline.push([Math.cos(a)*rr*Math.min(.99,lump*facet),Math.sin(a)*rr*Math.min(.99,lump*facet)]);
  }
  return {outline,rand};
}
export function drawRockAlbedo(ctx,rr,shape=0){
  const {outline,rand}=litRockOutline(rr,shape),[base,dark,light,deep]=ROCK_PALETTES[Math.abs(Math.floor(shape))%ROCK_PALETTES.length];
  ctx.save();
  smoothPath(ctx,outline);ctx.fillStyle=base;ctx.fill();ctx.clip();
  // Broad mottling: soft blotches of lighter and darker mineral.
  for(let i=0;i<14;i++){
    const x=(rand()-.5)*rr*1.7,y=(rand()-.5)*rr*1.7,r=rr*(.18+rand()*.32),g=ctx.createRadialGradient(x,y,0,x,y,r);
    const color=rand()<.5?dark:light;g.addColorStop(0,color+'66');g.addColorStop(1,color+'00');
    ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);
  }
  // A darker band (a fracture plane) across some rocks.
  if(rand()<.6){const a=rand()*Math.PI;ctx.save();ctx.rotate(a);const g=ctx.createLinearGradient(0,-rr*.2,0,rr*.2);
    g.addColorStop(0,deep+'00');g.addColorStop(.5,deep+'88');g.addColorStop(1,deep+'00');ctx.fillStyle=g;ctx.fillRect(-rr,-rr*.2+rand()*rr*.3,rr*2,rr*.4);ctx.restore();}
  // Craters: dark bowl, pale raised lip. The normal map reads these as real relief.
  const craters=3+Math.floor(rand()*3);
  for(let i=0;i<craters;i++){
    const a=rand()*TAU,d=rand()*rr*.55,cr=rr*(.1+rand()*.17),x=Math.cos(a)*d,y=Math.sin(a)*d;
    // One soft gradient: a shaded bowl, then a pale raised lip that fades into the plain.
    const bowl=ctx.createRadialGradient(x,y,0,x,y,cr*1.35);
    bowl.addColorStop(0,deep+'90');bowl.addColorStop(.5,dark+'70');bowl.addColorStop(.72,light+'70');bowl.addColorStop(1,light+'00');
    ctx.fillStyle=bowl;ctx.beginPath();ctx.arc(x,y,cr*1.35,0,TAU);ctx.fill();
  }
  // Fine grain and a few bright mineral flecks (they catch the specular).
  for(let i=0;i<Math.round(rr*2.2);i++){
    const x=(rand()-.5)*rr*1.9,y=(rand()-.5)*rr*1.9,s=.5+rand()*Math.max(.8,rr*.05);
    ctx.fillStyle=rand()<.55?deep+'55':light+'44';ctx.fillRect(x,y,s,s);
  }
  for(let i=0;i<4;i++){ctx.fillStyle='#f3e6dd';ctx.fillRect((rand()-.5)*rr*1.3,(rand()-.5)*rr*1.3,Math.max(.6,rr*.05),Math.max(.6,rr*.05));}
  ctx.restore();
}
