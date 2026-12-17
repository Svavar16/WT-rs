import { Routine } from './routine.model';

/** A small routine for specs. */
export const testRoutine: Routine = {
  id: 1,
  created: '2026-12-01T10:00:00.000Z',
  weeks: 13,
  input: {
    goal: 'strength',
    experience: 'beginner',
    daysPerWeek: 3,
    sessionMinutes: 60,
    equipment: 'gym',
    notes: null,
    language: 'en',
  },
  plan: { title: 'Strength', summary: 'Three days', weeks: [{ days: [] }, { days: [] }] },
};
