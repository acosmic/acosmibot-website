import { useState } from 'react';
import { suggestedPlan, type Task } from './tasks';
import './setup.css';

export function PlanFinder({task}:{task?:Task}) {
  const [creators, setCreators] = useState(1);
  const [commands, setCommands] = useState(1);
  const [accounts, setAccounts] = useState(task==='x-alerts'?1:0);
  const [analytics, setAnalytics] = useState(task==='analytics'||task==='server-branding');
  const [persona, setPersona] = useState(task==='ai');
  const [heavy, setHeavy] = useState(false);
  const tier = heavy?'max':suggestedPlan(creators,commands,accounts,analytics,persona);
  const options = [
    ['Creators per streaming platform', creators, setCreators, [0,1,2,3,4,5]],
    ['Active custom commands', commands, setCommands, [0,1,5,10,25]],
    ['X accounts', accounts, setAccounts, [0,1,2,3]],
  ] as const;
  return <details className="setup-box plan-finder" open={!!task}>
    <summary>Which plan fits my server?</summary>
    <p>Choose the capacity you need. Check all limits below before buying.</p>
    <div className="setup-grid">{options.map(([label,value,set,choices])=>
      <label key={label}>{label}<select className="form-control mt-2" value={value} onChange={e=>set(Number(e.target.value))}>
        {choices.map(n=><option key={n} value={n}>{n}</option>)}
      </select></label>)}</div>
    <label><input type="checkbox" checked={analytics} onChange={e=>setAnalytics(e.target.checked)}/> Weekly recaps, analytics or server branding</label>
    <label><input type="checkbox" checked={persona} onChange={e=>setPersona(e.target.checked)}/> AI memory, personalities or ambient replies</label>
    <label><input type="checkbox" checked={heavy} onChange={e=>setHeavy(e.target.checked)}/> Highest included AI allowance</label>
    <div className="guide-preview" aria-live="polite"><strong>{({free:'Start with Free',plus:'Plus fits these settings',pro:'Pro fits these settings',max:'Consider Max'})[tier]}</strong>
      <p>{tier==='max'?'Max has the highest included AI limits.':tier==='pro'?(persona?'Advanced AI starts with Pro.':'Pro supports up to three X accounts.'):tier==='plus'?'Plus adds weekly recaps, branding, one X account and more room for commands and streams.':'Your selections fit within the free limits.'}</p>
      <a href="#plans">Compare all plans</a>
    </div>
  </details>;
}
