import{Arena,WIDTH,HEIGHT,MAPS,WEAPONS,RARITIES,CONDITION_COLORS,damageFor,bowPose,bowAnchor,punchPose}from './engine.js?v=retro2';
import {drawRetroStage, isRetro, stageArt} from './retro.js?v=retro2';
import {plateBounds} from './plates.js';
import {avatar,emoteUrl} from './emotes.js';
const $=id=>document.getElementById(id);
const scenery=$('arena').getContext('2d',{alpha:true});
const foreground=$('foreground').getContext('2d',{alpha:true});
let c=scenery;
function fitStage(){
  $('stage').style.setProperty('--fit',String(Math.min(innerWidth/WIDTH,innerHeight/HEIGHT)));
}
fitStage();
window.addEventListener('resize',fitStage);
const query=new URLSearchParams(location.search),demo=!location.hash&&(query.get('demo')==='1'||query.has('preview'));if(demo)document.body.classList.add('demo');
const startMap=demo&&Object.hasOwn(MAPS,query.get('map'))?query.get('map'):'ruins';
let game=new Arena({map:startMap}),paused=false,gallery=false,statusGallery=false,visualTime=0,seq=0,last=performance.now(),acc=0;
const images=new Map(),names=['MoonMoth','Ashboish','NebulaFox','Starling','CozyCritter','Cosmic','SillyGoose','FrostBunny','Mochi','LunarCat','JellyBean','Orbit'];
const seed=()=>{for(let i=0;i<8;i++)game.chat({id:'demo'+i,name:names[i]});seq=8;};if(demo)seed();
function poly(points,fill,stroke='#ffffff40',lw=2){c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.fillStyle=fill;c.fill();if(stroke){c.strokeStyle=stroke;c.lineWidth=lw;c.stroke();}}
function rect(x,y,w,h,r,fill){c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=fill;c.fill();}
function line(x1,y1,x2,y2,color,width){c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.strokeStyle=color;c.lineWidth=width;c.lineCap='round';c.stroke();}
function gradient(x,y,x2,y2,colors){const g=c.createLinearGradient(x,y,x2,y2);colors.forEach((col,i)=>g.addColorStop(i/(colors.length-1),col));return g;}
function glow(x,y,r,col){const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,col);g.addColorStop(1,'#0000');c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);}
function text(s,x,y,size=20,color='#fff',weight=700){c.lineJoin='round';c.font=weight+' '+size+'px system-ui';c.textAlign='center';c.textBaseline='middle';c.lineWidth=5;c.strokeStyle='#10131bcc';c.strokeText(s,x,y);c.fillStyle=color;c.fillText(s,x,y);}

