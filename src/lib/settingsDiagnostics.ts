import { tasks } from '../features/setup/tasks.ts';

// Operational diagnostics only. No paths, guild IDs, input values, API bodies, exception
// messages, stacks or browser identifiers go to the reporting endpoint.
type Feature = keyof typeof tasks | 'overview' | 'billing' | 'settings' | 'notifications' |
  'stream-alerts' | 'profile' | 'servers' | 'ai-credits' | 'portal' | 'social';
type Kind = 'load' | 'save' | 'draft' | 'upload' | 'validation' | 'conflict' | 'render' | 'chunk' | 'runtime' | 'promise';
type Reason = 'http' | 'network' | 'offline' | 'timeout' | 'invalid_json' | 'rejected' |
  'invalid_field' | 'requirement' | 'stale' | 'exception' | 'type_error' | 'reference_error' | 'syntax_error' | 'range_error';
type Context = { feature: Feature; step?: number };
type Report = Context & { kind: Kind; reason: Reason; status?: number; reference?: string };

const features = new Set([...Object.keys(tasks), 'overview', 'billing', 'portal', 'social']);
const referencePattern = /^[0-9a-f]{12}4[0-9a-f]{3}[89ab][0-9a-f]{15}$/;
const last = new Map<string, number>();
let endpoint: (() => string) | undefined;
let pending: string[] = [];

export function settingsFeature(page: string, path = ''): Feature | undefined {
  if (/^\/api\/notifications\/\d+\/repair(?:\?|$)/.test(path)) return 'notifications';
  if (path.startsWith('/api/profile/me') || path.startsWith('/api/cosmetics/') || page.startsWith('/u/')) return 'profile';
  if (path.startsWith('/api/spotify/')) return 'music';
  if (path.startsWith('/api/subscriptions/') || path.startsWith('/api/billing/')) return 'billing';
  if (page === '/admin/stream-alerts' || path.startsWith('/api/stream-alerts/')) return 'stream-alerts';
  if (page === '/credits' || page === '/ai-credits' || path.startsWith('/api/ai-credits/')) return 'ai-credits';
  if (page === '/servers') return 'servers';
  const match = /^\/server\/[^/]+(?:\/([^/]+))?/.exec(page);
  if (!match) return undefined;
  return features.has(match[1]) ? match[1] as Feature : 'settings';
}

function current(path = ''): Context | undefined {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const feature = settingsFeature(window.location.pathname, path);
  if (!feature) return;
  const step = document.querySelector<HTMLDialogElement>('dialog.setup-guide[open]')?.dataset.setupStep;
  return step ? { feature, step: Number(step) } : { feature };
}

function send(body: string, retry = true) {
  if (!endpoint) return;
  try {
    // Use raw fetch so a failing diagnostic cannot report itself or clear the session.
    void fetch(endpoint() + '/api/settings/diagnostics', {
      method: 'POST', credentials: 'include', keepalive: true, referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'application/json' }, body,
    }).catch(() => {
      if (retry && !navigator.onLine && pending.length < 5) pending.push(body);
    });
  } catch { /* a report must never block the original action */ }
}

function report(context: Context | undefined, kind: Kind, reason: Reason, status?: number, reference?: string | null) {
  if (!context || !endpoint || status === 401) return;
  const event: Report = { feature: context.feature, kind, reason };
  if (context.step !== undefined && Number.isInteger(context.step) && context.step >= 0 && context.step <= 200)
    event.step = context.step;
  if (status && status >= 100 && status <= 599) event.status = status;
  if (reference && referencePattern.test(reference)) event.reference = reference;
  const key = JSON.stringify(event);
  const now = Date.now();
  for (const [entry, seen] of last) if (now - seen >= 15000) last.delete(entry);
  if (last.has(key) || last.size >= 12) return;
  last.set(key, now);
  send(key);
}

