import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_CUSTOM_PERSONALITIES,
  activeTimedPersonality,
  choosePersonality,
  createPersonality,
  customizePersonality,
  removePersonality,
  uniqueName,
} from '../src/features/ai/personalitySelection.ts';

const profile = {
  role: 'A helpful voice', origin: 'o', motivation: 'm', flaw: 'f',
  facets: { mood: 'neutral', register: 'neutral', brevity: 'balanced', imagination: 'grounded', attitude: 'straightforward', delivery: 'conversational' },
  catchphrases: ['hi'], motifs: [], terms_of_address: [],
};
const personality = (id: string, name: string, built_in = true) => ({
  id, name, built_in, instructions: id === 'default' ? 'Be Acosmibot.' : '',
  profile: structuredClone(profile), legacy_unstructured: false,
});
const library = () => [personality('default', 'Acosmibot'), personality('cowboy', 'Cowboy'), personality('pirate', 'Pirate')];
const form = (active: string, intensity: 1 | 2 | 3 | 4 | 5 = 5, personalities = library()) =>
  ({ active_personality_id: active, personality_intensity: intensity, personalities });

test('choosing another voice while Acosmibot is chosen starts intensity at 3', () => {
  assert.deepEqual(choosePersonality(form('default', 5), 'cowboy'), {
    active_personality_id: 'cowboy', instructions: '', personality_intensity: 3,
  });
  assert.equal(choosePersonality(form('default', 1), 'cowboy').personality_intensity, 3);
});

test('intensity is left alone in every other switch', () => {
  assert.deepEqual(choosePersonality(form('cowboy', 5), 'pirate'), { active_personality_id: 'pirate', instructions: '' });
  assert.deepEqual(choosePersonality(form('cowboy', 2), 'default'), { active_personality_id: 'default', instructions: 'Be Acosmibot.' });
  assert.deepEqual(choosePersonality(form('cowboy', 4), 'cowboy'), {});
  assert.deepEqual(choosePersonality(form('default', 5), 'default'), {});
  assert.deepEqual(choosePersonality(form('default', 5), 'missing'), {});
});

test('customizing the chosen built-in moves the choice to the copy', () => {
  const updates = customizePersonality(form('cowboy', 4), 'cowboy', 'custom-1');
  assert.ok(updates);
  const copy = updates.personalities!.at(-1)!;
  assert.equal(copy.id, 'custom-1');
  assert.equal(copy.name, 'Cowboy Copy');
  assert.equal(copy.built_in, false);
  assert.deepEqual(copy.profile, profile);
  assert.equal(updates.active_personality_id, 'custom-1');
  assert.equal(updates.personality_intensity, undefined, 'intensity stays as chosen');
});

test('customizing the chosen Acosmibot follows the switch-from-default rule', () => {
  const updates = customizePersonality(form('default', 5), 'default', 'custom-1')!;
  assert.equal(updates.active_personality_id, 'custom-1');
  assert.equal(updates.personality_intensity, 3);
});

test('customizing a voice that is not chosen keeps the current choice', () => {
  const updates = customizePersonality(form('pirate', 2), 'cowboy', 'custom-1')!;
  assert.equal(updates.personalities!.length, 4);
  assert.equal(updates.active_personality_id, undefined);
  assert.equal(updates.personality_intensity, undefined);
});

test('the copy does not share its profile with the original', () => {
  const start = form('cowboy');
  const updates = customizePersonality(start, 'cowboy', 'custom-1')!;
  updates.personalities!.at(-1)!.profile.catchphrases.push('changed');
  assert.deepEqual(start.personalities[1].profile.catchphrases, ['hi']);
});

test('copies get unique names and the custom limit holds', () => {
  const once = customizePersonality(form('default'), 'cowboy', 'custom-1')!;
  const twice = customizePersonality(form('default', 5, once.personalities!), 'cowboy', 'custom-2')!;
  assert.equal(twice.personalities!.at(-1)!.name, 'Cowboy Copy 2');
  const full = [...library(), ...Array.from({ length: MAX_CUSTOM_PERSONALITIES }, (_, i) => personality(`c${i}`, `C${i}`, false))];
  assert.equal(customizePersonality(form('cowboy', 5, full), 'cowboy', 'x'), null);
  assert.equal(createPersonality(form('cowboy', 5, full), 'x', profile), null);
  assert.equal(customizePersonality(form('cowboy'), 'missing', 'x'), null);
  assert.equal(uniqueName('A'.repeat(60), []).length, 48);
});

test('creating a personality never changes the server choice', () => {
  const updates = createPersonality(form('cowboy', 4), 'custom-1', profile)!;
  assert.deepEqual(Object.keys(updates), ['personalities']);
  assert.equal(updates.personalities!.at(-1)!.name, 'My Personality');
});

test('removing the chosen custom personality returns to Acosmibot; leased or built-in ones stay', () => {
  const withCustom = [...library(), personality('custom-1', 'Mine', false)];
  assert.deepEqual(removePersonality(form('custom-1', 4, withCustom), 'custom-1'), {
    personalities: library(), active_personality_id: 'default', instructions: 'Be Acosmibot.',
  });
  assert.deepEqual(removePersonality(form('cowboy', 4, withCustom), 'custom-1'), { personalities: library() });
  assert.equal(removePersonality(form('cowboy', 4, withCustom), 'custom-1', 'custom-1'), null);
  assert.equal(removePersonality(form('cowboy', 4, withCustom), 'cowboy'), null);
});

test('a running timed personality is detected from the saved config; expired or missing ones are not', () => {
  const now = Date.parse('2030-01-01T12:00:00Z');
  const effect = { personality_id: 'cowboy', activated_by: '1', expires_at: '2030-01-01T12:10:00Z' };
  assert.deepEqual(activeTimedPersonality({ active_personality_effect: effect }, now), effect);
  assert.equal(activeTimedPersonality({ active_personality_effect: { ...effect, expires_at: '2030-01-01T11:59:00Z' } }, now), null);
  assert.equal(activeTimedPersonality({ active_personality_effect: { ...effect, expires_at: 'not a date' } }, now), null);
  assert.equal(activeTimedPersonality({ active_personality_effect: null }, now), null);
  assert.equal(activeTimedPersonality(undefined, now), null);
});

test('Customize still moves the selection while a takeover runs (the choice applies when it ends)', () => {
  const updates = customizePersonality(form('cowboy', 4), 'cowboy', 'custom-1')!;
  assert.equal(updates.active_personality_id, 'custom-1');
  const copy = updates.personalities!.at(-1)!;
  for (const key of ['member_enabled', 'price_acosmicoins', 'duration_minutes']) assert.equal(key in copy, false, key);
});

test('removing a custom personality also drops it from the takeover exclusions', () => {
  const withCustom = [...library(), personality('custom-1', 'Mine', false)];
  const start = { ...form('cowboy', 4, withCustom), takeover_excluded_personality_ids: ['pirate', 'custom-1'] };
  assert.deepEqual(removePersonality(start, 'custom-1')!.takeover_excluded_personality_ids, ['pirate']);
  const notExcluded = { ...form('cowboy', 4, withCustom), takeover_excluded_personality_ids: ['pirate'] };
  assert.equal('takeover_excluded_personality_ids' in removePersonality(notExcluded, 'custom-1')!, false);
});
