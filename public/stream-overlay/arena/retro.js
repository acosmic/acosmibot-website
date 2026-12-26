// A three-pixel grid keeps the scenery distinct from the emotes and HUD. All
// artwork is anchored to collision ledges, including on the original maps.
import {WIDTH, HEIGHT} from './engine.js?v=retro2';

const scale = 3;
const painters = {sunset: sunsetCircuit, blossom: cherryCascade, keep: moonlitKeep};
export const isRetro = theme => Object.hasOwn(painters, theme);

export function stageArt(map, style = 'auto') {
  // The four original OBS maps all shipped with painted garden sprites.
  // "map" is the full demo's explicit override for the earlier vector art.
  if (style === 'auto') return isRetro(map.theme) ? map.theme : 'garden';
  return style === 'map' ? map.theme : style;
}

function layer() {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH / scale;
  canvas.height = HEIGHT / scale;
  return canvas.getContext('2d');
}

function brush(ctx) {
  function box(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }
  function line(x, y, endX, endY, color, size = 1) {
    const dx = endX - x, dy = endY - y;
    const steps = Math.max(1, Math.abs(dx), Math.abs(dy));
    for (let i = 0; i <= steps; i++) box(x + dx*i/steps, y + dy*i/steps, size, size, color);
  }
  function oval(x, y, rx, ry, color) {
    for (let i = -ry; i <= ry; i++) {
      const radius = Math.round(rx * Math.sqrt(1 - i*i/(ry*ry)));
      box(x-radius, y+i, radius*2+1, 1, color);
    }
  }
  function halo(x, y, radius, color) {
    const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
    light.addColorStop(0, color);
    light.addColorStop(1, color.slice(0,7)+'00');
    box(x-radius, y-radius, radius*2, radius*2, light);
  }
  function star(x, y, r, color) {
    box(x-r, y, r*2+1, 1, color);
    box(x, y-r, 1, r*2+1, color);
    if (r > 1) box(x, y-1, 1, 3, '#fffde0');
  }
  return {box, line, oval, halo, star};
}

function paint(map, theme) {
  const base = layer(), frame = layer();
  const motion = [];
  // Use a separate, repeatable sequence. Changing art cannot affect the match.
  let seed = 1217;
  const rand = n => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(n * seed / 4294967296);
  };
  const ledges = map.platforms.map(([x,y,w]) => {
    const left = Math.round(x/scale), right = Math.round((x+w)/scale);
    return {x:left, y:Math.round(y/scale), w:right-left, end:right, mid:Math.round((left+right)/2)};
  }).sort((a,b) => a.y-b.y);
  painters[theme]({...brush(base), rand, motion}, ledges);
  return {map, theme, base, frame, motion, pen:brush(frame), tick:-1};
}

// Keep only the current stage and its last animation frame. Slow ambient
// motion runs at 10 fps. Reduced and Off reuse a still frame, even on pause.
let current;
export function drawRetroStage(ctx, map, theme, time, animate) {
  if (current?.map !== map || current.theme !== theme) current = paint(map, theme);
  const {base, frame, motion, pen} = current;
  const tick = animate ? Math.floor(time*10) : 0;
  if (tick !== current.tick) {
    frame.clearRect(0, 0, frame.canvas.width, frame.canvas.height);
    frame.drawImage(base.canvas, 0, 0);
    for (const draw of motion) draw(pen, tick);
    current.tick = tick;
  }
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(frame.canvas, 0, 0, WIDTH, HEIGHT);
  ctx.restore();
}

