// Run after npm run build. Every request is fulfilled locally or blocked.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { statSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { checkPage } from './check.mjs';

const dist = fileURLToPath(new URL('../../dist/', import.meta.url));
const host = 'https://acosmibot.com';
let browser;
before(async () => { browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] }); });
after(() => browser?.close());

async function fixture(t, block = () => false, mobile = false) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block',
  });
  let count = 0;
  let release;
  const held = new Promise(resolve => { release = resolve; });
  t.after(async () => { release(); await page.close(); });
  page.setDefaultTimeout(6500);
  await page.addInitScript(() => localStorage.setItem('acosmibot_analytics_consent', 'denied'));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.hostname === 'api.acosmibot.com') return route.fulfill({ status: 401, json: {},
      headers: { 'Access-Control-Allow-Origin': host, 'Access-Control-Allow-Credentials': 'true' } });
    if (url.origin !== host) return route.abort();
    if (route.request().isNavigationRequest()) {
      count++;
      const path = ['/', '/blog', '/pricing'].includes(url.pathname) ? url.pathname + '/index.html' : 'app-shell.html';
      return route.fulfill({ path: join(dist, path) });
    }
    const action = block(url.pathname, count);
    if (action === 'fail') return route.fulfill({ status: 404, body: 'missing' });
    if (action) await held;
    const path = join(dist, url.pathname);
    return path.startsWith(dist) && statSync(path, { throwIfNoEntry: false })?.isFile()
      ? route.fulfill({ path }) : route.abort();
  });
  return { page, release, count: () => count };
}

const ready = async page => {
  await page.locator('html[data-page-state="ready"] #root h1').first().waitFor();
  assert.equal(await page.locator('#initial-page').count(), 0);
  assert.equal(await page.locator('#page-wait').isVisible(), false);
};

for (const path of ['/', '/blog']) {
  for (const mobile of [false, true]) {
    test('Chrome monitor accepts real ' + path + (mobile ? ' on mobile' : ' on desktop'), async t => {
      const { page } = await fixture(t, undefined, mobile);
      const result = await checkPage(page, path, mobile, 5000);
      assert.deepEqual(result.failures, []);
    });
  }
}
test('monitor rejects a 200 with only a static page', async t => {
  const { page } = await fixture(t, url => /icons-.*\.js$/.test(url));
  const result = await checkPage(page, '/', false, 1500);
  assert.ok(result.failures.some(reason => reason.includes('interactive page')));
  assert.equal(await page.locator('#initial-page h1').isVisible(), true);
});

for (const [path, pattern] of [['/', /icons-.*\.js$/], ['/blog', /BlogPage-.*\.js$/],
  ['/', /main-.*\.css$/], ['/blog', /config\.js$/], ['/', /HomePage-.*\.css$/]]) {
  test('hold ' + pattern + ' and resume ' + path, async t => {
    const { page, release, count } = await fixture(t, url => pattern.test(url));
    await page.goto(host + path, { waitUntil: 'commit' });
    await page.locator('#page-wait').waitFor();
    assert.equal(await page.locator('#initial-page h1').isVisible(), true);
    assert.ok((await page.locator('#initial-page').innerText()).length > 150);
    release();
    await ready(page);
    assert.equal(count(), 1);
  });
}
test('rejected lazy chunk reloads only once and shows a retry', async t => {
  const { page, count } = await fixture(t, url => /HomePage-.*\.js$/.test(url) && 'fail');
  await page.goto(host, { waitUntil: 'commit' });
  await page.locator('html[data-page-state="failed"] #page-wait button').waitFor();
  assert.equal(await page.locator('#initial-page h1').isVisible(), true);
  assert.equal(count(), 2);
});
test('stalled private page shows controls, reloads once and waits for manual retry', async t => {
  const { page, count, release } = await fixture(t, url => /main-.*\.js$/.test(url));
  await page.goto(host + '/servers', { waitUntil: 'commit' });
  await page.locator('#page-wait').waitFor();
  assert.equal(await page.locator('#initial-page').count(), 0);
  await page.locator('#page-wait button').waitFor();
  assert.equal(await page.locator('#page-wait a').getAttribute('href'), '/status');
  await page.getByText('This page is taking too long to load.').waitFor({ timeout: 24000 });
  assert.equal(count(), 2);
  await page.locator('#page-wait button').click({ noWaitAfter: true });
  release();
  await page.locator('html[data-page-state="ready"]').waitFor();
  assert.equal(count(), 3);
});

test('a stalled client-side navigation recovers without a document reload', async t => {
  const { page, count, release } = await fixture(t, url => /BlogPage-.*\.js$/.test(url));
  await page.goto(host, { waitUntil: 'commit' });
  await ready(page);
  await page.locator('.public-nav__links a[href="/blog"]').click();
  await page.locator('#page-wait button').waitFor();
  release();
  await page.locator('#root .blog-page h1').waitFor();
  await ready(page);
  assert.equal(count(), 1);
});

test('a missing route after navigation gets the same single retry as a direct visit', async t => {
  const { page, count } = await fixture(t, url => /BlogPage-.*\.js$/.test(url) && 'fail');
  await page.goto(host, { waitUntil: 'commit' });
  await ready(page);
  await page.locator('.public-nav__links a[href="/blog"]').click();
  await page.locator('html[data-page-state="failed"] #page-wait button').waitFor();
  assert.equal(new URL(page.url()).pathname, '/blog');
  assert.equal(count(), 2);
});
