export function emoteUrl(provider, id) {
  if (typeof id !== 'string') return;
  if (provider === 'seventv' && /^[0-9A-HJKMNP-TV-Z]{26}$/.test(id)) {
    return 'https://cdn.7tv.app/emote/' + id + '/2x.webp';
  }
  if (provider === 'twitch' && /^[A-Za-z0-9_-]{1,96}$/.test(id)) {
    return 'https://static-cdn.jtvnw.net/emoticons/v2/' + id + '/default/dark/3.0';
  }
}

export function avatar(viewer, pools) {
  if (viewer.chosen) return viewer.chosen;
  const available = [pools.twitch, pools.seventv].filter(pool => pool.length);
  if (!available.length) return viewer.fallback;
  let index = 0;
  for (const digit of viewer.id) index = (Math.imul(index, 31) + digit.charCodeAt(0)) >>> 0;
  const pool = available[index % available.length];
  return pool[Math.floor(index / available.length) % pool.length];
}
