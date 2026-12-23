import { test } from 'node:test';
import assert from 'node:assert/strict';
import { channelFor, recordEntry, attributedInvite, clearEntry } from '../src/lib/acquisition.ts';

test('classifies only known campaign codes and host boundaries', () => {
  assert.equal(channelFor('?ac_campaign=topgg-ai&utm_source=other', ''), 'topgg_ai');
  assert.equal(channelFor('?utm_source=top.gg&utm_medium=cpm', ''), 'topgg_paid');
  assert.equal(channelFor('', 'https://top.gg/'), 'topgg_ref');
  assert.equal(channelFor('', 'https://www.youtube.com/shorts/abc'), 'youtube');
  assert.equal(channelFor('', 'https://nottop.gg/'), 'referral');
  assert.equal(channelFor('', ''), 'direct');
});

test('consent, deduplication, expiration and safe fallbacks', () => {
  let choice = false;
  const storage = new Map<string, string>();
  const calls: string[] = [];
  Object.assign(globalThis, {
    window: {}, localStorage: { getItem: () => JSON.stringify({ version: 1, analytics: choice }) },
    sessionStorage: { getItem: (key:string) => storage.get(key), setItem: (k:string,v:string) => storage.set(k,v), removeItem:(k:string) => storage.delete(k) },
    fetch: async (url:string) => { calls.push(url); },
  });
  const base = 'https://api.acosmibot.com/auth/install/website';
  const arrive = () => recordEntry('', '?ac_campaign=topgg-ai&secret=ignored','https://top.gg/private');
  arrive();
  assert.equal(storage.size, 0);
  assert.equal(attributedInvite(base), base);
  choice = true;
  arrive(); arrive(); recordEntry('', '', '');
  assert.deepEqual(calls, ['/auth/arrival/topgg_ai']);
  assert.equal(attributedInvite(base), base + '?via=topgg_ai');
  assert.equal(attributedInvite('/auth/install/topgg'), '/auth/install/topgg');
  assert.doesNotMatch([...storage.values()].join(), /secret|private/);
  choice = false;
  assert.equal(attributedInvite(base),base);
  choice = true;
  storage.set([...storage.keys()][0], JSON.stringify({ channel: 'topgg_ai', expires: 100 }));
  assert.equal(attributedInvite(base),base);
  clearEntry();
  assert.equal(storage.size,0);
});
