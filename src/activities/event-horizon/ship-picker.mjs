// Lobby ship picker for standard and casual flights. Four ships from the engine's
// SHIPS table. Every word and number on a card is measured from the engine at
// runtime (course-copy shipRows), so tuning the engine updates the cards with no
// copy change. The card shows the real numbers (a 4% difference reads "4% slower",
// never as an empty bar against a full one). The choice is
// saved next to the other lobby preferences. A Daily always flies the ship of the day.
// Ships other than the Wayfarer are bought from the bank (ship-shop.mjs): a locked card
// keeps its art and stats, shows its own price, and buys in two steps inside the card.
import { SHIPS } from './sim.mjs';
import { SHIP_COPY, shipRows, BASE_SHIP } from './course-copy.mjs';
import { readShip, saveShip } from './flight-setup.mjs';
import { riderArt } from './rocket-art.mjs';
import { emptyHangar, withServer, flyableShip, startBuy, afterCheck, confirmBuy, afterPurchase, cardModel, lockedLabel, coins, owns, priceOf, purchaseRequest } from './ship-shop.mjs';

// Each ship is a collectible card: a serial, the ship's model, a signature colour and
// a stat table in a fixed order (course-copy shipRows: lane speed, heat, the ability and
// its numbers). The colours and +/- marks are decoration;
// the name, the words and "EQUIPPED" carry the meaning.
export const SHIP_COLORS = Object.freeze(['#7ff1ff', '#ffb35c', '#bfe3ff', '#c49bff']);

// Card art: square, transparent, the mascot riding the ship, nose up-right (the
// framing of rocket-grip.png). MERGE NOTE: this table is the only place that names
// the files; swap it for rocket-art's riderArt('rocket', shipId).src once that exists.
export const ART_DIR = '/activities/event-horizon/assets/';
// One table for the picker and the flight renderer: rocket-art.mjs names each ship's model.
export const SHIP_ART = Object.freeze(SHIPS.map((_, id) => riderArt('rocket', id).src));
export const shipArtSrc = id => SHIP_ART[id] ?? SHIP_ART[BASE_SHIP];

// Art that failed to load this session: later cards go straight to the fallback,
// so a missing file costs one request, not one per render.
const missingArt = new Set();
export function loadShipArt(img, holder, id) {
  const src = shipArtSrc(id), fallback = SHIP_ART[BASE_SHIP];
  const show = state => { holder.dataset.art = state; };
  const useFallback = () => {
    img.onerror = () => show('none'); // even the baseline art failed: keep the empty, sized frame
    img.onload = () => show('fallback');
    img.src = ART_DIR + fallback;
  };
  show('loading');
  if (src === fallback || !missingArt.has(src)) {
    img.onload = () => show(src === fallback && id !== BASE_SHIP ? 'fallback' : 'ready');
    img.onerror = () => { missingArt.add(src); if (src === fallback) show('none'); else useFallback(); };
    img.src = ART_DIR + src;
  } else useFallback();
}

// The button's accessible name says what the card shows.
export function shipSummary(id) {
  const copy = SHIP_COPY[id] ?? SHIP_COPY[BASE_SHIP];
  return `${copy.name}. ${copy.personality} ${shipRows(id).map(row => row.spoken).join(', ').replace(/^./, c => c.toUpperCase())}.`;
}

// A small padlock (Lucide "lock" geometry) for the LOCKED tag and the art badge.
const LOCK_PATH = 'M7 11V7a5 5 0 0 1 10 0v4';
function lockIcon(doc) {
  const ns = 'http://www.w3.org/2000/svg', svg = doc.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
  svg.classList.add('ship-lock');
  const rect = doc.createElementNS(ns, 'rect');
  for (const [k, v] of Object.entries({ x: 3, y: 11, width: 18, height: 11, rx: 2 })) rect.setAttribute(k, String(v));
  const path = doc.createElementNS(ns, 'path'); path.setAttribute('d', LOCK_PATH);
  svg.append(rect, path);
  return svg;
}

