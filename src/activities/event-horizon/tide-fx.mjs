// Shared visual timing follows simulation time, including delayed/paused viewers.
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export function tideStrength(run,reduced=false){
  const tide=run?.specials.find(p=>p.kind==='tide');
  if(!tide)return 0;
  // Phase windows are in field time (v13 `clock`); it runs slower than `time` under Slow Time.
  const now=Number.isFinite(run.clock)?run.clock:run.time;
  // The pull lasts 4 s in every 7; the opening act's lighter tide (v13 `light`) lasts 2.5 s.
  const age=Math.max(0,now-tide.start)%7,pull=tide.light?2.5:4;
  if(age>=pull)return 0;
  if(reduced)return .65;
  // Fade within the actual pull window; no flicker or misleading recovery glow.
  return Math.min(1,age/.3,(pull-age)/.4);
}
export const TIDE_DUST_COUNT=36;
export function tideDust(i,time,out={}){
  const life=(time*.24+i/TIDE_DUST_COUNT)%1;
  const angle=i*2.399-life*2.1;
  const radius=.35+(1-life)*(.24+(i%5)*.024);
  out.x=Math.cos(angle)*radius;out.y=Math.sin(angle)*radius;
  out.angle=angle-Math.PI*.65;
  out.alpha=Math.sin(life*Math.PI)*.85;
  out.length=.012+(i%3)*.003;
  return out;
}
export function debrisOpacity(o){
  const fade=o.phaseFade??1;
  if(!o.tideCaptured)return fade;
  const radius=o.type==='crosser'?Math.hypot(o.x,o.y):o.radius;
  return fade*clamp((radius-.35)/.07,0,1);
}