// Sunset Circuit
function palm({box, line, halo}, x, y, lean, height) {
  const crown = x+lean;
  const top = y-height;
  halo(crown,top,35,'#ac4bbb6b');
  for (let i=0; i<height; i++) {
    const trunk = x + lean*(i/height)**2;
    box(trunk-2, y-i, 5, 1, '#241546');
    box(trunk-2, y-i, 1, 1, '#753caa');
    box(trunk+1, y-i, 1, 1, i%5===0 ? '#ffcb76' : '#f06293');
    if (i%5===1) box(trunk-1, y-i, 2, 1, '#903b8d');
  }
  for (const [dx,dy,bend] of [[-21,7,9],[23,5,8],[-15,-10,7],[16,-11,6],[-8,15,7],[11,12,9],[6,-15,3]]) {
    for (let i=0; i<Math.abs(dx); i++) {
      const t=i/Math.abs(dx), px=crown+Math.sign(dx)*i;
      const py=top+dy*t-4*bend*t*(1-t);
      const length=Math.ceil(6*Math.sin(Math.PI*t));
      line(px,py,px+Math.sign(dx)*2,py+length,'#201340',2);
      if (i%4!==1) box(px,py+length,1,2,'#5c3ea8');
      box(px,py,1,3,dx<0 ? '#6e2b80' : '#4c3a99');
      box(px,py,1,1,dx<0 ? '#ff72b5' : '#6ec5ff');
    }
  }
  box(crown-2,top,5,4,'#1a1035');
  box(crown-2,top+1,2,2,'#ff9878');
}

function skyline({box,rand}, x, y, w, height) {
  for (const far of [true,false]) {
    for (let i=x; i<x+w-3;) {
      const width=Math.min(4+rand(7), x+w-i);
      const h=4+rand(height)*(far ? 1 : .65);
      const tint=far ? '#55256c' : '#201239';
      box(i,y-h,width,h,tint);
      box(i,y-h,width,1,far ? '#e45295' : '#a944a4');
      box(i+1,y-h-2,width-3,2,tint);
      if (rand(3)===0) {
        box(i+2,y-h-6,1,5,tint);
        box(i+2,y-h-6,1,1,'#ffa55c');
      }
      for (let j=2; j<h-1; j+=3) {
        if (rand(3)) box(i+1,y-h+j,rand(width-3)+1,1,far ? '#ab4584' : ['#ff9271','#9f5ade','#48d5f1'][rand(3)]);
      }
      i+=width+rand(2);
    }
  }
}

