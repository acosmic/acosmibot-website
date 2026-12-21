import test from 'node:test';
import assert from 'node:assert/strict';
import { createCountdown, belowShip, COUNTDOWN_SECONDS } from './launch-countdown.mjs';

function clock() {
  const pending = new Map(); let id = 0;
  return { setTimer: (fn, ms) => { pending.set(++id, [fn, ms]); return id; }, clearTimer: key => pending.delete(key),
    run() { const [[key, [fn]]] = pending; pending.delete(key); fn(); }, get size() { return pending.size; }, delays: () => [...pending.values()].map(p => p[1]) };
}

test('the countdown says 3, 2, 1 a second apart, then starts the flight once', () => {
  const c = clock(), said = [];
  const count = createCountdown({ onTick: n => said.push(n), onGo: () => said.push('go'), ...c });
  assert.equal(COUNTDOWN_SECONDS, 3);
  assert.equal(count.start(), true);
  assert.deepEqual(said, [3]); assert.deepEqual(c.delays(), [1000]); assert.equal(count.running, true);
  assert.equal(count.start(), false, 'a second press during the count changes nothing');
  assert.deepEqual(said, [3]); assert.equal(c.size, 1);
  c.run(); c.run(); assert.deepEqual(said, [3, 2, 1]); assert.equal(count.running, true);
  c.run(); assert.deepEqual(said, [3, 2, 1, 'go']); assert.equal(count.running, false); assert.equal(c.size, 0);
  assert.equal(count.start(), true, 'the next flight counts again');
});

test('cancelling the countdown never starts the flight', () => {
  const c = clock(), said = [];
  const count = createCountdown({ onTick: n => said.push(n), onGo: () => said.push('go'), ...c });
  assert.equal(count.cancel(), false);
  count.start(); c.run();
  assert.equal(count.cancel(), true); assert.equal(c.size, 0); assert.equal(count.running, false);
  assert.deepEqual(said, [3, 2]);
  count.start(); assert.deepEqual(said, [3, 2, 3], 'a cancelled count starts over from 3');
});

test('the card sits under the ship and stays on screen', () => {
  assert.equal(belowShip({ shipY: 180, shipSize: 84, areaHeight: 800, boxHeight: 300 }), Math.round(180 + 84 * .62 + 14));
  // A short window: the card is kept inside the flight area instead of running off it.
  assert.equal(belowShip({ shipY: 150, shipSize: 60, areaHeight: 420, boxHeight: 300 }), 110);
  assert.equal(belowShip({ shipY: 150, shipSize: 60, areaHeight: 280, boxHeight: 300 }), 10);
});
