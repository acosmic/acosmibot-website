// Lobby "Seasonal mode" buttons: a mascot banner fills each button and the season's
// name sits on top of it, left-aligned over the banner's dark left side. If a banner
// is missing or fails to load, that button falls back to the icon-and-label look.
//
// Banner art (final files must follow this so they drop in with no layout change):
//   1536 x 512 WebP (3:1), opaque; mascot and all detail in the RIGHT 45%, the LEFT
//   55% dark and low-detail for the name; nothing important within 24 px of an edge.
//   Buttons crop with object-fit: cover around `focus` (right-centre by default).
import { SEASONS, seasonEnabled, seasonState, seasonTheme } from './seasonal.mjs';
import { seasonIcon } from './season-icons.mjs';

export const SEASON_ART_DIR = '/activities/event-horizon/assets/';
export const SEASON_ART = Object.freeze({
  classic: { src: 'season-classic.webp', focus: '78% 50%' },
  halloween: { src: 'season-halloween.webp', focus: '78% 50%' },
  thanksgiving: { src: 'season-thanksgiving.webp', focus: '78% 50%' },
  christmas: { src: 'season-christmas.webp', focus: '78% 50%' },
});

// Everything a button needs, without the DOM (tested).
export function seasonButtonModel(season, availability) {
  const state = seasonState(season, availability), art = SEASON_ART[season.id] ?? null;
  const [from, to] = seasonTheme(season.id).swatch;
  return {
    id: season.id, name: season.name, enabled: seasonEnabled(season, availability),
    comingSoon: state === 'coming_soon', hidden: state === 'hidden',
    src: art ? SEASON_ART_DIR + art.src : null, focus: art?.focus ?? '78% 50%', from, to,
  };
}
export const seasonButtonModels = availability => SEASONS.map(s => seasonButtonModel(s, availability)).filter(m => !m.hidden);

// Banners that failed this session go straight to the fallback on the next render.
const missingArt = new Set();
// data-art: loading (gradient in the season's colours) -> ready | fallback.
export function attachSeasonArt(img, button, src) {
  const set = state => { button.dataset.art = state; };
  if (!src || missingArt.has(src)) { set('fallback'); return; }
  set('loading');
  img.onload = () => set(img.naturalWidth ? 'ready' : 'fallback');
  img.onerror = () => { missingArt.add(src); set('fallback'); };
  img.src = src;
  if (img.complete && img.naturalWidth) set('ready');
}

export function createSeasonButton(model, { doc = document, onPick = () => {} } = {}) {
  const el = (tag, className, text) => { const node = doc.createElement(tag); if (className) node.className = className; if (text != null) node.textContent = text; return node; };
  const button = el('button', 'season-option');
  button.type = 'button'; button.disabled = !model.enabled;
  button.style.setProperty('--season', model.from); button.style.setProperty('--season-to', model.to);
  button.style.setProperty('--focus', model.focus);
  const art = el('span', 'season-art'), img = el('img'), scrim = el('span', 'season-scrim'), check = el('span', 'season-check', '✓');
  img.alt = ''; img.decoding = 'async'; img.draggable = false;
  art.append(img);
  const badge = el('span', 'season-swatch'); badge.append(seasonIcon(model.id, doc));
  const label = el('span', 'season-label'); label.append(el('span', 'season-name', model.name));
  if (!model.enabled) label.append(el('small', 'season-soon', model.comingSoon ? 'Coming soon' : 'Unavailable'));
  for (const node of [art, scrim, check]) node.setAttribute('aria-hidden', 'true');
  button.append(art, scrim, badge, label, check);
  attachSeasonArt(img, button, model.src);
  if (model.enabled) {
    button.dataset.season = model.id;
    button.addEventListener('click', () => onPick(model.id));
  }
  return button;
}
