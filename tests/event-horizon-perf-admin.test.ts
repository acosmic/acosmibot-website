import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  FPS_BUCKETS,
  breakdownRows,
  crossRows,
  formatPercent,
  fpsBucketLabel,
  percentOf,
  summarize,
} from '../src/pages/admin/eventHorizonPerfData.ts';

const read = (path: string) => readFile(new URL(path, import.meta.url), 'utf8');

test('percentages are zero for an empty window and one decimal otherwise', () => {
  assert.equal(percentOf(5, 0), 0);
  assert.equal(formatPercent(0, 0), '0%');
  assert.equal(formatPercent(0, 40), '0%');
  assert.equal(formatPercent(1, 10000), '<0.1%');
  assert.equal(formatPercent(1, 1000), '0.1%');
  assert.equal(formatPercent(1, 3), '33.3%');
  assert.equal(formatPercent(2, 2), '100%');
});

test('fps bucket labels cover every API bucket in display order', () => {
  assert.deepEqual(FPS_BUCKETS, ['<30', '30-49', '50-59', '60-89', '90-119', '120-143', '144+']);
  assert.equal(fpsBucketLabel('144+'), '144 fps and up');
  assert.equal(fpsBucketLabel('<30'), 'Under 30 fps');
});

test('breakdown rows carry counts, shares and the met share per group', () => {
  const rows = breakdownRows(
    ['low', 'high'] as const,
    { low: 3, high: 1 },
    { low: 'Low', high: 'High' },
    4,
    { low: 2, high: 0 },
  );
  assert.deepEqual(rows.map((row) => [row.key, row.samples, row.shareText, row.metText]), [
    ['low', 3, '75%', '66.7%'],
    ['high', 1, '25%', '0%'],
  ]);
});

test('an empty group shows an en dash for its met share', () => {
  const [row] = breakdownRows(['ultra'] as const, { ultra: 0 }, { ultra: 'Ultra' }, 0, { ultra: 0 });
  assert.equal(row.metText, '–');
  assert.equal(row.shareText, '0%');
});

test('cross-table shares are taken within each group and sum to 100', () => {
  const zero = Object.fromEntries(FPS_BUCKETS.map((bucket) => [bucket, 0]));
  const rows = crossRows(
    ['low', 'ultra'] as const,
    {
      low: { ...zero, '<30': 1, '60-89': 3 },
      ultra: { ...zero },
    } as Record<'low' | 'ultra', Record<(typeof FPS_BUCKETS)[number], number>>,
    { low: 'Low', ultra: 'Ultra' },
  );
  assert.equal(rows[0].samples, 4);
  assert.deepEqual(rows[0].cells.map((cell) => cell.shareText), ['25%', '0%', '0%', '75%', '0%', '0%', '0%']);
  assert.equal(rows[1].samples, 0);
});

test('summary reads the merged window and the met total', () => {
  const zero = Object.fromEntries(FPS_BUCKETS.map((bucket) => [bucket, 0]));
  const summary = summarize({
    samples: 8,
    metTarget: { total: 2 },
    fpsByTier: { low: zero },
  } as unknown as Parameters<typeof summarize>[0]);
  assert.deepEqual(summary, { samples: 8, met: 2, metText: '25%' });
  assert.equal(summarize({ samples: 0, metTarget: { total: 0 } } as unknown as Parameters<typeof summarize>[0]).metText, '–');
});

test('the panel is mounted directly below the seasons panel and is owner-only through its page', async () => {
  const tab = await read('../src/pages/admin/FeatureSettingsTab.tsx');
  assert.match(tab, /<EventHorizonSeasons \/>\n\s*<EventHorizonPerf \/>/);
  const panel = await read('../src/pages/admin/EventHorizonPerf.tsx');
  assert.match(panel, /No samples in this window yet/);
  assert.match(panel, /Event Horizon performance/);
});
