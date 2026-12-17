import { Exercise, Plan } from './routine.model';
import { currentWeek, exerciseForWeek, planForWeek } from './routine-progression';

const squat: Exercise = {
  name: 'Squat',
  sets: 3,
  reps: 8,
  seconds: null,
  weightKg: 60,
  restSeconds: 120,
  progression: 'weight',
  weeklyMultiplier: 1.02,
  notes: null,
};

describe('exerciseForWeek', () => {
  it('is the template in week 1', () => {
    expect(exerciseForWeek(squat, 1)).toEqual(squat);
  });

  it('grows the weight by the multiplier each week, rounded to 2.5 kg plates', () => {
    // 60 × 1.02^4 = 64.9 → 65
    expect(exerciseForWeek(squat, 5).weightKg).toBe(65);
    // 60 × 1.02^12 = 76.1 → 75
    expect(exerciseForWeek(squat, 13).weightKg).toBe(75);
    expect(exerciseForWeek(squat, 13).reps).toBe(8);
  });

  it('grows reps to whole numbers and seconds to 5-second steps', () => {
    const pushUps = {
      ...squat,
      weightKg: null,
      progression: 'reps' as const,
      weeklyMultiplier: 1.05,
    };
    // 8 × 1.05^6 = 10.7 → 11
    expect(exerciseForWeek(pushUps, 7).reps).toBe(11);
    const plank = { ...pushUps, reps: null, seconds: 30, progression: 'seconds' as const };
    // 30 × 1.05^6 = 40.2 → 40
    expect(exerciseForWeek(plank, 7).seconds).toBe(40);
  });

  it('never goes below the starting value', () => {
    const small = { ...squat, weightKg: 5, weeklyMultiplier: 1.01 };
    expect(exerciseForWeek(small, 2).weightKg).toBe(5);
  });

  it('leaves exercises without progression alone', () => {
    const stretch = { ...squat, progression: 'none' as const, weeklyMultiplier: 1.05 };
    expect(exerciseForWeek(stretch, 10)).toEqual(stretch);
  });
});

describe('planForWeek', () => {
  const day = (name: string) => ({ name, exercises: [squat] });
  const plan: Plan = {
    title: 't',
    summary: 's',
    weeks: [{ days: [day('A1'), day('A2')] }, { days: [day('B1')] }],
  };

  it('alternates the two template weeks and applies the growth', () => {
    expect(planForWeek(plan, 1).map((d) => d.name)).toEqual(['A1', 'A2']);
    expect(planForWeek(plan, 2).map((d) => d.name)).toEqual(['B1']);
    expect(planForWeek(plan, 3).map((d) => d.name)).toEqual(['A1', 'A2']);
    expect(planForWeek(plan, 13)[0].exercises[0].weightKg).toBe(75);
  });
});

describe('currentWeek', () => {
  const created = '2026-12-01T10:00:00.000Z';

  it('counts weeks from the day the routine was made', () => {
    expect(currentWeek(created, 13, new Date('2026-12-01T09:00:00Z'))).toBe(1);
    expect(currentWeek(created, 13, new Date('2026-12-07T23:00:00Z'))).toBe(1);
    expect(currentWeek(created, 13, new Date('2026-12-08T01:00:00Z'))).toBe(2);
  });

  it('stays within the routine', () => {
    expect(currentWeek(created, 13, new Date('2027-06-01T00:00:00Z'))).toBe(13);
    expect(currentWeek(created, 13, new Date('2026-11-01T00:00:00Z'))).toBe(1);
  });
});
