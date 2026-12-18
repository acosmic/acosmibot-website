// Ship purchases: hangar parsing, the flyable-ship rule, every card state of the Buy
// flow, error outcomes, and the dev mock server's ship routes (which mirror the API).
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyHangar, withServer, owns, flyableShip, shortfall, coins, startBuy, afterCheck, confirmBuy, afterPurchase, cardModel, lockedLabel, DEPOSIT_COMMAND } from './ship-shop.mjs';
import { createMockServer, MOCK_SHIP_PRICE } from './dev-tools.mjs';
import { flightError } from './errors.mjs';
import { ENGINE_VERSION } from './flight-setup.mjs';

const PRICE = 1_000_000;
const ready = (balance, owned = [], extra = {}) => withServer(emptyHangar({ canBuy: true }), { owned: [0, ...owned], price: PRICE, balance, ...extra });
const labels = model => model.actions.map(a => a.label);

test('coins always name Acosmicoins with grouped digits', () => {
  assert.equal(coins(1_000_000), '1,000,000 Acosmicoins');
  assert.equal(coins(0), '0 Acosmicoins');
  assert.equal(coins(-5), '0 Acosmicoins');
  assert.equal(DEPOSIT_COMMAND, '/bank deposit');
});

test('the hangar trusts only well-formed server values and always owns the Wayfarer', () => {
  const start = emptyHangar();
  assert.equal(start.status, 'unknown'); assert.deepEqual([...start.owned], [0]); assert.equal(start.price, null); assert.equal(start.canBuy, false);
  const hangar = ready(2_500_000, [2]);
  assert.deepEqual([...hangar.owned].sort(), [0, 2]); assert.equal(hangar.price, PRICE); assert.equal(hangar.balance, 2_500_000); assert.equal(hangar.status, 'ready');
  // A malformed reply never unlocks anything or invents a price.
  for (const bad of [{ owned: [9] }, { owned: ['1'] }, { owned: 'all' }, { price: -1 }, { price: 1.5 }, { balance: -3 }, null, 'x']) {
    const next = withServer(hangar, bad);
    assert.deepEqual([...next.owned].sort(), [0, 2]); assert.equal(next.price, PRICE); assert.equal(next.balance, 2_500_000);
  }
  assert.deepEqual([...withServer(start, { owned: [3] }).owned].sort(), [0, 3]);
});

test('a flight flies the saved ship only when it is owned; otherwise the Wayfarer', () => {
  const casual = emptyHangar();
  for (const saved of [0, 1, 2, 3, 99, -1, null]) assert.equal(flyableShip(casual, saved), 0);
  const hangar = ready(0, [3]);
  assert.equal(flyableShip(hangar, 3), 3); assert.equal(flyableShip(hangar, 1), 0); assert.equal(flyableShip(hangar, 0), 0);
  assert.equal(owns(hangar, 0), true); assert.equal(owns(hangar, 2), false); assert.equal(owns(undefined, 0), true);
  assert.equal(shortfall(ready(250_000)), 750_000); assert.equal(shortfall(ready(3_000_000)), 0); assert.equal(shortfall(emptyHangar()), null);
});

test('owned cards are equippable; the equipped one is tagged', () => {
  const hangar = ready(0, [1]);
  const equipped = cardModel(1, { hangar, equipped: 1, flow: null });
  assert.equal(equipped.owned, true); assert.equal(equipped.equipped, true); assert.equal(equipped.tag, 'EQUIPPED'); assert.deepEqual(equipped.actions, []);
  const other = cardModel(0, { hangar, equipped: 1, flow: null });
  assert.equal(other.owned, true); assert.equal(other.equipped, false); assert.equal(other.tag, '');
});

test('a locked card shows its lock and the server price with a Buy button', () => {
  const model = cardModel(2, { hangar: ready(5_000_000), equipped: 0, flow: null });
  assert.equal(model.locked, true); assert.equal(model.tag, 'LOCKED'); assert.equal(model.text, '1,000,000 Acosmicoins');
  assert.deepEqual(labels(model), ['Buy']); assert.equal(model.actions[0].aria, 'Buy Glacier for 1,000,000 Acosmicoins');
  assert.match(lockedLabel('Glacier. Stays cool.', model), /^Glacier\. Stays cool\. Locked\. 1,000,000 Acosmicoins\.$/);
});

test('a locked card waits for the hangar and offers a retry when it failed', () => {
  const loading = cardModel(1, { hangar: { ...emptyHangar({ canBuy: true }), status: 'loading' }, equipped: 0, flow: null });
  assert.equal(loading.busy, true); assert.deepEqual(loading.actions, []); assert.match(loading.text, /Checking your hangar/);
  const failed = cardModel(1, { hangar: { ...emptyHangar({ canBuy: true }), status: 'error' }, equipped: 0, flow: null });
  assert.deepEqual(failed.actions.map(a => a.id), ['reload']); assert.equal(failed.text, 'Hangar unavailable');
});

