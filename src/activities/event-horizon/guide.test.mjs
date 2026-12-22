import test from 'node:test';
import assert from 'node:assert/strict';
import { items, S } from './guide-catalog.mjs';
import { createPreview } from './guide-scenes.mjs';

test('guide covers the flight catalog with unique links', () => {
  const ids = new Set(items.map((item) => item.id));
  assert.equal(ids.size, items.length);
  for (const id of [
    ...S.PHASE_KINDS,
    ...S.FORMATIONS.map((x) => 'wave-' + x),
    ...S.ANOMALIES,
    ...S.POWERUPS.map((x) => 'pu-' + x),
    ...[...S.GATE_BOONS, ...S.GATE_CURSES].map((x) => 'gate-' + x),
    ...S.SHIPS.map((_, i) => 'ship' + i),
  ])
    assert.ok(ids.has(id), id);
});

test('each clip has isolated state and rewinds to its initial frame', () => {
  for (const item of items) {
    const sample = createPreview(item);
    const start = structuredClone(sample(0));
    assert.notEqual(sample(0).run, createPreview(item)(0).run);
    for (const time of [1, 1.8, 2.5, 3.9]) assert.ok(Number.isFinite(sample(time).run.time));
    assert.deepEqual(sample(0), start, item.id);
  }
});

test('power-ups have stable numeric IDs for lighting and rotation up to collection', () => {
  for (const kind of S.POWERUPS) {
    const sample = createPreview(items.find(item => item.id === 'pu-' + kind));
    const { id } = sample(0).run.powerups[0];
    assert.ok(Number.isFinite(id));
    assert.equal(sample(1.1).run.powerups[0].id, id);
    assert.equal(sample(1.9).run.powerups.length, 0);
  }
});

test('Magnet draws shards from both sides of the lane after collection', () => {
  const sample = createPreview(items.find(item => item.id === 'pu-magnet'));
  const radii = t => sample(t).run.objects.map(o => o.radius);
  const before = radii(1.1);
  assert.deepEqual(radii(1.82), before);
  const after = radii(2.1);
  assert.ok(after[0] > before[0] && after[1] < before[1]);
  assert.deepEqual(radii(3.8), []);
});