const atlasSources={common:'./storybook-common.png',forge:'./storybook-forge.png',staves:'./storybook-magic.png',platforms:'./storybook-platforms.png'};
const prison=new Image();
prison.src='./storybook-prison.png';
const glove=new Image();
glove.src='./storybook-fist.png';
const atlas={common:[],forge:[],platforms:[],staves:[]};
function loadAtlas(key,columns,rows){
  const image=new Image();
  image.onload=()=>{
    const buffer=document.createElement('canvas');buffer.width=image.naturalWidth;buffer.height=image.naturalHeight;
    const g=buffer.getContext('2d',{willReadFrequently:true});g.drawImage(image,0,0);
    const {data}=g.getImageData(0,0,buffer.width,buffer.height);
    const cells=[];
    for(let row=0;row<rows;row++)for(let col=0;col<columns;col++){
      const divisions=key==='forge'?[0,390,797,1254]:key==='staves'?[0,357,725,1083,1448]:null;
      const x0=Math.floor(col*buffer.width/columns),x1=Math.floor((col+1)*buffer.width/columns);
      const y0=divisions?divisions[row]:Math.floor(row*buffer.height/rows);
      const y1=divisions?divisions[row+1]:Math.floor((row+1)*buffer.height/rows);
      let l=x1,r=x0,t=y1,b=y0;
      for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
        if(data[(y*buffer.width+x)*4+3]>(key==='platforms'?22:92)){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}
      }
      cells.push(l<=r&&t<=b?{image,x:l,y:t,w:r-l+1,h:b-t+1}:null);
    }
    atlas[key]=cells;
  };
  image.src=atlasSources[key];
}
loadAtlas('common',4,1);loadAtlas('forge',4,3);loadAtlas('platforms',1,3);loadAtlas('staves',3,4);
const weaponSpriteIndex={sword:0,mace:1,dagger:2,bow:3,frost:4,fire:5,void:6,fists:7};
function useStorybook(){
  const theme=stageArt(game.map,game.config.style);
  return gallery||theme==='garden'||isRetro(theme);
}
const staffKeys=['frost','fire','void'];
const isStaff=key=>staffKeys.includes(key);
const rarityKeys=['common','rare','epic','legendary'];
const weaponHeight={sword:1.20,dagger:.68,mace:1.02,bow:1.10,frost:1.65,fire:1.65,void:1.65,fists:1};
function drawWeaponSprite(key,size,rarity='common',nock=0){
  const staff=isStaff(key),tier=rarityKeys.indexOf(rarity);
  const sprite=staff?atlas.staves[tier*3+staffKeys.indexOf(key)]:
    tier?atlas.forge[(tier-1)*4+weaponSpriteIndex[key]]:atlas.common[weaponSpriteIndex[key]];
  if(!sprite)return false;
  const h=size*1.35*weaponHeight[key],w=Math.min(sprite.w*h/sprite.h,h*.85);
  c.save();
  if(key==='bow')c.scale(-1,1);
  if(tier>=2){c.shadowColor=RARITIES[rarity].color+'99';c.shadowBlur=5;}
  c.drawImage(sprite.image,sprite.x,sprite.y,sprite.w,sprite.h,-w/2,-h/2,w,h);
  c.restore();
  if(key==='bow'&&nock!==null){
    const tail=-w*.45-nock,tip=20-nock;
    if(nock>0){
      line(-w*.43,-h*.44,tail,0,'#fff1be',1.4);
      line(tail,0,-w*.43,h*.44,'#fff1be',1.4);
    }
    line(tail,0,tip,0,'#d4ac77',2);
    poly([[tail,0],[tail-8,-4],[tail+3,0],[tail-8,4]],'#fff2c2',null);
    poly([[tip+6,0],[tip-4,-4],[tip-4,4]],'#ffe9ad','#f7e6bd',1);
  }
  return true;
}
// Build modular platform art once per width and theme. Every section uses the
// same isotropic source-to-destination scale, so flowers, books, stones and
// roots stay the same size on short ledges and wide floor platforms.
const platformCache=new Map();
function assembledPlatform(sprite,width,variant){
 const HEIGHT=58,DPR=2,key=variant+':'+width;let cached=platformCache.get(key);if(cached)return cached;
 const output=document.createElement('canvas'),W=width+10;output.width=Math.ceil(W*DPR);output.height=HEIGHT*DPR;
 const g=output.getContext('2d');g.scale(DPR,DPR);g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';
 const scale=HEIGHT/sprite.h,natural=sprite.w*scale;
 // Rounded, tapered outer tips remain at their designed size. Only the
 // middle is repeated/cropped. No source slice is independently stretched.
 const cap=Math.min(natural*.17,(W-32)*.5),capSrc=cap/scale;
 const sourceMiddle=sprite.w-2*capSrc;
 function slice(sx,sw,dx,flip=false){
   const dw=sw*scale;g.save();if(flip){g.translate(dx+dw,0);g.scale(-1,1);dx=0;}
   g.drawImage(sprite.image,sprite.x+sx,sprite.y,sw,sprite.h,dx,0,dw,HEIGHT);g.restore();
 }
 slice(0,capSrc,0);
 const fill=W-2*cap,midNatural=sourceMiddle*scale;
 // Distribute equal-width cropped modules to avoid a thin leftover sliver.
 // Alternate orientation on long platforms; the end caps never mirror.
 const parts=Math.max(1,Math.ceil(fill/midNatural));const cell=fill/parts,srcWidth=cell/scale;
 for(let i=0;i<parts;i++){
   const spare=sourceMiddle-srcWidth;
   const offset=parts===1?spare/2:(i%2===0?spare*.42:spare*.58);
   slice(capSrc+offset,srcWidth,cap+i*cell,i%2===1);
 }
 slice(sprite.w-capSrc,capSrc,W-cap);
 // A single very thin top edge harmonizes grass joins without obscuring the illustration.
 // The physical walkable surface remains exactly the original map collision line.
 cached={canvas:output,w:W,h:HEIGHT};platformCache.set(key,cached);
 return cached;
}
function storybookPlatform(p){
 const [x,y,w]=p,variant=Math.abs(Math.floor(x/90+y/110))%3,sprite=atlas.platforms[variant];if(!sprite)return false;
 const a=assembledPlatform(sprite,w,variant);c.drawImage(a.canvas,x-5,y-5,a.w,a.h);return true;
}
function platform(p,theme){if(theme==='garden'&&storybookPlatform(p))return;const[x,y,w]=p;let top,edge,base,accent;if(theme==='garden'){top='#c7e8a7';edge='#769b57';base='#493d35';accent='#ebdc98';}else if(theme==='neon'){top='#e1dcff';edge='#7e68e8';base='#171c32';accent='#7bffef';}else{top='#c8e8fb';edge='#688eb0';base='#273345';accent='#ac91ff';}c.save();glow(x+w/2,y+12,w*.38,theme==='neon'?'#6e4de626':'#6091b018');poly([[x,y],[x+w,y],[x+w-24,y+25],[x+w*.79,y+50],[x+w*.27,y+42],[x+20,y+27]],gradient(x,y,x,y+60,[edge,base]),'#0c1728aa',3);poly([[x,y],[x+16,y-5],[x+w-16,y-5],[x+w,y],[x+w-10,y+11],[x+10,y+11]],gradient(x,y-5,x,y+12,[top,edge]),accent,2);for(let i=0;i<Math.floor(w/100);i++){const xx=x+40+i*100;poly([[xx,y+14],[xx+23,y+15],[xx+10,y+35]],'#ffffff17',null);if(theme==='garden'){line(xx,y+10,xx+12,y+33,'#86b86d',3);}else if(theme==='neon'){line(xx,y+20,xx+38,y+20,accent,3);}}c.restore();}
function weapon(key,x,y,size=60,angle=0,rarity='common',facing=1,nock=0){const w=WEAPONS[key];if(!w||key==='fists')return;c.save();c.translate(x,y);c.rotate(angle);if(key==='bow')c.scale(facing<0?-1:1,1);if(useStorybook()&&drawWeaponSprite(key,size,rarity,nock)){c.restore();return;}const ratio=weaponHeight[key]||1;c.scale(size/60*(isStaff(key)?.76:ratio),size/60*ratio);const silver=gradient(-12,-20,12,15,['#354d66','#e7f3ff','#91b3d7','#24354a']);const gold=gradient(-15,0,15,0,['#5b3b2b','#ffe6a3','#be8c4f','#5b3b2b']);c.shadowColor=w.color;c.shadowBlur=rarity==='common'?1.5:9;
if(key==='sword'||key==='dagger'){let l=key==='sword'?30:18;poly([[0,-l],[-8,-l+11],[-5,12],[5,12],[8,-l+11]],silver,'#d3f1ff',1.2);line(0,-l+4,0,9,'#f7ffff',1);rect(-12,10,24,5,2,gold);rect(-3,14,6,13,2,gradient(-3,14,3,27,['#53331f','#a36e43','#392820']));for(let j=0;j<3;j++)line(-3,16+j*4,3,18+j*4,'#d6b07a',.8);rect(-5,25,10,5,2,gold);}
else if(key==='mace'){rect(-4,-8,8,37,3,gradient(-4,0,4,25,['#513223','#c09158','#583321']));let pts=[];for(let i=0;i<16;i++){const a=i*Math.PI/8,r=i%2?13:19;pts.push([Math.cos(a)*r,Math.sin(a)*r-13]);}poly(pts,silver,'#fce8b1',1.4);glow(0,-13,12,'#fff5b24a');}
else if(key==='bow'){c.beginPath();c.moveTo(-6,-29);c.quadraticCurveTo(26,0,-6,29);c.strokeStyle=gold;c.lineWidth=7;c.stroke();line(-6,-29,-6,29,'#d4e8ff',1.5);if(nock!==null){line(-19,0,25-nock,0,'#b57c4d',2);poly([[25-nock,0],[14-nock,-5],[14-nock,5]],silver,'#f4e2c6',1);}}
else{const col=w.color;rect(-3,-19,6,49,2,gradient(-3,0,3,0,['#38261e','#ba905d','#4a3225']));rect(-5,-21,10,4,2,gold);rect(-4,25,8,4,2,gold);glow(0,-24,20,col+'50');poly([[0,-35],[7,-26],[4,-19],[0,-17],[-5,-20],[-7,-27]],gradient(-5,-35,5,-15,['#fff',col,'#2a194f']),col,1.5);}c.restore();}
function diamond(x,y,r,col,alpha=1){c.save();c.globalAlpha*=alpha;poly([[x,y-r],[x+r*.58,y],[x,y+r],[x-r*.58,y]],col,null);c.restore();}
function star(x,y,r,col,alpha=1,rotation=0){c.save();c.translate(x,y);c.rotate(rotation);c.globalAlpha*=alpha;poly([[0,-r],[r*.18,-r*.18],[r,0],[r*.18,r*.18],[0,r],[-r*.18,r*.18],[-r,0],[-r*.18,-r*.18]],col,null);c.restore();}
const noise=n=>{const k=Math.sin(n*127.1+311.7)*43758.5453;return k-Math.floor(k)};

