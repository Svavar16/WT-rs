/** One weigh-in. `created` is an ISO-8601 timestamp; `bmi`/`fatPercentage` are server-computed. */
export interface Weight {
  id: number;
  weight: number;
  waistInCm: number | null;
  created: string;
  bmi: number | null;
  fatPercentage: number | null;
}

/** Body of `POST /api/v1/weights` and `PUT /api/v1/weights/{id}`. Weight is in kg. */
export interface WeightInput {
  weight: number;
  waistInCm: number | null;
}
