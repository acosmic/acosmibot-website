import test from 'node:test';
import assert from 'node:assert/strict';
import { LOBBY_TABS, SETTINGS_TABS, tabForKey, shownTab, LEVELS, readLevel, saveLevel, clampLevel, readFlag, saveFlag,
  boardKindFor, boardScopeOf, RANK_BY, recordsModel, topRows, standingsWindow, dailyCardState, DAILY_NOTES, bankChip,
  pauseModel, DAILY_FORFEIT, resultTiles, tilesText, modeName } from './menu-state.mjs';

const memory = (seed = {}) => { const map = new Map(Object.entries(seed)); return { getItem: k => map.has(k) ? map.get(k) : null, setItem: (k, v) => map.set(k, String(v)), map }; };
const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };

test('tabs: arrows wrap, Home and End jump, other keys do nothing', () => {
  assert.deepEqual(LOBBY_TABS, ['play', 'hangar', 'boards', 'howto']);
  assert.deepEqual(SETTINGS_TABS, ['audio', 'graphics', 'social']);
  assert.equal(tabForKey(LOBBY_TABS, 'play', 'ArrowRight'), 'hangar');
  assert.equal(tabForKey(LOBBY_TABS, 'howto', 'ArrowRight'), 'play');
  assert.equal(tabForKey(LOBBY_TABS, 'play', 'ArrowLeft'), 'howto');
  assert.equal(tabForKey(LOBBY_TABS, 'boards', 'Home'), 'play');
  assert.equal(tabForKey(LOBBY_TABS, 'play', 'End'), 'howto');
  assert.equal(tabForKey(LOBBY_TABS, 'play', 'Enter'), null);
  assert.equal(tabForKey([], 'play', 'ArrowRight'), null);
  // A hidden tab (casual play has no Leaderboards) is skipped because it is not in the list.
  const casual = LOBBY_TABS.filter(t => t !== 'boards');
  assert.equal(tabForKey(casual, 'hangar', 'ArrowRight'), 'howto');
  assert.equal(shownTab(casual, 'boards'), 'play');
  assert.equal(shownTab(casual, 'howto'), 'howto');
});

test('levels: stored per device, clamped, and the defaults keep the old loudness', () => {
  assert.equal(LEVELS.master.key, 'eh-volume');
  assert.equal(readLevel(memory(), 'master'), 80);
  assert.equal(readLevel(memory(), 'music'), 100);
  assert.equal(readLevel(memory(), 'effects'), 100);
  assert.equal(readLevel(memory({ 'eh-volume': '35' }), 'master'), 35);
  assert.equal(readLevel(memory({ 'eh-music': '0' }), 'music'), 0, 'zero is a real choice, not a missing one');
  assert.equal(readLevel(memory({ 'eh-sfx': '250' }), 'effects'), 100);
  assert.equal(readLevel(memory({ 'eh-sfx': 'loud' }), 'effects'), 100);
  assert.equal(readLevel(broken, 'master'), 80);
  const store = memory();
  assert.equal(saveLevel(store, 'music', 42.4), 42);
  assert.equal(store.map.get('eh-music'), '42');
  assert.equal(saveLevel(broken, 'music', -5), 0);
  assert.equal(clampLevel('x'), 0);
});

test('flags: unset reads as null so the system setting can decide', () => {
  const store = memory();
  assert.equal(readFlag(store, 'muted'), null);
  saveFlag(store, 'muted', true); assert.equal(readFlag(store, 'muted'), true);
  saveFlag(store, 'reduced', false); assert.equal(readFlag(store, 'reduced'), false);
  assert.equal(readFlag(broken, 'muted'), null);
  assert.equal(saveFlag(broken, 'muted', true), true);
});

test('leaderboard scope and rank-by map onto the six server boards and back', () => {
  assert.equal(boardKindFor('daily', 'combos'), 'daily');
  assert.equal(boardKindFor('weekly'), 'weekly');
  for (const { kind } of RANK_BY) { assert.equal(boardKindFor('all', kind), kind); assert.equal(boardScopeOf(kind), 'all'); }
  assert.equal(boardKindFor('all', 'nope'), 'scores');
  assert.equal(boardScopeOf('daily'), 'daily');
  assert.equal(boardScopeOf('weekly'), 'weekly');
  assert.deepEqual(RANK_BY.map(r => r.label), ['Top score', 'Highest average', 'Longest chain', 'Most deaths']);
});

test('your records show only what the client has', () => {
  assert.deepEqual(recordsModel(), []);
  const rows = recordsModel({ scores: { self: { score: 61234, rank: 14 } }, combos: { self: { bestCombo: 22 } }, stats: { attempts: 13, deaths: 12 } });
  assert.deepEqual(rows.map(r => [r.term, r.value]), [['Best score', '61,234'], ['Server rank', '#14'], ['Longest chain', '22×'], ['Attempts', '13'], ['Deaths', '12']]);
  assert.deepEqual(recordsModel({ scores: { self: null } }), []);
});

