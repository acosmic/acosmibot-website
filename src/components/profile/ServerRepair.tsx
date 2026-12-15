import { useId, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ArrowRight, Check, ChevronDown, Wrench, X } from 'lucide-react';
import { notificationsApi, type AppNotification, type Repair, type RepairChoice } from '@/api/notifications';
import { roleStyle } from '@/components/ui/RoleName';
import './ServerRepair.css';

interface Props {
  notice: AppNotification;
  done: (message: string, guildId?: string) => void;
}

function optionLabel(option: RepairChoice, choices: RepairChoice[]) {
  const category = option.category ? ' · ' + option.category : '';
  const duplicate = choices.some(other => other.id !== option.id &&
    other.name === option.name && other.category === option.category);
  return option.name + category + (duplicate ? ' · ' + option.id : '');
}

export function ServerRepair({ notice, done }: Props) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const [choice, setChoice] = useState('');
  const [confirming, setConfirming] = useState(false);
  const review = useMutation({ mutationFn: () => notificationsApi.review(notice.id) });
  const save = useMutation({
    mutationFn: ({ data, value }: { data: Repair; value: string }) =>
      notificationsApi.repair(notice.id, data.version, value),
    onSuccess: (result, { data }) => done(data.server + ' · ' + result.message, result.guild_id),
  });
  const dismiss = useMutation({
    mutationFn: () => notificationsApi.dismiss(notice.id),
    onSuccess: () => done('Moved to past notifications. No settings changed.'),
  });
  const busy = save.isPending || dismiss.isPending || save.isSuccess || dismiss.isSuccess;
  const error = review.error || save.error || dismiss.error;
  const data = review.data && 'version' in review.data ? review.data : null;
  const selected = data?.choices.find(o => o.id === choice);
  const check = () => {
    setExpanded(true);
    setConfirming(false);
    setChoice('');
    dismiss.reset();
    save.reset();
    review.mutate();
  };

  return (
    <article className="server-fix" aria-labelledby={id} aria-busy={busy || review.isPending}>
      <header>
        <Wrench aria-hidden size={19} />
        <h4 id={id}>{notice.title}</h4>
        {expanded && <button type="button" className="fix-close" aria-label="Cancel repair"
          disabled={busy} onClick={() => { setExpanded(false); review.reset(); save.reset(); }}>
          <X size={19} />
        </button>}
      </header>
      {!expanded && <>
        <p>{notice.body}</p>
        <div className="fix-actions">
          <button type="button" className="fix-primary" disabled={busy} onClick={check}>
            Review fix <ArrowRight size={16} />
          </button>
          {!notice.is_dismissed && <button type="button" disabled={busy} onClick={() => dismiss.mutate()}>
            {dismiss.isPending ? 'Dismissing…' : 'Dismiss'}
          </button>}
        </div>
      </>}
      {expanded && review.isPending && <p role="status">Checking Discord…</p>}
      {expanded && error && <button type="button" onClick={check}>Check again</button>}
      {error && <p role="alert">{error.message}</p>}
      {expanded && review.data && 'resolved' in review.data && <>
        <p role="status">This setting no longer needs a fix.</p>
        {!notice.is_dismissed && <button type="button" disabled={busy} onClick={() => dismiss.mutate()}>Dismiss</button>}
      </>}
      {expanded && data && !error && <>
        {data.kind === 'role' && <strong>{data.setting}</strong>}
        <p>{data.current} · {data.reason}</p>
        {!data.choices.length ? <>
          <p>{data.kind === 'role'
            ? 'Check Manage Roles in Discord and place a regular member role below Acosmibot. Staff roles are excluded.'
            : 'Give Acosmibot permission to view the channel, send messages, embed links and use any configured mentions.'}</p>
          <button type="button" onClick={check}>Check again</button>
        </> : !confirming ? <>
          <label htmlFor={id + '-pick'}>Replacement {data.kind}</label>
          <div className="fix-options">
            <div>
              <select id={id + '-pick'} value={choice} onChange={e => setChoice(e.target.value)}
                style={roleStyle(selected)}>
                <option value="" disabled>Choose a {data.kind}</option>
                {data.choices.map(o => <option key={o.id} value={o.id} style={roleStyle(o)}>
                  {optionLabel(o, data.choices)}
                </option>)}
              </select>
              <ChevronDown size={17} aria-hidden />
            </div>
            <button type="button" className="fix-primary" disabled={!selected} onClick={() => setConfirming(true)}>
              Review change <ArrowRight size={16} />
            </button>
          </div>
        </> : selected && <>
          <div className="fix-summary" role="status">
            <span>Use <strong style={roleStyle(selected)}>{optionLabel(selected, data.choices)}</strong> for {data.setting}?</span>
            <p>{data.kind === 'role'
              ? 'Future selections will use this role. Existing members keep their roles. The post stays as written.'
              : 'Only future posts will use this channel. Nothing will be sent now.'}</p>
          </div>
          <div className="fix-actions">
            <button type="button" className="fix-primary" disabled={busy} onClick={() => save.mutate({data, value: choice})}>
              <Check size={17} /> {save.isPending ? 'Saving…' : 'Save change'}
            </button>
            <button type="button" disabled={busy} onClick={() => setConfirming(false)}>Back</button>
          </div>
        </>}
      </>}
    </article>
  );
}