export function reportSetupIssue(kind: 'validation' | 'conflict' | 'draft' | 'save', reason: Reason, step: number) {
  const context = current();
  if (context) report({ ...context, step }, kind, reason);
}

export function reportRouteTimeout() {
  report(current(), 'chunk', navigator.onLine === false ? 'offline' : 'timeout');
}

export function reportSettingsError(kind: 'render' | 'runtime' | 'promise' | 'chunk', error?: unknown) {
  if (error instanceof DOMException && error.name === 'AbortError') return;
  const reason = kind === 'chunk' ? 'stale' : error instanceof TypeError ? 'type_error' :
    error instanceof ReferenceError ? 'reference_error' : error instanceof SyntaxError ? 'syntax_error' :
    error instanceof RangeError ? 'range_error' : 'exception';
  report(current(), kind, reason);
}

export function installSettingsDiagnostics(apiBase: () => string) {
  if (endpoint) return;
  endpoint = apiBase;
  window.addEventListener('error', event => reportSettingsError('runtime', event.error));
  window.addEventListener('unhandledrejection', event => reportSettingsError('promise', event.reason));
  window.addEventListener('vite:preloadError', () => reportSettingsError('chunk'));
  window.addEventListener('online', () => {
    const queue = pending;
    pending = [];
    queue.forEach(body => send(body, false));
  });
}

export function observeSettingsRequest(path: string, method = 'GET', upload = false) {
  // Snapshot the initiating page. A late response may arrive on a different page.
  const tracked = /^\/api\/(?:guilds|user\/guilds|profile\/me|cosmetics|spotify|subscriptions|billing|ai-credits|twitch|kick|youtube|x|stream-alerts|admin\/stream-alerts|notifications\/\d+\/repair)(?:\/|\?|$)/.test(path);
  const context = tracked ? current(path) : undefined;
  const read = method.toUpperCase() === 'GET' || /\/(validate-[a-z-]+|check-live|personality-preview)(?:\?|$)/.test(path);
  const kind = upload ? 'upload' : read ? 'load' : 'save';
  const headers: Record<string, string> = {};
  // Cloudflare Access answers preflights on the isolated site. Optional
  // correlation headers there block the entire request, including plain GETs.
  // Keep browser error reports and the existing production correlation.
  if (context && !upload && window.location.hostname !== 'test.acosmibot.com') {
    headers['X-Setup-Feature'] = context.feature;
    if (context.step !== undefined) headers['X-Setup-Step'] = String(context.step);
  }
  return {
    headers,
    network(error?: unknown) {
      if (error instanceof Error && error.name === 'AbortError') return;
      report(context, kind, !navigator.onLine ? 'offline' :
        error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'network');
    },
    result(status: number, reference: string | null, body: unknown, invalid = false) {
      const failed = body && typeof body === 'object' && (
        ('success' in body && body.success === false) || ('valid' in body && body.valid === false) ||
        ('isValid' in body && body.isValid === false)
      );
      if (status >= 400 || failed || invalid)
        report(context, kind, status >= 400 ? 'http' : invalid ? 'invalid_json' : 'rejected', status, reference);
    },
  };
}

// Shared by JSON requests and the multipart endpoints that supply their own headers.
export async function settingsFetch(path: string, url: string, options: RequestInit) {
  const observer = observeSettingsRequest(path, options.method, options.body instanceof FormData);
  const headers = new Headers(options.headers);
  for (const [key, value] of Object.entries(observer.headers)) headers.set(key, value);
  let response: Response;
  try {
    response = await fetch(url, { ...options, headers });
  } catch (error) {
    observer.network(error);
    throw error;
  }
  const reference = response.headers.get('X-Request-ID');
  try {
    const body = response.status === 204 ? {} : await response.json();
    observer.result(response.status, reference, body);
    return { response, body, reference };
  } catch (error) {
    observer.result(response.status, reference, undefined, true);
    if (response.ok) throw error;
    return { response, body: {}, reference };
  }
}