const board = n => ({ entries: Array.from({ length: n }, (_, i) => ({ playerId: `p${i}`, rank: i + 1, score: 1000 - i })), self: null });

test('today’s Daily card: the top three plus the pilot when placed lower', () => {
  assert.equal(topRows(null), null);
  assert.equal(topRows({}), null);
  const open = topRows(board(6));
  assert.equal(open.rows.length, 3); assert.equal(open.self, null);
  const lower = topRows({ ...board(6), self: { playerId: 'me', rank: 5, score: 10 } });
  assert.equal(lower.self.rank, 5);
  const inTop = topRows({ entries: [{ playerId: 'me', rank: 1 }, { playerId: 'b', rank: 2 }], self: { playerId: 'me', rank: 1 } });
  assert.equal(inTop.self, null, 'already in the top three');
  assert.equal(topRows(board(0)).rows.length, 0);
});

test('results standings: the top three are pinned, then the pilot or the next row', () => {
  const entries = board(10).entries;
  assert.deepEqual(standingsWindow(entries, null).map(e => e.rank), [1, 2, 3, 4]);
  assert.deepEqual(standingsWindow(entries, 'p0').map(e => e.rank), [1, 2, 3, 4]);
  assert.deepEqual(standingsWindow(entries, 'p2').map(e => e.rank), [1, 2, 3, 4]);
  assert.deepEqual(standingsWindow(entries, 'p3').map(e => e.rank), [1, 2, 3, 4]);
  assert.deepEqual(standingsWindow(entries, 'p5').map(e => e.rank), [1, 2, 3, 6]);
  assert.deepEqual(standingsWindow(entries, 'p9').map(e => e.rank), [1, 2, 3, 10]);
  assert.deepEqual(standingsWindow(entries, 'p6', 6).map(e => e.rank), [1, 2, 3, 6, 7, 8]);
  assert.deepEqual(standingsWindow(entries, 'p9', 6).map(e => e.rank), [1, 2, 3, 8, 9, 10]);
  assert.deepEqual(standingsWindow(entries.slice(0, 2), 'p1').map(e => e.rank), [1, 2]);
  assert.deepEqual(standingsWindow(undefined, 'p1'), []);
});

test('the Daily card has four states', () => {
  assert.equal(dailyCardState({ ranked: true, offered: true }), 'available');
  assert.equal(dailyCardState({ ranked: true, offered: false }), 'used');
  assert.equal(dailyCardState({ casual: true }), 'locked');
  assert.equal(dailyCardState({}), 'unavailable');
  for (const state of ['available', 'used', 'locked', 'unavailable']) assert.ok(DAILY_NOTES[state]);
});

test('the bank chip shows the bank only once the hangar has read it', () => {
  assert.equal(bankChip(null), null);
  assert.equal(bankChip({ canBuy: false, balance: 500 }), null, 'casual sessions have no bank here');
  assert.equal(bankChip({ canBuy: true, balance: null }), null);
  assert.deepEqual(bankChip({ canBuy: true, balance: 4500000 }), { text: '4,500,000', label: 'Bank balance: 4,500,000 Acosmicoins' });
  assert.equal(bankChip({ canBuy: true, balance: 1 }).label, 'Bank balance: 1 Acosmicoin');
  assert.equal(bankChip({ canBuy: true, balance: 0 }).text, '0');
});

test('pause: a scored Daily keeps its no-restart rule and its forfeit warning', () => {
  const free = pauseModel({ ship: 2, time: 18.7, score: 2520.9 });
  assert.deepEqual(free, { eyebrow: 'Free flight · Glacier', stats: '0:18 flown · 2,520 points', restart: true, warning: '' });
  const daily = pauseModel({ daily: true, ship: 1, time: 75, score: 0 });
  assert.equal(daily.restart, false);
  assert.equal(daily.warning, DAILY_FORFEIT);
  assert.equal(daily.eyebrow, 'Daily Challenge · Kestrel');
  assert.equal(modeName(false), 'Free flight');
});

test('results tiles come from the flight’s own numbers', () => {
  const tiles = resultTiles({ survival: 102.04, nearMisses: 1200, chain: 11, shards: 37 });
  assert.deepEqual(tiles.map(t => t.value), ['102.0 s', '1,200', '11×', '37']);
  assert.equal(tilesText(tiles), 'Survived 102.0 s · Near-misses 1,200 · Longest chain 11× · Shards 37');
  assert.deepEqual(resultTiles().map(t => t.value), ['0.0 s', '0', '0×', '0']);
});
