import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { amountChars, dayKey, describeDay, formatTime, groupByDay } from '../src/features/twitch/shared/ui/days.ts';
import { mergeActivity, type ActivityLine } from '../src/features/twitch/shared/ui/activity.ts';
import { describeFilter, logActionTone, type ModerationSettings } from '../src/features/twitch/moderation/model.ts';

const read = (path: string) => readFileSync(new URL(`../src/features/twitch/${path}`, import.meta.url), 'utf8');
// Local-time constructors keep these independent of the machine's time zone.
const at = (month: number, day: number, hour = 12, minute = 0, year = 2026) => new Date(year, month - 1, day, hour, minute);
const NOW = at(12, 24, 16, 30).getTime();

// ── day headings and grouping ─────────────────────────────────────────────
test('a log day is named Today, Yesterday or by its date', () => {
  assert.deepEqual(describeDay(at(12, 24, 0, 1), NOW, 'en-US'), { label: 'Today', detail: 'Thursday, December 24' });
  assert.deepEqual(describeDay(at(12, 23, 23, 59), NOW, 'en-US'), { label: 'Yesterday', detail: 'Wednesday, December 23' });
  assert.deepEqual(describeDay(at(12, 22), NOW, 'en-US'), { label: 'Tuesday, December 22', detail: null });
  assert.equal(describeDay(at(12, 31, 12, 0, 2025), NOW, 'en-US').label, 'Wednesday, December 31, 2025');
  assert.equal(describeDay(null, NOW).label, 'Unknown date');
});

test('yesterday stays yesterday across a clock change', () => {
  // US clocks go back on November 1, 2026, so that local day has 25 hours.
  assert.equal(describeDay(at(11, 1, 0, 30), at(11, 2, 0, 5).getTime(), 'en-US').label, 'Yesterday');
  assert.equal(describeDay(at(3, 8, 0, 30), at(3, 9, 0, 5).getTime(), 'en-US').label, 'Yesterday');
});

test('rows are grouped by local day in the order they came', () => {
  const rows = [at(12, 24, 9), at(12, 24, 0, 5), at(12, 23, 23, 55), at(12, 21)].map((date, id) => ({ id, date }));
  const groups = groupByDay(rows, (row) => row.date);
  assert.deepEqual(groups.map((group) => [group.key, group.items.map((row) => row.id)]), [
    ['2026-12-24', [0, 1]], ['2026-12-23', [2]], ['2026-12-21', [3]],
  ]);
  assert.deepEqual(groupByDay([], () => null), []);
  assert.equal(dayKey('not a date'), '');
});

test('a log row shows only its time', () => {
  assert.match(formatTime(at(12, 24, 16, 24), 'en-US'), /^4:24\sPM$/);
  assert.equal(formatTime(null), '');
});

// ── number fields ─────────────────────────────────────────────────────────
test('a number field is as wide as the largest value it accepts', () => {
  assert.equal(amountChars(1, 30), 2);          // keep messages for 1 to 30 days
  assert.equal(amountChars(1, 5), 2);           // never narrower than two digits
  assert.equal(amountChars(0, 1_000_000), 7);
  assert.equal(amountChars(1, 10, 0.1), 4);     // 10.5
  assert.equal(amountChars(-100, 100), 4);      // -100
});

// ── activity ──────────────────────────────────────────────────────────────
const line = (key: string, text: string, time: string, actor: string | null = 'Nova'): ActivityLine =>
  ({ key, type: 'follow', actor, text, message: null, at: time });

test('a live event is not shown again once a refresh has stored it', () => {
  const live = [line('feed-9', 'followed', '2026-12-24T10:00:01Z'), line('feed-8', 'raided with 5 viewers', '2026-12-24T09:59:00Z')];
  const stored = [line('row-41', 'followed', '2026-12-24T10:00:00Z')];
  assert.deepEqual(mergeActivity(live, stored).map((item) => item.key), ['feed-8', 'row-41']);
  // The same viewer doing it again later is a new event.
  const later = [line('feed-10', 'followed', '2026-12-24T11:00:00Z')];
  assert.deepEqual(mergeActivity(later, stored).map((item) => item.key), ['feed-10', 'row-41']);
});

// ── moderation wording ────────────────────────────────────────────────────
test('closed filter rows say what the filter allows', () => {
  const form = {
    links: { allowlist: ['twitch.tv'] }, caps: { max_percent: 70 }, emotes: { max_emotes: 12 }, mentions: { max_mentions: 5 },
  } as unknown as ModerationSettings;
  assert.equal(describeFilter('links', form), '1 allowed domain');
  assert.equal(describeFilter('caps', form), 'Over 70% capitals');
  assert.equal(describeFilter('emotes', form), 'Over 12 emotes');
  assert.equal(describeFilter('mentions', form), 'Over 5 people');
});

test('bans stand out, routine deletions do not', () => {
  assert.equal(logActionTone('ban'), 'error');
  assert.equal(logActionTone('timeout'), 'warning');
  assert.equal(logActionTone('delete'), 'neutral');
  assert.equal(logActionTone('shield_off'), 'neutral');
});

// ── regressions that live in components ───────────────────────────────────
test('a failed background refresh does not replace a page that has loaded', () => {
  assert.match(read('shared/ui/SectionPage.tsx'), /query\.isLoadingError === false/);
  assert.match(read('shell/TwitchDashboardShell.tsx'), /summary\.isError && \(unavailable \|\| !channel\)/);
});

test('the song player stays mounted while other tabs are open', () => {
  const page = read('song-requests/SongRequestsPage.tsx');
  assert.ok(page.indexOf('<PlayerPanel') < page.indexOf('<Tabs'), 'the player must sit outside the tab panels');
});

test('lists typed one per line keep the text being typed', () => {
  const settings = read('games/SettingsTab.tsx');
  assert.match(settings, /const \[text, setText\] = useState\(saved\)/);
  assert.doesNotMatch(settings, /<textarea[^>]*value=\{listText\(/);
});

test('chat, moderation and activity logs group by day instead of repeating the date', () => {
  for (const path of ['moderation/ChatLogPage.tsx', 'moderation/ModLogPage.tsx', 'overlays/ActivityPage.tsx', 'games/RoundsTab.tsx', 'song-requests/HistoryPanel.tsx']) {
    const source = read(path);
    assert.match(source, /<DayLog/, path);
    assert.doesNotMatch(source, /header: 'When'/, path);
  }
});
