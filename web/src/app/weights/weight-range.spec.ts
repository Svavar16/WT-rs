import { Weight } from './weight.model';
import { CHART_RANGES, inRange, timeAxisBounds } from './weight-range';

const now = new Date('2026-11-27T12:00:00Z');
const daysAgo = (days: number): Weight => ({
  id: days,
  weight: 80,
  waistInCm: null,
  neckInCm: null,
  hipInCm: null,
  created: new Date(now.getTime() - days * 86_400_000).toISOString(),
  bmi: null,
  fatPercentage: null,
  fatMethod: null,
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

describe('timeAxisBounds', () => {
  const day = 86_400_000;

  it('runs from the first to the last time', () => {
    expect(timeAxisBounds([3 * day, 1 * day, 2 * day])).toEqual({ min: 1 * day, max: 3 * day });
  });

  it('widens a single time by a day each side, so the point has room to show', () => {
    expect(timeAxisBounds([5 * day])).toEqual({ min: 4 * day, max: 6 * day });
  });

  it('gives an empty chart a day around zero instead of NaN', () => {
    expect(timeAxisBounds([])).toEqual({ min: -day, max: day });
  });
});