function sunsetCircuit(p, ledges) {
  const {box, line, halo, rand, motion} = p;
  const peak=ledges[0];
  const cx=peak.mid, cy=peak.y-35, radius=39;
  halo(cx,cy,76,'#ff4b8970');
  // The gaps between sunset bands show the actual stream behind the stage.
  const bands=['#fff8a2','#ffe376','#ffca64','#ffab59','#ff8d65','#ff746b','#ff5d75','#ff427d','#fb348a','#ee309c','#cf2eb5'];
  for (let i=-radius; i<=radius; i++) {
    if (i>-11 && (i+11)%7 < 1+Math.floor((i+11)/14)) continue;
    const half=Math.round(Math.sqrt(radius*radius-i*i));
    box(cx-half,cy+i,half*2+1,1,bands[Math.floor((i+radius)*bands.length/(2*radius+1))]);
  }
  for (let i=0; i<38; i++) {
    const x=cx+rand(144)-72, y=cy+rand(72)-53;
    if (Math.hypot(x-cx,y-cy)<radius+4) continue;
    const phase=rand(30);
    motion.push(({star},t)=>star(x,y,(t+phase)%30<4 ? 2 : 0,'#ffb6cf'));
  }
  skyline(p,peak.x+3,peak.y,peak.w-6,16);
  const left=ledges.reduce((a,b)=>a.x<b.x?a:b);
  const right=ledges.reduce((a,b)=>a.end>b.end?a:b);
  for (const [ledge,side] of [[left,-1],[right,1]]) {
    const x=side<0 ? ledge.x+17 : ledge.end-17;
    if (ledge!==peak) skyline(p,x-15,ledge.y,33,11);
    palm(p,x,ledge.y-1,side*9,40);
    palm(p,x-side*14,ledge.y-1,-side*6,23);
  }
  // Wireframe ridges on the second tier.
  for (const ledge of ledges.slice(1,3)) {
    if (ledge===left || ledge===right) continue;
    const {mid,y,w}=ledge;
    const range=Math.min(38,Math.floor(w/2)-2);
    for (const [dx,h] of [[-14,16],[13,23],[0,11]]) {
      const summit=mid+dx;
      for (let i=0; i<h; i++) {
        const r=Math.floor(i*range/36);
        box(summit-r,y-h+i,r*2+1,1,'#342062');
        box(summit-r,y-h+i,r,1,i%5===0?'#c7489e':'#763288');
        box(summit-r,y-h+i,1,1,'#ff966f');
        box(summit+r,y-h+i,1,1,'#9862e9');
      }
      line(summit,y-h,summit+4,y-1,'#ec68ac');
    }
  }
  for (const {x,y,w,mid,end} of ledges) {
    // Beveled rails, inset perspective grid and dual exhaust ports.
    for (let i=0; i<19; i++) {
      const cut=Math.max(0,i-5);
      box(x+cut,y+i,w-2*cut,1,'#100c2d');
      box(x+cut+2,y+i,w-2*cut-4,1,i<7?'#493584':'#20134b');
    }
    for (let i=x+14; i<end-12; i+=9) {
      const shift=Math.round((i-mid)*12/w);
      line(i,y+5,i+shift,y+13,'#7632ad');
    }
    for (const i of [6,9,13]) box(x+10,y+i,w-20,1,'#7435b6');
    box(x,y-1,w,5,'#151333');
    box(x+1,y,w-2,1,'#ffeff7');
    box(x+1,y+1,w-2,2,'#ff3797');
    box(x+3,y+3,w-6,1,'#942686');
    box(x+13,y+16,w-26,1,'#00abdf');
    box(x+15,y+17,w-30,1,'#6646cb');
    for (const dir of [-1,1]) {
      const edge=dir===1?x:end-1;
      const port=dir===1?x+16:end-27;
      line(edge+dir*2,y+5,edge+dir*13,y+16,'#19f9ff',2);
      line(edge+dir*4,y+4,edge+dir*14,y+14,'#3481f5');
      for (let k=0;k<3;k++) {
        const px=edge+dir*(14+k*6);
        line(px,y+6,px+dir*3,y+9,'#ff57bd',2);
        line(px,y+12,px+dir*3,y+9,'#ff57bd',2);
      }
      box(port,y+18,11,3,'#130e30');
      box(port+1,y+19,9,1,'#18d8fc');
      halo(port+5,y+20,9,'#04cefa55');
      for (let d=42;d<w/2-20;d+=44) {
        const px=edge+dir*d;
        box(px-6,y+16,13,1,'#93ffff');
        box(px-3,y+17,7,1,'#42eaff');
      }
    }
    for (let i=-6; i<=6; i++) {
      const half=10-Math.abs(i);
      box(mid-half,y+10+i,half*2,1,'#160e38');
      if (half>=6) box(mid-half+3,y+10+i,half*2-6,1,i<0?'#ffbe69':'#ff527e');
    }
    box(mid-3,y+10,6,1,'#fff9bd');
    motion.push(({box},tick)=>{
      const travel=(tick*3+x)%(w-13);
      box(x+travel+1,y+1,10,1,'#ff9cbc');
      box(x+travel+8,y+1,4,1,'#fffbd3');
    });
  }
}

