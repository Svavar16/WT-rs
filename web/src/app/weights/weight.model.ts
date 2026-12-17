/** How `fatPercentage` was computed: the U.S. Navy tape method, or Deurenberg from BMI and age. */
export type FatMethod = 'navy' | 'bmi';

/**
 * One weigh-in. `created` is an ISO-8601 timestamp; `bmi`, `fatPercentage` and `fatMethod` are
 * server-computed when saved. Older weigh-ins can have a `fatPercentage` with a `null` method: treat it as `'bmi'`.
 */
export interface Weight {
  id: number;
  weight: number;
  waistInCm: number | null;
  neckInCm: number | null;
  hipInCm: number | null;
  created: string;
  bmi: number | null;
  fatPercentage: number | null;
  fatMethod: FatMethod | null;
}

/**
 * Body of `POST /api/v1/weights` and `PUT /api/v1/weights/{id}`. Weight is in kg, measurements in whole cm.
 * Waist + neck (+ hip for women) switch fat % to the Navy method; the server rejects a waist not larger than the neck.
 */
export interface WeightInput {
  weight: number;
  waistInCm: number | null;
  neckInCm: number | null;
  hipInCm: number | null;
}
