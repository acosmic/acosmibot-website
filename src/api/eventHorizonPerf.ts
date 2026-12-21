import { api } from './client';

/** Frame-rate buckets, in display order. Keys match the API exactly. */
export type FpsBucket = '<30' | '30-49' | '50-59' | '60-89' | '90-119' | '120-143' | '144+';
export type PerfTier = 'low' | 'medium' | 'high' | 'ultra';
export type PerfGpu = 'intel' | 'amd' | 'nvidia' | 'apple' | 'qualcomm' | 'arm' | 'software' | 'other';
export type PerfRefresh = '<60' | '60-74' | '75-99' | '100-119' | '120-143' | '144-164' | '165-239' | '240+';
export type PerfScale = '50-59' | '60-69' | '70-79' | '80-89' | '90-99' | '100';
export type PerfP95 = '<=8' | '9-16' | '17-33' | '34-50' | '51-100' | '>100';
export type PerfTarget = '60' | '120' | 'max';

/** One day's histogram, or the merged window. Every bucket is always present (zeros when empty). */
export interface EventHorizonPerfHistogram {
  samples: number;
  tier: Record<PerfTier, number>;
  gpu: Record<PerfGpu, number>;
  fps: Record<FpsBucket, number>;
  scale: Record<PerfScale, number>;
  refresh: Record<PerfRefresh, number>;
  p95ms: Record<PerfP95, number>;
  mode: { auto: number; manual: number };
  device: { desktop: number; mobile: number };
  target: Record<PerfTarget, number>;
  fpsByGpu: Record<PerfGpu, Record<FpsBucket, number>>;
  fpsByTier: Record<PerfTier, Record<FpsBucket, number>>;
  metTarget: {
    total: number;
    byTier: Record<PerfTier, number>;
    byGpu: Record<PerfGpu, number>;
    byTarget: Record<PerfTarget, number>;
  };
}

export interface EventHorizonPerfResponse {
  success: boolean;
  data: {
    days: number;
    from: string;
    to: string;
    fieldLimit: number;
    daily: Array<EventHorizonPerfHistogram & { date: string }>;
    summary: EventHorizonPerfHistogram;
  };
}

export const eventHorizonPerfEndpoint = '/api/admin/event-horizon-perf';

export const getEventHorizonPerf = (days: number) =>
  api.fetch<EventHorizonPerfResponse>(`${eventHorizonPerfEndpoint}?days=${days}`);