function snowflake(x,y,r,color,alpha=1,rotation=0){
 c.save();c.translate(x,y);c.rotate(rotation);c.globalAlpha*=alpha;
 for(let k=0;k<6;k++){let a=k*Math.PI/3,dx=Math.cos(a),dy=Math.sin(a);line(0,0,dx*r,dy*r,color,1.2);let bx=dx*r*.56,by=dy*r*.56;for(const sign of [-1,1]){const q=a+sign*.72;line(bx,by,bx+Math.cos(q)*r*.32,by+Math.sin(q)*r*.32,color,.8);}}
 c.restore();
}
function flame(x,y,w,h,phase,intensity=1){
 // An animated tapered flame silhouette with separate hot core and transparent edges.
 c.save();c.translate(x,y);let sway=Math.sin(visualTime*12+phase)*w*.28,tip=Math.sin(visualTime*17+phase*2)*w*.20;
 c.globalAlpha*=intensity;c.beginPath();c.moveTo(-w*.48,0);c.bezierCurveTo(-w*.80,-h*.31,sway-w*.39,-h*.61,tip-w*.08,-h);c.bezierCurveTo(tip+w*.16,-h*.68,sway+w*.29,-h*.72,w*.36,-h*.40);c.bezierCurveTo(w*.74,-h*.18,w*.55,-h*.03,w*.42,0);c.quadraticCurveTo(0,h*.10,-w*.48,0);c.closePath();c.fillStyle=gradient(0,-h,0,h*.05,['#ff682800','#f64715b0','#ff871cdb','#ffd961e8']);c.fill();
 c.beginPath();c.moveTo(-w*.24,0);c.quadraticCurveTo(-w*.20,-h*.30,tip,-h*.66);c.quadraticCurveTo(w*.31,-h*.18,w*.20,0);c.closePath();c.fillStyle=gradient(0,-h*.65,0,0,['#fff0a400','#ffb84bb8','#fff8d4df']);c.fill();c.restore();
}
function weaponAura(key,x,y,rarity,size=58,angle=0,phase=0){
 if(game.config.effectsMode!=='full')return;
 const tier=RARITIES[rarity]||RARITIES.common,rank=Math.max(0,rarityKeys.indexOf(rarity)),element=isStaff(key),t=visualTime;if(rank===0&&!element)return;
 const h=size*1.35*(weaponHeight[key]||1),tipX=x+Math.sin(angle)*h*.44,tipY=y-Math.cos(angle)*h*.44,intensity=.55+rank*.15;
 const n=element?4+rank*3:1+rank*3,accent=tier.color;
 if(key==='frost'){
  glow(tipX,tipY,16+rank*6,'#6ce6ff30');
  for(let j=0;j<n;j++){let q=(t*(.32+noise(j+phase)*.19)+noise(j+7+phase))%1;let px=tipX+(noise(j+3)-.5)*(12+rank*8)+Math.sin(t*1.2+j)*5,py=tipY+q*(h*.77+12),a=Math.sin(Math.PI*q)*intensity;snowflake(px,py,2.5+rank*.7+(1-q)*1.8,j%4===0?'#fff': '#a5eaff',a,q*2+j);if(rank>=2&&j%3===0)diamond(px,py,2.4,accent,a*.7);}
 }else if(key==='fire'){
  glow(tipX,tipY,18+rank*7,'#ff773c50');flame(tipX,tipY+7,10+rank*3,16+rank*4,phase,intensity);
  for(let j=0;j<n;j++){let q=(t*(.72+noise(j+2)*.4)+noise(j+phase))%1,px=tipX+(noise(j+3)-.5)*(8+rank*9)*q+Math.sin(j+t*4)*4,py=tipY-q*(22+rank*12),a=(1-q)*intensity;glow(px,py,5+rank,'#ff814d65');diamond(px,py,1.4+rank*.45,j%3===0?'#fff1b5':'#ff9b45',a);}
 }else if(key==='void'){
  glow(tipX,tipY,18+rank*6,'#944dff45');
  for(let j=0;j<n;j++){let q=(t*(.45+noise(j)*.25)+noise(j+phase))%1,dx=(noise(j+4)-.5)*(38+rank*10)*(1-q),dy=(noise(j+7)-.5)*(35+rank*12)*(1-q),px=tipX+dx,py=tipY+dy,a=Math.sin(Math.PI*q)*intensity;glow(px,py,5+rank,'#9258ff60');star(px,py,2+rank*.55,j%4===0?'#e9cdff':'#b886ff',a,j);}
 }else{
  for(let j=0;j<n;j++){let q=(t*(.38+noise(j+phase)*.25)+noise(j+7))%1,side=noise(j+phase+9)>.5?1:-1,along=(noise(j+12)-.5)*h*.72,px=x+Math.sin(angle)*along+Math.cos(angle)*side*(4+q*(8+rank*4)),py=y-Math.cos(angle)*along+Math.sin(angle)*side*(4+q*9)-q*8,a=Math.sin(Math.PI*q)*intensity;
   if(key==='bow'){c.save();c.globalAlpha*=a;c.translate(px,py);c.rotate(j+q);poly([[0,-4],[2,0],[0,4],[-2,0]],j%3===0?'#bfe19d':accent,null);c.restore();}
   else if(key==='mace'){diamond(px,py,1.8+rank*.45,accent,a);}
   else{star(px,py,1.7+rank*.65,j%3===0?'#fff7df':accent,a,j*.5);}
  }
  if(rank>=2)glow(tipX,tipY,18+rank*5,accent+'35');
 }
}
const visibleImages=new Set();
function emote(fighter){
  if(!fighter.emote.startsWith('https://')){
    text(fighter.emote,fighter.x,fighter.y,55,'#fff',400);
    return;
  }
  let image=images.get(fighter.life);
  if(!image){
    image=new Image();
    image.alt='';
    image.referrerPolicy='no-referrer';
    images.set(fighter.life,image);
    $('avatars').append(image);
  }
  visibleImages.add(fighter.life);
  if(image.src!==fighter.emote)image.src=fighter.emote;
  image.hidden=!image.complete||!image.naturalWidth;
  if(image.hidden){
    text('🙂',fighter.x,fighter.y,55,'#fff',400);
    return;
  }
  image.style.transform=c.getTransform().translateSelf(fighter.x-31,fighter.y-31).toString();
  image.style.opacity=String(c.globalAlpha);
}

function removeHiddenImages(){
  for(const [life,image] of images){
    if(!visibleImages.has(life)){
      image.remove();
      images.delete(life);
    }
  }
}


