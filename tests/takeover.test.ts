import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TAKEOVER_DURATION_DEFAULT,
  TAKEOVER_ENABLED_DEFAULT,
  TAKEOVER_PRICE_DEFAULT,
  normalizeTakeoverDuration,
  normalizeTakeoverEnabled,
  normalizeTakeoverExcluded,
  normalizeTakeoverPrice,
  setTakeoverPickable,
  takeoverChoices,
  takeoverErrors,
} from '../src/features/ai/takeover.ts';

test('saved price and length are bounded with the contract defaults', () => {
  assert.equal(TAKEOVER_PRICE_DEFAULT, 1000);
  assert.equal(TAKEOVER_DURATION_DEFAULT, 30);
  assert.equal(normalizeTakeoverPrice(undefined), 1000);
  assert.equal(normalizeTakeoverPrice('abc'), 1000);
  assert.equal(normalizeTakeoverPrice(-5), 0);
  assert.equal(normalizeTakeoverPrice(2_000_000_000), 1_000_000_000);
  assert.equal(normalizeTakeoverPrice('250'), 250);
  assert.equal(normalizeTakeoverDuration(null), 30);
  assert.equal(normalizeTakeoverDuration(1), 5);
  assert.equal(normalizeTakeoverDuration(99_999), 10_080);
  assert.equal(normalizeTakeoverDuration(12.9), 12);
});

test('takeovers are on unless the saved switch says off', () => {
  assert.equal(TAKEOVER_ENABLED_DEFAULT, true);
  assert.equal(normalizeTakeoverEnabled(undefined), true);
  assert.equal(normalizeTakeoverEnabled(null), true);
  assert.equal(normalizeTakeoverEnabled('false'), true);
  assert.equal(normalizeTakeoverEnabled(false), false);
  assert.equal(normalizeTakeoverEnabled(true), true);
});

test('form validation matches the ranges and only applies while takeovers are on', () => {
  const form = (price: number, duration: number, on = true) =>
    ({ personality_takeover_enabled: on, takeover_price_acosmicoins: price, takeover_duration_minutes: duration });
  assert.deepEqual(takeoverErrors(form(0, 5)), {});
  assert.deepEqual(takeoverErrors(form(1_000_000_000, 10_080)), {});
  assert.ok(takeoverErrors(form(-1, 30)).price);
  assert.ok(takeoverErrors(form(1_000_000_001, 30)).price);
  assert.ok(takeoverErrors(form(2.5, 30)).price);
  assert.ok(takeoverErrors(form(500, 4)).duration);
  assert.ok(takeoverErrors(form(500, 10_081)).duration);
  assert.deepEqual(takeoverErrors(form(-1, 4, false)), {});
});

test('excluded ids stay unique strings and never include Acosmibot', () => {
  assert.deepEqual(normalizeTakeoverExcluded(['cowboy', ' cowboy ', 'default', '', 3, null, 'pirate']), ['cowboy', 'pirate']);
  assert.deepEqual(normalizeTakeoverExcluded('cowboy'), []);
});

test('ticking and unticking a personality edits the exclusion list', () => {
  assert.deepEqual(setTakeoverPickable([], 'cowboy', false), ['cowboy']);
  assert.deepEqual(setTakeoverPickable(['cowboy'], 'cowboy', false), ['cowboy']);
  assert.deepEqual(setTakeoverPickable(['cowboy', 'pirate'], 'cowboy', true), ['pirate']);
  assert.deepEqual(setTakeoverPickable([], 'default', false), []);
});

test('Acosmibot’s own voice is never a takeover choice', () => {
  const people = [{ id: 'default' }, { id: 'cowboy' }, { id: 'custom-1' }] as any;
  assert.deepEqual(takeoverChoices(people).map((item: { id: string }) => item.id), ['cowboy', 'custom-1']);
});
