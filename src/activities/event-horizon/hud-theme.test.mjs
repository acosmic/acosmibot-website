import test from 'node:test';
import assert from 'node:assert/strict';
import { MEANING, MIN_CONTRAST, contrast, hexToRgb, hudPalette, paletteVars, worstPanel, applyHudTheme } from './hud-theme.mjs';
import { SECTOR_COUNT } from './sectors.mjs';

const SEASONS = ['classic', 'halloween', 'thanksgiving', 'christmas'];

test('every HUD text colour clears 4.5:1 on its panel in every sector and season', () => {
  let worst = Infinity;
  for (const season of SEASONS) for (let sector = 0; sector < SECTOR_COUNT; sector++) {
    const p = hudPalette(sector, season), panel = worstPanel(p);
    for (const [name, colour] of Object.entries({ accent: p.accent, accent2: p.accent2, dim: p.dim, ...MEANING })) {
      const ratio = contrast(hexToRgb(colour), panel);
      worst = Math.min(worst, ratio);
      assert.ok(ratio >= MIN_CONTRAST, `${season} sector ${sector} ${name} ${colour}: ${ratio.toFixed(2)}`);
    }
  }
  assert.ok(worst >= MIN_CONTRAST);
});

test('palettes follow the sector: different sectors tint differently, same input is stable', () => {
  assert.deepEqual(hudPalette(3, 'classic'), hudPalette(3, 'classic'));
  const glows = new Set(Array.from({ length: SECTOR_COUNT }, (_, i) => hudPalette(i, 'classic').glow));
  assert.ok(glows.size > 1);
  assert.deepEqual(Object.keys(paletteVars(hudPalette(0))).sort(), ['--hud-accent', '--hud-accent-2', '--hud-deep', '--hud-dim', '--hud-glow', '--hud-panel']);
});

test('applyHudTheme writes custom properties only when the theme changes', () => {
  const writes = [];
  const node = { dataset: {}, style: { setProperty: (k, v) => writes.push([k, v]) } };
  assert.equal(applyHudTheme(node, 2, 'classic'), true);
  const n = writes.length;
  assert.ok(n >= 6);
  assert.equal(applyHudTheme(node, 2, 'classic'), false);
  assert.equal(writes.length, n);
  assert.equal(applyHudTheme(node, 2, 'halloween'), true);
});