test('casual sessions show locks but never offer a purchase', () => {
  const model = cardModel(3, { hangar: emptyHangar({ canBuy: false }), equipped: 0, flow: null });
  assert.equal(model.locked, true); assert.deepEqual(model.actions, []); assert.match(model.detail, /Acosmibot is in this server/);
});

test('Buy re-reads the bank, then asks to confirm the exact spend', () => {
  let flow = startBuy(1);
  const checking = cardModel(1, { hangar: ready(2_400_000), equipped: 0, flow });
  assert.equal(checking.busy, true); assert.deepEqual(checking.actions.map(a => a.id), ['cancel']);
  // Only one card is in the flow; the others keep their Buy button.
  assert.deepEqual(labels(cardModel(2, { hangar: ready(2_400_000), equipped: 0, flow })), ['Buy']);
  flow = afterCheck(flow, ready(2_400_000));
  assert.equal(flow.step, 'confirm');
  const confirm = cardModel(1, { hangar: ready(2_400_000), equipped: 0, flow });
  assert.deepEqual(labels(confirm), ['Spend 1,000,000 Acosmicoins', 'Cancel']);
  assert.equal(confirm.text, 'Bank: 2,400,000 Acosmicoins'); assert.match(confirm.detail, /After buying: 1,400,000 Acosmicoins/);
  assert.match(confirm.detail, /from your bank, not your server wallet/);
  flow = confirmBuy(flow);
  const buying = cardModel(1, { hangar: ready(2_400_000), equipped: 0, flow });
  assert.equal(buying.step, 'buying'); assert.equal(buying.busy, true); assert.ok(buying.actions.every(a => a.disabled));
  assert.equal(confirmBuy(startBuy(1)).step, 'checking'); // Spend is ignored until the confirm step
});

test('a short balance says how many more Acosmicoins and names the deposit command', () => {
  const flow = afterCheck(startBuy(3), ready(250_000));
  assert.equal(flow.step, 'short');
  const model = cardModel(3, { hangar: ready(250_000), equipped: 0, flow });
  assert.equal(model.text, 'You need 750,000 Acosmicoins more');
  assert.match(model.detail, /Bank: 250,000 Acosmicoins/); assert.match(model.detail, /\/bank deposit/); assert.match(model.detail, /server wallet/);
  assert.deepEqual(model.actions.map(a => a.id), ['recheck', 'cancel']);
});

test('the bank check ends the flow when the ship turned out to be owned, and errors when unreadable', () => {
  assert.equal(afterCheck(startBuy(2), ready(0, [2])), null);
  const error = afterCheck(startBuy(2), { ...emptyHangar({ canBuy: true }), status: 'ready' });
  assert.equal(error.step, 'error'); assert.equal(error.retry, 'check');
  assert.deepEqual(cardModel(2, { hangar: emptyHangar({ canBuy: true }), equipped: 0, flow: error }).actions.map(a => a.id), ['recheck', 'cancel']);
});

test('a purchase or an "already owned" reply unlocks and equips; nothing else does', () => {
  const flow = { ship: 2, step: 'buying' };
  for (const result of ['purchased', 'already_owned']) {
    const outcome = afterPurchase(flow, ready(2_000_000), { ok: true, body: { result, ship: 2, owned: [0, 2], price: PRICE, balance: 1_000_000 } });
    assert.equal(outcome.flow, null); assert.equal(outcome.equip, 2); assert.equal(outcome.hangar.balance, 1_000_000);
    assert.equal(owns(outcome.hangar, 2), true); assert.equal(outcome.announce, 'Glacier unlocked and equipped.');
  }
  const odd = afterPurchase(flow, ready(2_000_000), { ok: true, body: { owned: [0] } });
  assert.equal(odd.equip, null); assert.equal(odd.flow.step, 'error'); assert.match(odd.flow.message, /never charged twice/);
});

