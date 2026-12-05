import { Weight } from './weight.model';
import { CHART_RANGES, inRange } from './weight-range';

const now = new Date('2026-11-27T12:00:00Z');
const daysAgo = (days: number): Weight => ({
  id: days,
  weight: 80,
  waistInCm: null,
  created: new Date(now.getTime() - days * 86_400_000).toISOString(),
  bmi: null,
  fatPercentage: null,
});

describe('inRange', () => {
  const weights = [daysAgo(1), daysAgo(20), daysAgo(45), daysAgo(200), daysAgo(400)];
  const ids = (range: (typeof CHART_RANGES)[number]) =>
    inRange(weights, range, now).map((w) => w.id);

  it('keeps weigh-ins inside the chosen period', () => {
    expect(ids('1m')).toEqual([1, 20]);
    expect(ids('3m')).toEqual([1, 20, 45]);
    expect(ids('1y')).toEqual([1, 20, 45, 200]);
    expect(ids('all')).toEqual([1, 20, 45, 200, 400]);
  });

  it('includes a weigh-in exactly on the boundary', () => {
    expect(inRange([daysAgo(30)], '1m', now)).toHaveLength(1);
  });
});
