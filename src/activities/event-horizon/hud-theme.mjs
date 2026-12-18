// HUD colour tokens from the flight's sector and season. Pure, so tests can prove
// every sector/season combination keeps HUD text readable.
//
// The material is dark glass tinted by the sector's glow colour. Only the
// material (edges, inner glow, corner accents, tint) follows the sector; the
// meaning colours (heat, gold rewards, violet Phase Shift, red curses) never
// change, so a colour always means the same thing on every course.
//
// Contrast is checked the strict way: the panel is composited over a white
// backdrop (the brightest thing the HDR scene could put behind it), and every
// text colour used on a panel must still reach 4.5:1 against that result.
import { sectorTheme, resolveSector } from './sectors.mjs';

// Panel opacity. Text contrast is guaranteed at this alpha over a white backdrop.
export const PANEL_ALPHA = .84;
// The top highlight gradient adds at most this much accent light behind text.
export const PANEL_SHEEN = .1;
export const MIN_CONTRAST = 4.5;
// Text colours that keep their meaning in every sector.
export const MEANING = Object.freeze({
  ink: '#f4f8fb', dim: '#b9c9d8', gold: '#ffd76a', heat: '#ffc290', hot: '#ffac84', curse: '#ffb3bd',
  violet: '#d9c8ff', cyan: '#a2f1ff', boon: '#8ff7ff',
});

const clamp01 = n => Math.min(1, Math.max(0, n));
export function hexToRgb(hex) {
  const n = Number.parseInt(hex.replace('#', '').slice(0, 6), 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}
export function rgbToHex(rgb) {
  return `#${rgb.map(v => Math.round(clamp01(v) * 255).toString(16).padStart(2, '0')).join('')}`;
}
function rgbToHsl([r, g, b]) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min, s = l > .5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hslToRgb([h, s, l]) {
  const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)];
}
// WCAG relative luminance and contrast ratio (sRGB).
export function luminance(rgb) {
  const lin = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
  const [r, g, b] = rgb.map(lin);
  return .2126 * r + .7152 * g + .0722 * b;
}
export function contrast(a, b) {
  const la = luminance(typeof a === 'string' ? hexToRgb(a) : a), lb = luminance(typeof b === 'string' ? hexToRgb(b) : b);
  return (Math.max(la, lb) + .05) / (Math.min(la, lb) + .05);
}
// Browsers blend translucent layers in sRGB.
const over = (top, alpha, under) => top.map((v, i) => v * alpha + under[i] * (1 - alpha));

// The brightest the panel can get behind text: tint at PANEL_ALPHA over white,
// plus the top sheen (counted as white light, which is brighter than any accent).
export function worstPanel(palette) {
  const glass = over(hexToRgb(palette.panel), PANEL_ALPHA, [1, 1, 1]);
  return over([1, 1, 1], PANEL_SHEEN, glass);
}

// Lighten a colour (keeping hue) until it reaches the contrast target on `bg`.
function readableOn(rgb, bg, target = MIN_CONTRAST + .15) {
  let [h, s, l] = rgbToHsl(rgb);
  for (let i = 0; i < 40 && contrast(hslToRgb([h, s, l]), bg) < target; i++) { l = Math.min(.97, l + .02); s = Math.max(0, s - .01); }
  return hslToRgb([h, s, l]);
}

// Tokens for one sector/season: hex strings for CSS custom properties.
export function hudPalette(sector = 0, season = 'classic') {
  const theme = sectorTheme(sector, season);
  const [h, s] = rgbToHsl(theme.glow);
  const [h2, s2] = rgbToHsl(theme.ring);
  // Dark, low-saturation tint for the glass; a bright clamped accent for light.
  const panel = hslToRgb([h, Math.min(s, .42), .07]);
  const deep = hslToRgb([h, Math.min(s, .5), .035]);
  const accentRaw = hslToRgb([h, Math.min(s, .85), Math.min(.72, Math.max(.6, rgbToHsl(theme.glow)[2]))]);
  const accent2Raw = hslToRgb([h2, Math.min(s2, .7), .84]);
  const bg = worstPanel({ panel: rgbToHex(panel) });
  return {
    sector: theme.sector, season: theme.season,
    panel: rgbToHex(panel), deep: rgbToHex(deep),
    // Saturated light for edges, rings and glows (never used for text).
    glow: rgbToHex(hslToRgb([h, Math.min(s, .9), .62])),
    // Used for edges, glows and small labels; lifted until readable as text.
    accent: rgbToHex(readableOn(accentRaw, bg)), accent2: rgbToHex(readableOn(accent2Raw, bg)),
    dim: rgbToHex(readableOn(hexToRgb(MEANING.dim), bg)),
  };
}

// The CSS custom properties written on the game root.
export function paletteVars(p) {
  return { '--hud-panel': p.panel, '--hud-deep': p.deep, '--hud-glow': p.glow, '--hud-accent': p.accent, '--hud-accent-2': p.accent2, '--hud-dim': p.dim };
}

// Writes the palette for (sector, season) on `node` when it changes. The current
// key lives on the node, so every caller (lobby season picker, flight HUD) agrees.
// The renderer's dev-only ?sector= QA override wins here too, so screenshots match.
export function applyHudTheme(node, sector, season = 'classic') {
  const id = resolveSector(Number.isInteger(sector) ? sector : 0), key = `${id}:${season}`;
  if (node.dataset.hudTheme === key) return false;
  node.dataset.hudTheme = key;
  for (const [name, value] of Object.entries(paletteVars(hudPalette(id, season)))) node.style.setProperty(name, value);
  return true;
}
