import { FatMethod, Weight } from './weight.model';

/** Difference newest minus previous weigh-in: kg and BMI points (null if a BMI is missing). */
export interface WeightChange {
  weight: number;
  bmi: number | null;
}

const byCreated = (a: Weight, b: Weight): number => Date.parse(a.created) - Date.parse(b.created);

/** Copy sorted oldest first. */
export function chronological(weights: readonly Weight[]): Weight[] {
  return [...weights].sort(byCreated);
}

/** Copy sorted newest first. */
export function newestFirst(weights: readonly Weight[]): Weight[] {
  return [...weights].sort((a, b) => byCreated(b, a));
}

/** Change between the two newest weigh-ins, or `null` with fewer than two. Rounded to 2 decimals. */
export function latestChange(weights: readonly Weight[]): WeightChange | null {
  const [latest, previous] = newestFirst(weights);
  if (!latest || !previous) {
    return null;
  }
  const bmi =
    latest.bmi !== null && previous.bmi !== null ? round2(latest.bmi - previous.bmi) : null;
  return { weight: round2(latest.weight - previous.weight), bmi };
}

/** Weight in kg giving a BMI of 22 (the middle of the healthy range) at `heightM` metres. */
export function idealWeight(heightM: number): number {
  return 22 * heightM ** 2;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** How a weigh-in's fat % was computed; `null` without one. Older weigh-ins saved before the method was stored count as `'bmi'`. */
export function fatMethodOf(weight: Weight): FatMethod | null {
  return weight.fatPercentage === null ? null : (weight.fatMethod ?? 'bmi');
}
