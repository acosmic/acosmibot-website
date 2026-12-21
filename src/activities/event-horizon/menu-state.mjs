// Menu state for the lobby, the pause card, the results screen and the Settings dialog.
// Pure (no DOM): game.mjs and menus.mjs render what these return, so every rule is tested.
// Every word here is either existing game copy or a label for data the client already has.
import { clock, points, shipName } from './course-copy.mjs';
import { coins } from './ship-shop.mjs';

export const LOBBY_TABS = Object.freeze(['play', 'hangar', 'boards', 'howto']);
export const SETTINGS_TABS = Object.freeze(['audio', 'graphics', 'social']);

// WAI-ARIA tabs: arrow keys move between the tabs that are shown (wrapping), Home and End
// jump to the ends. Returns the tab to select, or null when the key is not a tab key.
export function tabForKey(tabs, current, key) {
  if (!tabs.length) return null;
  const i = Math.max(0, tabs.indexOf(current));
  if (key === 'ArrowRight') return tabs[(i + 1) % tabs.length];
  if (key === 'ArrowLeft') return tabs[(i - 1 + tabs.length) % tabs.length];
  if (key === 'Home') return tabs[0];
  if (key === 'End') return tabs[tabs.length - 1];
  return null;
}
// A tab that cannot be shown (for example Leaderboards without a server board) falls back to the first.
export const shownTab = (tabs, wanted) => tabs.includes(wanted) ? wanted : tabs[0] ?? null;

// ---- Device preferences --------------------------------------------------------------------
// Levels are whole percentages kept per device (storage may be missing in a webview). Music and
// effects default to 100 %, which is exactly the loudness the game had before they existed.
export const LEVELS = Object.freeze({
  master: { key: 'eh-volume', fallback: 80 },
  music: { key: 'eh-music', fallback: 100 },
  effects: { key: 'eh-sfx', fallback: 100 },
});
export const clampLevel = value => Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
export function readLevel(storage, name) {
  const { key, fallback } = LEVELS[name];
  try {
    const raw = storage?.getItem(key);
    if (raw === null || raw === undefined || raw === '') return fallback;
    const value = Number(raw);
    return Number.isFinite(value) ? clampLevel(value) : fallback;
  } catch { return fallback; }
}
export function saveLevel(storage, name, value) {
  const level = clampLevel(value);
  try { storage?.setItem(LEVELS[name].key, String(level)); } catch { /* per-session only */ }
  return level;
}
// On/off preferences: true, false, or null when never chosen on this device.
export const FLAGS = Object.freeze({ muted: 'eh-muted', reduced: 'eh-reduced-fx' });
export function readFlag(storage, name) {
  try { const value = storage?.getItem(FLAGS[name]); return value === 'on' ? true : value === 'off' ? false : null; } catch { return null; }
}
export function saveFlag(storage, name, on) {
  try { storage?.setItem(FLAGS[name], on ? 'on' : 'off'); } catch { /* per-session only */ }
  return !!on;
}

// ---- Leaderboards tab ------------------------------------------------------------------------
// Daily and Weekly league are boards of their own; All time is ranked by one of four boards.
export const BOARD_SCOPES = Object.freeze(['daily', 'weekly', 'all']);
export const RANK_BY = Object.freeze([
  { kind: 'scores', label: 'Top score' },
  { kind: 'averages', label: 'Highest average' },
  { kind: 'combos', label: 'Longest chain' },
  { kind: 'failures', label: 'Most deaths' },
]);
export const boardKindFor = (scope, rankBy) => scope === 'daily' || scope === 'weekly' ? scope
  : RANK_BY.some(r => r.kind === rankBy) ? rankBy : 'scores';
export const boardScopeOf = kind => kind === 'daily' || kind === 'weekly' ? kind : 'all';

const selfId = data => data?.self?.playerId || data?.self?.userId || null;
const isSelf = (entry, id) => Boolean(id && (entry.playerId === id || entry.userId === id));

