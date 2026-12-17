import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tasks } from '../src/features/setup/tasks.ts';
import {
  installSettingsDiagnostics, observeSettingsRequest, reportSettingsError,
  reportSetupIssue, settingsFeature, settingsFetch,
} from '../src/lib/settingsDiagnostics.ts';

test('all setup pages resolve to a fixed feature name, including repairs away from the server page', () => {
  for (const feature of Object.keys(tasks)) {
    assert.equal(settingsFeature('/server/123/' + feature), feature);
  }
  assert.equal(settingsFeature('/server/123/free-text'), 'settings');
  assert.equal(settingsFeature('/credits'), 'ai-credits');
  assert.equal(settingsFeature('/', '/api/notifications/35/repair'), 'notifications');
  assert.equal(settingsFeature('/', '/api/profile/me'), 'profile');
  assert.equal(settingsFeature('/unrelated'), undefined);
});

test('failed saves preserve the original response and report only bounded metadata', async () => {
  const reports: Record<string, unknown>[] = [];
  const location = { pathname: '/server/123456789012345678/custom-commands' };
  const listeners: Record<string, () => void> = {};
  const network = { onLine: true };
  const reference = 'd31b82714d6544d48892236977cc972d';
  const path = '/api/guilds/123456789012345678/custom-commands/345?private=1';
  const privateData = 'private message https://example.org/';
  const api = 'https://api.example.test';
  let response = new Response(JSON.stringify({ error: privateData }), { status: 409, headers: { 'X-Request-ID': reference } });
  let requestHeaders: Headers | undefined;
  Object.defineProperty(globalThis, 'navigator', { value: network, configurable: true });
  Object.assign(globalThis, {
    window: { location, addEventListener: (name: string, cb: () => void) => { listeners[name] = cb; } },
    document: { querySelector: () => ({ dataset: { setupStep: '2' } }) },
    fetch: async (url: string, options: RequestInit) => {
      if (url === api + '/api/settings/diagnostics') {
        if (!network.onLine) throw new TypeError(privateData);
        assert.equal(options.referrerPolicy, 'no-referrer');
        assert.equal(options.credentials, 'include');
        reports.push(JSON.parse(options.body as string));
        return new Response(null, { status: 503 }); // endpoint failure must not feed back
      }
      requestHeaders = new Headers(options.headers);
      return response;
    },
  });
  installSettingsDiagnostics(() => api);
  const result = await settingsFetch(path, api + path, { method: 'PUT', body: privateData, headers: { 'Content-Type': 'application/json' } });
  assert.equal(result.body.error, privateData);
  assert.equal(result.reference, reference);
  assert.equal(requestHeaders?.get('Content-Type'), 'application/json');
  assert.equal(requestHeaders?.get('X-Setup-Feature'), 'custom-commands');
  assert.equal(requestHeaders?.get('X-Setup-Step'), '2');
  assert.deepEqual(reports, [{ feature: 'custom-commands', step: 2, kind: 'save', reason: 'http', status: 409, reference }]);
  response = new Response('{}');
  await settingsFetch(path, api + path, {});
  observeSettingsRequest(path).network(new DOMException(privateData, 'AbortError'));
  observeSettingsRequest(path).result(401, reference, {});
  observeSettingsRequest('/api/notifications/unread-count').result(502, null, {});
  assert.equal(reports.length, 1);

  Object.assign(location, { hostname: 'test.acosmibot.com', pathname: '/servers' });
  assert.deepEqual(observeSettingsRequest('/api/user/guilds').headers, {});
  assert.deepEqual(observeSettingsRequest(path, 'PUT').headers, {});
  Object.assign(location, { hostname: 'acosmibot.com', pathname: '/server/123/custom-commands' });

  const upload = observeSettingsRequest(path, 'POST', true);
  assert.deepEqual(upload.headers, {});
  location.pathname = '/server/678/embeds';
  upload.result(413, privateData, {});
  assert.deepEqual(reports.at(-1), { feature: 'custom-commands', step: 2, kind: 'upload', reason: 'http', status: 413 });
  response = new Response('<html>private</html>');
  await assert.rejects(settingsFetch(path, api + path, {}), SyntaxError);
  assert.equal(reports.at(-1)?.reason, 'invalid_json');
  observeSettingsRequest(path).result(200, null, { success: false, message: privateData });
  assert.equal(reports.at(-1)?.reason, 'rejected');

  const before = reports.length;
  reportSetupIssue('validation', 'invalid_field', 1);
  reportSetupIssue('validation', 'invalid_field', 1);
  reportSettingsError('render', new TypeError(privateData));
  assert.equal(reports.length, before + 2);
  assert.equal(reports.at(-1)?.reason, 'type_error');
  network.onLine = false;
  observeSettingsRequest(path).network();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(reports.length, before + 2);
  network.onLine = true;
  listeners.online();
  listeners.online();
  assert.equal(reports.length, before + 3);
  assert.equal(reports.at(-1)?.reason, 'offline');
  assert.doesNotMatch(JSON.stringify(reports), /private|https|123456789012345678/);
});
