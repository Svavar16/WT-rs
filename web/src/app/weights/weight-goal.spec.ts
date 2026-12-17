import { Weight } from './weight.model';
import { goalProgress } from './weight-goal';

const w = (id: number, weight: number, created: string): Weight => ({
  id,
  weight,
  waistInCm: null,
  neckInCm: null,
  hipInCm: null,
  created,
  bmi: null,
  fatPercentage: null,
  fatMethod: null,
});

describe('goalProgress', () => {
  const start = w(1, 100, '2026-01-01T08:00:00Z');
  const now = w(2, 90, '2026-06-01T08:00:00Z');

  it('measures progress from the first weigh-in towards a weight-loss goal', () => {
    expect(goalProgress([now, start], 80)).toEqual({
      goal: 80,
      remaining: 10,
      percent: 50,
      reached: false,
    });
  });

  it('works for a weight-gain goal', () => {
    expect(
      goalProgress([w(1, 60, '2026-01-01T08:00:00Z'), w(2, 65, '2026-02-01T08:00:00Z')], 70),
    ).toEqual({
      goal: 70,
      remaining: 5,
      percent: 50,
      reached: false,
    });
  });

  it('is reached once the latest weigh-in hits or passes the goal', () => {
    expect(goalProgress([start, w(2, 79.5, '2026-06-01T08:00:00Z')], 80)).toMatchObject({
      remaining: 0,
      percent: 100,
      reached: true,
    });
  });

  it('clamps to 0% when moving away from the goal', () => {
    expect(goalProgress([start, w(2, 103, '2026-06-01T08:00:00Z')], 80)).toMatchObject({
      percent: 0,
      remaining: 23,
    });
  });

  it('has nothing to show without a goal or weigh-ins', () => {
    expect(goalProgress([start, now], null)).toBeNull();
    expect(goalProgress([], 80)).toBeNull();
  });
});