// "Your records": only numbers the cached boards (or this session's counts) carry.
export function recordsModel({ scores = null, combos = null, stats = null } = {}) {
  const rows = [];
  if (scores?.self) {
    rows.push({ id: 'best', term: 'Best score', value: points(scores.self.score) });
    if (Number.isInteger(Number(scores.self.rank)) && Number(scores.self.rank) > 0) rows.push({ id: 'rank', term: 'Server rank', value: `#${scores.self.rank}` });
  }
  if (combos?.self) rows.push({ id: 'chain', term: 'Longest chain', value: `${points(combos.self.bestCombo)}×` });
  if (stats && Number.isFinite(Number(stats.attempts))) rows.push({ id: 'attempts', term: 'Attempts', value: points(stats.attempts) });
  if (stats && Number.isFinite(Number(stats.deaths))) rows.push({ id: 'deaths', term: 'Deaths', value: points(stats.deaths) });
  return rows;
}

// The Play tab's "Today's Daily" card: the top `count` and, when the pilot is placed below
// them, the pilot's own row. null when there is no Daily board to show.
export function topRows(data, count = 3) {
  if (!data || !Array.isArray(data.entries)) return null;
  const id = selfId(data), top = data.entries.slice(0, count);
  const placed = top.some(entry => isSelf(entry, id));
  const self = !placed && data.self && Number(data.self.rank) > 0 ? data.self : null;
  return { rows: top, self, selfId: id };
}
// The results card: the top `pinned` rows always, then the pilot's own row (with the rows
// around it when there is room) if the pilot is placed below them, else the next rows down.
export function standingsWindow(entries, id, size = 4, pinned = 3) {
  const list = Array.isArray(entries) ? entries : [];
  const top = Math.min(pinned, size), rest = size - top;
  const i = list.findIndex(entry => isSelf(entry, id));
  if (i < top || rest <= 0) return list.slice(0, size);
  const start = Math.max(top, Math.min(i - (rest > 1 ? 1 : 0), list.length - rest));
  return [...list.slice(0, top), ...list.slice(start, start + rest)];
}

// ---- Play tab --------------------------------------------------------------------------------
// The Daily card: 'available' (can fly), 'used' (flown today), 'locked' (no Acosmibot in this
// server: casual play) or 'unavailable' (not connected, or ranked play is off).
export function dailyCardState({ ranked = false, casual = false, offered = false } = {}) {
  if (casual) return 'locked';
  if (!ranked) return 'unavailable';
  return offered ? 'available' : 'used';
}
export const DAILY_NOTES = Object.freeze({
  available: 'Same course for everyone in this server today · One attempt',
  used: 'One attempt per pilot each day.',
  locked: 'The Daily Challenge needs Acosmibot in this server.',
  unavailable: 'The Daily Challenge opens once your Discord session is verified.',
});

// The top-bar bank chip: shown only when the hangar has read the member's bank (the balance
// ship purchases are paid from and Daily prizes are paid to).
export function bankChip(hangar) {
  const balance = hangar?.canBuy ? hangar.balance : null;
  if (!Number.isSafeInteger(balance) || balance < 0) return null;
  return { text: balance.toLocaleString('en-US'), label: `Bank balance: ${coins(balance)}` };
}

// ---- Pause and results -------------------------------------------------------------------------
export const DAILY_FORFEIT = 'Your Daily attempt is still in the air. Leaving this flight forfeits today’s Daily Challenge.';
export const modeName = daily => daily ? 'Daily Challenge' : 'Free flight';
// daily: a scored Daily flight (never restarted: a restart would forfeit it).
export function pauseModel({ daily = false, ship = 0, time = 0, score = 0 } = {}) {
  return {
    eyebrow: `${modeName(daily)} · ${shipName(ship)}`,
    stats: `${clock(time)} flown · ${points(score)} points`,
    restart: !daily,
    warning: daily ? DAILY_FORFEIT : '',
  };
}
// The four stat tiles from a finished flight (local run, then the verified result).
export function resultTiles({ survival = 0, nearMisses = 0, chain = 0, shards = 0 } = {}) {
  return [
    { id: 'survived', label: 'Survived', value: `${(Number(survival) || 0).toFixed(1)} s` },
    { id: 'near', label: 'Near-misses', value: points(nearMisses) },
    { id: 'chain', label: 'Longest chain', value: `${points(chain)}×` },
    { id: 'shards', label: 'Shards', value: points(shards) },
  ];
}
// The spoken form of the tiles (also the run-stats text other tools read).
export const tilesText = tiles => tiles.map(t => `${t.label} ${t.value}`).join(' · ');
