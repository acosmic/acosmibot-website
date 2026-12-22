import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const origin = 'https://acosmibot.com';
const limitMs = 10_000;

// Each probe starts with an empty cache. Never sign in, start a video or
// follow the invite. The static fallback alone must never satisfy this check.
export async function checkPage(page, path, mobile, budget = limitMs) {
  const failures = new Set();
  const outstanding = new Map();
  const started = performance.now();
  const remaining = () => Math.max(1, Math.ceil(budget - (performance.now() - started)));
  function asset(request) {
    const url = new URL(request.url());
    if (url.origin !== origin || !['script', 'stylesheet'].includes(request.resourceType())) return;
    if (/^\/(assets|scripts)\/[\w.-]+\.(css|js)$/.test(url.pathname)) return url.pathname;
    return request.resourceType();
  }
  page.on('pageerror', () => failures.add('uncaught script error'));
  page.on('request', request => {
    const name = asset(request);
    if (name) outstanding.set(request, name);
  });
  page.on('requestfinished', request => outstanding.delete(request));
  page.on('requestfailed', request => {
    const name = outstanding.get(request);
    if (name) failures.add('failed ' + name);
    outstanding.delete(request);
  });
  page.on('response', response => {
    const name = outstanding.get(response.request());
    if (!name) return;
    const type = response.headers()['content-type'] || '';
    if (!response.ok() || !/javascript|text\/css/i.test(type)) failures.add(response.status() + ' ' + name);
  });
  await page.addInitScript(() => localStorage.setItem('acosmibot_analytics_consent', 'denied'));
  let step = 'document';
  try {
    const response = await page.goto(origin + path, { waitUntil: 'commit', timeout: remaining() });
    if (response?.status() !== 200 || new URL(response.url()).origin !== origin) {
      failures.add('unexpected document response ' + response?.status());
      throw new Error();
    }
    step = 'interactive page and stylesheet';
    await page.waitForFunction(() => document.documentElement.dataset.pageState === 'ready'
      && !document.getElementById('initial-page') && document.getElementById('page-wait')?.hidden
      && document.querySelector('link[data-app-style][media="all"]')?.sheet,
    null, { timeout: remaining() });
    step = 'visible heading';
    const heading = page.locator(path === '/' ? '#root .home-hero h1' : '#root .blog-page h1').first();
    await heading.waitFor({ state: 'visible', timeout: remaining() });
    if (!await heading.evaluate(el => el.innerText.trim().length > 0
      && el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
      && parseFloat(getComputedStyle(el).fontSize) >= 24)) throw new Error();
    step = 'primary control';
    const control = path === '/' ? '#root .home-hero__actions button.home-button--primary' : '#root .blog-page a.launch';
    await page.locator(control).first().click({ trial: true, timeout: remaining() });
    step = 'navigation';
    if (mobile) {
      await page.locator('#root button.public-nav__hamburger').click({ timeout: remaining() });
      await page.locator('.public-nav__drawer-links a[href="/blog"]').first().waitFor({ state: 'visible', timeout: remaining() });
    } else {
      await page.locator('#root .public-nav__links a[href="/blog"]').click({ trial: true, timeout: remaining() });
    }
  } catch {
    failures.add('could not verify ' + step);
    for (const name of outstanding.values()) failures.add('waiting on ' + name);
  }
  const ms = Math.round(performance.now() - started);
  if (ms > budget) failures.add('over time limit');
  return { ms, failures: Array.from(failures) };
}

async function run() {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio', '--disable-background-networking'] });
  try {
    for (const [path, mobile] of [['/', false], ['/blog', false], ['/', true], ['/blog', true]]) {
      const viewport = mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };
      const page = await browser.newPage({ viewport, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block' });
      const { ms, failures } = await checkPage(page, path, mobile);
      const result = path + ' (' + viewport.width + 'px) ' + ms + 'ms — ' + (failures.join(', ') || 'passed');
      console.log((failures.length ? '::error::' : '') + result);
      if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, '- ' + result + '\n');
      if (failures.length) process.exitCode = 1;
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await run();