// Cherry Cascade
function cherryTree({box, line, oval, rand, motion}, x, y, dir) {
  // Gnarled trunk and layered, scalloped blossom clusters.
  const bark='#402037';
  for (const [x1,y1,x2,y2,size] of [
    [-9,-3,7,-4,4],[-5,-6,0,-17,6],[-1,-16,-7,-27,6],[-5,-26,0,-38,4],
    [-3,-22,9,-29,4],[9,-29,16,-40,3],[-4,-26,-17,-31,3],[-17,-31,-20,-39,2],
    [0,-14,13,-21,3],[12,-21,21,-22,2],[17,-21,26,-30,2]
  ]) {
    line(x+x1*dir-size/2,y+y1,x+x2*dir-size/2,y+y2,bark,size+2);
    line(x+x1*dir-size/2+1,y+y1,x+x2*dir-size/2+1,y+y2,'#884041',size);
    line(x+x1*dir-size/2+1,y+y1,x+x2*dir-size/2+1,y+y2,'#d47553');
  }
  for (const [dx,dy,r] of [[-20,-35,15],[18,-32,15],[0,-40,22],[26,-27,10],[-7,-49,17],[8,-46,15],[-18,-42,11]]) {
    const cx=x+dir*dx, cy=y+dy;
    oval(cx,cy,r,Math.ceil(r*.6),'#641f54');
    for (let i=0; i<r*2; i++) {
      const sx=cx+rand(r*2)-r, sy=cy+rand(11)-7, size=3+rand(5);
      oval(sx,sy,size,4,'#ad3068');
      oval(sx,sy-2,size,4,rand(3)?'#ea5078':'#ef7091');
      oval(sx-1,sy-4,size-1,3,rand(3)?'#ff90a2':'#ffb5b1');
      box(sx-2,sy-7,3,1,'#ffe0cb');
    }
  }
  for (let i=0; i<34; i++) {
    const px=x+rand(72)-36, py=y-29-rand(24);
    box(px,py,2,1,'#ffd2bd');
    box(px+1,py-1,1,1,'#fff5d2');
  }
  for (let i=0; i<8; i++) {
    const px=x+rand(77)-38, py=y-35-rand(20), phase=rand(60);
    motion.push(({box},t)=>{
      const f=(phase+t)%60;
      const sx=px+f*.28+Math.sin(f*.16+phase)*4;
      box(sx,py+f,2,1,'#ff90a4');
      box(sx+1,py+f-1,1,1,'#ffe7d4');
    });
  }
}

function falls({box,rand,motion}, x, y, length) {
  const colors=['#123e78','#136bab','#23a5d7','#5be4eb','#d0fff6'];
  for (let i=0; i<13; i++) {
    const h=length-rand(3), c=1+rand(3);
    box(x+i,y,1,h,colors[c]+'ce');
    box(x+i,y,1,4+rand(10),colors[c-1]);
    box(x+i,y+h,1,2,colors[c]+'80');
  }
  for (let i=0; i<9; i++) {
    const phase=rand(length), px=x+rand(13);
    motion.push(({box},t)=>{
      const dy=(phase+t*3)%length;
      box(px,y+dy,1,Math.min(6,length-dy),colors[4]);
      const pos=(phase+t)%12, dir=i%2?1:-1;
      box(px+pos*dir,y+length-Math.sin(pos*Math.PI/12)*5,2,1,colors[4]);
    });
  }
  for (let i=0; i<10; i++) {
    const px=x+rand(20)-4, h=2+rand(4);
    box(px,y+length-h,4,h,'#51d6df');
    box(px,y+length-h,4,1,'#c1fffe');
  }
}

function shrine({box,line,halo}, x, y) {
  for (const side of [-1,1]) {
    const px=x+side*20, lantern=x+side*31;
    box(px-3,y-41,7,41,'#69213e');
    box(px-2,y-41,4,41,'#f44e43');
    box(px-2,y-41,1,41,'#ffac64');
    box(px-4,y-7,9,7,'#342041');
    box(px-4,y-8,9,2,'#ffab50');
    box(lantern,y-40,1,8,'#462043');
    halo(lantern,y-29,11,'#ff954672');
    box(lantern-2,y-34,5,12,'#5a2441');
    box(lantern-3,y-33,7,9,'#fd5b43');
    box(lantern-2,y-32,5,7,'#ffb236');
    box(lantern-1,y-31,3,5,'#fff990');
    box(lantern,y-23,1,4,'#f95042');
    line(x,y-24,px,y-29,'#d88640');
    box(x+side*10,y-27,2,5,'#fff5c3');
  }
  box(x-28,y-34,57,5,'#6f2639');
  box(x-28,y-34,57,3,'#e74743');
  box(x-34,y-42,69,5,'#8a3038');
  box(x-34,y-42,69,3,'#ff6049');
  for (let i=-38;i<=38;i++) {
    const top=y-47-Math.floor((i/19)**2);
    box(x+i,top,1,5,'#1f1d3a');
    box(x+i,top,1,1,'#6e79ab');
    box(x+i,top+4,1,1,'#ffbd69');
  }
  box(x-4,y-41,9,12,'#ffb24a');
  box(x-3,y-40,7,10,'#54203e');
  box(x-1,y-38,3,6,'#ffdf83');
}

