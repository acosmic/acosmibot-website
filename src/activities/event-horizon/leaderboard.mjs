import { avatarSource } from './avatar.mjs';
import { flightError } from './errors.mjs';
import { weeklyReset } from './flight-results.mjs';
import { boardKindFor, boardScopeOf } from './menu-state.mjs';
const $ = id => document.getElementById(id);
const number = value => Math.floor(Number(value) || 0).toLocaleString();
const duration = value => `${Math.floor((Number(value) || 0) / 60)}:${String(Math.floor((Number(value) || 0) % 60)).padStart(2, '0')}`;
let board;
const boards = {};
const boardTypes = {
  scores: { path: '/leaderboard', label: 'Top score standings' },
  failures: { path: '/failures', label: 'Most Deaths standings' },
  averages: { path: '/averages', label: 'Highest Average Score standings' },
  combos: { path: '/combos', label: 'Longest combo chain standings' },
  daily: { path: '/daily', label: 'Daily Challenge standings for today' },
  weekly: { path: '/weekly', label: 'Weekly league standings: Daily scores summed this week' },
};
const averageNumber = value => (Number(value) || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
let boardKind='scores';
let requestNumber = 0;
let sessionToken = null;
let rankedAvailable = false;

export function setSession(token) { sessionToken = token || null; rankedAvailable = Boolean(sessionToken); }
export function setRankedAvailable(available) { rankedAvailable = Boolean(available); }
export async function api(path, body) {
  if (!sessionToken) throw new Error('Discord verification is required for ranked flights.');
  const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(`/api/event-horizon${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { Authorization: `Bearer ${sessionToken}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body), signal: controller.signal });
    if (!response.ok) throw await flightError(response);
    return response.status === 204 ? null : response.json();
  } catch (error) { if (error?.name === 'AbortError') throw new Error('The request timed out. Check your connection and retry.'); throw error; } finally { clearTimeout(timeout); }
}

const plural = (n, word) => `${number(n)} ${word}${Math.floor(Number(n) || 0) === 1 ? '' : 's'}`;
// The Daily forecast listens for the course in GET /daily (the server may send null).
let dailyCourseListener = null;
export function onDailyCourse(fn) { dailyCourseListener = fn; }
// Every board that arrives (any kind, shown or not), for the lobby's and results' small cards.
let boardListener = null;
export function onBoard(fn) { boardListener = fn; }
export const boardData = kind => boards[kind] ?? null;

