import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { warmHud } from './hud-warm.mjs';
import { createRun } from './sim.mjs';

// A document with none of the HUD's nodes: every group finds nothing to copy.
function page() {
  const node = () => ({ className: '', removed: false, kids: [], inert: false, hidden: false, dataset: {}, style: {},
    classList: { toggle() {}, add() {}, remove() {} }, setAttribute() {}, append(...n) { this.kids.push(...n); },
    remove() { this.removed = true; }, querySelector: () => null, querySelectorAll: () => [] });
  const game = node();
  return { game, doc: { createElement: node, getElementById: () => null } };
}

test('the HUD warm-up layer is inert, hidden from assistive tech, and removed by cancel', () => {
  const { game, doc } = page();
  let done = 0;
  const warn = console.warn; console.warn = () => {};
  try {
    const warm = warmHud({ game, run: createRun(7, 0), doc, onDone: () => done++ });
    const layer = game.kids[0];
    assert.equal(layer.className, 'hud-warm');
    assert.equal(layer.inert, true);
    warm.cancel(); warm.cancel();
    assert.equal(layer.removed, true);
    assert.equal(done, 1);
  } finally { console.warn = warn; }
});

test('a warm-up that cannot attach ends without throwing', () => {
  const { doc } = page();
  const warm = warmHud({ game: { append() { throw new Error('detached'); } }, run: createRun(7, 0), doc });
  assert.doesNotThrow(() => warm.cancel());
});

test('the warm-up layer cannot be seen: its opacity keeps white under one 8-bit level', () => {
  const css = readFileSync(new URL('./style.css', import.meta.url), 'utf8');
  const opacity = Number(/\.hud-warm\{[^}]*opacity:([\d.]+)/.exec(css)[1]);
  assert.ok(opacity > 0 && opacity * 255 < 1.5, `opacity ${opacity}`);
});
