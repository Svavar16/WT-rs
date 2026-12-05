import { Weight } from './weight.model';
import { chronological } from './weight-stats';

/** How far the user is towards their goal weight, measured from their first weigh-in. */
export interface GoalProgress {
  goal: number;
  /** kg still to lose or gain; 0 once reached. Rounded to 1 decimal. */
  remaining: number;
  /** 0–100, rounded. */
  percent: number;
  reached: boolean;
}

/** Progress towards `goal` (kg). Works for losing and gaining. `null` without a goal or weigh-ins. */
export function goalProgress(weights: readonly Weight[], goal: number | null): GoalProgress | null {
  const sorted = chronological(weights);
  const first = sorted.at(0);
  const latest = sorted.at(-1);
  if (goal === null || !first || !latest) {
    return null;
  }
  const losing = first.weight >= goal;
  const reached = losing ? latest.weight <= goal : latest.weight >= goal;
  const total = Math.abs(first.weight - goal);
  const done = losing ? first.weight - latest.weight : latest.weight - first.weight;
  const percent = reached
    ? 100
    : total === 0
      ? 0
      : Math.round(Math.min(100, Math.max(0, (done / total) * 100)));
  return {
    goal,
    remaining: reached ? 0 : Math.round(Math.abs(latest.weight - goal) * 10) / 10,
    percent,
    reached,
  };
}
