import {Arena,MAPS,WEAPONS,damageFor} from '../public/stream-overlay/arena/engine.js';
const keys=Object.keys(WEAPONS).filter(k=>k!=='fists');
const stats=Object.fromEntries(keys.map(k=>[k,{wins:0,losses:0,ties:0,kills:0,falls:0}]));
const pair=[];
const rng=seed=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
const matches=Number(process.argv[2]||12),offset=Number(process.argv[3]||0);
for(let i=0;i<keys.length;i++)for(let j=i+1;j<keys.length;j++){let aw=0,bw=0,ties=0;
 for(const map of Object.keys(MAPS))for(let seed=1+offset;seed<=matches+offset;seed++){
 const a=new Arena({map,maxFighters:2,idleSeconds:1000,respawnSeconds:1000,pickupSeconds:1000},rng(seed*77+i*9+j*17));a.nextPickup=1e9;
 a.chat({id:'a',name:'A'});a.chat({id:'b',name:'B'});let [x,y]=a.fighters;const first=seed%2?keys[i]:keys[j],second=seed%2?keys[j]:keys[i];x.weapon=first;y.weapon=second;
 // One third the duels start on the largest platform, the others on independently selected map platforms.
 if(seed%3===0){const p=[...a.map.platforms].sort((u,v)=>v[2]-u[2])[0];x.x=p[0]+p[2]/2-105;y.x=p[0]+p[2]/2+105;x.y=y.y=p[1]-25;}
 x.invulnerable=y.invulnerable=.3;x.lastAttack=y.lastAttack=0;
 for(let n=0;n<60*35;n++){a.step(1/60);if(x.hp<=0||y.hp<=0)break;}
 let winner,loser;if(x.hp<=0&&y.hp>0){winner=second;loser=first}else if(y.hp<=0&&x.hp>0){winner=first;loser=second;}
 if(winner){stats[winner].wins++;stats[loser].losses++;if(winner===keys[i])aw++;else bw++;if((x.launching||y.launching||a.killFeed[0]?.killer))stats[winner].kills++;else stats[winner].falls++;}
 else{stats[first].ties++;stats[second].ties++;ties++}
 }
 pair.push([keys[i],keys[j],aw,bw,ties]);}
console.log('Weapon tuning (common tier; first KO):');for(const k of keys){const t=stats[k],d=t.wins+t.losses;console.log(k,'dmg',damageFor(k),'cd',WEAPONS[k].cooldown,'wins',t.wins,'losses',t.losses,'ties',t.ties,'win%',(100*t.wins/d).toFixed(1),'KOs',t.kills,'opponent falls',t.falls);}
console.table(pair.map(([a,b,aw,bw,t])=>({a,b,aWins:aw,bWins:bw,ties:t})));
