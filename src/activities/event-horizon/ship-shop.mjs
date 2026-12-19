// Ship ownership and the lobby's two-step Buy flow. Pure: the picker renders what
// cardModel returns and game.mjs performs the requests, so every state is unit tested.
//
// Rules (the server enforces them; this only presents them):
// - The Wayfarer (ship 0) is free. The other ships are bought once per Discord account
//   from the member's bank, each at its own price from GET /ships `prices` (keyed by
//   ship id as a string); the client never invents a price, and never uses the legacy
//   top-level `price` (the one flat price older Activities showed on every card).
// - A purchase sends the price the confirm step showed. When it is no longer the ship's
//   price the server charges nothing and replies 409 price_changed with the current one.
// - A standard flight may fly only an owned ship. Casual flights fly only ships the
//   server has already confirmed this session; unknown means the Wayfarer.
// - A Daily flies the ship of the day for everyone (the picker is not shown then).
import { SHIPS } from './sim.mjs';
import { SHIP_COPY, BASE_SHIP } from './course-copy.mjs';

// The bot's bank command (acosmibot Cogs/Bank.py: /bank deposit moves Acosmicoins from
// a server wallet to the bank). Ships are paid from the bank only.
export const DEPOSIT_COMMAND = '/bank deposit';

const whole = n => Math.max(0, Math.floor(Number(n) || 0));
export const coins = n => `${whole(n).toLocaleString('en-US')} ${whole(n) === 1 ? 'Acosmicoin' : 'Acosmicoins'}`;
export const shipName = id => (SHIP_COPY[id] ?? SHIP_COPY[BASE_SHIP]).name;
const isShip = id => Number.isInteger(id) && id >= 0 && id < SHIPS.length;
const count = n => Number.isSafeInteger(n) && n >= 0;

// status: 'unknown' (not asked, or a casual session), 'loading', 'ready' or 'error'.
// canBuy: a ranked session exists, so purchases can be made here.
// prices: { [shipId]: Acosmicoins } for the ships the server priced; a ship without one
// cannot be bought on this page.
export function emptyHangar({ canBuy = false } = {}) {
  return { status: 'unknown', owned: new Set([BASE_SHIP]), prices: Object.freeze({}), balance: null, canBuy };
}

const isPrice = n => count(n) && n > 0;
const forSale = id => isShip(id) && id !== BASE_SHIP;

// A GET /ships or purchase response, checked. Unknown fields are ignored and a bad
// value keeps what was known, so a malformed response never unlocks a ship or prices one.
// GET /ships carries `prices`; purchase replies carry `ship` with that ship's `price`.
export function withServer(hangar, body) {
  if (!body || typeof body !== 'object') return hangar;
  const next = { ...hangar, status: 'ready' };
  if (Array.isArray(body.owned) && body.owned.every(isShip)) next.owned = new Set([BASE_SHIP, ...body.owned]);
  const prices = { ...hangar.prices };
  if (body.prices && typeof body.prices === 'object' && !Array.isArray(body.prices)) {
    for (const [key, value] of Object.entries(body.prices)) {
      const id = /^[0-9]$/.test(key) ? Number(key) : -1;
      if (forSale(id) && isPrice(value)) prices[id] = value;
    }
  }
  if (forSale(body.ship) && isPrice(body.price)) prices[body.ship] = body.price;
  next.prices = Object.freeze(prices);
  if (count(body.balance)) next.balance = body.balance;
  return next;
}

// The server's price for one ship, or null when it has not given one.
export const priceOf = (hangar, id) => hangar?.prices?.[id] ?? null;

export const owns = (hangar, id) => id === BASE_SHIP || Boolean(hangar?.owned?.has(id));
// The ship a flight uses: the saved choice when it is flyable, else the Wayfarer.
export const flyableShip = (hangar, preferred) => isShip(preferred) && owns(hangar, preferred) ? preferred : BASE_SHIP;
// Acosmicoins still missing to buy a ship at `price` (default: its current price).
export const shortfall = (hangar, ship, price = priceOf(hangar, ship)) => price != null && hangar.balance != null ? Math.max(price - hangar.balance, 0) : null;

export const PRICE_CHANGED = 'The price changed. Check it and try again.';

// ---- The Buy flow: at most one card at a time. flow = null | { ship, step, price?, message? } ----
// steps: 'checking' (re-reading the bank after Buy), 'confirm', 'short', 'buying', 'error',
// 'changed' (the server refused the price shown: back to the first step, with a note).
// `price` is fixed when the bank check ends: the confirm step shows it and the purchase
// sends exactly it, so the member is never charged a number they were not shown.
export const startBuy = ship => ({ ship, step: 'checking' });
// After the bank is re-read: confirm when it covers the price, else say how much is missing.
export function afterCheck(flow, hangar) {
  if (!flow || flow.step !== 'checking') return flow;
  if (owns(hangar, flow.ship)) return null;
  const price = priceOf(hangar, flow.ship);
  if (price == null || hangar.balance == null) {
    return { ...flow, step: 'error', message: price == null ? 'The price could not be read. Try again.' : 'Your bank balance could not be read. Try again.', retry: 'check' };
  }
  return { ...flow, price, step: hangar.balance >= price ? 'confirm' : 'short' };
}
export const confirmBuy = flow => flow && flow.step === 'confirm' ? { ...flow, step: 'buying' } : flow;
// The POST /ships/purchase fields for a confirmed flow: the ship and the price its confirm step showed.
export const purchaseRequest = flow => ({ ship: flow.ship, price: flow.price });