function cherryCascade(p, ledges) {
  const {box,line,oval,rand,motion}=p;
  // Place the falls over actual lower ledges so they work with any layout.
  const cascades=[];
  for (const ledge of ledges) {
    const {x,y,end}=ledge;
    const below=ledges.find(b=>b.y>y+51 && Math.min(end,b.end)-Math.max(x,b.x)>23);
    if (!below || cascades.some(px=>px>=x && px<end)) continue;
    const px=Math.round((Math.min(end,below.end)+Math.max(x,below.x)-13)/2);
    cascades.push(px);
    falls(p,px,y+12,below.y-y-14);
    if (cascades.length===2) break;
  }
  const left=ledges.reduce((a,b)=>a.x+a.y*.55<b.x+b.y*.55?a:b);
  const right=ledges.reduce((a,b)=>a.end-a.y*.45>b.end-b.y*.45?a:b);
  cherryTree(p,left.x+19,left.y,1);
  if (right!==left) cherryTree(p,right.end-20,right.y,-1);
  if (ledges[0]!==left && ledges[0]!==right) shrine(p,ledges[0].mid,ledges[0].y);
  for (const {x,y,w,end} of ledges) {
    for (const side of [-1,1]) {
      const bx=side<0?x+6:end-6;
      for (let i=0; i<5; i++) {
        const px=bx-side*rand(18), h=3+rand(6);
        oval(px,y-2,h,h,'#163b43');
        oval(px,y-3,h-1,h-1,'#157160');
        oval(px,y-h+1,h-2,3,'#50b849');
        box(px-1,y-h-2,3,1,'#a8ea5e');
      }
      for (let i=0; i<3; i++) {
        const px=bx-side*rand(22), py=y-5-rand(8);
        line(px,y,px,py,'#a5e85a');
        oval(px,py,2,2,i===1?'#fff4c1':'#ff7892');
        box(px-1,py-1,2,2,'#ffbd35');
      }
    }
    // Stepped basalt underside and terracotta tiles, with moss in the joints.
    for (let i=0; i<4; i++) {
      const inset=[0,3,9,16][i], top=y+3+i*5;
      const start=x+inset, stop=end-inset;
      box(start,top,stop-start,6,'#301e37');
      for (let j=start+1;j<stop-2;) {
        const width=Math.min(6+rand(9),stop-j-1);
        box(j,top,width,5,['#995041','#af5643','#743749','#522c44'][i]);
        box(j,top,width-1,1,['#d88646','#ed9657','#ad5442','#854344'][i]);
        box(j+1,top+1,width-2,2,['#bd6144','#d67243','#914249','#693646'][i]);
        box(j+1+rand(width-2),top+1,1,1,'#fcad60');
        j+=width+1;
      }
    }
    for (let i=x+8; i<end-6; i+=13+rand(22)) {
      const length=14+rand(19);
      line(i,y+3,i,y+length,'#104a48',2);
      for (let z=6; z<length; z+=3) {
        const px=i+(z%2 ? -2 : 1);
        box(px,y+z,3,3,'#12775b');
        box(px,y+z,2,1,'#74ce42');
      }
    }
    box(x,y-1,w,7,'#103f45');
    box(x+1,y,w-2,4,'#5bb83b');
    for (let i=x+2; i<end-3; i+=3) {
      const depth=2+rand(5);
      box(i,y+2,3,depth,'#13534d');
      box(i,y+1,3,depth-1,'#20944d');
      box(i,y+1,2,rand(4),'#87d641');
      if (rand(4)===0) box(i,y-2,1,2,'#c5ed56');
    }
    box(x+1,y,w-2,1,'#ecff89');
    for (let i=0; i<w/24; i++) {
      const px=x+rand(w), py=y-4-rand(12), phase=rand(40);
      motion.push(({star},t)=>{
        const f=(phase+t)%40;
        if (f<17) star(px+Math.sin(f*.3)*2,py-f*.6,f>5&&f<12?1:0,'#fff78e');
      });
    }
  }
}