test('purchase failures leave the card locked with a clear next step', async () => {
  const flow = { ship: 1, step: 'buying' };
  const err = async (status, body) => flightError({ status, json: async () => body });
  const short = afterPurchase(flow, ready(2_000_000), { ok: false, error: await err(409, { code: 'insufficient_funds', balance: 400_000, price: PRICE, owned: [0] }) });
  assert.equal(short.flow.step, 'short'); assert.equal(short.hangar.balance, 400_000); assert.equal(short.equip, null);
  const cases = [[429, 'rate_limited', /wait a minute/i], [409, 'invalid_version', /reopen the Activity/], [401, 'session_expired', /Reconnect to Discord/],
    [503, 'unavailable', /never charged twice/], [504, '', /never charged twice/]];
  for (const [status, code, message] of cases) {
    const outcome = afterPurchase(flow, ready(2_000_000), { ok: false, error: await err(status, { code }) });
    assert.equal(outcome.flow.step, 'error', code); assert.match(outcome.flow.message, message, code); assert.equal(outcome.flow.retry, 'buy');
    assert.equal(owns(outcome.hangar, 1), false);
    const model = cardModel(1, { hangar: outcome.hangar, equipped: 0, flow: outcome.flow });
    assert.deepEqual(model.actions.map(a => a.id), ['retry', 'cancel']);
  }
  // A timeout (no HTTP status) is treated like an outage: retry is safe.
  const timeout = afterPurchase(flow, ready(2_000_000), { ok: false, error: new Error('The request timed out.') });
  assert.match(timeout.flow.message, /never charged twice/);
});

test('every word about money says Acosmicoins', () => {
  const hangar = ready(250_000);
  const texts = [cardModel(1, { hangar: ready(5_000_000), equipped: 0, flow: null }),
    cardModel(1, { hangar: ready(5_000_000), equipped: 0, flow: { ship: 1, step: 'confirm' } }),
    cardModel(1, { hangar, equipped: 0, flow: { ship: 1, step: 'short' } })]
    .flatMap(m => [m.text, m.detail, ...m.actions.map(a => a.label), ...m.actions.map(a => a.aria)]).join(' ');
  assert.doesNotMatch(texts.replace(/Acosmicoins/g, ''), /\bcoins?\b/i);
  assert.match(texts, /Acosmicoins/);
});

test('flight errors carry their parsed body', async () => {
  const error = await flightError({ status: 409, json: async () => ({ code: 'ship_locked', error: 'x' }) });
  assert.equal(error.code, 'ship_locked'); assert.match(error.message, /locked/); assert.deepEqual(error.body, { code: 'ship_locked', error: 'x' });
});

// ---- The dev mock server mirrors the API's ship rules ----
const call = async (server, method, path, body) => { const r = await server.route(method, path, body); return { status: r.status, body: await r.json() }; };

test('mock hangar: buy once, repeat is already owned, short balance is refused', async () => {
  const server = createMockServer({ balance: 1_500_000, course: null });
  assert.equal(MOCK_SHIP_PRICE, PRICE);
  assert.deepEqual((await call(server, 'GET', '/ships')).body, { owned: [0], purchasable: [1, 2, 3], price: PRICE, balance: 1_500_000 });
  const bought = await call(server, 'POST', '/ships/purchase', { ship: 2, version: ENGINE_VERSION });
  assert.equal(bought.status, 200); assert.equal(bought.body.result, 'purchased'); assert.deepEqual(bought.body.owned, [0, 2]); assert.equal(bought.body.balance, 500_000);
  const again = await call(server, 'POST', '/ships/purchase', { ship: 2, version: ENGINE_VERSION });
  assert.equal(again.body.result, 'already_owned'); assert.equal(again.body.balance, 500_000);
  const short = await call(server, 'POST', '/ships/purchase', { ship: 3, version: ENGINE_VERSION });
  assert.equal(short.status, 409); assert.equal(short.body.code, 'insufficient_funds'); assert.equal(short.body.shortfall, 500_000);
  for (const ship of [0, 4, '1']) assert.equal((await call(server, 'POST', '/ships/purchase', { ship, version: ENGINE_VERSION })).status, 400);
  assert.equal(server.state.purchases, 1);
});

test('mock tickets: locked ships are refused, owned ships fly, the Daily ignores ownership', async () => {
  const server = createMockServer({ balance: 0, owned: [3], course: null });
  assert.equal((await call(server, 'POST', '/runs', { version: ENGINE_VERSION, ship: 1 })).body.code, 'ship_locked');
  assert.equal((await call(server, 'POST', '/runs', { version: ENGINE_VERSION, ship: 3 })).body.seed & 3, 3);
  assert.equal((await call(server, 'POST', '/runs', { version: ENGINE_VERSION, ship: 0 })).body.seed & 3, 0);
  assert.equal((await call(server, 'POST', '/runs', { version: ENGINE_VERSION, mode: 'daily' })).status, 200);
});

test('mock timeout: the debit lands, the reply is lost, a retry reports already owned without a second debit', async () => {
  const server = createMockServer({ balance: 3_000_000, shipFail: 'timeout', course: null });
  assert.equal((await call(server, 'POST', '/ships/purchase', { ship: 1, version: ENGINE_VERSION })).status, 504);
  const retry = await call(server, 'POST', '/ships/purchase', { ship: 1, version: ENGINE_VERSION });
  assert.equal(retry.body.result, 'already_owned'); assert.equal(retry.body.balance, 2_000_000); assert.equal(server.state.purchases, 1);
});
