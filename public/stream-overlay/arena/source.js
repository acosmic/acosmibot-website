import { activity, clearArena, configure, installEmotes } from './render.js?v=motion2';

const key = new URLSearchParams(location.hash.slice(1)).get('key');
if (location.hash) history.replaceState(null, '', location.pathname + location.search);

if (key && /^[1-9]\d*\.[a-f0-9]{64}$/.test(key)) {
  let cursor = '';
  let lastSuccess = 0;
  let stopped = false;
  const endpoint = 'https://api.acosmibot.com/api/stream-alerts/arena/poll?';

  function request(query) {
    return fetch(endpoint + query, {
      headers: { Authorization: 'Bearer ' + key },
      cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(8000)
    });
  }

  async function loadCatalog(provider) {
    if (stopped) return;
    let delay = 60000;
    try {
      const response = await request('catalog=' + provider);
      if (response.ok) {
        const { ids } = await response.json();
        if (ids.length) {
          installEmotes(provider, ids);
          delay = 600000;
        }
      }
    } finally {
      if (!stopped) setTimeout(() => loadCatalog(provider).catch(() => {}), delay);
    }
  }

  async function poll() {
    let wait = 1500;
    try {
      const response = await request('cursor=' + cursor);
      if (response.status === 401 || response.status === 403) {
        stopped = true;
        clearArena();
        return;
      }
      if (!response.ok) throw new Error('Unavailable');
      const data = await response.json();
      if (Date.now() - lastSuccess > 30000) clearArena();
      lastSuccess = Date.now();
      configure({ ...data.settings, retireIdle: true, activityClock: () => Date.now()/1000 });
      if (data.settings.enabled) data.activity.forEach(activity);
      else clearArena();
      cursor = data.cursor;
    } catch {
      if (Date.now() - lastSuccess > 15000) clearArena();
      wait = 5000;
    }
    setTimeout(poll, wait);
  }

  poll();
  for (const provider of ['twitch', 'seventv']) loadCatalog(provider).catch(() => {});
}
