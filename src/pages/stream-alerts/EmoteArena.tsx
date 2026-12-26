import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArenaSettings, streamAlertsApi } from '@/api/streamAlerts';
import './EmoteArena.css';

const version = 'retro1';
const preview = '/stream-overlay/arena/index.html?v=' + version;
const retro = { sunset: 'Sunset Circuit', blossom: 'Cherry Cascade', keep: 'Moonlit Keep' } as const;
const retroOptions = Object.entries(retro).map(([id, label]) => <option key={id} value={id}>{label}</option>);
const ranges = [['scale', 'Size', 35, 100], ['offsetX', 'Horizontal', -50, 50], ['offsetY', 'Vertical', -50, 50]] as const;
const switches = [['showPlatforms', 'Platforms'], ['showDamage', 'Damage numbers'], ['showKillFeed', 'Kill feed']] as const;

export function EmoteArena({ accountId }: { accountId: number }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [draft, setDraft] = useState<ArenaSettings>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(() => {
    const result = new URLSearchParams(location.search).get('arenaResult');
    return result && result !== 'connected' ? 'Chat was not connected. Check the Twitch account and try again.' : '';
  });
  const status = useQuery({
    queryKey: ['stream-alerts', accountId, 'arena'],
    queryFn: () => streamAlertsApi.arena(accountId),
    refetchInterval: 10000,
  });
  const data = status.data;
  const settings = draft ?? data?.settings;
  const showPreview = () => frame.current?.contentWindow?.postMessage({ type: 'arena-preview', settings }, location.origin);
  useEffect(() => {
    frame.current?.contentWindow?.postMessage({ type: 'arena-preview', settings }, location.origin);
  }, [settings]);

  async function perform(action: 'copy' | 'save' | 'disconnect') {
    if (action === 'disconnect' && !window.confirm('Stop this arena and invalidate its OBS link? Your regular alerts will stay connected.')) return;
    setBusy(true);
    setMessage('');
    try {
      if (action === 'copy') {
        const link = streamAlertsApi.arenaUrl(accountId).then(response => {
          const url = new URL(response.url);
          url.searchParams.set('v', version);
          return url.href;
        });
        if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
          await navigator.clipboard.write([new ClipboardItem({ 'text/plain': link.then(url => new Blob([url], { type: 'text/plain' })) })]);
        } else {
          await navigator.clipboard.writeText(await link);
        }
        setMessage('Private link copied. Paste it into the Browser Source URL on the streaming PC.');
      } else {
        await streamAlertsApi.arena(accountId, action === 'save' ? 'PUT' : 'DELETE', action === 'save' ? settings : undefined);
        await status.refetch();
        setDraft(undefined);
        setMessage(action === 'save' ? 'Arena settings saved.' : 'Chat disconnected. The previous link is disabled.');
      }
    } catch {
      setMessage(action === 'copy' ? 'Could not copy. Allow clipboard access and try again.' : 'Could not update the arena. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (!data || !settings) return <p role="status">{status.isError ? 'Arena unavailable. Refresh to retry.' : 'Loading arena…'}</p>;
  const change = (partial: Partial<ArenaSettings>) => {
    setDraft({ ...settings, ...partial });
    setMessage('');
  };
  return (
    <div className="stream-box__page arena-page">
      <header className="stream-box__page-head">
        <h2>Emote Arena</h2>
        <p>Up to 12 chatters battle on stream. Each message resets your three respawns. Returns take 10 seconds. Fighters leave after three minutes without chatting.</p>
      </header>
      <section className="stream-accounts__card">
        {data.login ? <>
          <strong>twitch.tv/{data.login} · {!data.settings.enabled ? 'Paused' : status.isError ? 'Status unavailable' : data.listening ? 'Browser source online' : 'Waiting for browser source'}</strong>
          <p>Keep this link private. In OBS, add a Browser Source at 1920 × 1080. Send a Twitch emote or an exact 7TV code to choose your fighter. The arena is transparent when empty.</p>
          <div className="arena-actions">
            <button className="is-primary" disabled={busy} onClick={() => perform('copy')}>Copy arena OBS link</button>
            <button disabled={busy} onClick={() => perform('disconnect')}>Disconnect chat</button>
          </div>
        </> : <>
          <strong>Connect the channel hosting the battle</strong>
          <p>Choose the broadcaster’s Twitch account. This reads chat activity without saving message text, sending messages, spending points or changing your alert connection.</p>
          {data.connectUrl ? <a className="arena-connect" href={data.connectUrl}>Connect Twitch chat</a> : <p>Chat connection is unavailable for this account.</p>}
        </>}
        <div className="arena-actions">
          <label><input type="checkbox" checked={settings.enabled} onChange={event => change({ enabled: event.target.checked })} /> Enable in OBS</label>
          <button className="is-primary" disabled={busy || !draft} onClick={() => perform('save')}>Save arena settings</button>
        </div>
        {message && <p role="status">{message}</p>}
      </section>
      <section className="stream-accounts__card">
        <div className="arena-actions"><strong>Preview · simulated chat</strong>
          <a href={preview + '&demo=1&map=' + settings.map + '&style=' + (settings.style ?? 'auto')} target="_blank" rel="noreferrer">Open full demo ↗</a>
        </div>
        <iframe ref={frame} onLoad={showPreview} title="Emote Arena preview with simulated chat" src={preview + '&preview=1'} />
        <div className="arena-appearance">
          <label>Map <select value={settings.map} onChange={event => change({ map: event.target.value as ArenaSettings['map'] })}>
            <optgroup label="Classic">
              <option value="ruins">Sky Garden</option><option value="citadel">Celestial Citadel</option>
              <option value="islands">Floating Isles</option><option value="arcade">Neon Rift</option>
            </optgroup>
            <optgroup label="Retro">{retroOptions}</optgroup>
          </select></label>
          <label>Stage art <select value={settings.style ?? 'auto'} onChange={event => change({ style: event.target.value as ArenaSettings['style'] })}>
            <option value="auto">Match map</option>
            <option value="garden">Enchanted Storybook</option>
            <optgroup label="Retro">{retroOptions}</optgroup>
          </select></label>
          <label>Effects <select value={settings.effectsMode} onChange={event => change({ effectsMode: event.target.value as ArenaSettings['effectsMode'] })}>
            <option value="full">Full</option><option value="light">Reduced</option><option value="off">Off</option>
          </select></label>
        </div>
        {ranges.map(([key, title, min, max]) => <label className="arena-range" key={key}>{title}
          <input type="range" min={min} max={max} value={Math.round(settings[key] * 100)} onChange={event => change({ [key]: Number(event.target.value) / 100 })} />
          <output>{Math.round(settings[key] * 100)}%</output>
        </label>)}
        <div className="arena-actions">{switches.map(([key, label]) => <label key={key}>
          <input type="checkbox" checked={settings[key]} onChange={event => change({ [key]: event.target.checked })} /> {label}
        </label>)}</div>
        {draft && <button className="is-primary" disabled={busy} onClick={() => perform('save')}>Save arena settings</button>}
      </section>
    </div>
  );
}
