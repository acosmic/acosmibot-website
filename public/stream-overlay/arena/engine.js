export const WIDTH=1920, HEIGHT=1080;
export const MAPS={
  citadel:{name:'Celestial Citadel',theme:'crystal',platforms:[[500,885,920],[540,670,280],[1100,670,280],[820,460,280]]},
  ruins:{name:'Sky Garden',theme:'garden',platforms:[[290,940,1340],[350,740,280],[820,640,280],[1290,740,280],[620,420,240],[1060,420,240]]},
  arcade:{name:'Neon Rift',theme:'neon',platforms:[[560,930,800],[250,700,350],[1320,700,350],[760,520,400],[400,320,260],[1260,320,260]]},
  islands:{name:'Floating Isles',theme:'garden',platforms:[[310,915,480],[1130,915,480],[790,720,340],[400,500,360],[1160,500,360]]},
  sunset:{name:'Sunset Circuit',theme:'sunset',platforms:[
    [354,927,1212],[237,741,330],[1353,741,330],[816,744,288],
    [525,546,354],[1041,546,354],[750,348,420]
  ]},
  blossom:{name:'Cherry Cascade',theme:'blossom',platforms:[
    [276,927,516],[948,927,660],[555,726,522],[1326,666,318],
    [279,483,336],[909,420,342]
  ]},
  keep:{name:'Moonlit Keep',theme:'keep',platforms:[
    [369,918,1182],[186,708,330],[1404,708,330],[612,600,696],
    [396,390,300],[1224,390,300]
  ]}
};
export const WEAPONS={
  fists:{name:'Fists',damage:10,range:83,cooldown:.75,force:310,hitstun:.15,color:'#d7dce7',ability:'Basic punch'},
  sword:{name:'Sword',damage:27,range:114,cooldown:1.41,force:330,hitstun:.18,color:'#b8d9ff',ability:'Heavy, slow strikes'},
  mace:{name:'Mace',damage:22,range:112,cooldown:1.39,force:360,hitstun:.20,color:'#f6c477',ability:'Stuns for 0.7s',control:{kind:'stun',duration:.7,cooldown:2.6}},
  dagger:{name:'Dagger',damage:9.8,range:95,cooldown:.44,force:190,hitstun:.10,color:'#6fffc2',ability:'Bleed: 2 HP/s, up to 3 stacks',dot:{kind:'bleed',damage:2,interval:1,duration:3,stacks:3}},
  bow:{name:'Bow',damage:20,range:540,cooldown:1.19,force:295,hitstun:.14,color:'#f5a85d',projectile:true,projectileSpeed:1250,ability:'Longest range and fast arrows'},
  frost:{name:'Frost staff',damage:17.8,range:425,cooldown:1.22,force:285,hitstun:.16,color:'#78e9ff',projectile:true,projectileSpeed:1060,ability:'Freezes for 1.35s',control:{kind:'freeze',duration:1.35,cooldown:4.25}},
  fire:{name:'Fire staff',damage:17,range:390,cooldown:1.25,force:285,hitstun:.17,color:'#ff764b',projectile:true,projectileSpeed:1000,ability:'Burn: 3 HP every 0.5s for 2s',dot:{kind:'burn',damage:3,interval:.5,duration:2,stacks:1}},
  void:{name:'Void staff',damage:18.2,range:395,cooldown:1.24,force:295,hitstun:.16,color:'#c295ff',projectile:true,projectileSpeed:980,ability:'Heals 30% of dealt damage',lifesteal:.30}
};
export const CONDITION_COLORS={bleed:'#ff657d',burn:'#ff9949',freeze:'#8beaff',stun:'#ffe18e',heal:'#77ffa9'};
export const RARITIES={
  common:{name:'Common',color:'#d9dee5',weight:60,damageMultiplier:1},
  rare:{name:'Rare',color:'#65baff',weight:25,damageMultiplier:1.05},
  epic:{name:'Epic',color:'#cf82ff',weight:12,damageMultiplier:1.10},
  legendary:{name:'Legendary',color:'#ffc75a',weight:3,damageMultiplier:1.15}
};
export function damageFor(weaponKey,rarity='common'){return Math.round(WEAPONS[weaponKey].damage*(RARITIES[rarity]?.damageMultiplier||1)*10)/10;}
// The right-facing master bow is mirrored horizontally, never flipped upside down.
export function bowPose(f,time){
  const shot=f.bowShot;
  if(shot&&time-shot.time<.26){
    const facing=shot.vx<0?-1:1;
    return {facing,angle:facing*Math.atan2(shot.vy,Math.abs(shot.vx))};
  }
  return {facing:f.facing<0?-1:1,angle:f.facing*.13};
}