// The outcome of POST /ships/purchase. Success and "already owned" both unlock and equip
// (a double click or a retry is never charged twice: the server checks under a lock).
export function afterPurchase(flow, hangar, outcome) {
  if (!flow) return { flow, hangar, equip: null };
  if (outcome.ok) {
    const next = withServer(hangar, outcome.body);
    return owns(next, flow.ship) ? { flow: null, hangar: next, equip: flow.ship, announce: `${shipName(flow.ship)} unlocked and equipped.` }
      : { flow: { ...flow, step: 'error', message: 'The purchase could not be confirmed. Try again: you are never charged twice.', retry: 'buy' }, hangar: next, equip: null };
  }
  const code = outcome.error?.code;
  if (code === 'insufficient_funds') {
    const next = withServer(hangar, outcome.error.body);
    return { flow: { ...flow, step: 'short', price: priceOf(next, flow.ship) ?? flow.price }, hangar: next, equip: null };
  }
  // Nothing was charged. Show the current price on the first step; the caller re-reads the hangar.
  if (code === 'price_changed') {
    return { flow: { ship: flow.ship, step: 'changed', message: PRICE_CHANGED }, hangar: withServer(hangar, outcome.error.body), equip: null, reload: true };
  }
  const message = code === 'rate_limited' ? 'Too many tries. Wait a minute, then try again.'
    : code === 'invalid_version' ? 'Event Horizon was updated. Close and reopen the Activity to buy ships.'
    : outcome.error?.status === 401 || outcome.error?.status === 403 ? 'Your Discord session ended. Reconnect to Discord, then try again.'
    : 'The purchase could not be confirmed. Try again: you are never charged twice.';
  return { flow: { ...flow, step: 'error', message, retry: 'buy' }, hangar, equip: null };
}

// What one card shows. `equipped` is the ship standard flights will use.
export function cardModel(id, { hangar, equipped, flow }) {
  const name = shipName(id), owned = owns(hangar, id), price = priceOf(hangar, id);
  const model = { id, name, owned, locked: !owned, equipped: owned && id === equipped, tag: '', step: null, text: '', detail: '', actions: [], busy: false };
  if (owned) { model.tag = model.equipped ? 'EQUIPPED' : ''; return model; }
  model.tag = 'LOCKED';
  const step = flow?.ship === id ? flow.step : null;
  model.step = step;
  const priceText = price != null ? coins(price) : '';
  if (!step || step === 'changed') {
    if (!hangar.canBuy) { model.text = priceText || 'Locked'; model.detail = 'Buy ships while Acosmibot is in this server.'; return model; }
    if (hangar.status === 'error') { model.text = 'Hangar unavailable'; model.actions = [{ id: 'reload', label: 'Retry', aria: `Check ${name} again` }]; return model; }
    if (price == null && hangar.status === 'ready') { model.text = 'Price unavailable'; model.actions = [{ id: 'reload', label: 'Retry', aria: `Check ${name}'s price again` }]; return model; }
    if (price == null) { model.text = 'Checking your hangar…'; model.busy = true; return model; }
    model.text = priceText;
    if (step === 'changed') model.detail = flow.message || PRICE_CHANGED;
    model.actions = [{ id: 'buy', label: 'Buy', aria: `Buy ${name} for ${priceText}`, primary: true }];
    return model;
  }
  // From the bank check on, the card shows the price that check fixed (and the purchase sends).
  const shown = flow.price ?? price, shownText = shown != null ? coins(shown) : '';
  const cancel = { id: 'cancel', label: 'Cancel', aria: `Cancel buying ${name}` };
  if (step === 'checking') { model.text = 'Checking your bank…'; model.busy = true; model.actions = [cancel]; }
  else if (step === 'confirm') {
    model.text = `Bank: ${coins(hangar.balance)}`;
    model.detail = `After buying: ${coins(hangar.balance - shown)}. Acosmicoins are spent from your bank, not your server wallet.`;
    model.actions = [{ id: 'confirm', label: `Spend ${shownText}`, aria: `Spend ${shownText} from your bank to buy ${name}`, primary: true }, cancel];
  } else if (step === 'short') {
    model.text = `You need ${coins(shortfall(hangar, id, shown))} more`;
    model.detail = `Price: ${shownText}. Bank: ${coins(hangar.balance)}. Ships are paid from your bank: use ${DEPOSIT_COMMAND} in Discord to move Acosmicoins from your server wallet.`;
    model.actions = [{ id: 'recheck', label: 'Check again', aria: `Check your bank again for ${name}` }, cancel];
  } else if (step === 'buying') {
    model.text = 'Buying…'; model.busy = true;
    model.actions = [{ id: 'confirm', label: 'Buying…', aria: `Buying ${name}`, primary: true, disabled: true }, { ...cancel, disabled: true }];
  } else if (step === 'error') {
    model.text = flow.message || 'Something went wrong.';
    model.actions = [flow.retry === 'check' ? { id: 'recheck', label: 'Try again', aria: `Check your bank again for ${name}`, primary: true }
      : { id: 'retry', label: 'Try again', aria: shownText ? `Try buying ${name} again for ${shownText}` : `Try buying ${name} again`, primary: true }, cancel];
  }
  return model;
}

// The card's accessible name for a locked ship: what it is, then that it is locked.
export const lockedLabel = (summary, model) => `${summary} Locked.${model.text && (model.step == null || model.step === 'changed') ? ` ${model.text}.` : ''}`;
