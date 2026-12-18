// Lobby ship picker for standard and casual flights. Four ships from the engine's
// SHIPS table; the bars are normalised across that table (course-copy shipBars),
// so tuning the engine re-draws them with no copy change. The choice is saved
// next to the other lobby preferences. A Daily always flies the ship of the day.
import { SHIPS } from './sim.mjs';
import { SHIP_COPY, shipBars } from './course-copy.mjs';
import { readShip, saveShip } from './flight-setup.mjs';

const level = fraction => fraction >= .8 ? 'high' : fraction >= .5 ? 'medium' : 'low';
export function shipSummary(id) {
  const copy = SHIP_COPY[id];
  return `${copy.name}. ${copy.personality} ${shipBars(id).map(b => `${b.label} ${level(b.fraction)}`).join(', ')}.`;
}

export function createShipPicker({ root, storage, onChange = () => {}, doc = document }) {
  const options = root.querySelector('.ship-options');
  let ship = readShip(storage);
  const buttons = SHIPS.map((_, id) => {
    const button = doc.createElement('button'), name = doc.createElement('strong'), line = doc.createElement('small'), bars = doc.createElement('span');
    button.type = 'button'; button.className = 'ship-option'; button.dataset.ship = String(id);
    name.textContent = SHIP_COPY[id].name; line.textContent = SHIP_COPY[id].personality;
    bars.className = 'ship-bars'; bars.setAttribute('aria-hidden', 'true');
    for (const bar of shipBars(id)) {
      const row = doc.createElement('span'), label = doc.createElement('span'), track = doc.createElement('span'), fill = doc.createElement('span');
      row.className = 'ship-bar'; label.textContent = bar.label; track.className = 'bar-track'; fill.className = 'bar-fill';
      fill.style.width = `${Math.round(bar.fraction * 100)}%`;
      track.append(fill); row.append(label, track); bars.append(row);
    }
    button.append(name, line, bars);
    button.setAttribute('aria-label', shipSummary(id));
    button.addEventListener('click', () => { ship = saveShip(storage, id); sync(); onChange(ship); });
    return button;
  });
  options.replaceChildren(...buttons);
  function sync() { for (const b of buttons) b.setAttribute('aria-pressed', String(Number(b.dataset.ship) === ship)); }
  sync();
  return { get ship() { return ship; }, setVisible(visible) { root.hidden = !visible; } };
}