// Moonlit Keep
function spire({box, line, motion}, x, y, h, dir) {
  const top=y-h, roof=top-23;
  box(x-9,top,19,h,'#110f2b');
  box(x-8,top,16,h,'#3a3269');
  box(x+3,top,5,h,'#272244');
  box(x-8,top,1,h,'#877ebf');
  for (let i=0; i<h; i+=5) {
    box(x-7,top+i,15,1,'#1d193e');
    box(x+(i%2?-4:2),top+i,1,5,'#26204d');
  }
  for (const dx of [-5,0,5]) {
    box(x+dx-1,top+5,3,10,'#140f32');
    box(x+dx,top+6,1,7,'#ffb355');
    box(x+dx,top+7,1,3,'#fff8a3');
  }
  for (let i=0; i<24; i++) {
    const w=Math.floor(i*.46);
    box(x-w,roof+i,w*2+1,1,'#181339');
    box(x-w+1,roof+i,w,1,i%4===0?'#49368c':'#7551b8');
    box(x-w,roof+i,1,1,'#bd9cff');
  }
  box(x-11,top,23,2,'#211941');
  box(x-11,top,23,1,'#a585d9');
  line(x,roof,x,roof-12,'#d29962');
  box(x-1,roof-13,3,2,'#ffd883');
  motion.push(({box},tick)=>{
    for (let i=1; i<=17; i++) {
      const wave=Math.sin(i*.4-tick*.5)*1.4;
      const py=roof-10+wave, px=x+i*dir;
      box(px,py,1,8-Math.max(0,i-11),'#871d50');
      box(px,py,1,6-Math.max(0,i-12),i<7?'#fc476e':'#bf285b');
      box(px,py,1,1,'#ff946e');
    }
  });
}

function torch({box,halo,motion}, x, y) {
  box(x-2,y-8,5,9,'#241937');
  box(x-1,y-7,2,7,'#b46645');
  box(x-4,y-10,9,4,'#1b132e');
  box(x-3,y-9,7,2,'#f0aa58');
  halo(x,y-15,16,'#ff652876');
  motion.push(({box,oval},t)=>{
    const f=t+x;
    oval(x,y-13,3,4,'#fb433a');
    for (let i=0;i<8;i++) {
      const size=4-Math.floor(i/2);
      box(x-2+Math.sin(i*.48+f)*i*.26,y-12-i,size,2,'#ff8429');
    }
    oval(x,y-12,2,3,'#ffda56');
    box(x-1,y-13,2,3,'#fffbd4');
    box(x+Math.sin(f)*3,y-19-f%8,1,1,'#ffc849');
  });
}

