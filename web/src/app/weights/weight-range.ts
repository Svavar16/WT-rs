import { Weight } from './weight.model';

/** The chart periods offered on the dashboard. */
export const CHART_RANGES = ['1m', '3m', '1y', 'all'] as const;
export type ChartRange = (typeof CHART_RANGES)[number];

const DAYS: Record<ChartRange, number> = { '1m': 30, '3m': 91, '1y': 365, all: Infinity };

/** Weigh-ins from the last `range` before `now` (inclusive), in the input order. */
export function inRange(weights: readonly Weight[], range: ChartRange, now: Date): Weight[] {
  const from = now.getTime() - DAYS[range] * 86_400_000;
  return weights.filter((w) => Date.parse(w.created) >= from);
}

const DAY_MS = 86_400_000;

/**
 * The chart's x-axis, from the first to the last time (epoch ms). A single weigh-in
 * (or none) gets a day of room each side: a zero-width axis has nowhere to draw the point.
 */
export function timeAxisBounds(times: readonly number[]): { min: number; max: number } {
  if (times.length === 0) return { min: -DAY_MS, max: DAY_MS };
  const min = Math.min(...times);
  const max = Math.max(...times);
  return min === max ? { min: min - DAY_MS, max: max + DAY_MS } : { min, max };
}
