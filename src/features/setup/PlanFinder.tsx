import { useState } from 'react';
import { suggestedPlan, type Task } from './tasks';
import './setup.css';

export function PlanFinder({task, capacity = 0}:{task?:Task; capacity?:number}) {
  const [creators, setCreators] = useState(task && ['twitch','youtube','kick'].includes(task) ? capacity || 1 : 1);
  const [commands, setCommands] = useState(task === 'custom-commands' ? capacity || 1 : 1);
  const [roles, setRoles] = useState(task === 'reaction-roles' ? capacity || 1 : 1);
  const [embeds, setEmbeds] = useState(task === 'embeds' ? capacity || 5 : 5);
  const [accounts, setAccounts] = useState(task==='x-alerts'?1:0);
  const [analytics, setAnalytics] = useState(task==='analytics'||task==='server-branding');
  const [persona, setPersona] = useState(task==='ai');
  const [heavy, setHeavy] = useState(false);
  const tier = heavy?'max':suggestedPlan(creators,commands,accounts,analytics,persona,roles,embeds);
  const options = [
    ['Creators per streaming platform', creators, setCreators, [0,1,2,3,4,5]],
    ['Active custom commands', commands, setCommands, [0,1,5,10,25]],
    ['Active role messages', roles, setRoles, [0,1,2,5,10]],
    ['Active embeds', embeds, setEmbeds, [0,1,5,10,25,50,100]],
    ['X accounts', accounts, setAccounts, [0,1,2,3]],
  ] as const;
  return <details className="setup-box plan-finder" open={!!task}>
    <summary>Which plan fits my server?</summary>
    <p>Choose the capacity you need. Check all limits below before buying.</p>
    {task === 'reaction-roles' && capacity > 1 && <p>Free runs one role message at a time. You can switch the active message for free. Plus runs up to 10 together.</p>}
    {task === 'embeds' && capacity > 5 && <p>Free supports 5 active embeds. Plus supports 100.</p>}
    <div className="setup-grid">{options.map(([label,value,set,choices])=>
      <label key={label}>{label}<select className="form-control mt-2" value={value} onChange={e=>set(Number(e.target.value))}>
        {[...new Set([...choices,value])].sort((a,b)=>a-b).map(n=><option key={n} value={n}>{n}</option>)}
      </select></label>)}</div>
    <label><input type="checkbox" checked={analytics} onChange={e=>setAnalytics(e.target.checked)}/> Weekly recaps, analytics or server branding</label>
    <label><input type="checkbox" checked={persona} onChange={e=>setPersona(e.target.checked)}/> AI memory, personalities or ambient replies</label>
    <label><input type="checkbox" checked={heavy} onChange={e=>setHeavy(e.target.checked)}/> Highest included AI allowance</label>
    <div className="guide-preview" aria-live="polite"><strong>{({free:'Start with Free',plus:'Plus fits these settings',pro:'Pro fits these settings',max:'Consider Max'})[tier]}</strong>
      <p>{tier==='max'?'Max has the highest included AI limits.':tier==='pro'?(persona?'Advanced AI starts with Pro.':'Pro supports up to three X accounts.'):tier==='plus'?'Plus supports 10 role messages, 100 embeds, 25 commands and 5 creators per platform.':'Your selections fit within the free limits.'}</p>
      <a href="#plans">Compare all plans</a>
    </div>
  </details>;
}
