import { ServerSetup } from './ServerSetup';
import { guidedSetupEnabled } from '@/lib/runtimeConfig';
import { useAuthStore } from '@/store/auth';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Bot, Radio, Trophy } from 'lucide-react';
import { setupUrl, taskTitle, type Task } from './tasks';
import './setup.css';

export function QuickStart({guildId}:{guildId:string}) {
  if (!guidedSetupEnabled()) return null;
  return <ServerSetup guildId={guildId} shortcuts={<Shortcuts key={guildId} guildId={guildId}/>}/>;
}
function Shortcuts({guildId}:{guildId:string}){
  const userId = useAuthStore(s=>s.user?.id);
  const key = `setup:${userId}:${guildId}:collapsed`;
  const [hidden,setHidden] = useState(()=>{
    try{return localStorage.getItem(key)==='1'}catch{return false}
  });
  function collapse(value:boolean){
    setHidden(value);
    try{localStorage.setItem(key,value?'1':'0')}catch{ /* Optional UI preference. */ }
  }
  if(hidden)return <button type="button" className="btn mb-3" onClick={()=>collapse(false)}>Show setup shortcuts</button>;
  const cards = [
    {key:'leveling',title:'Reward activity',text:'Give members XP and roles.',Icon:Trophy},
    {key:'twitch',title:'Share live streams',text:'Announce a creator in Discord.',Icon:Radio},
    {key:'ai',title:'Choose where AI replies',text:'Choose specific channels or allow replies everywhere.',Icon:Bot},
  ] as const;
  return <>
    <section className="setup-hero">
      <span className="setup-pill">Server setup · Free features</span>
      <h1>What would you like to set up?</h1>
      <p>Let members choose their interests without asking a moderator. Preview the message before posting.</p>
      <Link className="setup-cta" to={setupUrl(guildId,'reaction-roles')}>Set up role selection <ArrowRight size={18}/></Link>
      <img src="/images/setup-wave.png" alt=""/>
    </section>
    <div className="setup-grid">{cards.map(({key,title,text,Icon})=>
      <Link key={key} to={setupUrl(guildId,key)} className="setup-card"><Icon/><strong>{title}</strong><small>{text}</small></Link>)}</div>
    <button type="button" className="btn mb-3" onClick={()=>collapse(true)}>Hide setup shortcuts</button>
  </>;
}
export function TaskLink({task,label}:{task:Task;label?:string}){
  if(!guidedSetupEnabled()) return null;
  return <Link className="setup-cta" to={`/servers?task=${task}`}>{label ?? taskTitle(task)} <ArrowRight size={16}/></Link>;
}
