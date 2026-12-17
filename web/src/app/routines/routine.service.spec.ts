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
    await done;
    expect(service.routine()).toEqual(testRoutine);
    expect(service.nextGenerationAt()).toBe('2027-03-01T10:00:00.000Z');
    expect(service.available()).toBe(true);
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
    expect(await done).toEqual(testRoutine);
    expect(service.nextGenerationAt()).not.toBeNull();
  });
});
