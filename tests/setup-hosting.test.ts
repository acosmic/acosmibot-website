import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

test('container serves generated public pages, private shells and genuine misses', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'guided-setup-hosting-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const page of ['pricing', 'docs/leveling', 'features/discord-leveling-bot']) {
    await mkdir(join(root, page), { recursive: true });
    await writeFile(join(root, page, 'index.html'), page);
  }
  await writeFile(join(root, 'app-shell.html'), 'app');
  await writeFile(join(root, '404.html'), 'missing');
  process.env.STATIC_ROOT = root;
  process.env.ACOSMIBOT_ENVIRONMENT = 'test';
  const { serveStaticWebResponse, runtimeConfig } = await import('../runtime/server.mjs');
  assert.equal(runtimeConfig.guidedSetup, true);
  for (const [path, body] of [
    ['/pricing?guild=42&task=analytics', 'pricing'],
    ['/pricing/', 'pricing'],
    ['/docs/leveling', 'docs/leveling'],
    ['/features/discord-leveling-bot', 'features/discord-leveling-bot'],
    ['/server/42/overview', 'app'],
    ['/servers?task=leveling', 'app'],
    ['/docs/no-such-page', 'missing'],
    ['/features', 'missing'],
  ]) {
    const response = await serveStaticWebResponse(new URL(path, 'https://test.example'));
    assert.equal(response.status, body === 'missing' ? 404 : 200, path);
    assert.equal(await response.text(), body, path);
    assert.equal(response.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  }
});