const activeFX=()=>game.config.effectsMode!=='off';
const richFX=()=>game.config.effectsMode==='full';
function iceBlock(fighter){
  const remaining=fighter.conditions.freeze-game.time;
  const growth=Math.min(1,(1.35-remaining)/.14);
  const size=fighter.preview?1:.68+.32*Math.sin(Math.max(0,growth)*Math.PI/2);
  c.save();c.translate(fighter.x,fighter.y);c.scale(size,size);
  glow(0,0,99,'#72eaff70');
  if(prison.naturalWidth){
    c.globalAlpha*=.58;
    c.drawImage(prison,-70,-76,146,146);
  }else rect(-57,-58,114,116,19,'#76dfff91');
  c.restore();
  if(!richFX())return;
  c.save();c.translate(fighter.x,fighter.y);
  const shimmer=(visualTime*.78+fighter.life*.32)%1;
  c.beginPath();c.roundRect(-58,-58,106,104,15);c.clip();
  c.fillStyle=gradient(-160+shimmer*320,0,-100+shimmer*320,60,['#fff0','#f4ffff57','#fff0']);
  c.fillRect(-60,-60,120,120);c.restore();
  for(let index=0;index<6;index++){
    const drift=(visualTime*.52+index*.17)%1;
    snowflake(fighter.x+(noise(index+fighter.life)-.5)*134,fighter.y-70+drift*137,4,'#f5ffff',Math.sin(drift*Math.PI),drift);
  }
}
function burn(fighter,front){
  const time=visualTime+fighter.life;
  c.save();c.translate(fighter.x,fighter.y);
  if(!front)glow(0,-5,65,'#ff62198c');
  for(const side of [-1,1]){
    c.save();c.scale(side,1);
    const bend=9*Math.sin(time*8+side),height=(front?16:46)+8*Math.sin(time*10+side);
    c.beginPath();c.moveTo(-8,26);
    c.bezierCurveTo(25,36,54,2,29+bend,-height);
    c.bezierCurveTo(40,-height*.3,17,-12,22,9);
    c.quadraticCurveTo(15,23,-8,26);
    c.fillStyle=gradient(0,26,0,-height,['#fff6ae','#ff9811','#f44716ce','#fa371744']);c.fill();
    flame(24,18,13,height+13,side+time,.95);
    if(!front)flame(10+bend,20,30,height+28,side,.86);
    c.restore();
  }
  if(front&&richFX())for(let index=0;index<8;index++){
    const age=(time*.88+noise(index))%1;
    const px=Math.sin(index*21+age*2)*35,py=20-age*90;
    glow(px,py,6,'#ff622694');diamond(px,py,3,'#ffe778',1-age);
  }
  c.restore();
}
function drop(x,y,size){
  c.save();c.translate(x,y);c.scale(size,size);c.beginPath();c.moveTo(0,-10);
  c.bezierCurveTo(1,-4,11,4,3,8);c.bezierCurveTo(-6,12,-8,3,0,-10);
  c.fillStyle=gradient(-5,0,6,0,['#870d38','#ff3455','#8c032b']);c.fill();
  c.strokeStyle='#ff9590';c.lineWidth=1.2;c.stroke();line(-2,2,-2,4,'#ffe1d2',1.5);c.restore();
}
function statusVisuals(fighter){
  const con=fighter.conditions;
  if(con.freeze>game.time)iceBlock(fighter);
  if(con.stun>game.time)for(let index=0;index<3;index++)star(fighter.x+(index-1)*21,fighter.y-32+Math.sin(visualTime*8+index)*5,7,'#ffd763',1,visualTime);
  if(con.burn.length)burn(fighter,true);
  for(let index=0;index<con.bleed.length;index++)drop(fighter.x-29+index*11,fighter.y+19+Math.sin(visualTime*5+index)*4,.8);
}
function fist(x,y,side,angle,size){
  if(!glove.naturalWidth)return;
  const height=size*glove.naturalHeight/glove.naturalWidth;
  c.save();c.translate(x,y);c.scale(side,1);c.rotate(angle);
  c.drawImage(glove,-size/2,-height/2,size,height);c.restore();
}
function boxingPose(fighter,pose){
  const {side,front,rear,hook,drive}=pose;
  const striking=hook?rear:front,guard=hook?front:rear;
  c.save();c.translate(fighter.x,fighter.y);c.scale(side,1);
  fist(guard.x,guard.y,hook?1:-1,guard.angle,guard.size);
  if(richFX()&&drive>.3){
    c.save();c.translate(striking.x,striking.y);c.rotate(striking.angle);
    c.globalAlpha*=drive;
    brush(-9,3,Math.PI,drive*42,4,'#ffdf93',hook?-11:4);
    brush(-12,-6,Math.PI,drive*31,2,'#fff9d6',hook?-6:2);
    c.restore();
  }
  fist(striking.x,striking.y,hook&&drive<.25?-1:1,striking.angle,striking.size);
  c.restore();
}
function fighterBody(f){
  const boxing=!f.launching&&f.weapon==='fists'&&f.conditions.freeze<=game.time?punchPose(f,game.time):null;
  c.save();c.translate(f.x,f.y);
  if(boxing){c.translate(boxing.side*boxing.lean,0);c.rotate(boxing.side*boxing.lean*.021);}
  if(f.launching){
    if(activeFX())glow(0,0,72,'#ffd58399');
    c.rotate(game.time*17);
  }else if(game.time<f.invulnerable&&activeFX()){
    glow(0,0,48,'#94eaffaa');star(-23,-17,8,'#baffff',.85,visualTime);
  }
  const recoil=Math.max(0,1-(game.time-(f.hurtAt??-1))/.15);
  if(activeFX()&&recoil){c.translate(f.recoil*recoil*5,0);c.scale(1-recoil*.2,1+recoil*.17);}
  c.translate(-f.x,-f.y);
  if(activeFX()&&f.conditions.burn.length)burn(f,false);
  emote(f);c.restore();
  return boxing;
}
function fighterEquipment(f,boxing){
  if(f.launching)return;
  if(boxing)boxingPose(f,boxing);
  if(activeFX())statusVisuals(f);
  if(f.weapon==='fists'||f.conditions.freeze>game.time)return;
  const age=game.time-f.lastAttack,pose=f.weapon==='bow'?bowPose(f,game.time):null;
  const side=pose?.facing??f.facing;
  const angle=pose?.angle??(age<.19?side*(isStaff(f.weapon)?.42:-.85+age*11):side*.13);
  const anchor=pose?bowAnchor(f,pose):{x:f.x+side*39,y:f.y+5};
  const sinceShot=f.bowShot?game.time-f.bowShot.time:Infinity;
  const pull=Number.isFinite(sinceShot)?Math.max(0,Math.min(1,(sinceShot-WEAPONS.bow.cooldown*f.tempo+.22)/.22)):0;
  weaponAura(f.weapon,anchor.x,anchor.y,f.rarity,58,angle,f.life);
  weapon(f.weapon,anchor.x,anchor.y,58,angle,f.rarity,side,sinceShot<.44?null:pull*13);
}
let plates=[];
function hud(){
  plates=[];
  for(const fighter of game.fighters){
    if(fighter.deadAt!==null||fighter.launching)continue;
    const state=fighter.conditions,frozen=state.freeze>game.time;
    const badges=[];
    if(frozen)badges.push('FROZEN');
    else if(state.stun>game.time)badges.push('STUN');
    if(state.burn.length)badges.push('BURN');
    if(state.bleed.length)badges.push('BLEED ×'+state.bleed.length);
    const label=badges.join(' · ');
    c.font='800 12px system-ui';
    const badgeWidth=label?c.measureText(label).width+14:0;
    c.font='750 17px system-ui';
    const letters=Array.from(fighter.name);
    let name=fighter.name;
    while(letters.length>1&&c.measureText(name).width>122){
      letters.pop();
      name=letters.join('')+'…';
    }
    const width=Math.max(68,c.measureText(name).width+16);
    const bounds=plateBounds(fighter,width,badgeWidth);
    plates.push(bounds);
    const center=fighter.x,left=center-width/2,top=bounds.nameTop;
    const tier=RARITIES[fighter.rarity],shield=game.time<fighter.invulnerable;
    const hp=fighter.hp/100;
    rect(left,top,width,bounds.bottom-top,9,'#0b1721');
    c.lineWidth=1.4;c.strokeStyle=shield?'#93e9ff':fighter.rarity==='common'?'#b6a07799':tier.color;c.stroke();
    c.textAlign='center';c.textBaseline='middle';c.fillStyle='#fff8e7';c.fillText(name,center,top+11);
    rect(left+8,top+21,width-16,5,3,'#53404b');
    rect(left+8,top+21,(width-16)*hp,5,3,hp>.55?'#77efb3':hp>.25?'#ffd271':'#ff697e');
    if(label){
      rect(center-badgeWidth/2,bounds.top,badgeWidth,16,6,'#0b1721');
      c.font='800 12px system-ui';c.fillStyle='#ffdc99';c.fillText(label,center,bounds.top+8);
    }
  }
}