function moonlitKeep(p, ledges) {
  const {box, line, halo, rand, motion}=p;
  const first=ledges[0];
  const opposite=ledges.find(l=>l.y-first.y<40 && l.mid!==first.mid);
  const cx=opposite?Math.round((first.mid+opposite.mid)/2):first.mid;
  const cy=first.y-41;
  halo(cx,cy,65,'#6b99ff60');
  // Cut the crescent from scanlines, leaving its shadow side transparent.
  for (let i=-32; i<=32; i++) {
    const r=Math.round(Math.sqrt(32*32-i*i));
    const inner=30*30-(i+8)**2;
    const end=inner<0 ? r : Math.min(r,13-Math.round(Math.sqrt(inner)));
    if (end<=-r) continue;
    box(cx-r,cy+i,r+end,1,'#88cfff');
    box(cx-r,cy+i,Math.max(1,r+end-3),1,'#dafffc');
  }
  for (let i=0;i<44;i++) {
    const x=cx+rand(176)-88, y=cy+rand(86)-46;
    if (Math.hypot(x-cx,y-cy)<36) continue;
    const phase=rand(40);
    motion.push(({star},t)=>star(x,y,(phase+t)%40<7?2:0,'#b4b7ff'));
  }
  for (const [dx,dy] of [[19,-11],[34,2],[11,11]]) {
    motion.push(({box,line},t)=>{
      const x=cx+dx+Math.sin(t*.1+dx)*6, y=cy+dy+Math.sin(t*.26+dy)*3;
      const lift=Math.round(Math.sin(t*1.3+dx)*3);
      box(x-1,y-2,3,4,'#171331');
      for (const side of [-1,1]) {
        line(x,y,x+side*4,y-2,'#171331',2);
        line(x+side*4,y-2,x+side*7,y-2+lift,'#171331',2);
        box(x+side*3,y-3,2,1,'#8266c2');
      }
    });
  }
  // On a single summit, put the towers one tier lower to leave the moon clear.
  const towers=(opposite ? [first,opposite] : ledges.slice(1,3)).sort((a,b)=>a.x-b.x);
  for (const [side,ledge] of [[-1,towers[0]],[1,towers[1]]]) {
    const x=side<0 ? ledge.x+16 : ledge.end-16;
    spire(p,x-side*17,ledge.y,18,-side);
    spire(p,x,ledge.y,37,side);
  }
  for (const {x,y,w,end,mid} of ledges) {
    // A few hanging chain links frame the bridge without filling the arches.
    for (const side of [-1,1]) {
      const anchor=side<0?x+7:end-7;
      for (let i=0;i<3;i++) {
        const bx=anchor-side*(6+i*8);
        box(bx-4,y-4,8,4,'#2c2952');
        box(bx-3,y-8,5,6,'#363364');
        box(bx-3,y-8,5,1,'#806eb2');
      }
      torch(p,anchor,y);
      const span=Math.min(33,Math.floor(w/2)-10);
      for (let i=0;i<span;i+=2) {
        const px=anchor-side*i, py=y+14+Math.round(13*Math.sin(Math.PI*i/span));
        box(px-1,py-1,4,4,'#100f28');
        box(px,py,2,2,i%4?'#6f71a4':'#ae8b78');
      }
    }
    box(x,y,w,15,'#151126');
    for (let row=0;row<3;row++) {
      const top=y+2+row*4;
      for (let j=x+2;j<end-3;) {
        const width=Math.min(j===x+2 && row%2 ? 5 : 9,end-j-1);
        box(j,top,width,4,['#433d77','#514688','#373263'][rand(3)]);
        box(j,top,width-1,1,'#756aa4');
        box(j,top+3,width,1,'#282344');
        j+=width+1;
      }
    }
    const bays=Math.max(2,Math.round(w/29));
    for (let i=0;i<=bays;i++) {
      const px=Math.round(x+7+i*(w-14)/bays);
      box(px-5,y+6,11,12,'#19112c');
      box(px-4,y+5,9,13,'#52427e');
      for (let q=0;q<5;q++) {
        box(px-4+q,y+7-q,9-q*2,1,'#be8c62');
        box(px-4+q,y+7+q*3,9-q*2,4,'#292047');
      }
      const tint=i%2?'#ffa245':'#b48aff';
      box(px-2,y+8,5,7,tint);
      box(px-1,y+6,3,9,tint);
      box(px,y+9,1,6,'#422749');
      box(px-2,y+10,5,1,'#422749');
      box(px,y+6,1,3,'#fff2a6');
      box(px-1,y+18,3,2,'#df9552');
    }
    box(x,y-1,w,4,'#18142c');
    box(x+1,y,w-2,1,'#e0e0ff');
    box(x+1,y+1,w-2,1,'#948ed1');
    for (let i=x+7;i<end-2;i+=12) box(i,y,1,2,'#50477c');
    // A swallowtail standard over the centre of each span.
    box(mid-7,y+12,15,15,'#311337');
    box(mid-6,y+13,13,13,'#ac2055');
    box(mid-5,y+13,3,13,'#e43d61');
    box(mid-8,y+12,17,2,'#ffb663');
    for (const dir of [-1,1]) {
      for (let i=0;i<7;i++) box(mid+dir*i,y+25,1,i+1,'#9b2154');
      line(mid,y+25,mid+dir*6,y+31,'#fcac62');
      line(mid,y+15,mid+dir*3,y+19,'#ffe49a');
      line(mid,y+23,mid+dir*3,y+19,'#ffe49a');
    }
  }
}
