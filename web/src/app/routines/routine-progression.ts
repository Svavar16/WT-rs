import { Exercise, Plan, PlanDay } from './routine.model';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The exercise in week `week` (1-based): its progressing value is week 1's ×
 * weeklyMultiplier^(week − 1), rounded to 2.5 kg, whole reps or 5 s, and never
 * below where it started.
 */
export function exerciseForWeek(exercise: Exercise, week: number): Exercise {
  const factor = Math.pow(exercise.weeklyMultiplier, Math.max(0, week - 1));
  const grow = (start: number | null, step: number) =>
    start === null ? null : Math.max(start, Math.round((start * factor) / step) * step);
  switch (exercise.progression) {
    case 'weight':
      return { ...exercise, weightKg: grow(exercise.weightKg, 2.5) };
    case 'reps':
      return { ...exercise, reps: grow(exercise.reps, 1) };
    case 'seconds':
      return { ...exercise, seconds: grow(exercise.seconds, 5) };
    case 'none':
      return exercise;
  }
}

/** Week `week`'s training days: the two template weeks alternate, growing each week. */
export function planForWeek(plan: Plan, week: number): PlanDay[] {
  const template = plan.weeks[(week - 1) % plan.weeks.length] ?? { days: [] };
  return template.days.map((day) => ({
    ...day,
    exercises: day.exercises.map((e) => exerciseForWeek(e, week)),
  }));
}

/** Which week of the routine `now` falls in (1 to `weeks`); week 1 is the 7 calendar days from the day it was made. */
export function currentWeek(created: string, weeks: number, now: Date): number {
  const days = Math.round((startOfDay(now) - startOfDay(new Date(created))) / DAY_MS);
  return Math.min(weeks, Math.max(1, Math.floor(days / 7) + 1));
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}
