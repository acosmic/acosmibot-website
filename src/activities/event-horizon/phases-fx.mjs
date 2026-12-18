import { seasonalCopy } from './seasonal.mjs';
import { PHASE_COPY, STAGE_COPY } from './course-copy.mjs';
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
export function drawSpecial(ctx,g,run,state,reduced,showLabel=true,season='classic'){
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
  if(showLabel){
    const stacked=state.kinds.length>1;
    const parts=stacked?state.kinds.map(k=>phaseNames[k]):phaseNames[state.kind].split(' ');
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#eee7da';
    ctx.font=`750 ${Math.max(12,Math.min(stacked?18:24,g.r*.064))}px system-ui`;
    ctx.fillText(seasonalCopy(parts[0],season),0,-18,g.r*.72);ctx.fillText(seasonalCopy(parts.slice(1).join(' '),season),0,2,g.r*.72);
    const cue=state.beam!==null?'CLIMB OUTWARD':state.gravity>1?'STRONG PULL +15%':stacked?'DOUBLE PRESSURE':state.kind==='convoy'?'RIDE THE STAIRCASE':'NORMAL PULL';
    ctx.font=`${state.gravity>1?750:600} ${Math.max(11,Math.min(18,g.r*.052))}px system-ui`;ctx.fillStyle=state.gravity>1?'#ffd099':'#b9cbd5';ctx.fillText(cue,0,30,g.r*.72);
  }
  ctx.restore();
}
