import { seasonalCopy } from './seasonal.mjs';
import { PHASE_COPY, STAGE_COPY, phaseTag } from './course-copy.mjs';
// Background wash per phase (Canvas fallback). v13 phases each get their own tint.
const colors={orbit:[9,25,48],asteroids:[85,40,20],convoy:[49,40,74],tide:[12,65,65],pulsar:[30,24,61],
  flares:[80,48,14],jets:[18,40,80],wells:[40,18,70],rift:[60,20,72],comets:[16,52,72],mines:[70,24,30],inversion:[60,10,20],breachstorm:[60,10,20]};
// Banner and in-world labels for every phase kind and stage (names live in course-copy.mjs).
export const phaseNames=Object.freeze(Object.fromEntries([...Object.entries(PHASE_COPY),...Object.entries(STAGE_COPY)].map(([kind,copy])=>[kind,copy.name])));
export function createPhaseBackdrop(){
  let tint=[...colors.orbit];
  return (ctx,width,height,kind,dt,reduced)=>{
    const palette=(Array.isArray(kind)?kind:[kind]).map(k=>colors[k]??colors.orbit);
    const target=[0,1,2].map(i=>palette.reduce((sum,c)=>sum+c[i],0)/palette.length),blend=reduced?1:1-Math.exp(-dt*.9);
    tint=tint.map((value,i)=>value+(target[i]-value)*blend);
    const wash=ctx.createRadialGradient(width*.6,height*.5,0,width*.6,height*.5,Math.max(width,height)*.8);
    wash.addColorStop(0,`rgba(${tint.map(Math.round).join(',')},.22)`);wash.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle=wash;ctx.fillRect(0,0,width,height);
  };
}
export function drawSpecial(ctx,g,run,state,reduced,showLabel=true,season='classic',textLayout=null){
  if(!run.specials.length)return;
  ctx.save();ctx.translate(g.cx,g.cy);
  if(state.beam!==null){
    const radius=state.beam;
    ctx.strokeStyle='#ffe2a3';
    ctx.lineWidth=g.r*.036;
    ctx.setLineDash([]);
    ctx.beginPath();ctx.arc(0,0,radius*g.r,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);
    ctx.strokeStyle='#cab98766';ctx.lineWidth=1;
    ctx.beginPath();ctx.arc(0,0,g.r*.98,-Math.PI*.85,-Math.PI*.15);ctx.stroke();
  }
  // Labels follow the in-hole text layout (holeTextLayout); without one, the phase block is the headline.
  const layout=showLabel?(textLayout??holeTextLayout({r:g.r,phase:phaseBlock(run,state)})):null;
  const lines=layout?.headline?.kind==='phase'?layout.headline.lines:[];
  ctx.textAlign='center';ctx.textBaseline='middle';
  for(const line of lines){
    const cue=line.role==='cue',strong=cue&&state.gravity>1;
    ctx.font=`${cue?(strong?750:600):750} ${line.size}px system-ui`;ctx.fillStyle=cue?(strong?'#ffd099':'#b9cbd5'):'#eee7da';
    ctx.fillText(cue?line.text:seasonalCopy(line.text,season),0,line.y,g.r*.72);
  }
  if(layout?.compact?.kind==='phase'){const c=layout.compact;ctx.font=`700 ${c.size}px system-ui`;ctx.fillStyle='#eee7da';ctx.fillText(seasonalCopy(c.text,season),0,c.y,g.r*.62);}
  ctx.restore();
}

