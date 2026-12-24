import { activity, clearArena, configure } from './render.js';

const key = new URLSearchParams(location.hash.slice(1)).get('key');
if (location.hash) history.replaceState(null, '', location.pathname + location.search);

if (key && /^[1-9]\d*\.[a-f0-9]{64}$/.test(key)) {
  let cursor = '';
  let lastSuccess = 0;

  async function poll() {
    let wait = 1500;
    try {
      const response = await fetch('https://api.acosmibot.com/api/stream-alerts/arena/poll?cursor=' + cursor, {
        headers: { Authorization: 'Bearer ' + key },
        cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(8000)
      });
      if (response.status === 401 || response.status === 403) {
        clearArena();
        return;
      }
      if (!response.ok) throw new Error('Unavailable');
      const data = await response.json();
      if (Date.now() - lastSuccess > 30000) clearArena();
      lastSuccess = Date.now();
      configure({ ...data.settings, retireIdle: true });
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
}
