import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('pricing cards share equal tracks at desktop, tablet and phone widths', () => {
  const css = readFileSync(new URL('../src/styles/pricing.css', import.meta.url), 'utf8');
  const tracks = [...css.matchAll(/\.pricing-page \.pricing-plans-grid\s*\{[^}]*?grid-template-columns:\s*([^;]+)/g)];
  assert.deepEqual(tracks.map(match => match[1]), [
    'repeat(4, minmax(0, 1fr))', 'repeat(2, minmax(0, 1fr))', '1fr',
  ]);
});