// ---- Text inside the hole -------------------------------------------------------------
// The hole is small on a phone (inner radius about 63 px at 390 px wide), and several
// things want to speak there: the rim title, a close-call popup, one or two phase names
// with their cue, Darkn1de's art, title card and captions. Both renderers place them with
// this one rule, so nothing overlaps at any size:
//   - one HEADLINE at a time, centred: the close-call popup while it shows, otherwise the
//     phase block (name or two stacked names, then the cue);
//   - whatever loses the headline moves to one COMPACT line low in the hole;
//   - while Darkn1de's art (or his glitch caption) fills the hole there is no headline at
//     all: the popup or the phase moves to the compact line, so his art stays visible;
//     while his title card is up, it is the only text besides his control cue;
//   - his captions stack under the compact line with spacing that follows the font size;
//   - the rim title ("EVENT HORIZON" / "WHITE HOLE") shows only when he is not there.
// Positions are pixels relative to the hole centre (+y down); sizes are font pixels.
const clampN=(n,a,b)=>Math.max(a,Math.min(b,n));
const SPACING=1.18;
// What the phase block says right now (null when no phase runs).
export function phaseBlock(run,state){
  if(!run?.specials?.length||!state)return null;
  // Darkn1de's own stages are named by his caption, so they are not repeated here.
  const boss=run.darkStage===1||run.darkStage===2,kinds=(state.kinds.length?state.kinds:[state.kind]).filter(k=>!(boss&&(k==='inversion'||k==='breachstorm')));
  if(!kinds.length)return null;
  state={...state,kinds:kinds.length>1?kinds:[],kind:kinds.length>1?state.kind:kinds[0]};
  const stacked=state.kinds.length>1;
  const names=stacked?state.kinds.map(k=>phaseNames[k]??'NEW PHASE'):(phaseNames[state.kind]??'NEW PHASE').split(' ');
  const lines=stacked?names:[names[0],names.slice(1).join(' ')].filter(Boolean);
  const short=stacked?state.kinds.map(k=>((PHASE_COPY[k]??STAGE_COPY[k])?.short??'').toUpperCase()).join(' + '):(phaseNames[state.kind]??'');
  return {lines,stacked,cue:phaseTag(state,run),short};
}
// eyes: Darkn1de's omen eyes ({y, alpha, open, scale} in hole radii, darkn1de-fx voidEyes). They
// open where the headline sits, so while they show the headline steps down below them.
export function holeTextLayout({r,phase=null,combo=null,boss=false,card=false,glitch=false,caption=['',''],eyes=null}){
  const sizes={name:clampN(r*.064,12,phase?.stacked?18:24),cue:clampN(r*.052,11,18),combo:clampN(r*.045,11,28),compact:clampN(r*.03,10,14),caption:Math.max(10,r*.034)};
  const occupied=boss||card||glitch;
  let headline=null,compact=null;
  const block=(kind,entries)=>{
    const height=entries.reduce((sum,e)=>sum+e.size*SPACING,0);let y=-height/2;
    return {kind,lines:entries.map(e=>{const line={...e,y:y+e.size*SPACING/2};y+=e.size*SPACING;return line;})};
  };
  const comboBlock=combo&&block('combo',[{role:'title',text:combo.title,size:sizes.combo},{role:'text',text:combo.text,size:sizes.combo}]);
  const phaseHeadline=phase&&block('phase',[...phase.lines.map(text=>({role:'name',text,size:sizes.name})),{role:'cue',text:phase.cue,size:sizes.cue}]);
  if(card){/* his title card speaks alone */}
  else if(occupied){
    if(combo)compact={kind:'combo',text:`${combo.title} · ${combo.text}`};
    else if(phase)compact={kind:'phase',text:phase.short};
  }else if(combo){headline=comboBlock;if(phase)compact={kind:'phase',text:phase.short};}
  else if(phase)headline=phaseHeadline;
  const seen=eyes?Math.min(1,Math.max(0,eyes.alpha*eyes.open*4)):0;
  if(headline&&seen>0){
    const top=headline.lines[0].y-headline.lines[0].size*SPACING/2,below=(eyes.y+.05*(eyes.scale??1))*r+4;
    const shift=Math.max(0,below-top)*seen*seen*(3-2*seen);
    if(shift>0)headline={...headline,lines:headline.lines.map(l=>({...l,y:l.y+shift}))};
  }
  // Bottom stack: compact line, then his name and control cue.
  const stack=[];
  if(compact)stack.push(compact.ref={y:r*.265,size:sizes.compact});
  const name={y:r*.32,size:sizes.caption},cue={y:r*.37,size:sizes.caption};
  if(caption[0]&&!card)stack.push(name);
  if(caption[1]&&!card)stack.push(cue);
  for(let i=1;i<stack.length;i++){const a=stack[i-1],b=stack[i];b.y=Math.max(b.y,a.y+(a.size+b.size)/2*1.12);}
  if(compact){compact.y=compact.ref.y;compact.size=compact.ref.size;delete compact.ref;}
  return {arc:!occupied,headline,compact,caption:{name,cue},sizes};
}
