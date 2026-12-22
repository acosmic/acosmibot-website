import test from 'node:test';
import assert from 'node:assert/strict';
import { installPageLoad, reloadKey, reloadOnce } from '../src/lib/pageLoad.ts';

function tab() {
  const storage = new Map<string, string>();
  const timers = new Map<number, () => void>();
  const signals: string[] = [];
  const root = { dataset: { pageState: '' } };
  const copy = { isConnected: true, remove() { this.isConnected = false; } };
  let dirty = false;
  let reloads = 0;
  let click = () => {};
  const button = { hidden: false, addEventListener(_: string, fn: () => void) { click = fn; } };
  const panel = { hidden: true, dataset: { actions: 'false' }, querySelector: () => button };
  const message = { textContent: '' };
  const nodes = { 'page-wait': panel, 'page-wait-message': message, 'initial-page': copy };
  const location = { pathname: '/', search: '', hash: '', reload() { reloads++; } };
  const document = {
    visibilityState: 'visible', documentElement: root,
    getElementById: (id: keyof typeof nodes) => nodes[id],
  };
  const sessionStorage = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); },
  };
  const navigator = { onLine: true };
  Object.defineProperty(globalThis, 'navigator', { value: navigator, configurable: true });
  Object.assign(globalThis, { sessionStorage, document, location, window: {
    location,
    setTimeout(fn: () => void, ms: number) { timers.set(ms, fn); return ms; },
    clearTimeout(ms: number) { timers.delete(ms); },
  } });
  const load = installPageLoad();
  const connect = () => load.connect(() => dirty, (signal, phase) => signals.push(phase + '/' + signal));
  return {
    load, connect, storage, sessionStorage, document, location, navigator, panel, button, copy, signals, root,
    setDirty(value: boolean) { dirty = value; }, click: () => click(), reloads: () => reloads,
    tick: (ms: number) => timers.get(ms)?.(),
  };
}

test('retains public content until commit and cancels every timeout', () => {
  const t = tab();
  assert.equal(t.panel.hidden, true);
  t.tick(2000);
  assert.equal(t.panel.hidden, false);
  assert.equal(t.panel.dataset.actions, 'false');
  t.tick(5000);
  assert.equal(t.panel.dataset.actions, 'true');
  assert.equal(t.copy.isConnected, true);
  t.connect();
  t.load.finish();
  t.tick(12000);
  assert.equal(t.panel.hidden, true);
  assert.equal(t.copy.isConnected, false);
  assert.equal(t.reloads(), 0);
  assert.deepEqual(t.signals, ['startup/slow', 'startup/stalled', 'startup/recovered']);
  assert.equal(t.load.recover(), false);
});

test('one automatic attempt until a healthy commit followed by a cooldown', () => {
  const t = tab();
  t.tick(12000);
  assert.equal(t.reloads(), 1);
  assert.equal(t.storage.get(reloadKey), 'pending');
  assert.equal(reloadOnce(() => false), false);
  t.load.finish(true);
  assert.equal(reloadOnce(() => false), false);
  installPageLoad().finish();
  assert.equal(reloadOnce(() => false), false);
  t.storage.set(reloadKey, String(Date.now() - 61_000));
  assert.equal(reloadOnce(() => false), true);
});

test('a dirty form blocks both the timer and a previously visible retry button', () => {
  const t = tab();
  t.connect();
  t.load.finish();
  t.location.pathname = '/server/123/leveling';
  t.load.start(true);
  t.tick(5000);
  assert.equal(t.button.hidden, false);
  t.setDirty(true);
  t.click();
  t.tick(12000);
  assert.equal(t.button.hidden, true);
  assert.equal(t.reloads(), 0);
  assert.deepEqual(t.signals, ['route/stalled', 'route/blocked']);
  assert.equal(t.storage.size, 0);
});

test('no automatic refresh in a hidden or offline tab, callback or stateful URL', () => {
  const t = tab();
  t.document.visibilityState = 'hidden';
  assert.equal(t.load.recover(), false);
  t.document.visibilityState = 'visible';
  t.navigator.onLine = false;
  assert.equal(t.load.recover(), false);
  t.navigator.onLine = true;
  t.location.search = '?code=private';
  assert.equal(t.load.recover(), false);
  t.location.search = '';
  t.location.hash = '#form';
  assert.equal(t.load.recover(), false);
  t.location.hash = '';
  t.location.pathname = '/dashboard';
  assert.equal(t.load.recover(), false);
  assert.equal(t.reloads(), 0);
  assert.equal(t.storage.size, 0);
});

test('storage and diagnostic failures cannot cause a reload loop or block the page', () => {
  const t = tab();
  t.sessionStorage.setItem = () => {};
  t.tick(12000);
  t.sessionStorage.getItem = () => { throw new Error('denied'); };
  t.load.connect(() => false, () => { throw new Error('unavailable'); });
  t.tick(2000);
  t.tick(12000);
  assert.equal(t.reloads(), 0);
  t.load.finish();
  assert.equal(t.root.dataset.pageState, 'ready');
});
