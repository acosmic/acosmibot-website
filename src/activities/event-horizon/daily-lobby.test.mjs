import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyOffered, attemptedFromAuth, utcDay } from './daily-lobby.mjs';

const NOON = Date.UTC(2026, 10, 30, 12);
test('the Daily is offered until today is used, then returns at 00:00 UTC', () => {
  assert.equal(utcDay(NOON), '2026-11-30');
  assert.equal(dailyOffered({ ranked: true, casual: false, attemptedDay: null, now: NOON }), true);
  assert.equal(dailyOffered({ ranked: true, casual: false, attemptedDay: '2026-11-30', now: NOON }), false);
  assert.equal(dailyOffered({ ranked: true, casual: false, attemptedDay: '2026-11-30', now: Date.UTC(2026, 11, 1, 0, 0, 1) }), true);
});
test('casual play, watching and missing ranked sessions never offer the Daily', () => {
  for (const state of [{ ranked: false, casual: false }, { ranked: true, casual: true }, { ranked: true, casual: false, watching: true }])
    assert.equal(dailyOffered({ ...state, now: NOON }), false);
});
test('auth status marks only an attempted day as used', () => {
  assert.equal(attemptedFromAuth({ challengeDate: '2026-11-30', attempted: true }), '2026-11-30');
  assert.equal(attemptedFromAuth({ challengeDate: '2026-11-30', attempted: false }), null);
  assert.equal(attemptedFromAuth(undefined), null);
  assert.equal(attemptedFromAuth({ attempted: 'yes', challengeDate: '2026-11-30' }), null);
});
