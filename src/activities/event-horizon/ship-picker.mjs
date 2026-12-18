// Lobby ship picker for standard and casual flights. Four ships from the engine's
// SHIPS table. Every word and number on a card is measured from the engine at
// runtime (course-copy shipRows), so tuning the engine updates the cards with no
// copy change. The card shows the real numbers (a 4% difference reads "4% slower",
// never as an empty bar against a full one). The choice is
// saved next to the other lobby preferences. A Daily always flies the ship of the day.
import { SHIPS } from './sim.mjs';
import { SHIP_COPY, shipRows, BASE_SHIP } from './course-copy.mjs';
import { readShip, saveShip } from './flight-setup.mjs';
import { riderArt } from './rocket-art.mjs';

// Each ship is a collectible card: a serial, the ship's model, a signature colour and
// a four-row stat table in a fixed order. The colours and +/- marks are decoration;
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

export function createShipPicker({ root, storage, onChange = () => {}, doc = document }) {
  const options = root.querySelector('.ship-options');
  let ship = readShip(storage);
  const el = (tag, className, text) => { const node = doc.createElement(tag); if (className) node.className = className; if (text != null) node.textContent = text; return node; };
  const buttons = SHIPS.map((_, id) => {
    const button = el('button', 'ship-option glass');
    button.type = 'button'; button.dataset.ship = String(id);
    button.style.setProperty('--ship', SHIP_COLORS[id] ?? SHIP_COLORS[0]);
    const head = el('span', 'ship-head'), foil = el('span', 'ship-foil');
    head.append(el('span', 'ship-serial', `No. ${String(id + 1).padStart(2, '0')}`), el('span', 'ship-tag', 'EQUIPPED'));
    const art = el('span', 'ship-art'), img = el('img'), tint = el('span', 'ship-art-tint');
    img.alt = ''; img.decoding = 'async'; img.draggable = false; img.width = 96; img.height = 96;
    art.style.setProperty('--art-url', `url("${ART_DIR}${SHIP_ART[BASE_SHIP]}")`);
    art.append(img, tint); loadShipArt(img, art, id);
    const stats = el('span', 'ship-stats');
    for (const row of shipRows(id)) {
      const line = el('span', 'ship-stat'); line.dataset.tone = row.tone;
      line.append(el('span', 'ship-stat-mark', row.tone === 'good' ? '+' : row.tone === 'bad' ? '−' : ''), el('span', 'ship-stat-label', row.label), el('span', 'ship-stat-value', row.value));
      stats.append(line);
    }
    for (const node of [head, foil, art, stats]) node.setAttribute('aria-hidden', 'true');
    button.append(foil, head, art, el('strong', '', SHIP_COPY[id].name), el('small', 'ship-line', SHIP_COPY[id].personality), stats);
    button.setAttribute('aria-label', shipSummary(id));
    button.addEventListener('click', () => { ship = saveShip(storage, id); sync(); onChange(ship); });
    return button;
  });
  options.replaceChildren(...buttons);
  function sync() { for (const b of buttons) b.setAttribute('aria-pressed', String(Number(b.dataset.ship) === ship)); }
  sync();
  return { get ship() { return ship; }, setVisible(visible) { root.hidden = !visible; } };
}
