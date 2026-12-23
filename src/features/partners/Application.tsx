import { attributedInvite } from '../../lib/acquisition';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, X } from 'lucide-react';
import { api } from '@/api/client';
import { DISCORD_INVITE_URL } from '@/seo/publicRoutes';
import { useAuthStore } from '@/store/auth';
import { startLogin } from '@/lib/auth';
import './partners.css';

type Server = { id: string; name: string };
type Verification = { guild_name: string; members: number; recommended: string };
const questions = [
  ['about', 'What is your community about?'],
  ['goals', 'How would you use Acosmibot?'],
  ['activity', 'How active is your community?'],
];

export function Application({ close }: { close: () => void }) {
  const client = useQueryClient();
  const dialog = useRef<HTMLDialogElement>(null);
  const user = useAuthStore(s => s.user);
  const [selected, select] = useState('');
  const [before, setBefore] = useState<string[] | null>(null);
  const servers = useQuery({
    queryKey: ['partner-servers', user?.id],
    queryFn: () => api.fetch<{ servers: Server[] }>('/api/partners/servers'),
    enabled: !!user, retry: false, refetchInterval: before ? 5000 : false,
    refetchOnWindowFocus: 'always',
  });
  const options = servers.data?.servers;
  const guild = options?.find(s => s.id === selected)?.id || '';
  useEffect(() => {
    if (!options) return;
    const added = before && options.find(s => !before.includes(s.id));
    if (added) {
      select(added.id);
      setBefore(null);
    } else if (!before && !selected && options.length === 1) select(options[0].id);
  }, [options, before, selected]);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  useEffect(() => {
    if (!before) return;
    const timeout = window.setTimeout(() => setBefore(null), 300000);
    return () => window.clearTimeout(timeout);
  }, [before]);
  const verified = useQuery({
    queryKey: ['partner-check', user?.id, guild],
    queryFn: () => api.fetch<Verification>('/api/partners/servers/' + guild),
    enabled: !!guild && !!user, retry: false,
  });
  const apply = useMutation({
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['notifications'] });
      void client.invalidateQueries({ queryKey: ['admin', 'partners'] });
    },
    mutationFn: (fields: FormData) => api.fetch('/api/partners/requests', {
      method: 'POST', body: JSON.stringify({ ...Object.fromEntries(fields), guild_id: guild }),
    }),
  });
  const canSubmit = Boolean(guild) && verified.isSuccess && !verified.isFetching && !apply.isPending;
  return <dialog className="partner-dialog" ref={dialog} aria-labelledby="apply-title" onCancel={close}>
    <header><h2 id="apply-title">Community Partner Program</h2>
      <button type="button" aria-label="Close application" onClick={close}><X /></button></header>
    {apply.isSuccess ? <div role="status"><h3>Application received</h3>
      <p>We’ll review your server and send our decision by Discord DM. Make sure Acosmibot can message you.</p>
      <button className="partner-action" onClick={close}>Done</button></div> : <>
      <p>For owners of Free servers with at least 100 members. Install Acosmibot before applying. Each server can receive one free month.</p>
      {!user ? <button className="partner-action" onClick={() => {
        sessionStorage.setItem('partner-return', '1');
        startLogin();
      }}>Sign in with Discord</button> : <form onSubmit={event => {
        event.preventDefault();
        if (canSubmit) apply.mutate(new FormData(event.currentTarget));
      }}>
        <label>Server you own
          <select required value={guild} disabled={servers.isLoading || apply.isPending}
            onChange={e => { select(e.target.value); setBefore(null); apply.reset(); }}>
            <option value="">{servers.isLoading ? 'Checking installations…' : 'Choose a server'}</option>
            {options?.map(s => <option key={s.id} value={s.id}>{s.name} · {s.id}</option>)}
          </select>
        </label>
        <div className="partner-actions">
          <a href={DISCORD_INVITE_URL} onClickCapture={e => { e.currentTarget.href = attributedInvite(DISCORD_INVITE_URL); }} target="_blank" rel="noopener noreferrer"
            onClick={() => { setBefore(options?.map(s => s.id) ?? []); select(''); apply.reset(); }}>
            Install Acosmibot <ArrowUpRight size={16} /></a>
          <button type="button" onClick={() => { void servers.refetch(); if (guild) void verified.refetch(); }}>Refresh servers</button>
        </div>
        <div aria-live="polite">
          {servers.isError ? <p>Couldn’t load your servers. Try refreshing.</p> :
            before ? <p>Waiting for installation. This form updates automatically when you return.</p> :
              options?.length === 0 && <p>No installed servers found for this account.</p>}
          {guild && (verified.isFetching ? <p>Checking ownership and membership…</p> :
            verified.isError ? <p role="alert" className="partner-notice">{verified.error.message}</p> :
              verified.data && <p className="partner-verified">Verified · {verified.data.members.toLocaleString()} members · Suggested plan: {verified.data.recommended.toUpperCase()}</p>)}
        </div>
        <fieldset disabled={!guild || !verified.isSuccess || apply.isPending}>
          {questions.map(([key, label]) => <label key={key}>{label}
            <textarea name={key} required maxLength={1000} rows={2} /></label>)}
          <label>Discord invite link (optional)<input name="invite" type="url" maxLength={160} placeholder="https://discord.gg/…" /></label>
          <p>We’ll keep your application and decision in our review history and email a copy to support. Decisions and trial reminders arrive by Discord DM.</p>
          {apply.isError && <p role="alert">{apply.error.message}</p>}
          <button className="partner-action" disabled={!canSubmit}>{apply.isPending ? 'Submitting…' : 'Submit application'}</button>
        </fieldset>
      </form>}
    </>}
  </dialog>;
}
