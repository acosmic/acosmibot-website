import test from 'node:test';
import assert from 'node:assert/strict';
import { DUST_BUDGET, dustBudget } from './pixi-dust.mjs';
import { FOG_SCALE, fogScale } from './pixi-fog.mjs';
import { STAR_BUDGET, BRIGHT_STARS, GALAXIES, starBudget } from './pixi-stars.mjs';

test('dust budgets follow the tier, scale with screen area and stop for reduced effects', () => {
  assert.deepEqual({ ...DUST_BUDGET }, { low: 0, medium: 4000, high: 16000, ultra: 40000 });
  assert.equal(dustBudget('low'), 0);
  assert.equal(dustBudget('medium'), 4000);
  assert.equal(dustBudget('ultra'), 40000);
  assert.equal(dustBudget('future-tier'), 16000);
  assert.equal(dustBudget('ultra', true), 0);
  assert.equal(dustBudget('high', false, 390 * 844), Math.round(16000 * 390 * 844 / (1280 * 800)));
  assert.equal(dustBudget('high', false, 100 * 100), Math.round(16000 * .3));
  assert.equal(dustBudget('high', false, 4000 * 3000), 16000);
});

test('fog resolution and star counts are tiered and off on low', () => {
  assert.equal(fogScale('low'), 0);
  assert.ok(fogScale('medium') > fogScale('high') && fogScale('high') > fogScale('ultra'));
  assert.equal(fogScale('unknown'), FOG_SCALE.high);
  assert.equal(starBudget('low'), 0);
  assert.equal(starBudget('medium'), STAR_BUDGET.medium + BRIGHT_STARS + GALAXIES);
  assert.ok(starBudget('ultra') > starBudget('high') && starBudget('high') > starBudget('medium'));
});