// shop: { load(): Promise<GET /ships body>, buy({ ship, price }): Promise<purchase body> } (price:
// the Acosmicoins the confirm step showed; the server charges nothing if it changed); both
// throw errors.mjs flight errors ({ code, status, body }). Without a ranked session
// (casual, or not connected yet) the picker shows locks and offers no Buy button.
// onHangar(hangar) runs after every render (the lobby's bank chip reads the balance from it).
export function createShipPicker({ root, storage, onChange = () => {}, onHangar = () => {}, doc = document, shop = null }) {
  const options = root.querySelector('.ship-options');
  let preferred = readShip(storage), hangar = emptyHangar(), flow = null, flowToken = 0, loadToken = 0, focusAfter = null;
  const el = (tag, className, text) => { const node = doc.createElement(tag); if (className) node.className = className; if (text != null) node.textContent = text; return node; };
  // The hangar line under the cards and a polite live region for the Buy flow.
  const status = el('p', 'ship-hangar'); status.hidden = true;
  const live = el('p', 'visually-hidden'); live.setAttribute('aria-live', 'polite');
  options.after(status); root.append(live);
  const say = text => { live.textContent = ''; if (text) setTimeout(() => { live.textContent = text; }, 30); };
  // Each ship's art node is built once and moved between renders (no reload flicker).
  const arts = SHIPS.map((_, id) => {
    const art = el('span', 'ship-art'), img = el('img'), tint = el('span', 'ship-art-tint'), badge = el('span', 'ship-art-lock');
    img.alt = ''; img.decoding = 'async'; img.draggable = false; img.width = 96; img.height = 96;
    art.style.setProperty('--art-url', `url("${ART_DIR}${SHIP_ART[BASE_SHIP]}")`);
    badge.append(lockIcon(doc));
    art.append(img, tint, badge); loadShipArt(img, art, id);
    return art;
  });
  const current = () => flyableShip(hangar, preferred);

  function card(id) {
    const model = cardModel(id, { hangar, equipped: current(), flow });
    const node = el(model.owned ? 'button' : 'div', 'ship-option glass');
    node.dataset.ship = String(id);
    node.style.setProperty('--ship', SHIP_COLORS[id] ?? SHIP_COLORS[0]);
    const head = el('span', 'ship-head'), foil = el('span', 'ship-foil'), tag = el('span', 'ship-tag');
    if (model.locked) tag.append(lockIcon(doc));
    tag.append(doc.createTextNode(model.tag || 'EQUIPPED'));
    head.append(el('span', 'ship-serial', `No. ${String(id + 1).padStart(2, '0')}`), tag);
    const stats = el('span', 'ship-stats');
    for (const row of shipRows(id)) {
      const line = el('span', 'ship-stat'); line.dataset.tone = row.tone; line.dataset.key = row.key;
      line.append(el('span', 'ship-stat-mark', row.tone === 'good' ? '+' : row.tone === 'bad' ? '−' : ''), el('span', 'ship-stat-label', row.label), el('span', 'ship-stat-value', row.value));
      stats.append(line);
    }
    const name = el('strong', '', SHIP_COPY[id].name), line = el('small', 'ship-line', SHIP_COPY[id].personality);
    for (const part of [head, foil, arts[id], stats, name, line]) part.setAttribute('aria-hidden', 'true');
    node.append(foil, head, arts[id], name, line, stats);
    if (model.owned) {
      // The card itself is the button; its foot only shows the state.
      const foot = el('span', 'ship-equip', model.equipped ? 'Equipped' : 'Equip');
      foot.setAttribute('aria-hidden', 'true');
      node.append(foot);
      node.type = 'button';
      node.setAttribute('aria-pressed', String(model.equipped));
      node.setAttribute('aria-label', shipSummary(id));
      node.addEventListener('click', () => equip(id));
      return node;
    }
    node.dataset.locked = 'true';
    node.setAttribute('role', 'group');
    node.setAttribute('aria-label', lockedLabel(shipSummary(id), model));
    if (model.step) node.dataset.step = model.step;
    const buy = el('span', 'ship-buy');
    if (model.busy) buy.setAttribute('aria-busy', 'true');
    buy.append(el('span', 'ship-price', model.text));
    if (model.detail) buy.append(el('span', 'ship-buy-detail', model.detail));
    if (model.actions.length) {
      const actions = el('span', 'ship-actions');
      for (const action of model.actions) {
        const button = el('button', `ship-action${action.primary ? ' ship-action-main' : ''}`, action.label);
        button.type = 'button'; button.dataset.action = action.id;
        button.setAttribute('aria-label', action.aria);
        // aria-disabled keeps focus on the button while a purchase is in flight.
        if (action.disabled) button.setAttribute('aria-disabled', 'true');
        button.addEventListener('click', event => { event.stopPropagation(); if (!action.disabled) act(id, action.id); });
        actions.append(button);
      }
      buy.append(actions);
    }
    node.append(buy);
    return node;
  }

  function render() {
    const active = doc.activeElement, inside = options.contains(active);
    const keep = inside ? { ship: Number(active.closest('[data-ship]')?.dataset.ship), action: active.dataset?.action ?? null } : null;
    const nodes = SHIPS.map((_, id) => card(id));
    options.replaceChildren(...nodes);
    const owned = hangar.owned.size;
    status.hidden = !(hangar.canBuy && hangar.status === 'ready' && hangar.balance != null);
    if (!status.hidden) status.textContent = `Your bank: ${coins(hangar.balance)}${owned < SHIPS.length ? ' · The Wayfarer is free. Other ships are bought once, at the price on their card, and fly in every server.' : ''}`;
    onHangar(hangar);
    // Put focus back where the pilot was (or where the flow moved them).
    // A flow step may move focus, but only while the pilot is still in the picker (a late
    // network reply never pulls focus away from, say, the Launch button).
    const target = focusAfter ?? keep; focusAfter = null;
    const stillHere = inside || active == null || active === doc.body || root.contains(active);
    if (!target || !(inside || (target.force && stillHere))) return;
    const holder = nodes[target.ship];
    const button = target.action ? holder?.querySelector(`[data-action="${target.action}"]`) : null;
    (button ?? (holder?.matches('button') ? holder : holder?.querySelector('[data-action]')) ?? holder)?.focus({ preventScroll: true });
  }
  const moveFocus = (ship, action) => { focusAfter = { ship, action, force: true }; };

  function equip(id) {
    if (!owns(hangar, id)) return;
    preferred = saveShip(storage, id);
    if (flow) { flowToken++; flow = null; }
    render(); onChange(current());
  }

  function setFlow(next, token) {
    if (token !== flowToken) return false;
    flow = next;
    if (flow?.step === 'confirm') { moveFocus(flow.ship, 'confirm'); say(`${cardModel(flow.ship, { hangar, equipped: current(), flow }).text}. Confirm to spend ${coins(flow.price)}.`); }
    else if (flow?.step === 'changed') { moveFocus(flow.ship, 'buy'); const price = priceOf(hangar, flow.ship); say(`${flow.message}${price != null ? ` ${SHIP_COPY[flow.ship].name}: ${coins(price)}.` : ''}`); }
    else if (flow?.step === 'short') { const m = cardModel(flow.ship, { hangar, equipped: current(), flow }); moveFocus(flow.ship, 'recheck'); say(`${m.text}. ${m.detail}`); }
    else if (flow?.step === 'error') { moveFocus(flow.ship, flow.retry === 'check' ? 'recheck' : 'retry'); say(flow.message); }
    render();
    return true;
  }

  async function check(id) {
    const token = ++flowToken;
    flow = startBuy(id); moveFocus(id, 'cancel'); say('Checking your bank.'); render();
    try { hangar = withServer(hangar, await shop.load()); }
    catch { return setFlow({ ship: id, step: 'error', message: 'Your bank balance could not be read. Try again.', retry: 'check' }, token); }
    if (token !== flowToken) { render(); return; }
    const next = afterCheck(flow, hangar);
    if (!next) { moveFocus(id, null); say(`You already own the ${SHIP_COPY[id].name}.`); }
    setFlow(next, token);
  }

  async function purchase(id) {
    const token = ++flowToken;
    flow = confirmBuy(flow); moveFocus(id, 'confirm'); say('Buying.'); render();
    let outcome;
    try { outcome = { ok: true, body: await shop.buy(purchaseRequest(flow)) }; }
    catch (error) { outcome = { ok: false, error }; }
    if (token !== flowToken) return;
    const result = afterPurchase(flow, hangar, outcome);
    hangar = result.hangar;
    if (result.equip != null) {
      preferred = saveShip(storage, result.equip); flow = null; moveFocus(result.equip, null); say(result.announce); render(); onChange(current());
      return;
    }
    setFlow(result.flow, token);
    // A refused price: re-read owned ships, prices and bank so the first step is current.
    if (result.reload) refresh();
  }

  function act(id, action) {
    if (!shop || !hangar.canBuy) return;
    if (action === 'buy' || action === 'recheck') return void check(id);
    if (action === 'confirm' && flow?.ship === id && flow.step === 'confirm') return void purchase(id);
    if (action === 'retry' && flow?.ship === id && flow.step === 'error' && flow.price != null) { flow = { ship: id, step: 'confirm', price: flow.price }; return void purchase(id); }
    if (action === 'reload') return void refresh();
    if (action === 'cancel' && flow?.ship === id && flow.step !== 'buying') { flowToken++; flow = null; moveFocus(id, 'buy'); say('Purchase cancelled.'); render(); }
  }

  // Reload the hangar (owned ships, prices, bank). Ignored when this session cannot buy.
  async function refresh() {
    if (!shop || !hangar.canBuy) { render(); return hangar; }
    const token = ++loadToken;
    hangar = { ...hangar, status: 'loading' }; render();
    try { const body = await shop.load(); if (token === loadToken) hangar = withServer(hangar, body); }
    catch { if (token === loadToken) hangar = { ...hangar, status: 'error' }; }
    if (token === loadToken) render();
    return hangar;
  }

  render();
  return {
    get ship() { return current(); },
    get hangar() { return hangar; },
    setVisible(visible) { root.hidden = !visible; },
    // A new Discord session: ranked sessions can buy; a casual one keeps only the ships
    // this page already knows the member owns (never more than the server said).
    setSession({ canBuy }) {
      flowToken++; loadToken++; flow = null;
      hangar = { ...emptyHangar({ canBuy }), owned: hangar.owned };
      render();
      return canBuy ? refresh() : Promise.resolve(hangar);
    },
    refresh,
  };
}
