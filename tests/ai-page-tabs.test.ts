import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { groupTools } from '../src/features/ai/toolGroups.ts';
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

const { basicAiPayload, advancedAiPayload, AI_TOOL_CATALOG, BASIC_AI_TOOLS, editableAiTools } = loadAiModule('useAiConfig.ts');

test('AI tool categories expose every available switch once and omit empty categories', () => {
  const all = AI_TOOL_CATALOG.map(({ name }: { name: string }) => name);
  for (const tools of [all, BASIC_AI_TOOLS, editableAiTools('plus')]) {
    const groups = groupTools(tools);
    assert.ok(groups.every((group) => group.tools.length > 0));
    assert.equal(new Set(groups.map((group) => group.title)).size, groups.length);
    assert.deepEqual(groups.flatMap((group) => group.tools).sort(), [...tools].sort());
  }
  assert.deepEqual(groupTools([]), []);
  assert.deepEqual(groupTools(['image_generation']).map((group) => group.title), ['Media']);
});

const baseForm = () => ({
  enabled: false,
  instructions: 'old',
  active_personality_id: 'cowboy',
  personality_intensity: 3,
  personalities: [
    { id: 'default', name: 'Acosmibot', instructions: 'Be Acosmibot.', built_in: true },
    { id: 'cowboy', name: 'Cowboy', instructions: 'Yeehaw.', built_in: true },
    { id: 'custom-1', name: 'Mine', instructions: 'legacy', built_in: false, member_enabled: true, price_acosmicoins: 5, duration_minutes: 0 },
  ],
  channel_mode: 'exclude',
  excluded_channels: ['1'],
  allowed_channels: ['2'],
  web_search: true,
  tools: { web_search: false, image_search: true },
  memory_enabled: true,
  personality_takeover_enabled: false,
  personality_marketplace_enabled: true,
  takeover_price_acosmicoins: 750,
  takeover_duration_minutes: 45,
  takeover_excluded_personality_ids: ['custom-1'],
  traits: [{ id: 'ultra-terse' }],
  max_active_traits: 2,
  active_personality_effect: { personality_id: 'cowboy', activated_by: '9', expires_at: '2030-01-01T00:00:00Z' },
  active_trait_effects: [{ trait_id: 'ultra-terse' }],
  ambient_enabled: true,
  timezone: 'UTC',
});

test('Plus adds just the two emote controls to the basic tool list', () => {
  assert.deepEqual(editableAiTools('free'), BASIC_AI_TOOLS);
  assert.deepEqual(editableAiTools('unknown'), BASIC_AI_TOOLS);
  for (const tier of ['plus', 'premium']) {
    assert.deepEqual(editableAiTools(tier), [...BASIC_AI_TOOLS, 'create_emote', 'emote_info']);
  }
  for (const tier of ['pro', 'max', 'premium_plus_ai']) {
    assert.deepEqual(editableAiTools(tier), AI_TOOL_CATALOG.map(({ name }: { name: string }) => name));
  }
  const tools = { ...baseForm().tools, create_emote: false, emote_info: true, member_memory: false };
  assert.deepEqual(basicAiPayload({ ...baseForm(), tools }).tools, tools);
});

