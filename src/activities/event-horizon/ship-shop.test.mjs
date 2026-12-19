// Ship purchases: hangar parsing, the flyable-ship rule, every card state of the Buy
// flow, error outcomes, and the dev mock server's ship routes (which mirror the API).
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyHangar, withServer, owns, flyableShip, shortfall, coins, startBuy, afterCheck, confirmBuy, afterPurchase, cardModel, lockedLabel, DEPOSIT_COMMAND,
  priceOf, purchaseRequest, PRICE_CHANGED } from './ship-shop.mjs';
import { createMockServer, MOCK_SHIP_PRICES, MOCK_LEGACY_PRICE } from './dev-tools.mjs';
import { flightError } from './errors.mjs';
import { ENGINE_VERSION } from './flight-setup.mjs';

const PRICE = 1_000_000, WRAITH = 3_000_000;
// GET /ships as the API sends it: per-ship prices keyed by id string, plus the legacy flat price.
const PRICES = { 1: PRICE, 2: PRICE, 3: WRAITH };
const SERVER_PRICES = { 1: PRICE, 2: PRICE, 3: WRAITH };
const ready = (balance, owned = [], extra = {}) => withServer(emptyHangar({ canBuy: true }),
  { owned: [0, ...owned], purchasable: [1, 2, 3], prices: { '1': PRICE, '2': PRICE, '3': WRAITH }, price: PRICE, balance, ...extra });
const labels = model => model.actions.map(a => a.label);

test('coins always name Acosmicoins with grouped digits', () => {
  assert.equal(coins(1_000_000), '1,000,000 Acosmicoins');
  assert.equal(coins(3_000_000), '3,000,000 Acosmicoins');
  assert.equal(coins(0), '0 Acosmicoins');
  assert.equal(coins(1), '1 Acosmicoin');
  assert.equal(coins(-5), '0 Acosmicoins');
  assert.equal(DEPOSIT_COMMAND, '/bank deposit');
});

test('the hangar trusts only well-formed server values and always owns the Wayfarer', () => {
  const start = emptyHangar();
  assert.equal(start.status, 'unknown'); assert.deepEqual([...start.owned], [0]); assert.deepEqual(start.prices, {}); assert.equal(start.canBuy, false);
  const hangar = ready(2_500_000, [2]);
  assert.deepEqual([...hangar.owned].sort(), [0, 2]); assert.deepEqual({ ...hangar.prices }, SERVER_PRICES); assert.equal(hangar.balance, 2_500_000); assert.equal(hangar.status, 'ready');
  assert.deepEqual([1, 2, 3].map(id => priceOf(hangar, id)), [PRICE, PRICE, WRAITH]); assert.equal(priceOf(hangar, 0), null);
  // A malformed reply never unlocks anything or invents a price.
  for (const bad of [{ owned: [9] }, { owned: ['1'] }, { owned: 'all' }, { price: -1 }, { price: 1.5 }, { balance: -3 }, null, 'x',
    { prices: { '3': -1, '2': 1.5, '1': '7' } }, { prices: { '0': 5, '4': 5, x: 5, ' 3': 5, '03': 5 } }, { prices: [5, 5, 5, 5] }, { prices: 'cheap' },
    { ship: 0, price: 5 }, { ship: 4, price: 5 }, { ship: '3', price: 5 }, { ship: 3, price: 0 }]) {
    const next = withServer(hangar, bad);
    assert.deepEqual([...next.owned].sort(), [0, 2]); assert.deepEqual({ ...next.prices }, SERVER_PRICES, JSON.stringify(bad)); assert.equal(next.balance, 2_500_000);
  }
  assert.deepEqual([...withServer(start, { owned: [3] }).owned].sort(), [0, 3]);
});

