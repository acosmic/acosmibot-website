import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { AI_TABS, dirtyAiTabs, resolveAiTab } from '../src/features/ai/aiTabs.ts';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const read = (path: string) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

/** Loads a src/features/ai module by transpiling it, with the API client stubbed out. */
function loadAiModule(name: string): Record<string, any> {
  const cache = new Map<string, Record<string, any>>();
  const load = (file: string): Record<string, any> => {
    const cached = cache.get(file);
    if (cached) return cached;
    const url = new URL(`../src/features/ai/${file}`, import.meta.url);
    if (file.endsWith('.json')) return JSON.parse(readFileSync(url, 'utf8'));
    const compiled = ts.transpileModule(readFileSync(url, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, resolveJsonModule: true, esModuleInterop: true },
    }).outputText;
    const exports: Record<string, any> = {};
    cache.set(file, exports);
    const localRequire = (dep: string) => {
      if (dep === '@/api/config') return { configApi: {} };
      if (dep.startsWith('./')) {
        const target = dep.slice(2);
        return load(target.endsWith('.json') ? target : `${target}.ts`);
      }
      return require(dep);
    };
    new Function('require', 'exports', 'module', compiled)(localRequire, exports, { exports });
    return exports;
  };
  return load(name);
}

const { basicAiPayload, advancedAiPayload } = loadAiModule('useAiConfig.ts');

const baseForm = () => ({
  enabled: false,
  instructions: 'old',
  active_personality_id: 'cowboy',
  personality_intensity: 3,
  personalities: [
    { id: 'default', name: 'Acosmibot', instructions: 'Be Acosmibot.', built_in: true },
    { id: 'cowboy', name: 'Cowboy', instructions: 'Yeehaw.', built_in: true },
    { id: 'custom-1', name: 'Mine', instructions: 'legacy', built_in: false },
  ],
  channel_mode: 'exclude',
  excluded_channels: ['1'],
  allowed_channels: ['2'],
  web_search: true,
  tools: { web_search: false, image_search: true },
  memory_enabled: true,
  personality_marketplace_enabled: true,
  active_personality_effect: { personality_id: 'cowboy', activated_by: '9', expires_at: '2030-01-01T00:00:00Z' },
  active_trait_effects: [{ trait_id: 'ultra-terse' }],
  ambient_enabled: true,
  timezone: 'UTC',
});

test('a Free or Plus save sends only the keys every plan may change', () => {
  assert.deepEqual(basicAiPayload(baseForm()), {
    enabled: false,
    tools: { web_search: false, image_search: true },
    web_search: false,
    channel_mode: 'exclude',
    allowed_channels: ['2'],
    excluded_channels: ['1'],
  });
});

test('a Pro or Max save drops the runtime lease keys and follows the chosen personality', () => {
  const payload = advancedAiPayload(baseForm());
  assert.equal('active_personality_effect' in payload, false);
  assert.equal('active_trait_effects' in payload, false);
  assert.equal(payload.active_personality_id, 'cowboy');
  assert.equal(payload.instructions, 'Yeehaw.');
  assert.equal(payload.web_search, false, 'web_search mirrors the tool switch');
  assert.equal(payload.ambient_enabled, true);
  assert.equal(payload.memory_enabled, true);

  const custom = advancedAiPayload({ ...baseForm(), active_personality_id: 'custom-1' });
  assert.equal(custom.active_personality_id, 'custom-1');
  assert.equal(custom.instructions, '', 'custom personalities are described by their profile');
});

test('unknown or missing tab values fall back to Personality', () => {
  assert.deepEqual(AI_TABS.map(tab => tab.id), ['personality', 'shop', 'memory', 'behavior']);
  assert.equal(resolveAiTab(null), 'personality');
  assert.equal(resolveAiTab('bogus'), 'personality');
  assert.equal(resolveAiTab('memory'), 'memory');
});

test('each tab reports only its own unsaved changes', () => {
  const personality = (id: string) => ({ id, name: id, instructions: '', built_in: true, profile: { role: id }, member_enabled: false, price_acosmicoins: 0, duration_minutes: 10, legacy_unstructured: false });
  const saved: any = {
    active_personality_id: 'default', personality_intensity: 5, personalities: [personality('default'), personality('cowboy')],
    personality_marketplace_enabled: false, max_active_traits: 3, traits: [], memory_enabled: true, memory_excluded_channels: [],
    tools: { web_search: true }, web_search: true, channel_mode: 'all', allowed_channels: [], excluded_channels: [], timezone: 'UTC',
  };
  const none = { personality: false, shop: false, memory: false, behavior: false };
  assert.deepEqual(dirtyAiTabs(saved, structuredClone(saved)), none);
  assert.deepEqual(dirtyAiTabs(saved, { ...saved, active_personality_id: 'cowboy' }), { ...none, personality: true });
  const listed = { ...saved, personalities: [personality('default'), { ...personality('cowboy'), member_enabled: true }] };
  assert.deepEqual(dirtyAiTabs(saved, listed), { ...none, shop: true });
  assert.deepEqual(dirtyAiTabs(saved, { ...saved, memory_enabled: false }), { ...none, memory: true });
  assert.deepEqual(dirtyAiTabs(saved, { ...saved, timezone: 'Europe/Paris' }), { ...none, behavior: true });
  assert.deepEqual(dirtyAiTabs(undefined, saved), none);
});

test('the page keeps one form, a ?tab= search param and one Save bar', async () => {
  const page = await read('src/features/ai/AiPage.tsx');
  assert.match(page, /useDirtyState<AiConfig>\(data\)/);
  assert.match(page, /resolveAiTab\(params\.get\('tab'\)\)/);
  assert.match(page, /setParams\(next === DEFAULT_AI_TAB \? \{\} : \{ tab: next \}, \{ replace: true \}\)/);
  assert.equal((page.match(/<SaveBar/g) ?? []).length, 1);
  assert.match(page, /locked \? basicAiPayload\(form\) : advancedAiPayload\(form\)/);
  assert.doesNotMatch(page, /Unlock advanced AI customization/);
});

test('the locked personality picker never writes to the form', async () => {
  const tab = await read('src/features/ai/PersonalityTab.tsx');
  assert.match(tab, /const choose = \(id: string\) => \{ if \(!locked && !lease\) setForm/);
  assert.match(tab, /const customize = \(sourceId: string\) => \{\s*if \(locked\) return;/);
  assert.match(tab, /const create = \(\) => \{\s*if \(locked\) return;/);
  assert.match(tab, /to=\{`\/pricing\?guild=\$\{guildId\}`\}[^>]*>Unlock with Pro/);
});

test('member shop text says personality and trait, not effect or persona', async () => {
  const shop = await read('src/features/ai/MemberShopTab.tsx');
  const strip = await read('src/features/ai/AiStatusStrip.tsx');
  const visible = (source: string) => [...source.matchAll(/>([^<>{}]+)</g), ...source.matchAll(/(?:description|label|title)="([^"]+)"/g)]
    .map(match => match[1]).join(' ');
  for (const source of [shop, strip]) {
    assert.doesNotMatch(visible(source), /\b(effects?|personas?|voice shop)\b/i);
  }
  assert.match(shop, /any member with enough Acosmicoins can change the server’s personality/);
});