test('a Free or Plus save sends chat, tools and channel scope only', () => {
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

const TAKEOVER_KEYS = ['personality_takeover_enabled', 'personality_marketplace_enabled', 'takeover_price_acosmicoins', 'takeover_duration_minutes', 'takeover_excluded_personality_ids'];

test('a Pro or Max save sends the takeover keys and none of the retired switch, trait or listing keys', () => {
  const payload = advancedAiPayload(baseForm());
  assert.equal(payload.personality_takeover_enabled, false);
  assert.equal('personality_marketplace_enabled' in payload, false, 'the retired switch is never sent');
  assert.equal(payload.takeover_price_acosmicoins, 750);
  assert.equal(payload.takeover_duration_minutes, 45);
  assert.deepEqual(payload.takeover_excluded_personality_ids, ['custom-1']);
  assert.equal('traits' in payload, false);
  assert.equal('max_active_traits' in payload, false);
  for (const personality of payload.personalities) {
    for (const key of ['member_enabled', 'price_acosmicoins', 'duration_minutes']) assert.equal(key in personality, false, key);
  }
});

test('takeovers read as on when the API does not send the switch', async () => {
  const config = await read('src/features/ai/useAiConfig.ts');
  assert.match(config, /personality_takeover_enabled: normalizeTakeoverEnabled\(merged\.personality_takeover_enabled\)/);
  assert.match(config, /personality_takeover_enabled: true,\s+takeover_price_acosmicoins: 1000,\s+takeover_duration_minutes: 30,/);
  assert.match(config, /RETIRED_KEYS = \[[^\]]*'personality_marketplace_enabled'/);
});

test('a Free or Plus save never sends a takeover key', () => {
  const payload = basicAiPayload(baseForm());
  for (const key of TAKEOVER_KEYS) assert.equal(key in payload, false, key);
});

test('unknown or missing tab values fall back to Personality', () => {
  assert.deepEqual(AI_TABS.map(tab => tab.id), ['behavior', 'personality', 'memory']);
  assert.equal(resolveAiTab(null), 'behavior');
  assert.equal(resolveAiTab('shop'), 'personality', 'old Member shop links land on Personality');
  assert.equal(resolveAiTab('bogus'), 'behavior');
  assert.equal(resolveAiTab('memory'), 'memory');
});

test('each tab reports only its own unsaved changes', () => {
  const personality = (id: string) => ({ id, name: id, instructions: '', built_in: true, profile: { role: id }, legacy_unstructured: false });
  const saved: any = {
    active_personality_id: 'default', personality_intensity: 5, personalities: [personality('default'), personality('cowboy')],
    personality_takeover_enabled: true, takeover_price_acosmicoins: 1000, takeover_duration_minutes: 30, takeover_excluded_personality_ids: [],
    memory_enabled: true, memory_excluded_channels: [],
    tools: { web_search: true }, web_search: true, channel_mode: 'all', allowed_channels: [], excluded_channels: [], timezone: 'UTC',
  };
  const none = { personality: false, memory: false, behavior: false };
  assert.deepEqual(dirtyAiTabs(saved, structuredClone(saved)), none);
  assert.deepEqual(dirtyAiTabs(saved, { ...saved, active_personality_id: 'cowboy' }), { ...none, personality: true });
  assert.deepEqual(dirtyAiTabs(saved, { ...saved, takeover_price_acosmicoins: 900 }), { ...none, personality: true });
  assert.deepEqual(dirtyAiTabs(saved, { ...saved, takeover_excluded_personality_ids: ['cowboy'] }), { ...none, personality: true });
  assert.deepEqual(dirtyAiTabs(saved, { ...saved, memory_enabled: false }), { ...none, memory: true });
  assert.deepEqual(dirtyAiTabs(saved, { ...saved, timezone: 'Europe/Paris' }), { ...none, behavior: true });
  assert.deepEqual(dirtyAiTabs(undefined, saved), none);
});

test('AI deep links lead to the same editor and save action', async () => {
  const page = await read('src/features/ai/AiPage.tsx');
  assert.match(page, /useDirtyState<AiConfig>\(data\)/);
  assert.match(page, /resolveAiTab\(params\.get\('tab'\)\)/);
  assert.match(page, /startOpen=\{tab !== 'behavior'\}/);
  assert.equal((page.match(/<Guide\b/g) ?? []).length, 1);
  assert.doesNotMatch(page, /<SaveBar|<TabPanel/);
  assert.match(page, /onApply=\{saveAiConfig\}/);
  assert.match(page, /locked \? basicAiPayload\(form\) : advancedAiPayload\(form\)/);
  assert.match(page, /const takeoverProblems = locked \? \{\} : takeoverErrors\(form\)/);
  assert.match(page, /takeoverInvalid \? 'Check the takeover price and duration\.' : undefined/);
  assert.doesNotMatch(page, /MemberShop/);
  assert.doesNotMatch(page, /Unlock advanced AI customization/);
});

test('the locked personality picker never writes to the form', async () => {
  const tab = await read('src/features/ai/PersonalityTab.tsx');
  assert.match(tab, /const choose = \(id: string\) => \{ if \(!locked\) setForm/);
  assert.match(tab, /const customize = \(sourceId: string\) => \{\s*if \(locked\) return;/);
  assert.match(tab, /const create = \(\) => \{\s*if \(locked\) return;/);
  assert.match(tab, /to=\{upgradePath\(guildId\)\+"&task=ai"\}[^>]*>Unlock with Pro/);
  const card = await read('src/features/ai/TakeoverCard.tsx');
  assert.match(card, /const enabled = !locked && form\.personality_takeover_enabled;/);
  assert.match(card, /\{locked \? \(\s*<Link to=\{upgradePath\(guildId\)\} className="btn primary">Unlock with Pro<\/Link>/);
  assert.match(await read('src/features/ai/AiPage.tsx'), /<TakeoverCard\s+form=\{form\}\s+setForm=\{setForm\}\s+chosenName=\{voice\}\s+locked=\{locked\}/);
});

test('page text says takeover and personality, not shop, listing, trait, permanent, effect or persona', async () => {
  const files = ['AiPage', 'AiStatusStrip', 'PersonalityTab', 'PersonalityEditor', 'TakeoverCard', 'PersonalityTryIt'];
  const visible = (source: string) => [...source.matchAll(/>([^<>{}]+)</g), ...source.matchAll(/(?:description|label|title|aria-label|validationMessage)="([^"]+)"/g), ...source.matchAll(/'([^'{}]*\s[^'{}]*)'/g)]
    .map(match => match[1]).join(' ');
  for (const file of files) {
    const source = await read(`src/features/ai/${file}.tsx`);
    assert.doesNotMatch(visible(source), /\b(shop|listings?|traits?|permanent|effects?|personas?)\b/i, file);
  }
  const card = await read('src/features/ai/TakeoverCard.tsx');
  assert.match(card, /Members pay \{coins\(form.takeover_price_acosmicoins\)\} Acosmicoins with <code>\/ai personality<\/code>/);
  assert.match(card, /After \{form.takeover_duration_minutes\} minutes, \{chosenName\} returns\. Ending early gives no refund\./);
});
