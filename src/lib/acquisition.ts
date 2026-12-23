import { readAnalyticsConsent } from './analytics.ts';

const KEY = 'acosmibot_entry_v1';
const WINDOW_MS = 30 * 60 * 1000;
const channels = ['topgg_ai', 'topgg_paid', 'topgg_ref', 'youtube', 'direct', 'referral'] as const;
type Channel = typeof channels[number];
type Entry = { channel: Channel; expires: number };

// Never retain arbitrary campaign strings, referring paths, account IDs or click IDs.
export function channelFor(query: string, referrer: string): Channel {
  const params = new URLSearchParams(query);
  const tag = (key: string) => params.get(key)?.trim().toLowerCase();
  if (tag('ac_campaign') === 'topgg-ai') return 'topgg_ai';
  const source = tag('utm_source');
  let host = '';
  try { host = new URL(referrer).hostname; } catch { /* no referrer */ }
  const from = (site: string) => host === site || host.endsWith('.' + site);
  if (source === 'top.gg' || source === 'topgg' || source === 'top_gg' || source === 'top-gg') {
    return ['ad', 'ads', 'paid', 'cpc', 'cpm', 'paid_social', 'display', 'sponsored']
      .includes(tag('utm_medium') ?? '') ? 'topgg_paid' : 'topgg_ref';
  }
  if (source === 'youtube' || source === 'youtube.com' || from('youtube.com') || from('youtu.be')) return 'youtube';
  if (from('top.gg')) return 'topgg_ref';
  return source || (host && !from('acosmibot.com')) ? 'referral' : 'direct';
}

function current(): Entry | null {
  try {
    const entry = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
    if (entry && channels.includes(entry.channel) && Number.isFinite(entry.expires) &&
        entry.expires > Date.now() && entry.expires <= Date.now() + WINDOW_MS) return entry;
  } catch { /* unavailable storage leaves the original invite usable */ }
  return null;
}

export function clearEntry() {
  try { sessionStorage.removeItem(KEY); } catch { /* optional storage */ }
}

export function recordEntry(apiBase: string, query: string, referrer: string) {
  if (readAnalyticsConsent() !== 'granted') return;
  const channel = channelFor(query, referrer);
  const previous = current();
  // Preserve the original landing across internal navigation, login returns and reloads.
  if (previous && (previous.channel === channel || !new URLSearchParams(query).has('ac_campaign')
      && !new URLSearchParams(query).has('utm_source'))) return;
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ channel, expires: Date.now() + WINDOW_MS }));
    void fetch(apiBase + '/auth/arrival/' + channel, {
      method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true,
    }).catch(() => undefined);
  } catch { /* measurement must never interrupt the page */ }
}

export function attributedInvite(base: string) {
  if (typeof window === 'undefined' || readAnalyticsConsent() !== 'granted') return base;
  const entry = current();
  if (!entry || !base.endsWith('/auth/install/website')) return base;
  return base + '?via=' + entry.channel;
}
