import assert from 'node:assert/strict';
import {Arena,MAPS,WIDTH,HEIGHT,WEAPONS,RARITIES,rollRarity,bowPose,bowAnchor,punchPose} from '../public/stream-overlay/arena/engine.js';
import {plateBounds} from '../public/stream-overlay/arena/plates.js';
import {avatar,emoteUrl} from '../public/stream-overlay/arena/emotes.js';
import {isRetro,stageArt} from '../public/stream-overlay/arena/retro.js';
{
  let now=100;
  const live=new Arena({maxFighters:1,retireIdle:true,activityClock:()=>now});
  const message={id:'solo',name:'Solo'};
  const knockOut=()=>{
    const fighter=live.fighters[0];
    live.eliminate(fighter);
    live.time+=9.9;
    live.step(.05);
    assert.equal(live.fighters[0],fighter);
    live.time+=.1;
    live.step(.05);
  };
  live.chat(message);
  for(let count=1;count<=3;count++){
    knockOut();
    assert.equal(live.stats.respawns,count);
    assert.equal(live.fighters[0].deadAt,null);
  }
  knockOut();
  for(let frame=0;frame<600;frame++)live.step(1/60);
  assert.equal(live.fighters.length,0);
  assert.equal(live.stats.respawns,3);
  live.chat(message);
  assert.equal(live.fighters.length,1);
  knockOut();
  live.chat(message);
  live.chat(message);
  assert.equal(live.viewers.get(message.id).respawnsLeft,3);
  live.eliminate(live.fighters[0]);
  live.chat(message);
  live.time+=10;
  live.step(.02);
  assert.equal(live.viewers.get(message.id).respawnsLeft,2);
  knockOut();
  knockOut();
  live.chat({id:'next',name:'Next'});
  knockOut();
  assert.equal(live.fighters[0].id,'next');
  now+=901;
  live.step(.02);
  assert.equal(live.fighters.length,0);
  assert.equal(live.viewers.size,0);
}
{
  let now=10;
  const live=new Arena({retireIdle:true,activityClock:()=>now});
  live.chat({id:'idle',name:'Idle'});
  live.eliminate(live.fighters[0]);
  now+=181;
  live.time=11;
  live.step(.02);
  assert.equal(live.fighters.length,0);
  assert.equal(live.stats.respawns,0);
}
{
  const twitch=emoteUrl('twitch','emotesv2_123');
  const seven=emoteUrl('seventv','01MACVAJBH8TKC809BF6G97N6C');
  assert.match(twitch,/^https:\/\/static-cdn\.jtvnw\.net\//);
  assert.match(seven,/^https:\/\/cdn\.7tv\.app\//);
  assert.equal(emoteUrl('twitch','../asset'),undefined);
  assert.equal(emoteUrl('seventv','https://other.example'),undefined);
  const pools={twitch:[twitch],seventv:[seven]};
  assert.deepEqual(new Set(['42','43'].map(id=>avatar({id},pools))),new Set([twitch,seven]));
  assert.equal(avatar({id:'42',chosen:seven},pools),seven);
  assert.equal(avatar({id:'43'},{twitch:[twitch],seventv:[]}),twitch);
  assert.equal(avatar({id:'43',fallback:'🐸'},{twitch:[],seventv:[]}), '🐸');
}
{
  const live=new Arena({idleSeconds:1,retireIdle:true});
  live.chat({id:'solo',name:'Solo'});
  for(let frame=0;frame<90;frame++)live.step(1/60);
  assert.equal(live.fighters.length,0);
}
const a=new Arena({idleSeconds:20,maxFighters:2},()=>.4);
a.chat({id:'a',name:'Alpha'});a.chat({id:'b',name:'Beta'});a.chat({id:'c',name:'Gamma'});
assert.equal(a.fighters.length,2);
assert(a.redeem({id:'r1',userId:'a',weapon:'sword'}));assert(!a.redeem({id:'r1',userId:'a',weapon:'mace'}));assert.equal(a.fighters[0].weapon,'sword');
const f=a.fighters[0],b=a.fighters[1];a.time=2;b.hp=15;b.invulnerable=0;assert(a.hit(f,b,WEAPONS.sword,1,-.2));assert(b.launching);assert(b.vx>0&&b.vy<0);assert.equal(b.weapon,'fists');for(let i=0;i<180;i++)a.step(1/60);assert(b.deadAt!==null);assert.equal(a.stats.kos>=1,true);assert.deepEqual(a.killFeed.find(e=>e.victim===b.name&&e.killer===f.name)?.weapon,'sword');
for(let i=0;i<610;i++)a.step(1/60);assert(a.fighters.length===2);assert(a.fighters.some(x=>x.id==='b'));
const replacement=new Arena({maxFighters:1,idleSeconds:5},()=>.5);replacement.chat({id:'old',name:'Old'});const old=replacement.fighters[0];replacement.eliminate(old);for(let i=0;i<570;i++)replacement.step(1/60);replacement.chat({id:'new',name:'New'});for(let i=0;i<50;i++)replacement.step(1/60);assert.equal(replacement.fighters[0].id,'new');
const pools=new Arena({emoteMode:'seventv'},()=>.5);pools.setEmotes({streamer:['https://example.com/a.png'],seventv:['https://example.com/b.png'],twitch:['https://example.com/c.png']});pools.chat({id:'v',name:'V'});assert.equal(pools.fighters[0].emote,'https://example.com/b.png');
for(const id of Object.keys(MAPS)){a.setMap(id);assert.equal(a.config.map,id);}
const sim=new Arena({maxFighters:12,idleSeconds:1000});for(let i=0;i<12;i++)sim.chat({id:'u'+i,name:'U'+i});for(let i=0;i<60*60;i++)sim.step(1/60);assert(sim.stats.hits>10);assert(sim.stats.kos>0);assert(sim.stats.pickups>0);assert(sim.fighters.length<=12);console.log('Arena tests passed',sim.stats);

const feed=new Arena({maxFighters:2},()=>.4);
feed.chat({id:'archer',name:'Archer'});feed.chat({id:'target',name:'Target'});
const archer=feed.fighters[0],target=feed.fighters[1];feed.time=2;target.hp=10;target.invulnerable=0;
assert(feed.hit({id:archer.id,name:archer.name},target,WEAPONS.bow,1,-.2,'bow'));
assert.equal(feed.killFeed.length,0);feed.eliminate(target);
assert.deepEqual(feed.killFeed[0],{killer:'Archer',victim:'Target',weapon:'bow',rarity:'common',cause:'hit',time:2});
feed.eliminate(target);assert.equal(feed.killFeed.length,1);feed.eliminate(archer);assert.equal(feed.killFeed[0].killer,null);
for(let j=0;j<425;j++)feed.step(1/60);assert.equal(feed.killFeed.length,0);console.log('Kill feed attribution, deduplication, expiry passed');

assert.equal(rollRarity(()=>.59),'common');assert.equal(rollRarity(()=>.60),'rare');assert.equal(rollRarity(()=>.85),'epic');assert.equal(rollRarity(()=>.97),'legendary');
const tiers=new Arena({maxFighters:1},()=>.5);tiers.chat({id:'a',name:'A'});
assert(tiers.redeem({id:'r1',userId:'a',weapon:'sword',rarity:'legendary'}));assert.equal(tiers.fighters[0].rarity,'legendary');
assert(!tiers.redeem({id:'r2',userId:'a',weapon:'sword',rarity:'invalid'}));assert.equal(tiers.fighters[0].rarity,'legendary');assert(WEAPONS.sword.damage>WEAPONS.dagger.damage);assert(WEAPONS.sword.cooldown>WEAPONS.dagger.cooldown);
tiers.eliminate(tiers.fighters[0]);assert.equal(tiers.fighters[0].rarity,'common');
assert(tiers.redeem({id:'r3',userId:'a',weapon:'mace',rarity:'epic'}));for(let i=0;i<605;i++)tiers.step(1/60);assert.equal(tiers.fighters[0].rarity,'epic');assert.equal(tiers.fighters[0].weapon,'mace');console.log('Rarity weights, redemption, death and pending respawn passed');
const effects=new Arena({maxFighters:2},()=>.5);effects.chat({id:'caster',name:'Caster'});effects.chat({id:'mark',name:'Mark'});effects.time=2;
const caster=effects.fighters[0],mark=effects.fighters[1];caster.weapon='frost';caster.rarity='legendary';caster.x=500;caster.y=500;mark.x=710;mark.y=500;mark.invulnerable=0;
effects.attack(caster,mark);
assert.equal(effects.shots.length,1);assert.equal(effects.shots[0].rarity,'legendary');
assert.equal(effects.effects.find(e=>e.type==='swing').weapon,'frost');
effects.hit(caster,mark,WEAPONS.frost,1,-.1);
const impact=effects.effects.find(e=>e.type==='hit');assert.equal(impact.weapon,'frost');assert.equal(impact.rarity,'legendary');assert.equal(impact.life,.66);assert(Number.isFinite(impact.angle));console.log('Attack and impact VFX carry the real weapon, rarity, and direction');
// Independent deterministic status and rarity regressions.
const {damageFor}=await import('../public/stream-overlay/arena/engine.js');
const duel=()=>{const a=new Arena({maxFighters:2,pickupSeconds:1e5},()=>.5);a.chat({id:'src',name:'Source'});a.chat({id:'dst',name:'Target'});a.time=2;const [s,t]=a.fighters;s.invulnerable=t.invulnerable=0;return [a,s,t];};
{
 const [a,s,t]=duel();for(let i=0;i<4;i++)a.hit(s,t,WEAPONS.dagger,1,0,'dagger','common');assert.equal(t.conditions.bleed.length,3);const hp=t.hp;a.time+=1;a.tickStatuses(t);assert.equal(t.hp,hp-6);a.time+=2;a.tickStatuses(t);assert.equal(t.hp,hp-18);a.time+=.1;a.tickStatuses(t);assert.equal(t.conditions.bleed.length,0);
}
{
 const [a,s,t]=duel();a.hit(s,t,WEAPONS.dagger,1,0,'dagger','epic');t.hp=2;a.time+=1;a.tickStatuses(t);assert(t.launching);a.eliminate(t);assert.equal(a.killFeed[0].weapon,'dagger');assert.equal(a.killFeed[0].rarity,'epic');assert.equal(a.killFeed[0].cause,'bleed');
}
{
 const [a,s,t]=duel();a.hit(s,t,WEAPONS.mace,1,0,'mace','common');assert.equal(t.conditions.stun,2.7);a.time=2.2;a.hit(s,t,WEAPONS.frost,1,0,'frost','legendary');assert.equal(t.conditions.freeze,0);a.time=4.7;a.hit(s,t,WEAPONS.frost,1,0,'frost','legendary');assert(Math.abs(t.conditions.freeze-6.05)<1e-6);assert(t.stun>=6.05);
}
{
 const [a,s,t]=duel();a.hit(s,t,WEAPONS.fire,1,0,'fire','common');a.hit(s,t,WEAPONS.fire,1,0,'fire','common');assert.equal(t.conditions.burn.length,1);const hp=t.hp;a.time+=2;a.tickStatuses(t);assert.equal(t.hp,hp-12);
}
{
 const [a,s,t]=duel();s.hp=50;t.hp=4;a.hit(s,t,WEAPONS.void,1,0,'void','legendary');assert.equal(s.hp,51);assert(t.launching);const [b,src,dst]=duel();src.hp=30;b.hit({id:src.id,life:src.life-1,name:src.name},dst,WEAPONS.void,1,0,'void','common');assert.equal(src.hp,30);b.hit(src,dst,WEAPONS.void,1,0,'void','common');assert(src.hp>30);
}
for(const key of Object.keys(WEAPONS)){assert(damageFor(key,'common')<damageFor(key,'rare'));assert(damageFor(key,'rare')<damageFor(key,'epic'));assert(damageFor(key,'epic')<damageFor(key,'legendary'));}
console.log('Bleed cap/duration, DOT KO credit, shared CC, burn refresh, lifesteal life ID, rarity scaling passed');
{
 const [a,s,t]=duel();a.hit(s,t,WEAPONS.fire,1,0,'fire','rare');t.hp=3;a.time+=.5;a.tickStatuses(t);assert(t.launching);a.eliminate(t);assert.equal(a.killFeed[0].cause,'burn');assert.equal(a.killFeed[0].weapon,'fire');assert.equal(a.killFeed[0].rarity,'rare');
 const [b,u,v]=duel();b.hit(u,v,WEAPONS.sword,1,0,'sword','common');assert(!v.launching);b.eliminate(v);assert.equal(b.killFeed[0].cause,'ringout');b.eliminate(u);assert.equal(b.killFeed[0].cause,'fall');
}
console.log('Direct strike, bleed, burn, ring-out and fall kill-feed causes verified');

for(const rarity of Object.keys(RARITIES))for(const direction of [-1,1]) {
 const [a,s,t]=duel();s.weapon='bow';s.rarity=rarity;s.x=900;s.y=500;t.x=s.x+direction*220;t.y=430;
 a.attack(s,t);const shot=a.shots[0];assert(shot);assert.equal(Math.sign(shot.vx),direction);
 // A changed chase target must not flip the held bow during its shot.
 s.facing=-direction;
 const pose=bowPose(s,a.time+.1);assert.equal(pose.facing,direction);
 const speed=Math.hypot(shot.vx,shot.vy);
 assert(Math.abs(pose.facing*Math.cos(pose.angle)-shot.vx/speed)<1e-9);
 assert(Math.abs(pose.facing*Math.sin(pose.angle)-shot.vy/speed)<1e-9);
 assert.equal(bowPose(s,a.time+.3).facing,-direction);
 a.setMap('islands');assert.equal(s.bowShot,null);
}
console.log('All four bow rarities mirror and aim along left/right projectile velocity');

for(const reversed of [false,true])for(const hp of [100,27]){
  const [arena,left,right]=duel();
  Object.assign(left,{weapon:'sword',hp,x:900,y:860});
  Object.assign(right,{weapon:'sword',hp,x:970,y:860});
  if(reversed)arena.fighters.reverse();
  arena.step(1/60);
  assert.deepEqual([left.hp,right.hp],[hp-27,hp-27]);
  if(hp===27){
    assert(left.launching&&right.launching);
    for(let frame=0;frame<120;frame++)arena.step(1/60);
    assert.equal(arena.killFeed.length,2);
    assert(arena.killFeed.every(entry=>entry.weapon==='sword'));
  }
}
{
  const [arena,left,right]=duel();
  Object.assign(left,{x:900,y:860,weapon:'sword'});
  Object.assign(right,{x:970,y:860,invulnerable:4,jumpCount:2});
  arena.attack(left,right);
  assert.equal(left.lastAttack,-5);
  right.invulnerable=0;
  arena.hit(left,right,WEAPONS.sword);
  assert.equal(right.jumpCount,2);
  right.hp=1;
  arena.hit(left,right,WEAPONS.sword,0,-1);
  for(let frame=0;frame<55;frame++)arena.step(1/60);
  assert(right.y<0&&right.deadAt!==null);
}
for(const direction of [-1,1])for(const rarity of Object.keys(RARITIES)){
  const [arena,archer,victim]=duel();
  Object.assign(archer,{x:900,y:860,weapon:'bow',rarity});
  Object.assign(victim,{x:900+direction*20,y:860,stun:5});
  arena.attack(archer,victim);
  const shot=arena.shots[0],anchor=bowAnchor(archer,bowPose(archer,arena.time));
  assert.equal(shot.x,anchor.x);assert.equal(shot.y,anchor.y);
  assert(Math.abs(shot.x-archer.x)>38);
  arena.step(1/60);
  assert(victim.hp<100);
  assert.equal(arena.shots.length,0);
}
{
  const [arena,source,victim]=duel();
  arena.hit(victim,source,WEAPONS.frost);
  for(let index=0;index<4;index++)arena.hit(source,victim,WEAPONS.void);
  const heals=arena.effects.filter(effect=>effect.type==='heal');
  assert.deepEqual(heals.map(effect=>effect.text),['+5','+5','+5','+2.8']);
  assert(heals.every(effect=>effect.recipient===source.life&&effect.x===victim.x));
  arena.hit(source,victim,WEAPONS.void);
  assert.equal(arena.effects.filter(effect=>effect.type==='heal').length,4);
}
{
  const arena=new Arena({idleSeconds:3,maxFighters:1},()=>.5);
  for(let frame=0;frame<1200;frame++)arena.step(1/60);
  assert.equal(arena.items.length,0);
  arena.chat({id:'owner',name:'Owner'});
  arena.eliminate(arena.fighters[0]);
  assert(arena.redeem({id:'first',userId:'owner',weapon:'mace'}));
  assert(!arena.redeem({id:'second',userId:'owner',weapon:'bow'}));
  assert(!arena.redeem({id:'third',userId:'waiting',weapon:'void'}));
  assert.equal(arena.stats.redemptions,1);
  for(let frame=0;frame<605;frame++)arena.step(1/60);
  assert.equal(arena.fighters[0].weapon,'mace');
  assert.equal(arena.viewers.get('owner').pending,null);
}
console.log('Trades, protected targets, launches, point-blank bows, healing and offline delivery passed');

for(const side of [-1,1]){
  const [arena,boxer,mark]=duel();
  Object.assign(boxer,{x:960,y:860});
  Object.assign(mark,{x:960+side*65,y:860,stun:10});
  arena.step(1/60);
  assert.equal(mark.hp,90);
  assert.equal(Math.sign(Math.cos(boxer.punch.angle)),side);
  assert.equal(boxer.punch.time,arena.time);
  const jab=punchPose(boxer,arena.time+.08);
  assert.equal(jab.side,side);
  assert(jab.front.x>60&&jab.rear.x<0);
  assert(punchPose(boxer,arena.time+.5).front.x<32);
  arena.time+=1;
  mark.x=boxer.x+side*65;mark.y=boxer.y;
  arena.attack(boxer,mark);
  const hook=punchPose(boxer,arena.time+.08);
  assert(hook.hook&&hook.rear.x>55&&hook.rear.y<0);
  assert.equal(mark.hp,80);
  for(const weapon of ['bow','fire','frost','void']){
    const [match,shooter,target]=duel();
    match.nextPickup=Infinity;
    Object.assign(shooter,{weapon,x:960,y:860});
    Object.assign(target,{x:960+side*150,y:860,stun:10});
    match.step(1/60);
    assert.equal(shooter.facing,side);
    assert.equal(Math.sign(shooter.vx),-side);
    assert.equal(Math.sign(match.shots[0].vx),side);
    for(let frame=0;frame<12;frame++)match.step(1/60);
    assert(target.hp<100);

    const [spacing,ranger,stationary]=duel();
    spacing.nextPickup=Infinity;
    Object.assign(ranger,{weapon,x:960,y:860,lastAttack:100});
    Object.assign(stationary,{x:960+side*100,y:860,stun:100});
    for(let frame=0;frame<180;frame++)spacing.step(1/60);
    const gap=Math.abs(ranger.x-stationary.x);
    assert(gap>=WEAPONS[weapon].range*.58&&gap<=WEAPONS[weapon].range*.84);
    assert(Math.abs(ranger.vx)<1);
    stationary.x=ranger.x+side*600;
    spacing.step(1/60);
    assert.equal(Math.sign(ranger.vx),side);

    const [ledge,cornered,opponent]=duel();
    ledge.nextPickup=Infinity;
    Object.assign(cornered,{weapon,x:960-side*355,y:860,lastAttack:100});
    Object.assign(opponent,{x:cornered.x+side*80,y:860,stun:100});
    for(let frame=0;frame<120;frame++){
      ledge.step(1/60);
      assert(cornered.grounded&&cornered.x>=508&&cornered.x<=1412);
    }
  }
}
console.log('Fist direction, ranged spacing, moving shots and ledge braking passed');

const retroMaps=['sunset','blossom','keep'];
for(const [id,map] of Object.entries(MAPS)){
  const expected=retroMaps.includes(id)?id:'garden';
  assert.equal(stageArt(map),expected);
  assert.equal(stageArt(map,'auto'),expected);
  assert.equal(stageArt(map,'map'),map.theme);
  for(const style of ['garden',...retroMaps])assert.equal(stageArt(map,style),style);
}
for(const map of retroMaps){
  const {platforms}=MAPS[map];
  assert.equal(MAPS[map].theme,map);
  assert(isRetro(MAPS[map].theme));
  for(const [index,[x,y,w]] of platforms.entries()){
    assert(x>=0&&w>90&&x+w<=WIDTH&&y>120&&y+60<=HEIGHT);
    // Sample each ledge, including the smaller ones that a single match may skip.
    const match=new Arena({map},()=>(index+.5)/platforms.length);
    match.chat({id:'one',name:'Fighter'});
    match.addPickup();
    const fighter=match.fighters[0],item=match.items[0];
    assert(fighter.x>=x+45&&fighter.x<=x+w-45&&fighter.y===y-25);
    assert(item.x>=x+45&&item.x<=x+w-45&&item.y===y-24);
    match.step(1/60);
    assert(fighter.grounded&&fighter.y===y-25);
    assert.equal(fighter.weapon,item.weapon);
  }
}
const rounds=process.argv.includes('--stress')?12:1;
for(const count of [8,12])for(const map of Object.keys(MAPS))for(let run=1;run<=rounds;run++){
  let seed=run;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const arena=new Arena({map},random);
  for(let index=0;index<count;index++)arena.chat({id:'demo'+index,name:'User'+index});
  for(let frame=0;frame<3600;frame++){
    for(const fighter of arena.fighters){
      if(fighter.deadAt!==null||fighter.launching)continue;
      assert(fighter.y>=95);
      const state=fighter.conditions;
      const status=state.freeze||state.stun>arena.time||state.burn.length||state.bleed.length;
      const plate=plateBounds(fighter,92,status?120:0);
      assert(Math.abs((plate.left+plate.right)/2-fighter.x)<1e-9);
      assert(Math.abs(plate.nameTop-(fighter.y-69))<1e-9);
      assert.equal(plate.bottom,fighter.y-38);
      assert(plate.top>=0);
    }
    arena.step(1/60);
  }
}
console.log(rounds*2*Object.keys(MAPS).length+' seeded matches: upper recovery and fixed nameplate anchors passed');