function feedName(s,x,y,maxWidth,color,align){
  c.lineJoin='round';  c.font='800 22px system-ui';const source=String(s);let label=source;
  while(label.length>1&&c.measureText(label).width>maxWidth)label=label.slice(0,-2)+'…';
  c.textAlign=align;c.textBaseline='middle';c.lineWidth=4;c.strokeStyle='#0a0f18';c.strokeText(label,x,y);c.fillStyle=color;c.fillText(label,x,y);
}
function killFeed(){
  if(!game.config.showKillFeed)return;
  const width=440,h=56,step=h+6,margin=28;
  // Reserve the first two row slots for the streamer's graphics.
  const x=WIDTH-width-margin,top=margin+2*step;
  game.killFeed.forEach((entry,i)=>{
    const age=game.time-entry.time;if(age>=7)return;
    const y=top+i*step;
    c.save();c.globalAlpha=Math.min(1,.45+age*4,(7-age)/1.1);
    rect(x,y,width,h,5,gradient(x,y,x+width,y,['#11182715','#101520e8','#0a101be8']));
    rect(x+width-4,y+3,3,h-6,2,RARITIES[entry.rarity]?.color||'#ff6577');
    feedName(entry.killer||'FALL',x+176,y+25,162,entry.killer?'#95ddff':'#c0c8db','right');
    if(entry.weapon&&entry.weapon!=='fists')weapon(entry.weapon,x+width/2,y+19,isStaff(entry.weapon)?24:32,Math.PI/2,entry.rarity);
    else if(entry.weapon==='fists')fist(x+width/2,y+19,1,0,35);
    else text('↓',x+width/2,y+19,25,'#fff',800);
    feedName(entry.victim,x+width/2+37,y+25,172,'#ff8b97','left');const cause=entry.cause||'hit',label=cause==='hit'?'HIT':cause==='ringout'?'RING OUT':cause.toUpperCase();text(label,x+width/2,y+44,15,CONDITION_COLORS[cause]||'#c7d5dc',900);
    c.restore();
  });
}


