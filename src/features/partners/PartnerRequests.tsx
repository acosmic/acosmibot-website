import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import { showToast } from '@/utils/toast';
import './partners.css';

interface Application {
  id: string; guild_id: string; guild_name: string; icon: string | null; guild_created: string;
  owner_id: string; username: string; avatar: string | null; members: number;
  about: string; goals: string; activity: string; invite: string; recommended: string;
  status: string; created_at: string; decided_at: string; reviewer: string;
  tier: string; reason: string; delivery: Record<string, string>;
  grants: { tier: string; source: string; starts_at: string; expires_at: string; revoked_at: string }[];
  history: { id: string; status: string; created_at: string; tier: string }[];
}
const date = (value: string) => new Date(value).toLocaleString();
const title = (value: string) => value[0].toUpperCase() + value.slice(1);

function Review({ item }: { item: Application }) {
  const [tier, setTier] = useState(item.recommended);
  const [reason, setReason] = useState('');
  const client = useQueryClient();
  const review = useMutation({
    mutationFn: (decision: 'approve' | 'reject') => api.fetch('/api/partners/admin/' + item.id, {
      method: 'POST', body: JSON.stringify(decision === 'approve' ? { decision, tier } : { decision, reason }),
    }),
    onSuccess: (_, decision) => {
      showToast(decision === 'approve' ? 'Trial granted. Discord message queued.' : 'Request declined. Discord message queued.', 'success');
      for (const key of [['admin', 'partners'], ['notifications'], ['admin', 'premium-grants'], ['guild'], ['guilds'], ['partner-check']]) {
        void client.invalidateQueries({ queryKey: key });
      }
    },
  });
  const busy = review.isPending || review.isSuccess;
  return <details className="partner-record">
    <summary>
      {item.icon && <img alt="" src={`https://cdn.discordapp.com/icons/${item.guild_id}/${item.icon}.png?size=64`} />}
      <span><strong>{item.guild_name}</strong> · {item.members.toLocaleString()} members<br />
        @{item.username} · {date(item.created_at)}</span>
      <b>{title(item.status)} · {title(item.tier || item.recommended)}</b>
    </summary>
    <div className="partner-review">
      <div className="partner-identity">
        {item.avatar && <img alt="" src={`https://cdn.discordapp.com/avatars/${item.owner_id}/${item.avatar}.png?size=64`} />}
        <div>Owner @{item.username} · {item.owner_id}<br />Server {item.guild_id} · Created {date(item.guild_created)}</div>
      </div>
      <dl>{[['Community', item.about], ['Plans for Acosmibot', item.goals], ['Activity', item.activity]].map(([label, answer]) =>
        <div key={label}><dt>{label}</dt><dd>{answer}</dd></div>)}</dl>
      {item.invite && <a href={item.invite} target="_blank" rel="noopener noreferrer">{item.invite}</a>}
      <p>Recommended at submission · {title(item.recommended)}</p>
      {item.history.length + item.grants.length > 0 && <details>
        <summary>Server history · {item.history.length} other applications · {item.grants.length} grants</summary>
        {item.history.map(h => <p key={h.id}>{date(h.created_at)} · {title(h.status)} {h.tier}</p>)}
        {item.grants.map((g, i) => <p key={i}>{title(g.tier)} · {g.source} · {date(g.starts_at)} – {g.expires_at ? date(g.expires_at) : 'Permanent'} {g.revoked_at && '· Revoked'}</p>)}
      </details>}
      {item.status === 'pending' ? <fieldset disabled={busy}>
        <label>One-month trial<select value={tier} onChange={e => setTier(e.target.value)}>
          {['plus', 'pro', 'max'].map(t => <option key={t} value={t}>{title(t)}{t === item.recommended ? ' (recommended)' : ''}</option>)}
        </select></label>
        <label>Rejection reason (optional, sent to the owner)
          <textarea rows={2} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></label>
        <div className="partner-actions">
          <button className="partner-action" onClick={() => {
            if (window.confirm(`Start a free month of ${title(tier)} for ${item.guild_name} and notify the owner?`)) review.mutate('approve');
          }}>Approve {title(tier)}</button>
          <button onClick={() => {
            if (window.confirm(`Reject ${item.guild_name} and notify the owner? They can reapply in 30 days.`)) review.mutate('reject');
          }}>Reject</button>
        </div>
        {review.isError && <p role="alert">{review.error.message}</p>}
      </fieldset> : <p>{title(item.status)} by {item.reviewer} · {date(item.decided_at)} {item.reason && '· ' + item.reason}</p>}
      <p>Delivery · {Object.entries(item.delivery).map(([key, value]) => (key === 'support' ? 'Support email' : title(key) + ' DM') + ' ' + value).join(' · ')}</p>
    </div>
  </details>;
}

export function PartnerRequests() {
  const client = useQueryClient();
  const [status, setStatus] = useState('pending');
  const [offset, setOffset] = useState(0);
  const inbox = useQuery({
    queryKey: ['admin', 'partners', status, offset],
    queryFn: () => api.fetch<{ items: Application[]; more: boolean }>(`/api/partners/admin?status=${status}&offset=${offset}`),
    refetchInterval: 30000, retry: false,
  });
  return <section className="partner-list">
    <div className="grant-filters" aria-label="Request status" role="group">
      {['pending', 'approved', 'rejected', 'all'].map(filter => <button key={filter} aria-pressed={status === filter}
        onClick={() => { setStatus(filter); setOffset(0); }}>{title(filter)}</button>)}
      <button onClick={() => void client.invalidateQueries({ queryKey: ['admin', 'partners'] })}>Refresh</button>
    </div>
    {inbox.isLoading && <p>Loading applications…</p>}
    {inbox.isError && <p role="alert">{inbox.error.message}</p>}
    {inbox.data?.items.length === 0 && <p>No applications in this view.</p>}
    {inbox.data?.items.map(item => <Review key={item.id} item={item} />)}
    <div className="grant-filters">
      {offset > 0 && <button onClick={() => setOffset(offset - 25)}>Previous</button>}
      {inbox.data?.more && <button onClick={() => setOffset(offset + 25)}>Next</button>}
    </div>
  </section>;
}