export function bowAnchor(fighter,pose){
  return {x:fighter.x+39*pose.facing*Math.cos(pose.angle),y:fighter.y+39*pose.facing*Math.sin(pose.angle)};
}

function contact(shot,target){
  const dx=shot.x-shot.prevX,dy=shot.y-shot.prevY;
  const offsetX=target.x-shot.prevX,offsetY=target.y-shot.prevY;
  const length=Math.hypot(dx,dy)||1;
  const along=(offsetX*dx+offsetY*dy)/length;
  const side=(offsetX*dy-offsetY*dx)/length;
  if(Math.abs(side)>32)return Infinity;
  const radius=Math.sqrt(32*32-side*side);
  return along+radius>=0&&along-radius<=length?Math.max(0,along-radius):Infinity;
}
export function rollRarity(random=Math.random){
  const n=random()*100;let sum=0;for(const [key,tier] of Object.entries(RARITIES)){sum+=tier.weight;if(n<sum)return key;}return 'legendary';
}
const choices=Object.keys(WEAPONS).filter(x=>x!=='fists');
export const DEFAULTS={map:'citadel',style:'auto',emoteMode:'streamer',maxFighters:12,idleSeconds:180,respawnSeconds:10,pickupSeconds:4,showPlatforms:true,showKillFeed:true,showFighters:true,showDamage:true,effectsMode:"full",hideIdle:true,scale:1,offsetX:0,offsetY:0};
const fallback=['😺','😎','🦊','🐙','🐸','👻','🤖','🐼','🐻','🌝','🐉','🦄'];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function punchPose(fighter,time){
  const age=fighter.punch?time-fighter.punch.time:Infinity;
  const striking=age<.44;
  const hook=striking?fighter.punch.hook:!!fighter.punch&&!fighter.punch.hook;
  const side=striking?fighter.punch.side:fighter.facing;
  const aim=striking?Math.atan2(Math.sin(fighter.punch.angle),Math.abs(Math.cos(fighter.punch.angle))):0;
  const phase=time*8+fighter.life;
  const guard=7+Math.sin(phase)*3;
  const windup=striking?0:fighter.windup||0;
  const ease=value=>{
    const amount=clamp(value,0,1);
    return amount*amount*(3-2*amount);
  };
  const drive=striking?(.22+.78*ease(age/.065))*(1-ease((age-.105)/.22)):0;
  const spring=striking?Math.sin(Math.PI*clamp((age-.28)/.16,0,1)):0;
  const arc=4*drive*(1-drive);
  const reach=(hook?61:68)*Math.cos(aim);
  const height=(hook?61:68)*Math.sin(aim)-(hook?10:0);
  const front={x:29+Math.cos(phase)*2,y:guard,angle:-.4,size:26};
  const rear={x:-26,y:15-Math.sin(phase)*3,angle:-.64,size:23};
  const hand=hook?rear:front,other=hook?front:rear;
  hand.x+=(reach-hand.x)*drive-(hook?13:10)*windup-5*spring;
  hand.y+=(height-hand.y)*drive+(hook?26:-9)*arc+windup*9+spring*6;
  hand.angle+=(aim-hand.angle-(hook?.55:0))*drive-.48*windup;
  hand.size+=drive*(hook?20:15);
  other.x+=(hook?-8:10)*drive;
  other.y-=15*drive;
  other.angle-=.7*drive;
  const lean=drive*7-windup*4-spring*2;
  return {front,rear,side,lean,drive,hook};
}
export class Arena {
  constructor(config={},rng=Math.random){this.config={...DEFAULTS,...config};this.random=rng;this.time=0;this.viewers=new Map();this.fighters=[];this.items=[];this.shots=[];this.effects=[];this.killFeed=[];this.lifeSerial=0;this.seen=new Set();this.nextPickup=1;this.emotes={streamer:[],seventv:[],twitch:[]};this.stats={hits:0,kos:0,respawns:0,pickups:0,redemptions:0,statusHits:0,healing:0};}
  get map(){return MAPS[this.config.map]||MAPS.citadel}
  setMap(id){if(!MAPS[id])return;this.config.map=id;this.items=[];this.shots=[];this.nextPickup=this.time+1; for(const f of this.fighters){if(f.deadAt===null&&!f.launching)this.place(f);}}
  setEmotes(pools){for(const k of ['streamer','seventv','twitch']){if(Array.isArray(pools[k]))this.emotes[k]=pools[k].filter(x=>typeof x==='string'&&/^https:\/\//.test(x));}}
  pick(list){return list[Math.floor(this.random()*list.length)]}
  activityTime(){return this.config.activityClock?.()??this.time}
  active(viewer){return viewer&&!viewer.exhausted&&this.activityTime()-viewer.lastChat<=this.config.idleSeconds}
  chooseEmote(v){const mode=this.config.emoteMode;const order=mode==='seventv'?['seventv','streamer','twitch']:mode==='twitch'?['twitch']:mode==='mixed'?['streamer','seventv','twitch']:['streamer','twitch']; const pool=mode==='mixed'?order.flatMap(k=>this.emotes[k]):order.map(k=>this.emotes[k]).find(a=>a.length)||[];return this.pick(pool)||v.fallback||this.pick(fallback);}
  chat({id,name,emote}={}){
    if(typeof id!=='string'||!id||typeof name!=='string')return false;
    const viewer=this.viewers.get(id)??{id,fallback:emote||this.pick(fallback),pending:null};
    viewer.name=name.slice(0,30);
    viewer.lastChat=this.activityTime();
    viewer.respawnsLeft=3;
    viewer.exhausted=false;
    this.viewers.set(id,viewer);
    this.fill();
    return true;
  }
  redeem({id,userId,name,weapon,rarity='random'}={}){
    if(typeof id!=='string'||!id||this.seen.has(id)||typeof userId!=='string'||!userId)return false;
    if(weapon!=='random'&&!choices.includes(weapon))return false;
    if(rarity!=='random'&&!Object.hasOwn(RARITIES,rarity))return false;
    const fighter=this.fighters.find(candidate=>candidate.id===userId);
    const viewer=this.viewers.get(userId);
    if(viewer?.pending||(!fighter&&this.fighters.length>=this.config.maxFighters))return false;
    if(!fighter&&!this.chat({id:userId,name:name||viewer?.name||'Viewer'}))return false;
    const recipient=fighter||this.fighters.find(candidate=>candidate.id===userId);
    if(!recipient)return false;
    const selected=weapon==='random'?this.pick(choices):weapon;
    const tier=rarity==='random'?rollRarity(this.random):rarity;
    this.seen.add(id);
    if(this.seen.size>2000)this.seen.delete(this.seen.values().next().value);
    const owner=this.viewers.get(userId);
    owner.lastChat=this.activityTime();
    if(recipient.deadAt===null&&!recipient.launching){
      Object.assign(recipient,{weapon:selected,rarity:tier,bowShot:null});
      this.fx('item',recipient.x,recipient.y,RARITIES[tier].color,RARITIES[tier].name+' '+WEAPONS[selected].name);
    }else owner.pending={weapon:selected,rarity:tier};
    this.stats.redemptions++;
    return true;
  }
  place(f){
    const others=this.fighters.filter(other=>other!==f&&other.deadAt===null&&!other.launching);
    let best=-1;
    for(let attempt=0;attempt<14;attempt++){
      const [left,top,width]=this.pick(this.map.platforms);
      const x=left+45+this.random()*(width-90),y=top-25;
      const clearance=Math.min(...others.map(other=>Math.hypot(other.x-x,other.y-y)));
      if(clearance>best){best=clearance;f.x=x;f.y=y;}
      if(best>=152)break;
    }
    f.vx=f.vy=0;f.grounded=true;f.jumpCount=0;f.launching=false;f.lastHit=null;f.stun=0;
    f.conditions={bleed:[],burn:[],freeze:0,stun:0};f.controlReady=0;f.invulnerable=this.time+1.3;
    f.facing=1;f.bowShot=null;f.punch=null;f.windup=0;f.nextJump=this.time+.35+this.random()*.5;
  }
  spawn(v){const f={id:v.id,life:++this.lifeSerial,name:v.name,emote:this.chooseEmote(v),hp:100,weapon:v.pending?.weapon||'fists',rarity:v.pending?.rarity||'common',deadAt:null,lastAttack:-5,nextJump:0,facing:1};v.pending=null;this.place(f);this.fighters.push(f);return f;}
  fill(){const ids=new Set(this.fighters.map(f=>f.id));const candidates=[...this.viewers.values()].filter(v=>this.active(v)&&!ids.has(v.id)).sort((a,b)=>b.lastChat-a.lastChat);while(this.fighters.length<this.config.maxFighters&&candidates.length)this.spawn(candidates.shift());}
  fx(type,x,y,color,text='',vx=0,vy=0,extra={}){if(this.effects.length>=250)this.effects.shift();const life=type==='heal'?.68:type==='ko'?.52:type==='swing'?.36:type==='hit'?.66:type==='trail'?.19:type==='burst'?.75:.65;this.effects.push({type,x,y,color,text,vx,vy,life,max:life,...extra});}
  addPickup(){if(this.items.length>=5)return;const p=this.pick(this.map.platforms),type=this.pick(choices);this.items.push({id:this.time,x:p[0]+45+this.random()*(p[2]-90),y:p[1]-24,weapon:type,rarity:rollRarity(this.random),expires:this.time+18});}
  credit(attacker,weapon,rarity,cause='hit'){return attacker?{id:attacker.id,life:attacker.life,name:attacker.name,weapon,rarity,cause,time:this.time}:null;}
  launch(target,credit,dx,dy,color){target.lastHit=credit?{...credit,time:this.time}:null;target.launching=true;target.weapon='fists';target.rarity='common';target.conditions={bleed:[],burn:[],freeze:0,stun:0};target.vx=dx*1250;target.vy=dy*1250-120;if(Math.abs(target.vx)<250&&Math.abs(target.vy)<300)target.vy=-1100;this.fx('ko',target.x,target.y,color,'K.O.!',0,0,{weapon:credit?.weapon||'fists',rarity:credit?.rarity||'common',angle:Math.atan2(dy,dx),seed:this.stats.hits});}
  applyWeaponStatus(target,weapon,credit){
    if(weapon.control&&this.time>=target.controlReady){const {kind,duration,cooldown}=weapon.control;target.conditions[kind]=this.time+duration;target.controlReady=this.time+cooldown;target.stun=Math.max(target.stun,this.time+duration);if(kind==='freeze'){target.vx*=.05;target.vy*=.08;}this.fx('status',target.x,target.y-40,CONDITION_COLORS[kind],kind==='freeze'?'FROZEN':'STUNNED',0,0,{kind});}
    if(weapon.dot){const d=weapon.dot,stacks=target.conditions[d.kind],expires=this.time+d.duration,existing=stacks.find(x=>x.credit?.id===credit?.id&&x.credit?.life===credit?.life);
      if(d.stacks===1&&stacks.length){stacks[0].expires=expires;stacks[0].credit=credit;}
      else if(stacks.length<d.stacks){stacks.push({damage:d.damage,interval:d.interval,nextTick:this.time+d.interval,expires,credit});}
      else{const refresh=existing||stacks.reduce((a,b)=>a.expires<b.expires?a:b);refresh.expires=expires;refresh.credit=credit;}
    }
  }
  tickStatuses(f){
    if(f.conditions.freeze>0&&f.conditions.freeze<=this.time){f.conditions.freeze=0;this.fx('thaw',f.x,f.y,'#9befff','',0,0,{kind:'freeze',seed:f.life});}
    for(const kind of ['bleed','burn']){let damage=0;let last=null;
      for(const st of f.conditions[kind]){while(st.nextTick<=this.time+1e-6&&st.nextTick<=st.expires+1e-6){st.nextTick+=st.interval;damage+=st.damage;last=st.credit;}}
      f.conditions[kind]=f.conditions[kind].filter(st=>st.expires>=this.time-1e-6);
      if(damage>0&&f.hp>0&&!f.launching){const applied=Math.min(f.hp,damage);f.hp=Math.round((f.hp-applied)*10)/10;this.stats.statusHits++;if(last)last={...last,cause:kind,time:this.time};if(last)f.lastHit=last;this.fx('dot',f.x,f.y,CONDITION_COLORS[kind],'−'+applied,0,0,{kind,rarity:last?.rarity||'common'});if(f.hp<=0){this.launch(f,last,f.facing*.50,-.866,CONDITION_COLORS[kind]);return;}}
    }
  }
  hit(attacker,target,weapon,dirX=1,dirY=-.3,weaponKey=Object.keys(WEAPONS).find(k=>WEAPONS[k]===weapon)||'fists',rarity=attacker?.rarity||'common'){
    if(target.deadAt!==null||target.launching||this.time<target.invulnerable)return false;
    const damage=damageFor(weaponKey,rarity),applied=Math.round(Math.min(target.hp,damage)*10)/10,hp=clamp(Math.round((target.hp-applied)*10)/10,0,100),credit=this.credit(attacker,weaponKey,rarity);target.hp=hp;this.stats.hits++;
    if(credit)target.lastHit=credit;
    const len=Math.hypot(dirX,dirY)||1;dirX/=len;dirY/=len;const force=weapon.force*(1+(100-hp)/145);target.vx=dirX*force;target.vy=dirY*force-65;target.grounded=false;target.stun=Math.max(target.stun,this.time+weapon.hitstun);target.hurtAt=this.time;target.recoil=dirX;
    this.fx('hit',target.x,target.y-8,weapon.color,'−'+applied,0,0,{weapon:weaponKey,rarity,angle:Math.atan2(dirY,dirX),seed:this.stats.hits});
    if(weapon.lifesteal&&credit){
      const source=this.fighters.find(other=>other.id===credit.id&&other.life===credit.life&&other.deadAt===null&&!other.launching);
      if(source){
        const heal=Math.round(Math.min(100-source.hp,Math.round(applied*weapon.lifesteal))*10)/10;
        if(heal>0){
          source.hp=Math.round((source.hp+heal)*10)/10;
          this.stats.healing+=heal;
          this.fx('heal',target.x,target.y,CONDITION_COLORS.heal,'+'+heal,0,0,
            {kind:'heal',rarity,recipient:source.life,endX:source.x,endY:source.y});
        }
      }
    }
    if(hp===0)this.launch(target,credit,dirX,dirY,weapon.color);else this.applyWeaponStatus(target,weapon,credit);return true;
  }
  eliminate(f){if(f.deadAt!==null)return;const credit=f.lastHit&&(f.launching||this.time-f.lastHit.time<=4)?f.lastHit:null;this.killFeed.unshift({killer:credit?.name||null,victim:f.name,weapon:credit?.weapon||null,rarity:credit?.rarity||'common',cause:credit?(f.launching?(credit.cause||'hit'):'ringout'):'fall',time:this.time});this.killFeed.length=Math.min(this.killFeed.length,5);f.deadAt=this.time;f.launching=false;f.weapon='fists';f.rarity='common';f.conditions={bleed:[],burn:[],freeze:0,stun:0};f.hp=0;this.stats.kos++;this.fx('burst',clamp(f.x,30,WIDTH-30),clamp(f.y,30,HEIGHT-30),'#fff0b0','',0,0,{angle:Math.atan2(f.vy,f.vx),rarity:credit?.rarity||'common',seed:this.stats.kos});}
  intent(f,target){
    const weapon=WEAPONS[f.weapon];
    if(this.time-f.lastAttack<weapon.cooldown*(f.tempo??1)||this.time<f.stun||f.launching||f.deadAt!==null)return;
    if(target.deadAt!==null||target.launching||this.time<target.invulnerable)return;
    const dx=target.x-f.x,dy=target.y-f.y,distance=Math.hypot(dx,dy);
    if(distance>weapon.range||distance<1)return;
    const lead=weapon.projectile?Math.min(.23,distance/weapon.projectileSpeed*.62):0;
    const angle=Math.atan2(dy+target.vy*lead+450*lead*lead,dx+target.vx*lead);
    return {f,target,weapon,key:f.weapon,rarity:f.rarity,dx,dy,angle};
  }
  attack(f,target){
    const intent=this.intent(f,target);
    if(intent)this.resolve([intent]);
  }
  resolve(intents){
    for(const {f,weapon,key,rarity,dx,angle} of intents){
      f.lastAttack=this.time;f.facing=dx<0?-1:1;f.tempo=.88+.24*this.random();
      if(key==='fists')f.punch={time:this.time,angle,side:f.facing,hook:!!f.punch&&!f.punch.hook};
      this.fx('swing',f.x,f.y,weapon.color,'',0,0,{weapon:key,rarity,angle});
      if(!weapon.projectile||this.shots.length>=100)continue;
      const vx=Math.cos(angle)*weapon.projectileSpeed,vy=Math.sin(angle)*weapon.projectileSpeed;
      if(key==='bow')f.bowShot={time:this.time,vx,vy};
      const origin=key==='bow'?bowAnchor(f,bowPose(f,this.time)):f;
      this.shots.push({x:origin.x,y:origin.y,prevX:f.x,prevY:f.y,vx,vy,weapon:key,rarity,
        source:f.id,sourceLife:f.life,sourceName:f.name,ttl:1.5});
    }
    for(const {f,target,weapon,key,rarity,dx,dy} of intents){
      if(!weapon.projectile)this.hit(f,target,weapon,dx,clamp(dy-32,-120,120),key,rarity);
    }
  }
  advanceShots(dt,targets){
    for(const shot of this.shots){
      shot.x+=shot.vx*dt;shot.y+=shot.vy*dt;shot.ttl-=dt;
      let nearest=Infinity,victim;
      for(const target of targets){
        if(target.id===shot.source||target.deadAt!==null||target.launching||this.time<target.invulnerable)continue;
        const entry=contact(shot,target);
        if(entry<nearest){nearest=entry;victim=target;}
      }
      if(victim){
        this.hit({id:shot.source,life:shot.sourceLife,name:shot.sourceName},victim,
          WEAPONS[shot.weapon],shot.vx,shot.vy-80,shot.weapon,shot.rarity);
        shot.ttl=0;
      }
      shot.prevX=shot.x;shot.prevY=shot.y;
    }
  }
  backpedal(fighter,direction,living){
    if(!fighter.grounded)return 0;
    const platform=this.map.platforms.find(([left,top,width])=>
      Math.abs(top-fighter.y-25)<5&&fighter.x>=left&&fighter.x<=left+width);
    if(!platform)return 0;
    const [left,,width]=platform;
    let room=(direction<0?fighter.x-left:left+width-fighter.x)-32;
    for(const other of living){
      const gap=(other.x-fighter.x)*direction;
      if(gap>0&&Math.abs(other.y-fighter.y)<90)room=Math.min(room,gap-125);
    }
    return direction*clamp(room*4,0,145);
  }
  step(dt){dt=clamp(dt,0,.05);this.time+=dt;
    if(!this.fighters.length){this.items=[];this.nextPickup=this.time+1;}
    else if(this.time>=this.nextPickup){this.nextPickup=this.time+this.config.pickupSeconds;this.addPickup();}
    for(const f of [...this.fighters]){
      if(f.deadAt!==null){
        if(this.time-f.deadAt<this.config.respawnSeconds)continue;
        const viewer=this.viewers.get(f.id);
        this.fighters=this.fighters.filter(member=>member!==f);
        if(!viewer)continue;
        if(!viewer.pending&&(!this.active(viewer)||viewer.respawnsLeft===0)){
          viewer.exhausted=true;
          continue;
        }
        viewer.respawnsLeft=Math.max(0,viewer.respawnsLeft-1);
        this.spawn(viewer);
        this.stats.respawns++;
        continue;
      }
      if(f.launching){f.x+=f.vx*dt;f.y+=f.vy*dt;f.vy+=180*dt;if(this.time>=(f.nextTrail||0))this.fx('trail',f.x,f.y,'#fff6c9','',-f.vx*.08,-f.vy*.08,{angle:Math.atan2(f.vy,f.vx),seed:this.stats.kos});f.nextTrail=this.time+.015;if(f.x< -70||f.x>WIDTH+70||f.y< -70||f.y>HEIGHT+70)this.eliminate(f);continue;}
      if(this.config.retireIdle&&!this.active(this.viewers.get(f.id))&&!this.viewers.get(f.id)?.pending){
        this.fighters=this.fighters.filter(member=>member!==f);
        continue;
      }
      this.tickStatuses(f);
    }
    const living=this.fighters.filter(f=>f.deadAt===null&&!f.launching).sort((left,right)=>left.id<right.id?-1:left.id>right.id?1:0);
    const plans=living.map(f=>{
      const targets=living.filter(other=>other!==f);
      const target=targets.reduce((best,other)=>!best||Math.hypot(other.x-f.x,other.y-f.y)<Math.hypot(best.x-f.x,best.y-f.y)?other:best,null);
      return {f,target,intent:target&&this.intent(f,target)};
    });
    for(const {f,target} of plans){
      if(f.weapon==='fists'){
        const ready=Math.max(f.stun,f.lastAttack+WEAPONS.fists.cooldown*(f.tempo??1));
        const close=target&&Math.hypot(target.x-f.x,target.y-f.y)<WEAPONS.fists.range+48;
        const preparing=close&&Math.max(ready,target.invulnerable)-this.time<.15;
        f.windup=clamp(f.windup+dt*(preparing?9:-12),0,1);
      }
      let goal=target;if(f.weapon==='fists'&&this.items.length){const p=this.items.reduce((a,b)=>Math.hypot(b.x-f.x,b.y-f.y)<Math.hypot(a.x-f.x,a.y-f.y)?b:a);if(!target||Math.hypot(p.x-f.x,p.y-f.y)<Math.hypot(target.x-f.x,target.y-f.y)+180)goal=p;}
      if(this.time<f.stun)continue;
      const dx=goal?goal.x-f.x:WIDTH/2-f.x,dy=goal?goal.y-f.y:0;
      const weapon=WEAPONS[f.weapon],distance=Math.hypot(dx,dy);
      const ranged=target&&weapon.projectile;
      const inPosition=ranged&&distance<=weapon.range*.84;
      if(Math.abs(dx)>10)f.facing=Math.sign(dx);
      let desired=0;
      if(inPosition){
        if(distance<weapon.range*.58)desired=this.backpedal(f,-(Math.sign(dx)||f.facing),living);
      }else if(Math.abs(dx)>(ranged||goal!==target?28:Math.min(200,weapon.range*.66))){
        desired=Math.sign(dx)*250;
      }
      f.vx+=(desired-f.vx)*Math.min(dt*8,1);
      const front=f.x+Math.sign(dx)*55;
      const edge=f.grounded&&!this.map.platforms.some(p=>Math.abs(p[1]-(f.y+25))<5&&front>=p[0]&&front<=p[0]+p[2]);
      const recover=!f.grounded&&f.vy>170&&f.y>840;
      if(f.y>245&&this.time>f.nextJump&&(f.grounded||f.jumpCount<2)&&(recover||(!inPosition&&(dy< -75||edge)))){
        f.vy=-700;f.grounded=false;f.jumpCount++;f.nextJump=this.time+.4;
      }
    }
    this.resolve(plans.map(plan=>plan.intent).filter(Boolean));
    for(const f of living){
      if(f.launching)continue;
      if(f.y<185)f.vy=Math.max(f.vy,-Math.max(0,f.y-95)*8);
      if(f.conditions.freeze>this.time)f.vx*=Math.max(0,1-dt*12);const prevBottom=f.y+25;f.x+=f.vx*dt;f.vy+=1250*dt;f.y+=f.vy*dt;f.grounded=false;
      if(f.vy>=0){for(const p of this.map.platforms){if(prevBottom<=p[1]+3&&f.y+25>=p[1]&&f.x>=p[0]+8&&f.x<=p[0]+p[2]-8){f.y=p[1]-25;f.vy=0;f.grounded=true;f.jumpCount=0;break;}}}
      if(f.x< -80||f.x>WIDTH+80||f.y>HEIGHT+95)this.eliminate(f);
      if(f.deadAt===null){for(let i=this.items.length-1;i>=0;i--){const p=this.items[i];if(f.weapon==='fists'&&Math.hypot(p.x-f.x,p.y-f.y)<55){f.weapon=p.weapon;f.rarity=p.rarity;this.items.splice(i,1);this.stats.pickups++;this.fx('item',f.x,f.y,RARITIES[f.rarity].color,RARITIES[f.rarity].name+' '+WEAPONS[f.weapon].name);break;}}}
    }
    this.items=this.items.filter(p=>p.expires>this.time);
    this.advanceShots(dt,living);
    this.shots=this.shots.filter(s=>s.ttl>0&&s.x>0&&s.x<WIDTH&&s.y>0&&s.y<HEIGHT);
    for(const e of this.effects){e.life-=dt;e.x+=e.vx*dt;e.y+=e.vy*dt;}this.effects=this.effects.filter(e=>e.life>0);
    const now=this.activityTime();
    for(const [id,v] of this.viewers){if(now-v.lastChat>this.config.idleSeconds*2&&!this.fighters.some(f=>f.id===id))this.viewers.delete(id);}
    this.killFeed=this.killFeed.filter(e=>this.time-e.time<7);this.fill();
  }
}
