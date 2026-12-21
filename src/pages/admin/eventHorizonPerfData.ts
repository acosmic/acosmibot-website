import type {
  EventHorizonPerfHistogram,
  FpsBucket,
  PerfGpu,
  PerfRefresh,
  PerfScale,
  PerfTier,
} from '../../api/eventHorizonPerf';

// Pure helpers for the Event Horizon performance panel. No React, no fetch, so
// tests/event-horizon-perf-admin.test.ts can import this file directly.

export const FPS_BUCKETS: readonly FpsBucket[] = ['<30', '30-49', '50-59', '60-89', '90-119', '120-143', '144+'];

const FPS_LABELS: Record<FpsBucket, string> = {
  '<30': 'Under 30 fps',
  '30-49': '30–49 fps',
  '50-59': '50–59 fps',
  '60-89': '60–89 fps',
  '90-119': '90–119 fps',
  '120-143': '120–143 fps',
  '144+': '144 fps and up',
};

const TIER_LABELS: Record<PerfTier, string> = { low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra' };

const GPU_LABELS: Record<PerfGpu, string> = {
  intel: 'Intel',
  amd: 'AMD',
  nvidia: 'NVIDIA',
  apple: 'Apple',
  qualcomm: 'Qualcomm',
  arm: 'Arm',
  software: 'Software renderer',
  other: 'Other',
};

const REFRESH_LABELS: Record<PerfRefresh, string> = {
  '<60': 'Under 60 Hz',
  '60-74': '60–74 Hz',
  '75-99': '75–99 Hz',
  '100-119': '100–119 Hz',
  '120-143': '120–143 Hz',
  '144-164': '144–164 Hz',
  '165-239': '165–239 Hz',
  '240+': '240 Hz and up',
};

const SCALE_LABELS: Record<PerfScale, string> = {
  '50-59': '50–59%',
  '60-69': '60–69%',
  '70-79': '70–79%',
  '80-89': '80–89%',
  '90-99': '90–99%',
  '100': '100%',
};

export const WINDOW_OPTIONS = [7, 14, 30] as const;
export type WindowDays = (typeof WINDOW_OPTIONS)[number];

export const fpsBucketLabel = (bucket: FpsBucket): string => FPS_LABELS[bucket];
export const tierLabel = (tier: PerfTier): string => TIER_LABELS[tier];
export const gpuLabel = (gpu: PerfGpu): string => GPU_LABELS[gpu];
export const refreshLabel = (bucket: PerfRefresh): string => REFRESH_LABELS[bucket];
export const scaleLabel = (bucket: PerfScale): string => SCALE_LABELS[bucket];

/** Share of `part` in `total`, as a 0-100 number. Zero when `total` is zero. */
export function percentOf(part: number, total: number): number {
  return total > 0 ? (part / total) * 100 : 0;
}

/** Visible percentage text: one decimal place, "0%" for empty, "<0.1%" for tiny non-zero shares. */
export function formatPercent(part: number, total: number): string {
  if (total <= 0 || part <= 0) return '0%';
  const percent = percentOf(part, total);
  if (percent < 0.1) return '<0.1%';
  return `${Math.round(percent * 10) / 10}%`;
}

export interface BreakdownRow {
  key: string;
  label: string;
  samples: number;
  /** 0-100, used for bar widths. */
  share: number;
  shareText: string;
  /** Met-target count for this group, when the API gives one. */
  met: number | null;
  /** Share of this group that met its target, or an en dash when the group is empty. */
  metText: string | null;
}

/** One row per key, in the given order. `met` is optional (only tier and GPU have met counts). */
export function breakdownRows<K extends string>(
  keys: readonly K[],
  counts: Record<K, number>,
  labels: Record<K, string>,
  total: number,
  met?: Record<K, number>,
): BreakdownRow[] {
  return keys.map((key) => {
    const samples = counts[key] ?? 0;
    const metCount = met ? (met[key] ?? 0) : null;
    return {
      key,
      label: labels[key],
      samples,
      share: percentOf(samples, total),
      shareText: formatPercent(samples, total),
      met: metCount,
      metText: metCount === null ? null : samples > 0 ? formatPercent(metCount, samples) : '–',
    };
  });
}

export interface CrossCell {
  bucket: FpsBucket;
  count: number;
  shareText: string;
}

export interface CrossRow {
  key: string;
  label: string;
  samples: number;
  cells: CrossCell[];
}

/** Frame-rate buckets within each group. Shares are of the group's own samples, so each row sums to 100%. */
export function crossRows<K extends string>(
  keys: readonly K[],
  byGroup: Record<K, Record<FpsBucket, number>>,
  labels: Record<K, string>,
): CrossRow[] {
  return keys.map((key) => {
    const counts = byGroup[key];
    const samples = FPS_BUCKETS.reduce((sum, bucket) => sum + (counts[bucket] ?? 0), 0);
    return {
      key,
      label: labels[key],
      samples,
      cells: FPS_BUCKETS.map((bucket) => {
        const count = counts[bucket] ?? 0;
        return { bucket, count, shareText: formatPercent(count, samples) };
      }),
    };
  });
}

export interface PanelSummary {
  samples: number;
  met: number;
  metText: string;
}

export function summarize(histogram: EventHorizonPerfHistogram): PanelSummary {
  const met = histogram.metTarget.total;
  return {
    samples: histogram.samples,
    met,
    metText: histogram.samples > 0 ? formatPercent(met, histogram.samples) : '–',
  };
}

export const tierRows = (h: EventHorizonPerfHistogram) =>
  breakdownRows(['low', 'medium', 'high', 'ultra'] as const, h.tier, TIER_LABELS, h.samples, h.metTarget.byTier);

export const gpuRows = (h: EventHorizonPerfHistogram) =>
  breakdownRows(
    ['intel', 'amd', 'nvidia', 'apple', 'qualcomm', 'arm', 'software', 'other'] as const,
    h.gpu,
    GPU_LABELS,
    h.samples,
    h.metTarget.byGpu,
  );

export const refreshRows = (h: EventHorizonPerfHistogram) =>
  breakdownRows(Object.keys(REFRESH_LABELS) as PerfRefresh[], h.refresh, REFRESH_LABELS, h.samples);

export const scaleRows = (h: EventHorizonPerfHistogram) =>
  breakdownRows(Object.keys(SCALE_LABELS) as PerfScale[], h.scale, SCALE_LABELS, h.samples);

export const modeRows = (h: EventHorizonPerfHistogram) =>
  breakdownRows(['auto', 'manual'] as const, h.mode, { auto: 'Auto', manual: 'Manual' }, h.samples);

export const deviceRows = (h: EventHorizonPerfHistogram) =>
  breakdownRows(['desktop', 'mobile'] as const, h.device, { desktop: 'Desktop', mobile: 'Mobile' }, h.samples);

export const fpsRows = (h: EventHorizonPerfHistogram) => breakdownRows(FPS_BUCKETS, h.fps, FPS_LABELS, h.samples);

export const fpsByGpuRows = (h: EventHorizonPerfHistogram) =>
  crossRows(Object.keys(GPU_LABELS) as PerfGpu[], h.fpsByGpu, GPU_LABELS);

export const fpsByTierRows = (h: EventHorizonPerfHistogram) =>
  crossRows(Object.keys(TIER_LABELS) as PerfTier[], h.fpsByTier, TIER_LABELS);
