// Review fixes: the Daily forecast across 00:00 UTC, the two kinds of finish,
// and the engine version / hash check before any ranked request.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRun, describeCourse, step } from './sim.mjs';
import { createForecastStore, freshForecast } from './daily-card.mjs';
import { eventFeedback } from './course-events.mjs';
import { completeDescription, resultHeading, completed } from './flight-results.mjs';
import { ENGINE_VERSION, dailyFlags, engineMismatch } from './flight-setup.mjs';
import { errorText, flightError } from './errors.mjs';
import { createMockServer, lobbyCourse } from './dev-tools.mjs';

const THU = Date.UTC(2026, 11, 17, 23, 59, 30), FRI = Date.UTC(2026, 11, 18, 0, 0, 30); // Thursday, then Friday (UTC)
const thursdayCourse = lobbyCourse(describeCourse(7, dailyFlags(3)));

test('a forecast is shown only on its own UTC day and weekday', () => {
  assert.equal(freshForecast(thursdayCourse, '2026-12-17', THU), thursdayCourse);
  assert.equal(freshForecast(thursdayCourse, '2026-12-17', FRI), null);
  // Even with a matching day label, a course for another weekday is never shown.
  assert.equal(freshForecast(thursdayCourse, '2026-12-18', FRI), null);
  assert.equal(freshForecast(null, '2026-12-17', THU), null);
});

test('crossing 00:00 UTC drops yesterday’s forecast at once and asks for today’s once', () => {
  let now = THU, asked = 0;
  const store = createForecastStore({ now: () => now, refresh: () => { asked++; } });
  assert.equal(store.tick(), false, 'nothing to roll over before a forecast arrives');
  store.set(thursdayCourse, '2026-12-17');
  assert.equal(store.current, thursdayCourse);
  assert.equal(store.tick(), false); assert.equal(asked, 0);
  now = FRI;
  assert.equal(store.current, null, 'stale even before the timer runs');
  assert.equal(store.tick(), true); assert.equal(asked, 1);
  assert.equal(store.tick(), false); assert.equal(asked, 1, 'one request per new day');
  const fridayCourse = lobbyCourse(describeCourse(8, dailyFlags(4)));
  store.set(fridayCourse); // /daily answered: today's course
  assert.equal(store.current, fridayCourse);
  // The server can send no course; the card then shows the Daily without a forecast.
  store.set(null); assert.equal(store.current, null);
});

// Keep the pilot alive and cool so a flight reaches its natural end.
function flyToEnd(seed, override) {
  const s = createRun(seed, 0, override); let finish = null;
  while (s.alive) { s.radius = .9; s.velocity = 0; s.heat = 0; s.phase = 1; step(s, {}); finish ??= s.events.find(e => e.type === 'finish'); }
  return { s, finish };
}

test('a sprint finish keeps its bonus copy', () => {
  const { s, finish } = flyToEnd(2, { format: 'sprint', anomalies: [] });
  assert.ok(completed(s)); assert.ok(finish.bonus > 0);
  const fb = eventFeedback(finish, s);
  assert.match(fb.toast.text, /^SPRINT COMPLETE · \+\d/);
  assert.equal(resultHeading(s, 'ORBIT LOST'), 'SPRINT COMPLETE');
  assert.match(completeDescription(s, { finishBonus: finish.bonus }), /^Three minutes flown to the end\. Finish bonus \+/);
});

test('the ten-minute flight limit has its own copy and never says +0', () => {
  const { s, finish } = flyToEnd(3, { format: 'endless', anomalies: [] });
  assert.ok(completed(s)); assert.equal(s.tick, 36000); assert.equal(finish.bonus, 0);
  const fb = eventFeedback(finish, s);
  assert.equal(fb.toast.text, 'TEN MINUTES · FLIGHT COMPLETE');
  assert.doesNotMatch(`${fb.toast.text} ${fb.announce}`, /SPRINT|\+0|Sprint/);
  assert.equal(resultHeading(s, 'ORBIT LOST'), 'TEN MINUTES FLOWN');
  const text = completeDescription(s, { finishBonus: 0 });
  assert.match(text, /flight limit/); assert.doesNotMatch(text, /Three minutes|\+0|bonus/);
});

test('engine mismatch: version or hash differs; missing fields are not a mismatch', () => {
  assert.equal(engineMismatch({ version: ENGINE_VERSION }), null);
  assert.equal(engineMismatch({ version: 'event-horizon-v14' }), 'version');
  assert.equal(engineMismatch({ version: ENGINE_VERSION, engineHash: 'b'.repeat(64) }, { hash: 'a'.repeat(64) }), 'engine');
  assert.equal(engineMismatch({ version: ENGINE_VERSION, engineHash: 'a'.repeat(64) }, { hash: 'a'.repeat(64) }), null);
  // Node tests have no build-time hash; an API without engineHash is not blocked.
  assert.equal(engineMismatch({ version: ENGINE_VERSION, engineHash: 'x' }, { hash: null }), null);
  assert.equal(engineMismatch({}), null); assert.equal(engineMismatch(null), null);
});

test('the server’s invalid_version 409 reads as a clear update message', async () => {
  const error = await flightError({ status: 409, json: async () => ({ code: 'invalid_version', error: 'Close and reopen the Activity to load the latest flight rules.' }) });
  assert.equal(error.message, errorText('invalid_version'));
  assert.match(error.message, /updated.*reopen the Activity/i);
});

test('mock /config reports the configured version; a version mismatch is caught before any ticket', async () => {
  const server = createMockServer({ configVersion: 'event-horizon-v14' });
  const config = await (await server.route('GET', '/config')).json();
  assert.equal(engineMismatch(config), 'version');
  assert.equal(server.state.dailyUsed, false, 'no Daily attempt is touched by the check');
  assert.equal(engineMismatch(await (await createMockServer().route('GET', '/config')).json()), null);
});
