import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PREVIEW_SAMPLES, previewErrorMessage, previewRequest, sampleQuestion } from '../src/features/ai/personalityPreview.ts';

const read = (path: string) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const profile = { role: 'A draft', origin: '', motivation: '', flaw: '', facets: {}, catchphrases: [], motifs: [], terms_of_address: [] } as any;

test('the compact picker offers the six current voices with five strengths for each alternate voice', async () => {
  const catalog = JSON.parse(await read('src/features/ai/personaCatalog.json'));
  assert.deepEqual(catalog.map((item: { id: string }) => item.id), ['cowboy', 'shakespearean', 'caveman', 'legalese', 'gangster']);
  for (const item of catalog) {
    const replies = [item.samples.subtle, ...item.middle, item.samples.full];
    assert.equal(replies.length, 5);
    assert.equal(new Set(replies).size, 5);
  }
  const tab = await read('src/features/ai/PersonalityTab.tsx');
  assert.doesNotMatch(tab, /personality-voice-block|nothing to restyle/);
  assert.match(tab, /aria-pressed=\{previewed.id === item.id\}/);
  assert.match(tab, /if \(item.id === form.active_personality_id\) return null;/);
});

test('the three samples match the contract and the match question', () => {
  assert.deepEqual(PREVIEW_SAMPLES.map(sample => sample.id), ['match', 'howto', 'greeting']);
  assert.equal(sampleQuestion('match'), 'Why did we lose that match?');
});

test('a preview sends the current draft, a bounded intensity and the chosen sample', () => {
  assert.deepEqual(previewRequest({ name: '  Draft  ', profile }, 3, 'howto'), {
    personality: { name: 'Draft', profile }, intensity: 3, sample: 'howto',
  });
  assert.equal(previewRequest({ name: 'x', profile }, 9, 'match').intensity, 5);
  assert.equal(previewRequest({ name: 'x', profile }, 0, 'match').intensity, 1);
});

test('the API message is shown; bare status errors get a friendly line', () => {
  const apiError = (message: string, status: number) => Object.assign(new Error(message), { status });
  assert.equal(previewErrorMessage(apiError('Too many previews this hour.', 429)), 'Too many previews this hour.');
  assert.match(previewErrorMessage(apiError('API error 429', 429)), /a lot of samples/);
  assert.match(previewErrorMessage(apiError('API error 503', 503)), /can’t be reached/);
  assert.match(previewErrorMessage(apiError('API error 504', 504)), /took too long/);
  assert.equal(previewErrorMessage(new TypeError('Failed to fetch')), 'Could not get a sample. Try again.');
  assert.equal(previewErrorMessage(undefined), 'Could not get a sample. Try again.');
});

test('the preview endpoint follows the contract and never fires on its own', async () => {
  const api = await read('src/api/config.ts');
  assert.match(api, /`\/api\/guilds\/\$\{guildId\}\/ai\/personality-preview`/);
  assert.match(api, /method: 'POST', body: JSON\.stringify\(body\)/);
  const tryIt = await read('src/features/ai/PersonalityTryIt.tsx');
  assert.doesNotMatch(tryIt, /useEffect/);
  assert.match(tryIt, /disabled=\{preview\.isPending \|\| nameMissing\}/);
  const tab = await read('src/features/ai/PersonalityTab.tsx');
  assert.match(tab, /\{!locked && item\.id !== DEFAULT_PERSONALITY_ID && \([\s\S]*?<details[\s\S]*?<PersonalityTryIt/);
  assert.match(tab, /<button type="button" className="btn primary" onClick=\{\(\) => choose\(item\.id\)\}>/);
  assert.match(tab, /A member’s takeover is running\. Your choice goes live when it ends\./);
});
