import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const api = await readFile(new URL('../src/api/xAlerts.ts', import.meta.url), 'utf8');
const apiClient = await readFile(new URL('../src/api/client.ts', import.meta.url), 'utf8');
const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
const sidebar = await readFile(new URL('../src/components/layout/Sidebar.tsx', import.meta.url), 'utf8');
const page = await readFile(new URL('../src/features/x-alerts/XAlertsPage.tsx', import.meta.url), 'utf8');
const pricing = await readFile(new URL('../src/pages/PremiumPage.tsx', import.meta.url), 'utf8');

test('X Alerts uses the dedicated API contract', () => {
  assert.match(api, /\/api\/guilds\/\$\{guildId\}\/x-alerts/);
  assert.match(api, /method: 'PUT'/);
  assert.match(api, /\/api\/x\/validate-username/);
  assert.match(api, /validateUsername: \(guildId: string, username: string\)/);
  assert.match(api, /guild_id: guildId/);
  assert.match(page, /validateUsername\(guildId, candidate\)/);
  assert.match(api, /user_id: string/);
  assert.match(apiClient, /'\/x-alerts'/);
});

test('X Alerts has a dedicated dashboard route and navigation item', () => {
  assert.match(app, /feature === 'x-alerts'/);
  assert.match(app, /<XAlertsPage \/>/);
  assert.match(sidebar, /id: 'x-alerts', label: 'X Posts', assetIcon: 'x'/);
});

test('X Alerts preserves downgrade priority and filters noisy post types', () => {
  assert.match(page, /Move the accounts that should keep delivering to the top/);
  assert.match(page, /the rest stay saved but suspended/i);
  assert.match(page, /Replies and reposts are skipped/);
  assert.match(page, /original and quote posts/i);
  assert.match(page, /priority: index/);
  assert.match(page, /form\.enabled && form\.channel_id/);
  assert.match(page, /'ready'/);
  assert.match(page, /formRef\.current/);
  assert.match(page, /aria-describedby=/);
  assert.match(page, /Saved capacity/);
  assert.match(page, /capacity is full/);
});

test('pricing communicates the paid X account limits', () => {
  assert.match(pricing, /X post alerts require Plus/);
  assert.match(pricing, /1 X account for post alerts/);
  assert.equal((pricing.match(/3 X accounts for post alerts/g) ?? []).length, 2);
});

test('X overview lists saved accounts with identity, delivery state and access to priority settings', () => {
  const overview = page.slice(page.indexOf('overview={'), page.indexOf('review={'));
  assert.match(overview, /Tracked X accounts in priority order/);
  assert.match(overview, /saved\.accounts\.map/);
  assert.match(overview, /SocialAlertAvatar src=\{account.profile_image_url\}/);
  assert.match(overview, /@\{account.username\}/);
  assert.match(overview, /account\.display_name/);
  assert.match(overview, /active_account_ids\.includes/);
  assert.match(overview, /EditStep index=\{1\}/);
});
