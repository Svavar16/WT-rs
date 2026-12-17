import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { of } from 'rxjs';
import { ConfirmService } from '../../shared/confirm.service';
import { NotifyService } from '../../shared/notify.service';
import { CurrentRoutine, Routine } from '../routine.model';
import { testRoutine } from '../routine.testing';
import { routinesText } from '../routines.lang';
import { RoutinePage } from './routine-page';

describe('RoutinePage', () => {
  let http: HttpTestingController;
  const confirm = vi.fn();
  const notify = { success: vi.fn(), error: vi.fn() };

  const squatRoutine: Routine = {
    ...testRoutine,
    created: new Date().toISOString(),
    plan: {
      title: 'Strength',
      summary: 'Three days',
      weeks: [0, 1].map(() => ({
        days: [
          {
            name: 'Legs',
            exercises: [
              {
                name: 'Squat',
                sets: 3,
                reps: 8,
                seconds: null,
                weightKg: 60,
                restSeconds: 120,
                progression: 'weight' as const,
                weeklyMultiplier: 1.02,
                notes: null,
              },
            ],
          },
        ],
      })),
    },
  };

  async function render(current: CurrentRoutine, completions: unknown[] = []) {
    TestBed.configureTestingModule({
      imports: [RoutinePage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ConfirmService, useValue: { confirm } },
        { provide: NotifyService, useValue: notify },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(RoutinePage);
    fixture.detectChanges();
    http.expectOne('/api/v1/routines/current').flush(current);
    if (current.routine) {
      http.expectOne(`/api/v1/routines/${current.routine.id}/completions`).flush(completions);
    }
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  beforeEach(() => {
    confirm.mockReset();
    notify.success.mockReset();
    notify.error.mockReset();
  });
  afterEach(() => http.verify());

  it('shows this week of the routine and steps through the weeks', async () => {
    const { fixture, el } = await render({
      routine: squatRoutine,
      nextGenerationAt: '2027-03-01T00:00:00.000Z',
      available: true,
    });
    expect(el.textContent).toContain(routinesText.week(1, 13));
    expect(el.textContent).toContain('60 kg');
    for (let i = 0; i < 12; i++) {
      el.querySelector<HTMLButtonElement>('[data-action="next-week"]')?.click();
    }
    await fixture.whenStable();
    expect(el.textContent).toContain(routinesText.week(13, 13));
    expect(el.textContent).toContain('75 kg');
    expect(el.querySelector('app-routine-form')).toBeNull();
    expect(el.querySelector('[data-action="new-routine"]')).toBeNull();
  });

  it('asks first, then generates from the form', async () => {
    confirm.mockReturnValue(of(true));
    const { fixture, el } = await render({
      routine: null,
      nextGenerationAt: null,
      available: true,
    });
    el.querySelector<HTMLButtonElement>('[data-action="generate-routine"]')?.click();
    expect(confirm).toHaveBeenCalled();
    const post = http.expectOne({ method: 'POST', url: '/api/v1/routines' });
    expect(post.request.body).toMatchObject({ goal: 'strength', daysPerWeek: 3 });
    post.flush(squatRoutine);
    http.expectOne('/api/v1/routines/current').flush({
      routine: squatRoutine,
      nextGenerationAt: '2027-03-01T00:00:00.000Z',
      available: true,
    });
    http.expectOne(`/api/v1/routines/${squatRoutine.id}/completions`).flush([]);
    await fixture.whenStable();
    expect(notify.success).toHaveBeenCalledWith(routinesText.generated);
    expect(el.textContent).toContain('Squat');
  });

  it('does not generate when the user cancels', async () => {
    confirm.mockReturnValue(of(false));
    const { el } = await render({ routine: null, nextGenerationAt: null, available: true });
    el.querySelector<HTMLButtonElement>('[data-action="generate-routine"]')?.click();
    http.expectNone({ method: 'POST', url: '/api/v1/routines' });
  });

  it('changes the starting weight of the template week on screen', async () => {
    const { fixture, el } = await render({
      routine: squatRoutine,
      nextGenerationAt: '2027-03-01T00:00:00.000Z',
      available: true,
    });
    el.querySelector<HTMLButtonElement>('[data-action="next-week"]')?.click();
    await fixture.whenStable();
    el.querySelector<HTMLButtonElement>('[data-action="edit-weight"]')?.click();
    await fixture.whenStable();
    const input = el.querySelector<HTMLInputElement>('input[name="startingWeight"]');
    expect(input?.value).toBe('60');
    if (!input) throw new Error('no starting weight field');
    input.value = '80';
    input.dispatchEvent(new Event('input'));
    el.querySelector<HTMLButtonElement>('[data-action="save-weight"]')?.click();

    const put = http.expectOne({
      method: 'PUT',
      url: `/api/v1/routines/${squatRoutine.id}/starting-weight`,
    });
    expect(put.request.body).toEqual({ week: 1, day: 0, exercise: 0, weightKg: 80 });
    const changed = structuredClone(squatRoutine);
    changed.plan.weeks[1].days[0].exercises[0].weightKg = 80;
    put.flush(changed);
    await fixture.whenStable();
    expect(notify.success).toHaveBeenCalledWith(routinesText.weightSaved);
    expect(el.querySelector('input[name="startingWeight"]')).toBeNull();
    expect(el.textContent).toContain('82.5 kg');
  });

  it('marks an exercise as done on the server and undoes it', async () => {
    const { fixture, el } = await render({
      routine: squatRoutine,
      nextGenerationAt: '2027-03-01T00:00:00.000Z',
      available: true,
    });
    const toggle = () => el.querySelector<HTMLButtonElement>('[data-action="toggle-done"]');
    expect(toggle()?.getAttribute('aria-pressed')).toBe('false');

    toggle()?.click();
    fixture.detectChanges();
    expect(toggle()?.getAttribute('aria-pressed')).toBe('true');
    expect(el.querySelector('.name')?.classList.contains('finished')).toBe(true);
    const mark = http.expectOne({
      method: 'PUT',
      url: `/api/v1/routines/${squatRoutine.id}/completions`,
    });
    expect(mark.request.body).toEqual({ week: 1, day: 0, exercise: 0, done: true });
    mark.flush(null, { status: 204, statusText: 'No Content' });

    toggle()?.click();
    const unmark = http.expectOne({
      method: 'PUT',
      url: `/api/v1/routines/${squatRoutine.id}/completions`,
    });
    expect(unmark.request.body).toEqual({ week: 1, day: 0, exercise: 0, done: false });
    unmark.flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();
    expect(toggle()?.getAttribute('aria-pressed')).toBe('false');
  });

  it('shows the exercises that were already finished when the page loads', async () => {
    const { el } = await render(
      { routine: squatRoutine, nextGenerationAt: '2027-03-01T00:00:00.000Z', available: true },
      [{ week: 1, day: 0, exercise: 0, completedAt: '2026-12-17T08:00:00.000Z' }],
    );
    expect(el.querySelector('[data-action="toggle-done"]')?.getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  it('undoes the mark and says so when the server refuses it', async () => {
    const { fixture, el } = await render({
      routine: squatRoutine,
      nextGenerationAt: '2027-03-01T00:00:00.000Z',
      available: true,
    });
    el.querySelector<HTMLButtonElement>('[data-action="toggle-done"]')?.click();
    const mark = http.expectOne({
      method: 'PUT',
      url: `/api/v1/routines/${squatRoutine.id}/completions`,
    });
    mark.flush(
      { error: 'No such exercise in this routine' },
      { status: 400, statusText: 'Bad Request' },
    );
    await fixture.whenStable();
    expect(el.querySelector('[data-action="toggle-done"]')?.getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect(notify.error).toHaveBeenCalledWith(expect.anything(), routinesText.completionFailed);
  });

  it('explains when the server is not set up', async () => {
    const { el } = await render({ routine: null, nextGenerationAt: null, available: false });
    expect(el.textContent).toContain(routinesText.unavailable);
    expect(el.querySelector('app-routine-form')).toBeNull();
  });
});