function brush(x,y,angle,length,width,color,bend=0){
  c.save();c.translate(x,y);c.rotate(angle);c.beginPath();c.moveTo(0,0);
  c.quadraticCurveTo(length*.36,bend-width,length,0);
  c.quadraticCurveTo(length*.49,bend+width,0,0);
  c.fillStyle=color;c.fill();c.restore();
}
function scatter(effect,alpha,count,reach,kind){
  const progress=1-alpha;
  for(let index=0;index<(richFX()?count:Math.ceil(count/3));index++){
    const seed=index*13+(effect.seed||0);
    const angle=(effect.angle||0)+(noise(seed)-.5)*(kind==='strike'?2.5:6.28);
    const travel=kind==='void'?alpha:1-alpha*alpha;
    const distance=reach*travel*(.4+noise(seed+2)*.7);
    const x=effect.x+Math.cos(angle)*distance,y=effect.y+Math.sin(angle)*distance+(kind==='fire'?-42:21)*progress*progress;
    const size=(4+noise(seed+1)*7)*alpha;
    const color=index%3?effect.color:'#fff4d8';
    if(kind==='frost'){
      c.save();c.translate(x,y);c.rotate(angle+progress*3);
      poly([[0,-size*1.8],[size*.66,0],[0,size],[-size*.44,0]],gradient(-size,0,size,0,['#1493d9','#efffff','#59d7ff']),'#dcffff',1);c.restore();
    }else if(kind==='fire'){glow(x,y,size*2,'#ff712c88');flame(x,y,size,size*2,index);}
    else if(kind==='void'){star(x,y,3+size*.5,'#dabaff',1,angle);brush(x,y,angle,size*2,2,'#ad72ff',5);}
    else if(kind==='paper'){
      c.save();c.translate(x,y);c.rotate(angle+progress*4);
      poly([[-size,-size*.6],[size,-size],[size*.7,size],[0,size*.55],[-size,size]],gradient(0,-size,0,size,['#fff7ca','#dda552']),null);c.restore();
    }else brush(x,y,angle,size*2.4,size*.38,color,4);
  }
}
function essence(effect,alpha,preview){
  const source=preview||game.fighters.find(fighter=>fighter.life===effect.recipient&&fighter.deadAt===null&&!fighter.launching);
  if(!source)return;
  const elapsed=1-alpha;
  const point=progress=>({
    x:effect.x+(source.x-effect.x)*progress,
    y:effect.y+(source.y-effect.y)*progress+Math.sin(Math.PI*progress)*48
  });
  if(elapsed<.68){
    const head=Math.min(1,elapsed*2);
    let last=point(head);
    glow(last.x,last.y,19,'#bf68ffc9');star(last.x,last.y,8,'#f5dcff');
    for(let index=1;index<=16;index++){
      const next=point(Math.max(0,head-index*.026));
      line(last.x,last.y,next.x,next.y,'#6924b4aa',10-index*.55);
      line(last.x,last.y,next.x,next.y,'#e9bcff',4-index*.22);
      if(index%5===0)star(next.x,next.y+Math.sin(index)*7,4,'#ffdfff');
      last=next;
    }
  }
  if(elapsed>=.5){
    glow(source.x,source.y,54,'#70ffc699');
    star(source.x-23,source.y,14,'#abffcb');
  }
}
function slashRibbon(r,angle,t,color,thick){
 c.save();c.rotate(angle);const begin=-1.22+t*.58,end=begin+1.42;
 c.beginPath();c.arc(0,0,r,begin,end);c.quadraticCurveTo(Math.cos(end+.22)*r*.8,Math.sin(end+.22)*r*.8,Math.cos(end)*r*.67,Math.sin(end)*r*.67);c.arc(0,0,r*.67,end,begin,true);c.closePath();
 c.fillStyle=gradient(-r,-r,r,r,[color+'00',color+'65','#fffbe5']);c.fill();c.beginPath();c.arc(0,0,r-2,begin+.1,end-.06);c.strokeStyle='#fff9e7';c.lineWidth=thick;c.stroke();c.restore();
}
function attackEffect(effect,alpha){
  const {weapon:key,x,y,angle,rarity}=effect,progress=1-alpha;
  const ink=RARITIES[rarity].color;
  c.save();c.translate(x,y);c.rotate(angle);
  if(key==='sword'){
    slashRibbon(82,0,progress,ink,3);
    if(richFX())brush(48,-55,1.34,98,6,'#fff9dc',-27);
  }else if(key==='dagger'){
    brush(13,10,-.24,73*alpha,6,'#fff4d6',-8);
    brush(22,19,-.29,59*alpha,3,ink,-5);
  }else if(key==='mace'){
    brush(15,-54,1.1,95,13,'#ffe1a2',-32);
  }else if(key==='bow'){
    for(const side of [-1,1])brush(35,side*4,side*.39,27*alpha,2.8,ink,side*8);
  }else{
    glow(30,0,30,effect.color+'88');
    for(const side of [-1,1])brush(9,side*18,-side*.31,51,5,effect.color,side*12);
  }
  c.restore();
}
function impactEffect(effect,alpha){
  const {x,y,angle,weapon:key}=effect;
  glow(x,y,49*alpha,effect.color+'77');
  if(isStaff(key)){
    if(key==='void')brush(x-6,y+18,-1.28,42,14,'#351358',-6);
    scatter(effect,alpha,13,76,key);
  }else if(key==='mace'){
    for(let index=0;index<6;index++){
      c.save();c.translate(x,y);c.rotate(angle+index*1.047);
      poly([[0,0],[15,-6],[23,-5],[51,0],[20,1],[14,-2]],'#ffde9d',null);c.restore();
    }
    scatter(effect,alpha,8,64,'strike');
  }else{
    const punch=key==='fists';
    const length=(punch?48:key==='sword'?97:72)*Math.sqrt(alpha);
    const direction=angle+(key==='dagger'?-.75:.25);
    brush(x-Math.cos(direction)*length*.5,y-Math.sin(direction)*length*.5,direction,length,punch?13:7,key==='dagger'?'#ce2143':'#fff0c2',-10);
    star(x,y,(punch?12:18)*alpha,'#fffdf3',1,direction);
    scatter(effect,alpha,punch?4:9,punch?44:66,'strike');
  }
  if(richFX()&&effect.rarity==='legendary')star(x+19,y-15,14*alpha,'#ffc76a',1,angle);
}
function effectArt(effect,alpha){
  const {type,x,y,angle=0,color}=effect;
  const progress=1-alpha;
  if(type==='hit')impactEffect(effect,alpha);
  if(type==='swing')attackEffect(effect,alpha);
  if(type==='heal')essence(effect,alpha);
  if(type==='thaw')scatter({...effect,color:'#aef4ff'},alpha,21,110,'frost');
  if(type==='dot'){
    if(effect.kind==='bleed'){
      brush(x-23,y+15,-.54,63,8,'#bb1139',-15);drop(x+23,y+progress*33,alpha);
    }else scatter(effect,alpha,6,32,'fire');
  }
  if(type==='item'){
    star(x+27,y-13,15*alpha,color,1,progress);
    if(richFX())brush(x-26,y+26,-.85,83,4,color,-14);
  }
  if(type==='ko'){
    brush(x-52*Math.cos(angle),y-52*Math.sin(angle),angle,132,18*alpha,'#ffce69',-9);
    scatter(effect,alpha,13,99,'strike');
    text('K.O.!',x,y-28-progress*29,34,'#ffdf94',900);
  }
  if(type==='trail'){
    glow(x,y,25,'#ffba5366');
    brush(x,y,angle+Math.PI,72,12*alpha,'#ffb83d99');
    brush(x,y,angle+Math.PI,54,5*alpha,'#fffad2');
    if(richFX())star(x+Math.sin(x)*19,y+Math.cos(y)*19,6,'#ffdc89');
  }
  if(type==='burst'){
    glow(x,y,69,'#ffd972aa');star(x,y,47*alpha,'#fff5bf',1,angle);
    scatter(effect,alpha,18,117,'paper');
  }
}
function numbers(effect,alpha){
  if(!game.config.showDamage||!['hit','dot','heal'].includes(effect.type))return;
  const progress=1-alpha,healing=effect.type==='heal';
  const anchor=healing?game.fighters.find(fighter=>fighter.life===effect.recipient&&!fighter.launching&&fighter.deadAt===null):effect;
  if(!anchor||healing&&progress<.5)return;
  const sign=anchor.x<100?1:anchor.x>WIDTH-100?-1:healing||Math.cos(effect.angle||0)<0?-1:1;
  const x=anchor.x+sign*(44+progress*48),y=anchor.y+9-progress*30;
  if(plates.some(plate=>x+30>plate.left&&x-30<plate.right&&y+14>plate.top&&y-14<plate.bottom))return;
  c.save();c.globalAlpha=healing?alpha*2:Math.min(1,alpha*1.7);
  text(effect.text,x,y,healing?24:21,effect.color,900);c.restore();
}
function projectile(s){
 const w=WEAPONS[s.weapon],tier=RARITIES[s.rarity]||RARITIES.common,rank=rarityKeys.indexOf(s.rarity),a=Math.atan2(s.vy,s.vx);
 c.save();c.translate(s.x,s.y);c.rotate(a);
 if(!activeFX()){
   line(-13,0,10,0,w.color,5);
   poly([[15,0],[4,-5],[4,5]],'#fff3cf',null);c.restore();return;
 }
 if(s.weapon==='bow'){line(-36,0,12,0,'#bc8650',3.4);poly([[17,0],[5,-5],[5,5]],'#ffedb1','#d5bb77',1);poly([[-28,0],[-39,-5],[-35,0],[-39,5]],'#fbe5b5',null);line(-57,0,-37,0,tier.color,2);}
 else if(s.weapon==='fire'){glow(0,0,25,'#ff8c4499');poly([[15,0],[2,-9],[-12,-5],[-28,0],[-9,5],[2,9]],gradient(-28,0,15,0,['#ff4e1900','#ff6c20','#fff1b3']),null);star(4,0,8,'#fff5d1',.95);for(let j=0;j<5;j++){let x=-13-j*9,y=Math.sin(visualTime*23+j*2)*6;glow(x,y,6,'#ff773b88');diamond(x,y,2.7,'#ffc178',.8);}}
 else if(s.weapon==='frost'){glow(0,0,26,'#81ddff88');poly([[15,0],[2,-8],[-11,-4],[-17,0],[-9,5],[2,8]],gradient(-15,-8,15,8,['#399bea','#a5efff','#fff']), '#caffff',1);for(let j=0;j<4;j++){let x=-15-j*10,y=Math.sin(visualTime*16+j*2)*6;diamond(x,y,3,'#b9efff',.9);}}
 else{glow(0,0,29,'#9b65ff99');c.beginPath();c.ellipse(0,0,12,9,0,0,Math.PI*2);c.fillStyle='#21133f';c.fill();brush(-15,4,-.18,30,3,'#d09bff',11);star(0,0,6,'#f7e1ff',.9,visualTime*6);for(let j=0;j<4;j++){let x=-14-j*10,y=Math.sin(visualTime*17+j)*8;star(x,y,3,'#c185ff',.74,j);}}
 if(rank>=2&&richFX())for(let j=0;j<5;j++){let x=-12-j*10,y=Math.sin(visualTime*20+j*1.9)*10;star(x,y,3+rank*.45,tier.color,.9,j);}
 c.restore();
}
function drawGallery(){
 const rows=Object.keys(WEAPONS).filter(k=>k!=='fists'),tiers=Object.keys(RARITIES);
 rect(370,25,1520,1030,22,'#101b1dea');text('ENCHANTED ARMORY',1130,62,36,'#ffe3a8',900);
 text('Rarity boosts damage  ·  each weapon has a distinct combat role',1130,100,20,'#cddfcf',600);
 tiers.forEach((tier,i)=>{const x=700+i*307;let r=RARITIES[tier];rect(x-130,123,260,47,9,r.color+'20');text(r.name.toUpperCase()+'  ·  '+r.weight+'%',x,140,20,r.color,800);text('+'+Math.round((r.damageMultiplier-1)*100)+'% damage',x,159,13,r.color,600);});
 rows.forEach((key,row)=>{const y=222+row*121;text(WEAPONS[key].name,460,y-11,21,'#e5ecdf',700);text(WEAPONS[key].damage+' dmg · '+WEAPONS[key].cooldown+'s',460,y+12,13,'#b8d8c4',600);tiers.forEach((tier,col)=>{const x=700+col*307;rect(x-130,y-47,260,94,9,'#233435aa');glow(x,y,48,RARITIES[tier].color+'28');weaponAura(key,x,y,tier,isStaff(key)?47:67,0,row*.33+col*.8);weapon(key,x,y-6,isStaff(key)?43:63,0,tier);text(damageFor(key,tier)+' dmg',x+90,y+30,13,RARITIES[tier].color,700);});});
}

