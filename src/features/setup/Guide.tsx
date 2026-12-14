import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { ArrowRight, Check, Pencil, Undo2, X } from 'lucide-react';
import { guidedSetupEnabled } from '@/lib/runtimeConfig';
import { useGuildStore } from '@/store/guild';
import { useGuildChannels } from '@/hooks/useGuildChannels';
import { useGuildRoles } from '@/hooks/useGuildRoles';
import { ChannelSelect } from '@/components/ui/ChannelSelect';
import type { Review } from '@/hooks/formChanges';
import { Changes } from './Changes';
import './setup.css';

export function step(title:string, hint:string, answer:ReactNode, field:ReactNode, issue?:string) {
  return {title,hint,answer,field,issue};
}
export function choice<T extends string>(value:T, change:(v:T)=>void, items:ReadonlyArray<[T,string]>) {
  return <div className="guide-choices">{items.map(([id,label])=>
    <button key={id} type="button" aria-pressed={id===value} onClick={()=>change(id)}>
      {label}{id===value && <Check size={18}/>}
    </button>)}</div>;
}
export function toggle(title:string,hint:string,value:boolean,change:(v:boolean)=>void,yes='Enabled',no='Paused'){
  return step(title,hint,value?yes:no,choice(value?'on':'off',v=>change(v==='on'),[['on',yes],['off',no]]));
}
export function useDestination(guildId: string) {
  const query = useGuildChannels(guildId);
  function channelIssue(value: string | null, required = true) {
    if (!value) return required ? 'Choose a destination to continue.' : undefined;
    if (query.isLoading) return 'Checking channel access…';
    if (query.isError) return 'Channel lookup failed. Retry or pause delivery.';
    if (!query.data?.some(c => c.id === value)) return 'Channel unavailable. Choose another destination or pause delivery.';
  }
  function destination(value:string|null, change:(id:string|null)=>void, title='Where should it post?', empty='Choose a channel', required=true,
    hint='Check that Acosmibot can read this channel, send messages and embed links.') {
    const channel = query.data?.find(c => c.id === value);
    return step(title, hint, channel ? '#' + channel.name : empty,
      <><ChannelSelect guildId={guildId} value={value} onChange={change} placeholder={empty} label="Discord channel"/>
        {query.isError && <button type="button" onClick={() => void query.refetch()}>Retry channel lookup</button>}
        {!required && value && <button type="button" onClick={() => change(null)}>Clear channel</button>}</>,
      channelIssue(value, required));
  }
  return {destination, channelIssue};
}
export function postingChannel(channels:{id:string;name:string}[], value:string, change:(id:string)=>void, required=true) {
  const selected = channels.find(c=>c.id===value);
  return step('Where should it go?', 'Choose a text channel where Acosmibot can read and send messages and embed links.' + (required ? '' : ' Leave it blank to save a draft.'),
    selected ? '#' + selected.name : 'Draft only',
    <label>Text channel<select value={value} onChange={e=>change(e.target.value)}>
      <option value="">Choose a channel</option>
      {channels.map(c=><option value={c.id} key={c.id}>#{c.name}</option>)}
    </select></label>, (required || value) && !selected ? 'Pick an available text channel.' : undefined);
}
export function RoleNames({ids}:{ids:string[]}){
  const {guildId=''}=useParams();
  const {data=[]}=useGuildRoles(guildId);
  return <>{ids.map(id=>'@'+(data.find(r=>r.id===id)?.name??'unavailable')).join(', ')||'None'}</>;
}

interface Props {
  review?: Review;
  name:string; steps:ReturnType<typeof step>[]; finish:string; onApply:()=>void;
  preview?:ReactNode; action?:string; state?:string; busy?:boolean; issue?:string|null;
  onDraft?:()=>void; note?:string; auto?:boolean; unchanged?:boolean;
}

/** The existing page form owns every edit, validation and write. Leaving the guide
 * keeps the draft in that form, including edits made before opening the dialog. */
export function Guide(props:Props){
  return guidedSetupEnabled() ? <GuideDialog {...props}/> : null;
}

function GuideDialog({name,steps,finish,onApply,preview,action='Set up',state,busy,review,issue: validationIssue,onDraft,note,auto=true,unchanged}:Props){
  const guild=useGuildStore(s=>s.currentGuild);
  const location=useLocation();
  const dialog=useRef<HTMLDialogElement>(null);
  const heading=useRef<HTMLHeadingElement>(null);
  const opener=useRef<HTMLButtonElement>(null);
  const label=useId();
  const [index,setIndex]=useState(0);
  const [started,setStarted]=useState(false);
  const [reviewEdit,setReviewEdit]=useState(false);
  const [open,setOpen]=useState(false);
  const position = Math.min(index,steps.length);
  const item=steps[position];
  const issue = review?.conflicts.length ? 'Close the guide to compare conflicting edits before saving.' : validationIssue;
  const invalid=steps.find(s=>s.issue);
  useEffect(() => {
    if (!open && unchanged) {
      setIndex(0);
      setStarted(false);
      setReviewEdit(false);
    }
  }, [open, unchanged]);
  const request=new URLSearchParams(location.search).get('setup')==='1';
  const openedKey=useRef<string>();
  useEffect(()=>{
    if(auto&&request&&openedKey.current!==location.key){
      openedKey.current=location.key;
      setOpen(true);
    }
  },[auto,request,location.key]);
  useEffect(()=>{
    if(open){
      if(!dialog.current?.open) dialog.current?.showModal();
      heading.current?.focus({preventScroll:true});
      dialog.current?.scrollTo(0,0);
    }
  },[open,index]);
  function close(keep:boolean){
    dialog.current?.close();
    setOpen(false);
    setStarted(keep && !unchanged);
    if(!keep || unchanged){setIndex(0);setReviewEdit(false)}
    opener.current?.focus({preventScroll:true});
  }
  function apply(fn:()=>void){
    if(busy||invalid||issue||unchanged)return;
    close(false);
    fn();
  }
  return <div className="setup-entry">
    <div><strong>{name}</strong>{state&&<span>{unchanged === false ? 'Unsaved · ' + state : state}</span>}<small>{started?'Resume to review your edits.':steps[0]?.hint}</small></div>
    <button className="setup-cta" type="button" ref={opener} disabled={busy} onClick={()=>setOpen(true)}>{started?'Resume setup':action}<ArrowRight size={17}/></button>
    <dialog className="setup-guide" ref={dialog} aria-labelledby={label} onCancel={e=>{e.preventDefault();close(true)}}>
      {open&&<>
        <div className="guide-top"><span>{guild?.name} / {name} · {position+1} of {steps.length+1}</span>
          <button type="button" onClick={()=>close(true)} aria-label="Close and keep edits"><X/></button></div>
        <div className="guide-content">
          <h2 id={label} ref={heading} tabIndex={-1}>{item?.title??'Review your changes'}</h2>
          <progress max={steps.length+1} value={position+1}/>
          {item?<div key={index}><p>{item.hint}</p>{item.field}
            {item.issue&&<p className="guide-requirement" role="status">{item.issue}</p>}
          </div>:<>
            {steps.map((s,i)=><button className="guide-answer" key={s.title} type="button" onClick={()=>{setReviewEdit(true);setIndex(i)}}>
              <span>{s.title}<strong>{s.answer}</strong></span><Pencil size={16}/>
            </button>)}
            {!!review?.changes.length && <section aria-label="All pending changes">
              <h3>Changes to save</h3><Changes changes={review.changes}/>
            </section>}
            {preview&&<div className="guide-preview"><small>Preview · visible only to you</small>{preview}</div>}
            <p>{note ?? (review ? 'Saving applies the changes shown above.' : 'Saving applies all pending changes on this page. Close to inspect the full settings first.')}</p>
            {(invalid||issue)&&<p role="alert">{invalid?.issue||issue}</p>}
            {unchanged&&<p>These settings already match the saved version.</p>}
          </>}
        </div>
        <div className="guide-actions">
          <button type="button" onClick={()=>{setReviewEdit(false);if(position)setIndex(position-1);else close(true)}}>{index?<><Undo2 size={16}/> Back</>:'Close'}</button>
          {item?<button type="button" className="setup-cta" disabled={!!item.issue||busy} onClick={()=>{setIndex(reviewEdit?steps.length:position+1);setReviewEdit(false)}}>{reviewEdit||index===steps.length-1?'Review':'Continue'} <ArrowRight size={16}/></button>
            :<>{onDraft&&<button type="button" disabled={!!invalid||!!issue||busy} onClick={()=>apply(onDraft)}>Save draft</button>}
            <button className="setup-cta" type="button" disabled={!!invalid||!!issue||busy||unchanged} onClick={()=>apply(onApply)}>{finish}</button></>}
        </div>
      </>}
    </dialog>
  </div>;
}