test('a flight flies the saved ship only when it is owned; otherwise the Wayfarer', () => {
  const casual = emptyHangar();
  for (const saved of [0, 1, 2, 3, 99, -1, null]) assert.equal(flyableShip(casual, saved), 0);
  const hangar = ready(0, [3]);
  assert.equal(flyableShip(hangar, 3), 3); assert.equal(flyableShip(hangar, 1), 0); assert.equal(flyableShip(hangar, 0), 0);
  assert.equal(owns(hangar, 0), true); assert.equal(owns(hangar, 2), false); assert.equal(owns(undefined, 0), true);
  assert.equal(shortfall(ready(250_000), 1), 750_000); assert.equal(shortfall(ready(3_000_000), 1), 0); assert.equal(shortfall(emptyHangar(), 1), null);
  assert.equal(shortfall(ready(250_000), 3), 2_750_000); assert.equal(shortfall(ready(2_999_999), 3), 1); assert.equal(shortfall(ready(3_000_000), 3), 0);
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

test('each locked card shows its own price: the Wraith costs 3,000,000', () => {
  const hangar = ready(5_000_000);
  const cards = [1, 2, 3].map(id => cardModel(id, { hangar, equipped: 0, flow: null }));
  assert.deepEqual(cards.map(m => m.text), ['1,000,000 Acosmicoins', '1,000,000 Acosmicoins', '3,000,000 Acosmicoins']);
  assert.deepEqual(cards.map(m => m.actions[0].aria), ['Buy Kestrel for 1,000,000 Acosmicoins', 'Buy Glacier for 1,000,000 Acosmicoins', 'Buy Wraith for 3,000,000 Acosmicoins']);
  assert.match(lockedLabel('Wraith. Slips through.', cards[2]), /Locked\. 3,000,000 Acosmicoins\.$/);
  // Casual sessions show each price too, without a Buy button.
  const casual = { ...ready(0), canBuy: false };
  assert.deepEqual([1, 3].map(id => cardModel(id, { hangar: casual, equipped: 0, flow: null }).text), ['1,000,000 Acosmicoins', '3,000,000 Acosmicoins']);
});

test('the legacy flat price never prices a card; a ship the server did not price cannot be bought', () => {
  // An older API (or a malformed reply) with only the flat price: nothing is offered for sale.
  const legacyOnly = withServer(emptyHangar({ canBuy: true }), { owned: [0], purchasable: [1, 2, 3], price: PRICE, balance: 9_000_000 });
  assert.deepEqual(legacyOnly.prices, {});
  for (const id of [1, 2, 3]) {
    const model = cardModel(id, { hangar: legacyOnly, equipped: 0, flow: null });
    assert.equal(model.text, 'Price unavailable'); assert.deepEqual(model.actions.map(a => a.id), ['reload']);
  }
  assert.equal(afterCheck(startBuy(3), legacyOnly).step, 'error'); assert.match(afterCheck(startBuy(3), legacyOnly).message, /price could not be read/);
  // A partial price table prices only what it names.
  const partial = withServer(emptyHangar({ canBuy: true }), { owned: [0], prices: { '3': WRAITH }, balance: 0 });
  assert.equal(priceOf(partial, 3), WRAITH); assert.equal(priceOf(partial, 1), null);
});

test('a purchase reply updates only its own ship\'s price', () => {
  const next = withServer(ready(5_000_000), { ship: 3, owned: [0], price: 3_500_000, balance: 5_000_000 });
  assert.deepEqual({ ...next.prices }, { 1: PRICE, 2: PRICE, 3: 3_500_000 });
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
  assert.equal(flow.step, 'confirm'); assert.equal(flow.price, PRICE);
  const confirm = cardModel(1, { hangar: ready(2_400_000), equipped: 0, flow });
  assert.deepEqual(labels(confirm), ['Spend 1,000,000 Acosmicoins', 'Cancel']);
  assert.equal(confirm.text, 'Bank: 2,400,000 Acosmicoins'); assert.match(confirm.detail, /After buying: 1,400,000 Acosmicoins/);
  assert.match(confirm.detail, /from your bank, not your server wallet/);
  flow = confirmBuy(flow);
  const buying = cardModel(1, { hangar: ready(2_400_000), equipped: 0, flow });
  assert.equal(buying.step, 'buying'); assert.equal(buying.busy, true); assert.ok(buying.actions.every(a => a.disabled));
  assert.equal(confirmBuy(startBuy(1)).step, 'checking'); // Spend is ignored until the confirm step
  assert.deepEqual(purchaseRequest(flow), { ship: 1, price: PRICE });
});

test('the Wraith confirm step spends 3,000,000 and sends exactly that price', () => {
  const hangar = ready(3_200_000);
  let flow = afterCheck(startBuy(3), hangar);
  assert.equal(flow.step, 'confirm'); assert.equal(flow.price, WRAITH);
  const confirm = cardModel(3, { hangar, equipped: 0, flow });
  assert.deepEqual(labels(confirm), ['Spend 3,000,000 Acosmicoins', 'Cancel']);
  assert.equal(confirm.actions[0].aria, 'Spend 3,000,000 Acosmicoins from your bank to buy Wraith');
  assert.equal(confirm.text, 'Bank: 3,200,000 Acosmicoins'); assert.match(confirm.detail, /^After buying: 200,000 Acosmicoins\./);
  flow = confirmBuy(flow);
  assert.deepEqual(purchaseRequest(flow), { ship: 3, price: WRAITH });
  // The price is fixed at the confirm step: a hangar refresh underneath never changes what is sent.
  const moved = withServer(hangar, { prices: { '3': 4_000_000 } });
  assert.deepEqual(purchaseRequest(flow), { ship: 3, price: WRAITH });
  assert.deepEqual(labels(cardModel(3, { hangar: moved, equipped: 0, flow: { ...flow, step: 'confirm' } }))[0], 'Spend 3,000,000 Acosmicoins');
  // The Kestrel beside it still confirms at its own price.
  assert.deepEqual(labels(cardModel(1, { hangar, equipped: 0, flow: afterCheck(startBuy(1), hangar) }))[0], 'Spend 1,000,000 Acosmicoins');
});

test('a Wraith one Acosmicoin short says so against the Wraith price', () => {
  const hangar = ready(2_999_999);
  const flow = afterCheck(startBuy(3), hangar);
  assert.equal(flow.step, 'short'); assert.equal(flow.price, WRAITH);
  const model = cardModel(3, { hangar, equipped: 0, flow });
  assert.equal(model.text, 'You need 1 Acosmicoin more');
  assert.match(model.detail, /^Price: 3,000,000 Acosmicoins\. Bank: 2,999,999 Acosmicoins\./);
  // The same bank buys a Kestrel.
  assert.equal(afterCheck(startBuy(1), hangar).step, 'confirm');
});

test('a short balance says how many more Acosmicoins and names the deposit command', () => {
  const flow = afterCheck(startBuy(3), ready(250_000));
  assert.equal(flow.step, 'short');
  const model = cardModel(3, { hangar: ready(250_000), equipped: 0, flow });
  assert.equal(model.text, 'You need 2,750,000 Acosmicoins more');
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
  const short = afterPurchase(flow, ready(2_000_000), { ok: false, error: await err(409, { code: 'insufficient_funds', ship: 1, balance: 400_000, price: PRICE, owned: [0] }) });
  assert.equal(short.flow.step, 'short'); assert.equal(short.hangar.balance, 400_000); assert.equal(short.equip, null);
  assert.equal(cardModel(1, { hangar: short.hangar, equipped: 0, flow: short.flow }).text, 'You need 600,000 Acosmicoins more');
  const cases = [[429, 'rate_limited', /wait a minute/i], [409, 'invalid_version', /reopen the Activity/], [401, 'session_expired', /Reconnect to Discord/],
    [503, 'unavailable', /never charged twice/], [504, '', /never charged twice/]];
  for (const [status, code, message] of cases) {
    const outcome = afterPurchase(flow, ready(2_000_000), { ok: false, error: await err(status, { code }) });
    assert.equal(outcome.flow.step, 'error', code); assert.match(outcome.flow.message, message, code); assert.equal(outcome.flow.retry, 'buy');
    assert.equal(owns(outcome.hangar, 1), false);
    const model = cardModel(1, { hangar: outcome.hangar, equipped: 0, flow: outcome.flow });
    assert.deepEqual(model.actions.map(a => a.id), ['retry', 'cancel']);
  }
  // Try again re-sends the price the confirm step showed, and says so.
  const wraith = afterPurchase({ ship: 3, step: 'buying', price: WRAITH }, ready(5_000_000), { ok: false, error: await err(503, { code: 'unavailable' }) });
  assert.equal(wraith.flow.price, WRAITH);
  assert.equal(cardModel(3, { hangar: wraith.hangar, equipped: 0, flow: wraith.flow }).actions[0].aria, 'Try buying Wraith again for 3,000,000 Acosmicoins');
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
  const bought = await call(server, 'POST', '/ships/purchase', { ship: 2, version: ENGINE_VERSION, price: PRICE });
  assert.equal(bought.status, 200); assert.equal(bought.body.result, 'purchased'); assert.deepEqual(bought.body.owned, [0, 2]); assert.equal(bought.body.balance, 500_000);
  const again = await call(server, 'POST', '/ships/purchase', { ship: 2, version: ENGINE_VERSION, price: PRICE });
  assert.equal(again.body.result, 'already_owned'); assert.equal(again.body.balance, 500_000);
  const short = await call(server, 'POST', '/ships/purchase', { ship: 1, version: ENGINE_VERSION, price: PRICE });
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
  assert.equal((await call(server, 'POST', '/ships/purchase', { ship: 1, version: ENGINE_VERSION, price: PRICE })).status, 504);
  const retry = await call(server, 'POST', '/ships/purchase', { ship: 1, version: ENGINE_VERSION, price: PRICE });
  assert.equal(retry.body.result, 'already_owned'); assert.equal(retry.body.balance, 2_000_000); assert.equal(server.state.purchases, 1);
});

test('a price_changed reply returns to the first step with the current price and a plain note', async () => {
  const hangar = ready(5_000_000);
  const flow = confirmBuy(afterCheck(startBuy(3), hangar));
  const error = await flightError({ status: 409, json: async () => ({ code: 'price_changed', error: PRICE_CHANGED, ship: 3, owned: [0], price: 3_500_000, balance: 5_000_000 }) });
  const outcome = afterPurchase(flow, hangar, { ok: false, error });
  assert.equal(outcome.reload, true); assert.equal(outcome.equip, null);
  assert.deepEqual(outcome.flow, { ship: 3, step: 'changed', message: 'The price changed. Check it and try again.' });
  assert.equal(priceOf(outcome.hangar, 3), 3_500_000); assert.equal(priceOf(outcome.hangar, 1), PRICE);
  const model = cardModel(3, { hangar: outcome.hangar, equipped: 0, flow: outcome.flow });
  assert.equal(model.text, '3,500,000 Acosmicoins'); assert.equal(model.detail, 'The price changed. Check it and try again.');
  assert.deepEqual(model.actions.map(a => [a.id, a.label, a.aria]), [['buy', 'Buy', 'Buy Wraith for 3,500,000 Acosmicoins']]);
  assert.match(lockedLabel('Wraith.', model), /Locked\. 3,500,000 Acosmicoins\.$/);
  // Buy from there starts over: the bank is re-read and the new price is the one confirmed and sent.
  const again = afterCheck(startBuy(3), outcome.hangar);
  assert.equal(labels(cardModel(3, { hangar: outcome.hangar, equipped: 0, flow: again }))[0], 'Spend 3,500,000 Acosmicoins');
  assert.deepEqual(purchaseRequest(confirmBuy(again)), { ship: 3, price: 3_500_000 });
  // Other cards are unaffected by the note.
  assert.equal(cardModel(1, { hangar: outcome.hangar, equipped: 0, flow: outcome.flow }).detail, '');
});

test('mock hangar mirrors the API: per-ship prices, the legacy price, and the expected-price rule', async () => {
  assert.deepEqual({ ...MOCK_SHIP_PRICES }, PRICES); assert.equal(MOCK_LEGACY_PRICE, PRICE);
  const server = createMockServer({ balance: 10_000_000, course: null });
  const hangarBody = (await call(server, 'GET', '/ships')).body;
  assert.deepEqual(hangarBody, { owned: [0], purchasable: [1, 2, 3], prices: { '1': PRICE, '2': PRICE, '3': WRAITH }, price: PRICE, balance: 10_000_000 });
  // A price the member was not shown (or none, for a ship that is not 1,000,000) charges nothing.
  for (const body of [{ ship: 3, price: PRICE }, { ship: 3 }, { ship: 1, price: WRAITH }]) {
    const refused = await call(server, 'POST', '/ships/purchase', { version: ENGINE_VERSION, ...body });
    assert.equal(refused.status, 409); assert.equal(refused.body.code, 'price_changed');
    assert.deepEqual({ ship: refused.body.ship, price: refused.body.price, balance: refused.body.balance }, { ship: body.ship, price: PRICES[body.ship], balance: 10_000_000 });
  }
  assert.equal(server.state.purchases, 0);
  for (const price of [0, -1, 1.5, '3000000', null]) assert.equal((await call(server, 'POST', '/ships/purchase', { ship: 3, version: ENGINE_VERSION, price })).status, 400);
  assert.equal((await call(server, 'POST', '/ships/purchase', { ship: 3, version: ENGINE_VERSION, price: WRAITH, extra: 1 })).status, 400);
  const wraith = await call(server, 'POST', '/ships/purchase', { ship: 3, version: ENGINE_VERSION, price: WRAITH });
  assert.equal(wraith.status, 200); assert.deepEqual(wraith.body, { result: 'purchased', ship: 3, owned: [0, 3], price: WRAITH, balance: 7_000_000 });
  // An Activity from before per-ship prices sends no price: it still buys a 1,000,000 ship.
  const legacy = await call(server, 'POST', '/ships/purchase', { ship: 2, version: ENGINE_VERSION });
  assert.equal(legacy.body.result, 'purchased'); assert.equal(legacy.body.balance, 6_000_000);
  const short = createMockServer({ balance: 2_999_999, course: null });
  const refused = await call(short, 'POST', '/ships/purchase', { ship: 3, version: ENGINE_VERSION, price: WRAITH });
  assert.equal(refused.body.code, 'insufficient_funds'); assert.equal(refused.body.shortfall, 1); assert.equal(refused.body.price, WRAITH);
});
