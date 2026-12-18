import { tideDust, TIDE_DUST_COUNT } from './tide-fx.mjs';
import { holeGeometry, CLASSIC_HOLE } from './render-cache.mjs';
import { laneMarks } from './course-geometry.mjs';
import { LANE_COPY } from './course-copy.mjs';
const allLayers={};
// The approved plain-course lane art (render-cache.test.mjs pins its exact commands).
const PLAIN_LANES=Object.freeze({whitehole:false,deadly:.47,heatEdge:.66,safe:1.065,heat:[.47,.66],hot:.60});

// Cache belongs to one camera/resolution. The optional layer mask is for the
// renderer experiment; the game draws every layer in the original order.
// layers.look (course-geometry courseLook) places the lane art for the course: the heat
// edge follows rules.heatEdge and a white hole mirrors the bands (default: a plain course).
export function drawBlackHole(ctx,t,{cx,cy,r},reduced,cache={},layers=allLayers,tide=0,tideTime=t,palette=CLASSIC_HOLE){
  const geometry=cache.geometry??=holeGeometry(r,reduced,palette);
  ctx.save(); ctx.translate(cx,cy);
  if(layers.bloom!==false){
    const bloom=ctx.createRadialGradient(0,0,r*.30,0,0,r*.76);
    bloom.addColorStop(0,palette.bloom[0]);bloom.addColorStop(.35,palette.bloom[1]);bloom.addColorStop(1,palette.bloom[2]);
    ctx.fillStyle=bloom;ctx.beginPath();ctx.arc(0,0,r*.76,0,Math.PI*2);ctx.fill();
  }
  // Accretion streamlines orbit continuously. Bright inner light contrasts with
  // the quiet, readable outer flight lane rather than covering it with particles.
  if(layers.streams!==false)for(const {i,k,rr,ry,color,width:lineWidth} of geometry.streams) {
    ctx.strokeStyle=color;
    ctx.lineWidth=lineWidth*(1+tide*.35);
    ctx.beginPath();const a=i*2.39+t*(.08+k*.12);
    ctx.ellipse(0,0,rr*(1-tide*.008),ry*(1-tide*.008),-.28,a,a+1.8+(i%3));ctx.stroke();
  }
  if(layers.core!==false){
    const hole=ctx.createRadialGradient(-r*.08,-r*.1,0,0,0,r*.35);
    hole.addColorStop(0,'#010208');hole.addColorStop(.9,'#020309');hole.addColorStop(1,'#271621');
    ctx.fillStyle=hole;ctx.beginPath();ctx.arc(0,0,r*.35,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle=palette.rim;ctx.lineWidth=1.8;ctx.beginPath();ctx.arc(0,0,r*.354,0,Math.PI*2);ctx.stroke();
  }
  // Tapered photon streams skim the rim; nothing crosses the dark center.
  if(layers.photons!==false)for(const {i,rr,span,strokes} of geometry.photons){
    const head=i*2.399+(reduced?0:t*(.18+i*.027));
    for(const {j,color,width:lineWidth} of strokes){
      ctx.strokeStyle=color;
      ctx.lineWidth=lineWidth*(1+tide*.35);
      ctx.beginPath();ctx.arc(0,0,rr,head-span+j*span/12,head-span+(j+1)*span/12+.002);ctx.stroke();
    }
  }
  if(layers.embers!==false&&!reduced)for(let i=0;i<60;i++){
    const a=i*2.399+t*(.06+i%4*.025),rr=r*(.37+(i%13)*.006);
    ctx.fillStyle=palette.emberCss[i%3?0:1];
    ctx.fillRect(Math.cos(a)*rr,Math.sin(a)*rr,.8+i%2,.8+i%2);
  }
  if(tide>0){
    ctx.strokeStyle=`rgba(255,220,170,${tide*.8})`;ctx.lineWidth=3+tide;
    ctx.beginPath();ctx.arc(0,0,r*.354,0,Math.PI*2);ctx.stroke();
    if(!reduced){
      const mote={};ctx.fillStyle='#ffd5a2';
      for(let i=0;i<TIDE_DUST_COUNT;i++){
        tideDust(i,tideTime,mote);ctx.save();ctx.globalAlpha=mote.alpha*tide;
        ctx.translate(mote.x*r,mote.y*r);ctx.rotate(mote.angle);
        ctx.fillRect(-mote.length*r/2,0,mote.length*r,Math.max(1,r*.0018));ctx.restore();
      }
    }
  }
  if(layers.lane!==false){
    // The risk region is visibly separated from both the hole and safe orbit.
    const marks=layers.look?{...laneMarks(layers.look),hot:null}:PLAIN_LANES,[h0,h1]=marks.heat;
    ctx.fillStyle=marks.whitehole?'#ff613414':'#ff613409';ctx.beginPath();ctx.arc(0,0,r*h1,0,Math.PI*2);ctx.arc(0,0,r*h0,0,Math.PI*2,true);ctx.fill();
    for(const [rad,color,dash] of [[marks.deadly,marks.whitehole?'#ff6a48cc':'#ff92654d',false],[marks.heatEdge,'#ffb27930',true],[marks.safe,marks.whitehole?'#a9e6ff80':'#8bd9ff35',false]]){
      ctx.strokeStyle=color;ctx.lineWidth=1;ctx.setLineDash(dash?[3,12]:[]);ctx.beginPath();ctx.arc(0,0,r*rad,0,Math.PI*2);ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.fillStyle=marks.whitehole?'#e6f4ff':'#d6b8bb';ctx.textAlign='center';ctx.font=`600 ${Math.max(9,r*.028)}px system-ui`;
  // Measure each glyph so the stationary title follows the upper inner rim.
  ctx.save();ctx.textBaseline='middle';
  const title=marks.whitehole?LANE_COPY.title.white:LANE_COPY.title.black,titleRadius=r*.30,tracking=Math.max(.6,r*.002);
  const advances=(cache.titleAdvances??={})[title]??=Array.from(title,char=>ctx.measureText(char).width+tracking);
  let angle=-Math.PI/2-advances.reduce((sum,w)=>sum+w,0)/(2*titleRadius);
  Array.from(title).forEach((char,i)=>{
    const half=advances[i]/(2*titleRadius);angle+=half;
    ctx.save();ctx.translate(Math.cos(angle)*titleRadius,Math.sin(angle)*titleRadius);
    ctx.rotate(angle+Math.PI/2);ctx.fillText(char,0,0);ctx.restore();angle+=half;
  });
  ctx.restore();
  // The hot-orbit label sits in the heat band: below the hole, or beside it under a white hole.
  ctx.fillStyle='#ffcca9';ctx.font=`500 ${Math.max(9,r*.025)}px system-ui`;
  const mid=(marks.hot??(h0+h1)/2)*r;
  if(marks.whitehole)ctx.fillText(LANE_COPY.hot,Math.sin(.78)*mid,-Math.cos(.78)*mid);else ctx.fillText(LANE_COPY.hot,0,mid);
  }
  ctx.restore();
}