function drawStatusGallery(){
 rect(370,65,1520,930,22,'#101b1deb');text('COMBAT EFFECTS',1130,115,38,'#ffe5b0',900);text('Enchanted Storybook  ·  attacks and conditions',1130,160,20,'#c4d4cb',600);
 const cases=[{kind:'freeze',label:'FROZEN',desc:'1.35 second ice prison',emote:'😺'},{kind:'burn',label:'BURNING',desc:'3 damage every 0.5s',emote:'🦊'},{kind:'stun',label:'STUNNED',desc:'0.7 second stun',emote:'🐻'},{kind:'bleed',label:'BLEED ×3',desc:'Up to 3 stacks',emote:'🐸'}];
 for(const [index,item] of cases.entries()){
   const upper=index<2,x=625+(index%2)*500,y=upper?385:797;
   const sample={x,y,life:index+1,preview:true,emote:item.emote,conditions:{
     freeze:item.kind==='freeze'?game.time+1.35:0,stun:item.kind==='stun'?game.time+.7:0,
     burn:item.kind==='burn'?[{}]:[],bleed:item.kind==='bleed'?[{},{},{}]:[]}};
   const width=460;
   rect(x-width/2,y-170,width,330,18,'#223435');
   text(item.label,x,y-128,25,CONDITION_COLORS[item.kind],900);
   c.save();c.translate(x,y);c.scale(1.45,1.45);c.translate(-x,-y);
   if(item.kind==='burn')burn(sample,false);
   emote(sample);statusVisuals(sample);c.restore();
   text(item.desc,x,y+122,20,'#dae9da',700);
 }
 rect(1395,215,460,330,18,'#223435');
 text('FISTS',1625,257,25,'#ffe1a2',900);
 const clock=visualTime*.5,beat=Math.floor(clock/.75),age=clock% .75;
 const boxer={x:0,y:0,life:1,facing:1,emote:'🐼',windup:Math.max(0,(age-.6)/.15),
   punch:{time:clock-age,angle:0,side:1,hook:beat%2===1}};
 const pose=punchPose(boxer,clock);
 c.save();c.translate(1575,385);c.scale(2,2);
 c.save();c.translate(pose.lean,0);c.rotate(pose.lean*.021);emote(boxer);c.restore();
 boxingPose(boxer,pose);c.restore();
 text('Jab & rising hook · half speed',1625,507,20,'#dae9da',700);
 rect(1395,627,460,330,18,'#223435');
 text('VOID SIPHON',1625,669,25,'#d2a3ff',900);
 const victim={x:1500,y:784,emote:'🦊'},caster={x:1750,y:784,emote:'😺'};
 emote(victim);emote(caster);weapon('void',1704,784,58,-.13,'epic');
 const progress=(visualTime%1.6)/.68;
 if(progress<1){
   c.save();c.globalAlpha=1-progress;
   essence(victim,1-progress,caster);
   c.restore();
   if(progress>.5)text('+5',1750,752-progress*37,26,CONDITION_COLORS.heal);
 }
 text('30% of damage dealt',1625,919,20,'#dae9da',700);
}
function draw(){
  visibleImages.clear();
  foreground.clearRect(0,0,WIDTH,HEIGHT);
  c=scenery;
  c.clearRect(0,0,WIDTH,HEIGHT);
  if(statusGallery||gallery){
    removeHiddenImages();
    if(statusGallery)drawStatusGallery();else drawGallery();
    return;
  }
  const config=game.config;
  const living=game.fighters.filter(member=>member.deadAt===null);
  const idle=config.hideIdle&&!living.length;
  const opacity=idle?Math.max(0,1-(game.time-lastOccupied)*2):1;
  if(!idle)lastOccupied=game.time;
  if(opacity>0){
    c.save();c.globalAlpha=opacity;
    c.translate(WIDTH*(.5+config.offsetX),HEIGHT*(.5+config.offsetY));
    c.scale(config.scale,config.scale);c.translate(-WIDTH/2,-HEIGHT/2);
    const theme=stageArt(game.map,config.style);
    if(config.showPlatforms){
      if(isRetro(theme))drawRetroStage(c,game.map,theme,game.time,richFX());
      else game.map.platforms.forEach(platformData=>platform(platformData,theme));
    }
    for(const item of game.items){
      const bob=activeFX()?Math.sin(game.time*3+item.x)*5:0;
      const tier=RARITIES[item.rarity],angle=activeFX()?Math.sin(game.time*2)*.13:0;
      if(activeFX())glow(item.x,item.y+bob,item.rarity==='legendary'?66:48,tier.color+'55');
      weaponAura(item.weapon,item.x,item.y+bob,item.rarity,48,angle,item.x/1000);
      weapon(item.weapon,item.x,item.y+bob,48,angle,item.rarity);
      if(item.rarity!=='common')text(tier.name.toUpperCase(),item.x,item.y+bob-(isStaff(item.weapon)?65:51),14,tier.color,800);
    }
    if(config.showFighters){
      for(const shot of game.shots)projectile(shot);
      const poses=living.map(fighterBody);
      foreground.save();
      foreground.setTransform(c.getTransform());
      foreground.globalAlpha=opacity;
      c.restore();
      c=foreground;
      living.forEach((member,index)=>fighterEquipment(member,poses[index]));
      if(activeFX())for(const effect of game.effects){
        if(effect.type==='swing'&&effect.weapon==='fists')continue;
        c.save();c.globalAlpha*=effect.life/effect.max;effectArt(effect,effect.life/effect.max);c.restore();
      }
      hud();
      for(const effect of game.effects)numbers(effect,effect.life/effect.max);
    }
    c.restore();
  }
  removeHiddenImages();
  c=foreground;
  killFeed();
  c=scenery;
}
let lastOccupied=-1;
function frame(now){visualTime=now/1000;acc+=Math.min((now-last)/1000,.12);last=now;while(acc>=1/60){if(!paused&&!gallery&&!statusGallery)game.step(1/60);acc-=1/60;}draw();requestAnimationFrame(frame);}
requestAnimationFrame(frame);
if(demo){
  for(const [key,map] of Object.entries(MAPS)){
    $('map').add(new Option(map.name,key));
    if(isRetro(map.theme))$('retro-art').append(new Option(map.name,map.theme));
  }
  $('map').value=game.config.map;
  const startStyle=query.get('style');
  if(startStyle==='garden'||isRetro(startStyle))game.config.style=startStyle;
  $('art').value=game.config.style;
  document.body.dataset.style=stageArt(game.map,game.config.style);
  for(const [key,weapon] of Object.entries(WEAPONS)){
    if(key!=='fists')$('weapon').add(new Option(weapon.name,key));
  }
  $('weapon').add(new Option('Random','random'));
  const weaponDetail=()=>{
    const key=$('weapon').value,tier=$('rarity').value,weapon=WEAPONS[key];
    const damage=weapon&&(tier==='random'?weapon.damage+'–'+damageFor(key,'legendary'):damageFor(key,tier));
    $('weapon-info').textContent=weapon?damage+' dmg · '+weapon.cooldown+'s base cooldown · '+weapon.ability:'Random weapon and its unique ability.';
  };
  $('weapon').onchange=weaponDetail;$('rarity').onchange=weaponDetail;weaponDetail();
  function inspect(mode){
    gallery=mode==='gallery';statusGallery=mode==='statuses';
    document.body.classList.toggle('inspecting',gallery||statusGallery);
    $('gallery').textContent=gallery?'Return to arena':'Inspect all skins';
    $('statuses').textContent=statusGallery?'Return to arena':'Inspect effects';
  }
  $('gallery').onclick=()=>inspect(gallery?'':'gallery');
  $('statuses').onclick=()=>inspect(statusGallery?'':'statuses');
  $('killfeed').onchange=event=>game.config.showKillFeed=event.target.checked;
  $('map').onchange=event=>configure({map:event.target.value,style:game.config.style});
  $('art').onchange=event=>configure({map:game.config.map,style:event.target.value});
  $('emotes').onchange=event=>game.config.emoteMode=event.target.value;
  $('pause').onclick=()=>{paused=!paused;$('pause').textContent=paused?'Resume':'Pause';};
  $('spawn').onclick=()=>{
    game.chat({id:'demo'+seq,name:names[seq%names.length]+(seq>=names.length?seq:'')});
    seq++;
  };
  $('pickup').onclick=()=>game.addPickup();
  $('reset').onclick=()=>{game=new Arena({...game.config});plates=[];seed();};
  $('showcase').onclick=()=>{
    game=new Arena({...game.config});plates=[];seed();
    const weapons=['frost','fire','void','bow','mace','dagger','sword','bow'];
    game.fighters.forEach((fighter,index)=>{
      fighter.weapon=weapons[index];
      fighter.rarity=$('rarity').value==='random'?rarityKeys[(index+2)%4]:$('rarity').value;
    });
    paused=false;$('pause').textContent='Pause';
  };
  $('redeem').onclick=()=>{
    const live=game.fighters.filter(fighter=>fighter.deadAt===null&&!fighter.launching);
    if(!live.length)return;
    const recipient=game.pick(live);
    game.redeem({id:'demo-redemption-'+Date.now(),userId:recipient.id,weapon:$('weapon').value,rarity:$('rarity').value});
  };
  const setControls=hidden=>document.body.classList.toggle('controls-hidden',hidden);
  $('close').onclick=()=>setControls(true);
  function backdrop(mode){
    document.body.classList.remove('bright','dark','transparent-preview');
    if(mode)document.body.classList.add(mode);
    $('backdrop').value=mode;
    $('transparent').textContent=mode==='transparent-preview'?'Restore background':'Transparent mode';
  }
  $('backdrop').onchange=event=>backdrop(event.target.value);
  $('transparent').onclick=()=>backdrop($('backdrop').value==='transparent-preview'?'':'transparent-preview');
  $('clean').onclick=()=>{backdrop('transparent-preview');setControls(true);};
  for(const key of ['showPlatforms','showFighters','showDamage','hideIdle']){
    $(key).onchange=event=>game.config[key]=event.target.checked;
  }
  $('effectsMode').onchange=event=>game.config.effectsMode=event.target.value;
  for(const key of ['scale','offsetX','offsetY']){
    $(key).oninput=event=>{
      const input=event.target;
      game.config[key]=Number(input.value)/100;
      input.nextElementSibling.textContent=input.value+'%';
    };
  }
  window.addEventListener('keydown',event=>{
    if(event.key.toLowerCase()==='h'&&!event.repeat)setControls(!document.body.classList.contains('controls-hidden'));
    if(event.key==='Escape'){inspect('');setControls(false);}
  });
  setInterval(()=>{
    $('stat').textContent=game.fighters.filter(f=>f.deadAt===null&&!f.launching).length+' fighters · '+game.stats.kos+' KOs · '+game.stats.hits+' hits · '+game.stats.pickups+' pickups';
  },450);
  setInterval(()=>{for(const f of game.fighters)game.chat({id:f.id,name:f.name});},25000);
}
export function configure(settings){
  if(!settings)return;
  if(settings.map!==game.config.map){game.setMap(settings.map);plates=[];}
  Object.assign(game.config,{style:'auto'},settings);
  if(demo){
    $('map').value=game.config.map;
    $('art').value=game.config.style;
    document.body.dataset.style=stageArt(game.map,game.config.style);
  }
}

export function clearArena(){
  game=new Arena({...game.config});
  plates=[];lastOccupied=-1;visibleImages.clear();removeHiddenImages();
}

const pools={twitch:[],seventv:[]};

function updateAvatar(viewer){
  viewer.fallback=avatar(viewer,pools);
  const fighter=game.fighters.find(member=>member.id===viewer.id);
  if(fighter)fighter.emote=viewer.fallback;
}

export function installEmotes(provider,ids){
  pools[provider]=ids.map(id=>emoteUrl(provider,id)).filter(Boolean);
  for(const viewer of game.viewers.values())updateAvatar(viewer);
}

export function activity({id,name,emoteId,sevenId}){
  const emote=emoteUrl('twitch',emoteId)||emoteUrl('seventv',sevenId);
  game.chat({id,name,emote});
  const viewer=game.viewers.get(id);
  if(!viewer)return;
  if(emote)viewer.chosen=emote;
  updateAvatar(viewer);
}

if(demo&&query.has('preview')){
  document.body.classList.add('controls-hidden');
  window.addEventListener('message',event=>{
    if(event.origin===location.origin&&event.source===parent&&event.data?.type==='arena-preview')configure(event.data.settings);
  });
}
