// Small stroked 24x24 icons for course ids, inlined as SVG because the Activity
// ships no icon font and must not fetch new asset types. Shapes are simple so
// they stay legible at 14-18 px on a phone. Every icon is decorative
// (aria-hidden): the text beside it always carries the meaning.
const SVG = 'http://www.w3.org/2000/svg';
const c = (cx, cy, r) => ['circle', { cx, cy, r }];
const p = d => ['path', { d }];

const MAGNET = [p('M6 3h4v8a2 2 0 0 0 4 0V3h4v8a6 6 0 0 1-12 0z'), p('M6 7h4'), p('M14 7h4')];
const SHIELD = [p('M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z')];
const CHAIN = [p('M9 15l6-6'), p('M11 6l1-1a4 4 0 0 1 6 6l-1 1'), p('M13 18l-1 1a4 4 0 0 1-6-6l1-1')];

export const ICONS = Object.freeze({
  anomaly: {
    heavy: [p('M12 3v12'), p('M7 10l5 5 5-5'), p('M5 21h14')],
    light: [p('M12 21V9'), p('M7 14l5-5 5 5'), p('M5 3h14')],
    retro: [p('M3 12a9 9 0 1 0 3-6.7'), p('M3 4v5h5')],
    dense: [p('M6 6h.01M12 6h.01M18 6h.01M6 12h.01M12 12h.01M18 12h.01M6 18h.01M12 18h.01M18 18h.01')],
    inverted: [p('M7 4v16'), p('M3 16l4 4 4-4'), p('M17 20V4'), p('M13 8l4-4 4 4')],
    starved: [p('M13 2 4 14h7l-1 8 9-12h-7z'), p('M3 3l18 18')],
    hotzone: [p('M12 22c4 0 7-3 7-7 0-5-5-7-5-12-3 2-4 5-4 8-1-1-2-2-2-4-2 2-3 5-3 8 0 4 3 7 7 7z')],
    whitehole: [c(12, 12, 3), p('M12 2v4M12 18v4M2 12h4M18 12h4'), p('M10 4l2-2 2 2M10 20l2 2 2-2M4 10l-2 2 2 2M20 10l2 2-2 2')],
  },
  format: {
    endless: [p('M6 16c-2.2 0-4-1.8-4-4s1.8-4 4-4c4 0 8 8 12 8 2.2 0 4-1.8 4-4s-1.8-4-4-4c-4 0-8 8-12 8z')],
    sprint: [c(12, 14, 8), p('M12 14l3-3'), p('M10 2h4')],
    depth: [p('M6 5l6 6 6-6'), p('M6 13l6 6 6-6')],
    bossrush: [p('M4 4l4 5h8l4-5v9a8 8 0 0 1-16 0z'), p('M9 13h.01M15 13h.01')],
  },
  phase: {
    convoy: [p('M3 20h5v-5h5v-5h5V5h3')],
    tide: [p('M2 7c2-2 4-2 6 0s4 2 6 0 4-2 6 0'), p('M2 13c2-2 4-2 6 0s4 2 6 0 4-2 6 0'), p('M2 19c2-2 4-2 6 0s4 2 6 0 4-2 6 0')],
    pulsar: [c(12, 12, 2), p('M6.3 6.3a8 8 0 0 0 0 11.4'), p('M17.7 6.3a8 8 0 0 1 0 11.4')],
    flares: [c(7, 12, 3), p('M10 11l11-6'), p('M10 13l11 6'), p('M21 5a12 12 0 0 1 0 14')],
    jets: [c(12, 12, 3), p('M12 2v6M9 5l3-3 3 3'), p('M12 16v6M9 19l3 3 3-3')],
    wells: [p('M12 12a2 2 0 1 0 2-2 4 4 0 1 0 4 4 6 6 0 1 0-6 6')],
    rift: [c(7, 12, 4), c(17, 12, 4), p('M11 12h2')],
    comets: [c(17, 7, 3), p('M14.5 9.5 3 21'), p('M13 6 5 14'), p('M18 10l-6 8')],
    mines: [c(12, 12, 5), p('M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2')],
    asteroids: [p('M5 8l5-4 7 2 3 6-3 7-7 1-5-5z')],
    orbit: [c(12, 12, 9), c(12, 3, 1.5)],
    inversion: [p('M7 4v16'), p('M3 16l4 4 4-4'), p('M17 20V4'), p('M13 8l4-4 4 4')],
    breachstorm: [p('M13 2 4 14h7l-1 8 9-12h-7z')],
  },
  gate: {
    magnet: MAGNET, shield: SHIELD,
    overcharge: [p('M13 2 4 14h7l-1 8 9-12h-7z')],
    coolant: [p('M12 2v20'), p('M4 7l16 10'), p('M4 17 20 7')],
    longchain: CHAIN,
    lens: [c(11, 11, 7), p('M21 21l-5-5')],
    glass: [p('M4 4h16v16H4z'), p('M12 4l-2 6 4 3-3 7')],
    overdrive: [p('M4 18a9 9 0 1 1 16 0'), p('M12 14l5-5')],
    blinddive: [p('M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z'), p('M3 3l18 18')],
    ballast: [p('M6 9h12l3 12H3z'), c(12, 6, 2.5)],
  },
  powerup: {
    magnet: MAGNET, shield: SHIELD,
    slow: [p('M6 2h12M6 22h12'), p('M7 2v3a5 5 0 0 0 10 0V2'), p('M7 22v-3a5 5 0 0 1 10 0v3')],
    double: [p('M8 8h12v12H8z'), p('M4 16V4h12')],
  },
  bounty: {
    chain: CHAIN,
    shards: [p('M12 2l7 10-7 10-7-10z')],
    close: [c(15, 9, 4), p('M2 13h7'), p('M4 17h9'), p('M7 21h8')],
    survive: [c(12, 12, 9), p('M12 7v5l3 2')],
    deep: [c(12, 12, 9), c(12, 12, 5), c(12, 12, 1)],
    phase: [p('M4 12l8-8v16z'), p('M12 12l8-8v16z')],
  },
  misc: {
    check: [p('M5 12l5 5 9-10')],
    ship: [p('M12 2l7 18-7-4-7 4z')],
    sector: [c(12, 12, 4), p('M2 12c3-5 17-5 20 0-3 5-17 5-20 0z')],
    star: [p('M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z')],
    bonus: [c(7, 7, 2.5), c(17, 17, 2.5), p('M19 5 5 19')],
    crown: [p('M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z')],
  },
  // Collectible ship glyphs for the lobby picker (index = engine ship id).
  ship: {
    0: [p('M12 2l6 16-6-3-6 3z'), p('M9 14l-3 6M15 14l3 6')],
    1: [p('M12 2l3 9 7 5-8-1-2 7-2-7-8 1 7-5z')],
    2: [p('M12 2l7 6v8l-7 6-7-6V8z'), p('M12 6v12'), p('M8 11h8')],
    3: [p('M12 2c4 3 6 7 6 12l-3-2-3 4-3-4-3 2c0-5 2-9 6-12z'), p('M10 9h.01M14 9h.01')],
  },
});

export const hasIcon = (group, id) => Object.hasOwn(ICONS[group] ?? {}, id);

export function courseIcon(group, id, doc = document) {
  const svg = doc.createElementNS(SVG, 'svg');
  const attrs = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false' };
  for (const [key, value] of Object.entries(attrs)) svg.setAttribute(key, value);
  svg.classList.add('course-icon');
  for (const [tag, attributes] of ICONS[group]?.[id] ?? ICONS.misc.star) {
    const node = doc.createElementNS(SVG, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
    svg.append(node);
  }
  return svg;
}
