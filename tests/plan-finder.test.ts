import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { aiChoice, planFor, planQuestions } from '../src/features/setup/planQuestions.ts';

test('the plan finder follows the tier cards and uses compact choices in a dialog', () => {
  const page = readFileSync(new URL('../src/pages/PremiumPage.tsx', import.meta.url), 'utf8');
  const finder = readFileSync(new URL('../src/features/setup/PlanFinder.tsx', import.meta.url), 'utf8');
  assert.match(page, /pricing-plans-grid[\s\S]*<PlanFinder[\s\S]*pricing-briefing/);
  assert.match(finder, /<dialog\b/);
  assert.doesNotMatch(finder, /<select\b/);
});

test('numeric options cover all supported counts without spanning a plan boundary', () => {
  const limits = { creators: 5, commands: 25, roles: 10, embeds: 100, accounts: 3 };
  for (const { field, options } of planQuestions().steps) {
    if (field === 'analytics' || field === 'ai') continue;
    let count = 0;
    for (const { label, value } of options) {
      assert.equal(label, count === value ? String(count) : `${count}–${value}`);
      const tier = planFor({ [field]: value });
      for (; count <= value; count++) assert.equal(planFor({ [field]: count }), tier);
    }
    assert.equal(count - 1, limits[field]);
  }
});

test('a server upgrade starts with its feature and existing capacity, once', () => {
  for (const [task, field, count] of [
    ['reaction-roles', 'roles', 2], ['embeds', 'embeds', 37], ['custom-commands', 'commands', 7],
    ['twitch', 'creators', 3], ['kick', 'creators', 4], ['youtube', 'creators', 5],
  ] as const) {
    const { steps, initial } = planQuestions(task, count);
    assert.equal(steps[0].field, field);
    assert.equal(new Set(steps.map(s => s.field)).size, steps.length);
    assert.equal(initial[field], count);
    assert.equal(planFor(initial), 'plus');
  }
  assert.equal(planFor(planQuestions('analytics').initial), 'plus');
  assert.equal(planFor(planQuestions('ai').initial), 'pro');
});

test('a higher AI allowance or multiple X accounts can change the suggested tier', () => {
  assert.equal(planFor({ roles: 1, embeds: 5, ai: 0 }), 'free');
  assert.equal(planFor({ roles: 2, ai: 0 }), 'plus');
  assert.equal(planFor({ accounts: 2, analytics: 1 }), 'pro');
  assert.equal(planFor({ accounts: 3, ai: aiChoice.highest }), 'max');
});

test('AI emotes require Plus and do not override a higher requirement', () => {
  const ai = planQuestions().steps.find(step => step.field === 'ai')!;
  assert.deepEqual(ai.options.map(({ value }) => planFor({ ai: value })), ['free', 'plus', 'pro', 'max']);
  const emotes = ai.options.find(option => option.label.includes('emotes'))!;
  assert.equal(planFor({ ai: emotes.value }), 'plus');
  assert.equal(planFor({ ai: emotes.value, accounts: 2 }), 'pro');
});
