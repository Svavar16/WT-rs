import { Weight } from './weight.model';
import { chronological, fatMethodOf, idealWeight, latestChange, newestFirst } from './weight-stats';

function w(id: number, weight: number, created: string, bmi: number | null = null): Weight {
  return {
    id,
    weight,
    waistInCm: null,
    neckInCm: null,
    hipInCm: null,
    created,
    bmi,
    fatPercentage: null,
    fatMethod: null,
  };
}

describe('weight stats', () => {
  const older = w(1, 90, '2026-11-01T08:00:00Z', 26);
  const newer = w(2, 88.5, '2026-11-08T08:00:00Z', 25.5);

  it('sorts chronologically and newest first without mutating', () => {
    const input = [newer, older];
    expect(chronological(input)).toEqual([older, newer]);
    expect(newestFirst([older, newer])).toEqual([newer, older]);
    expect(input).toEqual([newer, older]);
  });

  it('computes the change between the two newest weigh-ins, whatever the input order', () => {
    expect(latestChange([older, newer])).toEqual({ weight: -1.5, bmi: -0.5 });
    expect(latestChange([newer, older])).toEqual({ weight: -1.5, bmi: -0.5 });
  });

  it('has no change with fewer than two weigh-ins', () => {
    expect(latestChange([older])).toBeNull();
    expect(latestChange([])).toBeNull();
  });

  it('leaves the BMI change null when either BMI is missing', () => {
    expect(latestChange([older, w(3, 89, '2026-11-09T08:00:00Z')])).toEqual({
      weight: -1,
      bmi: null,
    });
  });

  it('computes the ideal weight for BMI 22', () => {
    expect(idealWeight(1.8)).toBeCloseTo(71.28);
  });

  it('names the fat % method, counting older weigh-ins without one as BMI', () => {
    expect(fatMethodOf(older)).toBeNull();
    expect(fatMethodOf({ ...older, fatPercentage: 20 })).toBe('bmi');
    expect(fatMethodOf({ ...older, fatPercentage: 18, fatMethod: 'navy' })).toBe('navy');
  });
});
