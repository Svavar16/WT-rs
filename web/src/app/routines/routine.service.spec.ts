import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { CurrentRoutine, RoutineInput } from './routine.model';
import { testRoutine } from './routine.testing';
import { RoutineService } from './routine.service';

describe('RoutineService', () => {
  let http: HttpTestingController;
  let service: RoutineService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(RoutineService);
  });

  afterEach(() => http.verify());

  it('loads the current routine and when the next one is allowed', async () => {
    const done = firstValueFrom(service.load());
    expect(service.loaded()).toBe(false);
    const current: CurrentRoutine = {
      routine: testRoutine,
      nextGenerationAt: '2027-03-01T10:00:00.000Z',
      available: true,
    };
    http.expectOne('/api/v1/routines/current').flush(current);
    http.expectOne(`/api/v1/routines/${testRoutine.id}/completions`).flush([]);
    await done;
    expect(service.routine()).toEqual(testRoutine);
    expect(service.nextGenerationAt()).toBe('2027-03-01T10:00:00.000Z');
    expect(service.available()).toBe(true);
  });

  it('loads which exercises are finished, and shows a mark at once', async () => {
    const loaded = firstValueFrom(service.loadCompletions(testRoutine.id));
    http
      .expectOne(`/api/v1/routines/${testRoutine.id}/completions`)
      .flush([{ week: 2, day: 1, exercise: 0, completedAt: '2026-12-17T08:00:00.000Z' }]);
    await loaded;
    expect(service.completedKeys().has('2:1:0')).toBe(true);

    const saved = firstValueFrom(
      service.setCompletion(testRoutine.id, { week: 2, day: 1, exercise: 2 }, true),
    );
    expect(service.completedKeys().has('2:1:2')).toBe(true);
    http
      .expectOne({ method: 'PUT', url: `/api/v1/routines/${testRoutine.id}/completions` })
      .flush(null, { status: 204, statusText: 'No Content' });
    await saved;
  });

  it('undoes a mark the server refuses, and keeps the other marks', async () => {
    const loaded = firstValueFrom(service.loadCompletions(testRoutine.id));
    http
      .expectOne(`/api/v1/routines/${testRoutine.id}/completions`)
      .flush([{ week: 1, day: 0, exercise: 0, completedAt: '2026-12-17T08:00:00.000Z' }]);
    await loaded;

    const failed = firstValueFrom(
      service.setCompletion(testRoutine.id, { week: 1, day: 0, exercise: 1 }, true),
    ).catch(() => 'failed');
    expect(service.completedKeys().has('1:0:1')).toBe(true);
    http
      .expectOne({ method: 'PUT', url: `/api/v1/routines/${testRoutine.id}/completions` })
      .flush(
        { error: 'No such exercise in this routine' },
        { status: 400, statusText: 'Bad Request' },
      );
    expect(await failed).toBe('failed');
    expect(service.completedKeys().has('1:0:1')).toBe(false);
    expect(service.completedKeys().has('1:0:0')).toBe(true);
  });

  it('flags a failed load', async () => {
    const done = firstValueFrom(service.load());
    http
      .expectOne('/api/v1/routines/current')
      .flush(null, { status: 500, statusText: 'Server Error' });
    await expect(done).rejects.toBeTruthy();
    expect(service.loadFailed()).toBe(true);
  });

  it('generates, then reloads so the 90-day limit comes from the server', async () => {
    const input: RoutineInput = testRoutine.input;
    const done = firstValueFrom(service.generate(input));
    const post = http.expectOne({ method: 'POST', url: '/api/v1/routines' });
    expect(post.request.body).toEqual(input);
    post.flush(testRoutine);
    http.expectOne('/api/v1/routines/current').flush({
      routine: testRoutine,
      nextGenerationAt: '2027-03-01T10:00:00.000Z',
      available: true,
    });
    http.expectOne(`/api/v1/routines/${testRoutine.id}/completions`).flush([]);
    expect(await done).toEqual(testRoutine);
    expect(service.nextGenerationAt()).not.toBeNull();
  });
});
