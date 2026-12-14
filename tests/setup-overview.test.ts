import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { normalizeStreamingMentions } from '../src/utils/streamingMentions.ts';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

function load(file: string, mocks: Record<string, unknown>) {
  const src = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  });
  const exports: Record<string, any> = {};
  new Function('require', 'exports', outputText)((key: string) => mocks[key] ?? require(key), exports);
  return exports;
}

test('the saved overview shows both states, unknown channels and the configured destination', () => {
  const { SavedSettings, SavedChannel } = load('features/setup/SavedSettings.tsx', {
    'react-router-dom': { useParams: () => ({ guildId: '123' }) },
    '@/hooks/useGuildChannels': { useGuildChannels: () => ({ data: [{ id: '4', name: 'news' }] }) },
  });
  const items = [
    ['Selected', true], ['Paused', false],
    ['Channel', React.createElement(SavedChannel, { id: '4' })],
    ['Missing', React.createElement(SavedChannel, { id: '5' })],
    ['Automatic', React.createElement(SavedChannel, { empty: 'Most played channel' })],
  ];
  const html = renderToStaticMarkup(React.createElement(SavedSettings, { items }));
  assert.match(html, /data-on="true">On</);
  assert.match(html, /data-on="false">Off</);
  assert.match(html, />#news</);
  assert.match(html, />Channel unavailable</);
  assert.match(html, />Most played channel</);
});

test('Twitch roster mode stays local to Twitch and a message edit keeps the other creator paused', async () => {
  const settings = { twitch: { tracked_streamers: [
    { username: 'one', enabled: true, custom_message: 'Original' },
    { username: 'two', enabled: false, mention_role_ids: ['7'], custom_message: 'Other message' },
  ] } };
  const read = async () => ({ data: { settings, twitch_roster_only: true } });
  let written;
  const { streamingApi } = load('api/streaming.ts', {
    './client': { api: { fetch: read } },
    './config': { configApi: { getHybridConfig: read, upsertHybridSections: (_: string, data: unknown) => { written = data; } } },
    '@/utils/streamingMentions': { normalizeStreamingMentions },
  });
  for (const platform of ['kick', 'youtube']) {
    assert.equal((await streamingApi.getConfig('123', platform)).rosterOnly, false);
  }
  const saved = await streamingApi.getConfig('123', 'twitch');
  assert.equal(saved.rosterOnly, true);
  const [one, two] = saved.tracked_streamers;
  const updates = { tracked_streamers: [{ ...one, custom_message: 'Edited' }, two] };
  const result = await streamingApi.updateConfig('123', 'twitch', updates);
  assert.deepEqual(written, { twitch: { ...updates, vod_settings: saved.vod_settings } });
  assert.equal(result.rosterOnly, true);
  assert.deepEqual(result.tracked_streamers[1], two);
  assert.equal(two.enabled, false);
  assert.deepEqual(two.mention_role_ids, ['7']);
  assert.equal(settings.twitch.tracked_streamers[0].custom_message, 'Original');
});