// One standings row (shared by the Leaderboards tab and the smaller standings cards).
export function standingRow(entry, selfId, kind) { return row(entry, selfId, kind); }
function row(entry, selfId, kind) {
  const failures = kind === 'failures', averages = kind === 'averages', combos = kind === 'combos', daily = kind === 'daily', weekly = kind === 'weekly';
  const li = document.createElement('li'); const you = Boolean(selfId && (entry.playerId === selfId || entry.userId === selfId)); if (you) li.className = 'is-you';
  // Rank styling for the top three (the number is always shown, so colour is never the only cue).
  if (Number(entry.rank) >= 1 && Number(entry.rank) <= 3) li.dataset.rank = String(entry.rank);
  const rank = document.createElement('span'); rank.className = 'placing'; rank.textContent = String(entry.rank);
  const avatar = document.createElement('span'); avatar.className = 'pilot-avatar'; avatar.setAttribute('aria-hidden', 'true');
  const initial = String(entry.name || 'P').slice(0, 1);
  const source = avatarSource(entry); if (source) { const image = new Image(); image.src = source; image.alt = ''; image.referrerPolicy = 'no-referrer'; image.addEventListener('error', () => { avatar.textContent = initial; }); avatar.append(image); } else avatar.textContent = initial;
  const name = document.createElement('span'); name.className = 'pilot-name'; name.textContent = String(entry.name || 'Unknown pilot');
  if (you) { const text = document.createElement('span'), tag = document.createElement('span'); text.className = 'pilot-name-text'; text.textContent = name.textContent; tag.className = 'you-tag'; tag.textContent = 'You'; name.replaceChildren(text, ' ', tag); }
  const result = document.createElement('span'); result.className = 'pilot-result'; const score = document.createElement('strong'); score.textContent = failures?`${number(entry.deaths)} deaths`:averages?`${averageNumber(entry.averageScore)} avg`:combos?`${number(entry.bestCombo)}× chain`:number(entry.score); const time = document.createElement('small'); time.textContent = weekly?`${plural(entry.days,'day')} flown`:(failures||averages||combos)?`${number(entry.attempts)} attempts`:daily?`${duration(entry.survival)} · ${number(entry.maxCombo)}× chain`:`${duration(entry.survival)} survived`; result.append(score, time); li.append(rank, avatar, name, result); return li;
}
export function renderBoard(data) {
  const kind = data.kind || 'scores';
  const failures = kind === 'failures', averages = kind === 'averages', combos = kind === 'combos', daily = kind === 'daily', weekly = kind === 'weekly';
  boards[kind] = data;
  if (daily && Object.hasOwn(data, 'course')) dailyCourseListener?.(data.course ?? null);
  if (kind === 'scores') board = data;
  boardListener?.(kind, data);
  if (kind !== boardKind) { if (kind === 'scores') void refreshBoard(); return; }
  const entries = Array.isArray(data.entries) ? data.entries : [];
  $('board-scope').textContent = data.scope || 'Discord server standings'; $('board-status').textContent = data.verification || 'Verified Discord flights'; $('standings').replaceChildren(...entries.map(entry => row(entry, data.self?.playerId || data.self?.userId, kind))); $('board-empty').hidden = entries.length > 0;
  $('board-empty').textContent=failures?'No verified deaths yet. Every comeback starts somewhere.':averages?'No ranked attempts yet. Start a flight to join the board.':combos?'No chains yet. Skim hazards back to back to start one.':daily?'Nobody has flown today’s Daily Challenge yet. Start one with the Daily Challenge button; ranked flights do not count here.':weekly?'No Daily scores this week yet. Every Daily you fly adds to the weekly league.':'An empty orbit. Be the first to put a score on the board.';
  $('your-standing').textContent = failures?(data.self?`Your deaths ${number(data.self.deaths)} · #${data.self.rank}`:'You have no verified deaths yet.'):averages?(data.self?`Your average ${averageNumber(data.self.averageScore)} · #${data.self.rank}`:'No ranked attempts yet.'):combos?(data.self?`Your longest chain ${number(data.self.bestCombo)}× · #${data.self.rank}`:'No verified chain yet.'):daily?(data.self?`Your best today ${number(data.self.score)} · #${data.self.rank} of ${number(data.pilots)}`:'You have not flown today’s Daily Challenge yet.'):weekly?(data.self?`Your week ${number(data.self.score)} · #${data.self.rank} of ${number(data.pilots)} · ${plural(data.self.days,'day')} flown`:'No Daily score this week yet. Fly today’s Daily to join the league.'): data.self ? `Your best ${number(data.self.score)} · #${data.self.rank}` : 'No verified flight yet. Finish a ranked run to set your mark.';
  $('nearest-rival').textContent = failures?'Attempts count new ranked flights. Leaving a flight does not count as a death.':averages?'Total verified score ÷ all attempts. Unfinished attempts count as zero. Ties favor more attempts.':combos?'Longest verified combo in one flight. Chains of 13 or more can set a server combo record.':daily?`Same seed for everyone here. One attempt per pilot each day. ${dailyPrizeRules()} ${dailyReset()}`.replace(/  +/g,' '):weekly?`Day ${Number.isInteger(data.dayIndex)?data.dayIndex+1:'—'} of 7. ${weeklyReset(data.resetsAt)}`:data.nearest ? `${number(data.nearest.gap)} points to pass ${data.nearest.name}.` : data.self ? 'You lead this server. Set the next target.' : '';
  $('board-expand').hidden = entries.length <= 3;
}
export async function refreshBoard() {
  if (!rankedAvailable) return; const request = ++requestNumber; $('board-refresh').disabled = true;
  try { const data = await api(boardTypes[boardKind].path); if (request === requestNumber) renderBoard(data); }
  catch (error) { if (request === requestNumber) { $('board-status').textContent = error.message; $('your-standing').textContent = 'Verified standings could not be loaded. Retry when you are connected.'; } }
  finally { if (request === requestNumber) $('board-refresh').disabled = false; }
}
$('board-refresh').addEventListener('click', () => void refreshBoard());
$('board-expand').addEventListener('click', () => { const expanded = $('leaderboard').classList.toggle('expanded'); $('board-expand').textContent = expanded ? 'Show Top 3' : 'View Top 10'; $('board-expand').setAttribute('aria-expanded', String(expanded)); });
export const boardReady = Promise.resolve();
// The pilot's weekly league standing, for the results screen after a Daily.
// Today's Daily board (and its course, through onDailyCourse), e.g. after 00:00 UTC.
export async function fetchDaily() { const data = await api(boardTypes.daily.path); renderBoard({ ...data, kind: 'daily' }); return data; }
export async function fetchWeekly() { const data = await api(boardTypes.weekly.path); renderBoard({ ...data, kind: 'weekly' }); return data; }
// Every server's Daily Challenge rolls over at 00:00 UTC.
export function dailyReset(now = Date.now()) {
  const next = new Date(now); next.setUTCHours(24, 0, 0, 0);
  const minutes = Math.max(1, Math.ceil((next - now) / 60000));
  return `New flight in ${minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`}.`;
}
// Daily Challenge prizes come from the API config: {amounts:[#1..#5], fullPilots}.
let dailyPrizes = null;
export function setDailyPrizes(prizes) {
  const amounts = Array.isArray(prizes?.amounts) ? prizes.amounts.map(Number).filter(n => Number.isInteger(n) && n > 0) : [];
  dailyPrizes = amounts.length ? { amounts, fullPilots: Math.max(1, Number(prizes.fullPilots) || amounts.length) } : null;
}
export const dailyPrizeHeadline = () => dailyPrizes ? `Top ${dailyPrizes.amounts.length} win up to ${number(dailyPrizes.amounts[0])} Acosmicoins` : 'Own leaderboard for today';
export const dailyPrizeRules = () => dailyPrizes ? `At 00:00 UTC the top ${dailyPrizes.amounts.length} are paid to their bank: ${dailyPrizes.amounts.map(number).join(' / ')} Acosmicoins. With fewer than ${dailyPrizes.fullPilots} pilots, every prize is cut in proportion.` : '';
// The pilot's verified server best; local session bests must never claim to beat it.
export const currentBoard = () => board;
export const verifiedBest = () => Number(board?.self?.score) || 0;

// The Leaderboards tab: a scope (Daily, Weekly league, All time) and, for All time, a Rank by
// choice. Together they pick one of the six server boards.
export const shownBoard = () => boardKind;
function syncBoardControls() {
  const scope = boardScopeOf(boardKind);
  for (const button of $('board-scopes').querySelectorAll('[data-scope]')) button.setAttribute('aria-pressed', String(button.dataset.scope === scope));
  $('board-rank-by').hidden = scope !== 'all';
  if (scope === 'all') $('board-rank-by').value = boardKind;
}
export function selectBoard(kind) {
  if (!boardTypes[kind] || boardKind === kind) return;
  boardKind = kind; ++requestNumber;
  $('board-refresh').disabled = false;
  syncBoardControls();
  $('standings').setAttribute('aria-label', boardTypes[kind].label);
  const cached = boards[kind];
  if (cached) renderBoard(cached);
  else { $('standings').replaceChildren(); $('board-empty').hidden = true; $('board-status').textContent = 'Loading standings…'; $('your-standing').textContent = ''; $('nearest-rival').textContent = ''; $('board-expand').hidden = true; }
  void refreshBoard();
}
let lastAllTime = 'scores';
$('board-scopes').addEventListener('click', event => {
  const scope = event.target.closest('[data-scope]')?.dataset.scope;
  if (scope) selectBoard(boardKindFor(scope, lastAllTime));
});
$('board-rank-by').addEventListener('change', () => { lastAllTime = boardKindFor('all', $('board-rank-by').value); selectBoard(lastAllTime); });
syncBoardControls();
