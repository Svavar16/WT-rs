/** Mirrors `src/routines/model.rs`. */
export type Goal = 'strength' | 'muscle' | 'fatLoss' | 'fitness';
export type Experience = 'beginner' | 'intermediate' | 'advanced';
export type Equipment = 'gym' | 'dumbbells' | 'bodyweight';
export type Progression = 'weight' | 'reps' | 'seconds' | 'none';

/** Body of `POST /routines`. */
export interface RoutineInput {
  goal: Goal;
  experience: Experience;
  /** 2 to 6 */
  daysPerWeek: number;
  /** 20 to 120 */
  sessionMinutes: number;
  equipment: Equipment;
  /** At most 500 characters. */
  notes: string | null;
  language: string | null;
}

export interface Exercise {
  name: string;
  sets: number;
  reps: number | null;
  seconds: number | null;
  /** Suggested starting load; null for bodyweight. */
  weightKg: number | null;
  restSeconds: number;
  progression: Progression;
  /** Week n's value is week 1's × this^(n − 1). */
  weeklyMultiplier: number;
  notes: string | null;
}

export interface PlanDay {
  name: string;
  exercises: Exercise[];
}

/** A two-week template, repeated for `Routine.weeks` weeks. */
export interface Plan {
  title: string;
  summary: string;
  weeks: { days: PlanDay[] }[];
}

export interface Routine {
  id: number;
  /** ISO-8601; week 1 starts on this day. */
  created: string;
  weeks: number;
  input: RoutineInput;
  plan: Plan;
}

/**
 * Body of `PUT /routines/{id}/starting-weight`: one exercise's week 1 weight.
 * `week`, `day` and `exercise` are 0-based positions in `plan.weeks`.
 */
export interface StartingWeightInput {
  /** 0 or 1 */
  week: number;
  day: number;
  exercise: number;
  /** Above 0, at most 500. */
  weightKg: number;
}

/** Body of `PUT /routines/{id}/completions`. `week` is 1-based, as shown in the app. */
export interface CompletionInput {
  week: number;
  day: number;
  exercise: number;
  done: boolean;
}

/** One finished exercise, from `GET /routines/{id}/completions`. */
export interface Completion {
  week: number;
  day: number;
  exercise: number;
  /** ISO-8601, when it was first marked. */
  completedAt: string;
}

/** Body of `GET /routines/current`. */
export interface CurrentRoutine {
  routine: Routine | null;
  /** When a new routine can be made; null means now. */
  nextGenerationAt: string | null;
  /** False when the server has no Gemini API key. */
  available: boolean;
}
