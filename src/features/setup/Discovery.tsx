import { guidedSetupEnabled } from '@/lib/runtimeConfig';
import { useAuthStore } from '@/store/auth';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Bot, Radio, Trophy } from 'lucide-react';
import { setupUrl, taskTitle, type Task } from './tasks';
import './setup.css';

const examples = [
  {key:'reaction-roles', title:'Let members pick roles', channel:'roles', before:'Pick your interests. Get a reminder when game night starts.', action:'Join Game night', result:'You now have @Game night. You’ll get game night announcements.'},
  {key:'twitch', title:'Announce streams', channel:'live', before:'Moonplays is offline. Start a sample stream to see the announcement.', action:'Go live', result:'Moonplays is live on Twitch! Weekend co-op with chat.'},
  {key:'leveling', title:'Reward activity', channel:'level-ups', before:'Mira · Level 4 · 90 / 100 XP. One eligible message to go.', action:'Send a message', result:'Mira reached level 5 and earned @Regular!'},
] as const;
export function Discovery(){
  const [selected,select]=useState(0);
  const [tried,tryIt]=useState(false);
  const sample=examples[selected];
  return <section className="setup-box discovery" aria-label="Try Acosmibot">
    <span className="setup-pill">Free interactive demo</span>
    <h2>Try it before you invite</h2>
    <div className="guide-choices">{examples.map((item,i)=><button key={item.key} type="button" aria-pressed={selected===i} onClick={()=>{select(i);tryIt(false)}}>{item.title}<ArrowRight size={16}/></button>)}</div>
    <div className="guide-preview"><small>Sample server · #{sample.channel}</small>
      <div aria-live="polite">{tried?sample.result:sample.before}</div>
      <button className="mt-3" type="button" onClick={()=>tryIt(!tried)}>{tried?'Try again':sample.action}</button>
    </div>
    <Link className="setup-cta" to={`/servers?task=${sample.key}`}>{taskTitle(sample.key)} <ArrowRight size={16}/></Link>
  </section>;
}

export function QuickStart({guildId}:{guildId:string}){
  const userId = useAuthStore(s=>s.user?.id);
  const key = `setup:${userId}:${guildId}:collapsed`;
  const [hidden,setHidden] = useState(()=>{
    try{return localStorage.getItem(key)==='1'}catch{return false}
  });
  function collapse(value:boolean){
    setHidden(value);
    try{localStorage.setItem(key,value?'1':'0')}catch{ /* Optional UI preference. */ }
  }
  if(!guidedSetupEnabled()) return null;
  if(hidden)return <button type="button" className="btn mb-3" onClick={()=>collapse(false)}>Show setup shortcuts</button>;
  const cards = [
    {key:'leveling',title:'Reward activity',text:'Give members XP and roles.',Icon:Trophy},
    {key:'twitch',title:'Share live streams',text:'Announce a creator in Discord.',Icon:Radio},
    {key:'ai',title:'Choose where AI replies',text:'Start with one channel.',Icon:Bot},
  ] as const;
  return <>
    <section className="setup-hero">
      <span className="setup-pill">Server setup · Free features</span>
      <h1>What should your bot do first?</h1>
      <p>Let members choose their interests without asking a moderator. Preview the message before posting.</p>
      <Link className="setup-cta" to={setupUrl(guildId,'reaction-roles')}>Set up role selection <ArrowRight size={18}/></Link>
      <img src="/images/setup-wave.png" alt=""/>
    </section>
    <div className="setup-grid">{cards.map(({key,title,text,Icon})=>
      <Link key={key} to={setupUrl(guildId,key)} className="setup-card"><Icon/><strong>{title}</strong><small>{text}</small></Link>)}</div>
    <button type="button" className="btn mb-3" onClick={()=>collapse(true)}>Hide setup shortcuts</button>
  </>;
}
export function TaskLink({task}:{task:Task}){
  if(!guidedSetupEnabled()) return null;
  return <Link className="setup-cta" to={`/servers?task=${task}`}>{taskTitle(task)} <ArrowRight size={16}/></Link>;
}
