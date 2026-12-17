import { TestBed } from '@angular/core/testing';
import {
  HttpClient,
  HttpErrorResponse,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { Routine } from '../routines/routine.model';
import { User } from '../users/user.model';
import { Weight } from '../weights/weight.model';
import { DEMO_EMAIL, DEMO_PASSWORD, MOCK_LATENCY_MS, mockBackendInterceptor } from './mock-backend';

describe('mockBackendInterceptor', () => {
  let http: HttpClient;

  const get = <T>(url: string) => firstValueFrom(http.get<T>(url));
  const post = <T>(url: string, body: unknown) => firstValueFrom(http.post<T>(url, body));
  const put = <T>(url: string, body: unknown) => firstValueFrom(http.put<T>(url, body));
  const del = (url: string) => firstValueFrom(http.delete(url));
  const status = (promise: Promise<unknown>) =>
    promise.then(
      () => 'ok',
      (err: unknown) => (err instanceof HttpErrorResponse ? err.status : 'not http'),
    );
  const loginDemo = () =>
    post<User>('/api/v1/auth/login', { email: DEMO_EMAIL, password: DEMO_PASSWORD });

  function boot(): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([mockBackendInterceptor])),
        { provide: MOCK_LATENCY_MS, useValue: 0 },
      ],
    });
    http = TestBed.inject(HttpClient);
  }

  beforeEach(() => {
    localStorage.clear();
    boot();
  });

  it('answers the health check', async () => {
    expect(await firstValueFrom(http.get('/api/v1/health', { responseType: 'text' }))).toBe('ok');
  });

  it('starts signed in as the demo user, so the app opens straight on the dashboard', async () => {
    expect((await get<User>('/api/v1/users/me')).email).toBe(DEMO_EMAIL);
  });

  it('rejects session-only routes once signed out', async () => {
    await post('/api/v1/auth/logout', null);
    expect(await status(get('/api/v1/users/me'))).toBe(401);
    expect(await status(get('/api/v1/weights'))).toBe(401);
  });

  it('logs in the seeded demo user, who has a complete profile and weigh-ins', async () => {
    const user = await loginDemo();
    expect(user.email).toBe(DEMO_EMAIL);
    expect(user.height).not.toBeNull();
    expect(await get<User>('/api/v1/users/me')).toEqual(user);

    const weights = await get<Weight[]>('/api/v1/weights');
    expect(weights.length).toBeGreaterThan(5);
    expect(Date.parse(weights[0].created)).toBeGreaterThan(Date.parse(weights[1].created));
  });

  it('rejects a wrong password with 401 and the contract message', async () => {
    const err = await post('/api/v1/auth/login', { email: DEMO_EMAIL, password: 'nope' }).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(HttpErrorResponse);
    expect((err as HttpErrorResponse).status).toBe(401);
    expect((err as HttpErrorResponse).error).toEqual({ error: 'invalid email or password' });
  });

  it('locks an email for a while after five wrong passwords, like the server', async () => {
    const attempt = (password: string) =>
      status(post('/api/v1/auth/login', { email: DEMO_EMAIL, password }));
    for (let i = 0; i < 5; i++) expect(await attempt('nope')).toBe(401);
    expect(await attempt(DEMO_PASSWORD)).toBe(429);

    vi.useFakeTimers({ now: Date.now() + 15 * 60 * 1000, toFake: ['Date'] });
    try {
      expect(await attempt(DEMO_PASSWORD)).toBe('ok');
    } finally {
      vi.useRealTimers();
    }
  });

  it('registers a new user with an empty profile and logs them in', async () => {
    const user = await post<User>('/api/v1/auth/register', {
      email: 'new@b.is',
      password: 'longenough',
    });
    expect(user).toMatchObject({
      email: 'new@b.is',
      height: null,
      dateOfBirth: null,
      male: null,
      goalWeight: null,
    });
    expect(await get<Weight[]>('/api/v1/weights')).toEqual([]);
  });

  it('rejects a taken email (409) and a short password (400)', async () => {
    await post('/api/v1/auth/register', { email: 'taken@b.is', password: 'longenough' });
    expect(
      await status(post('/api/v1/auth/register', { email: 'TAKEN@b.is', password: 'longenough' })),
    ).toBe(409);
    expect(
      await status(post('/api/v1/auth/register', { email: 'x@b.is', password: 'short' })),
    ).toBe(400);
  });

  it('logs out', async () => {
    await loginDemo();
    expect(await status(post('/api/v1/auth/logout', null))).toBe('ok');
    expect(await status(get('/api/v1/users/me'))).toBe(401);
  });

  it('replaces the profile: fields left out are cleared', async () => {
    await post('/api/v1/auth/register', { email: 'new@b.is', password: 'longenough' });
    const user = await put<User>('/api/v1/users/me', {
      height: 1.8,
      dateOfBirth: '1990-01-01',
      male: false,
    });
    expect(user).toMatchObject({ email: 'new@b.is', height: 1.8, male: false, userName: null });
    expect(user.age).toBeGreaterThan(30);
    const cleared = await put<User>('/api/v1/users/me', { height: 1.8 });
    expect(cleared).toMatchObject({ height: 1.8, dateOfBirth: null, male: null });
  });

  it('rejects a height in centimetres (400)', async () => {
    await loginDemo();
    expect(await status(put('/api/v1/users/me', { height: 187 }))).toBe(400);
  });

  it('sets and clears the goal weight', async () => {
    await loginDemo();
    expect((await put<User>('/api/v1/users/me', { goalWeight: 80.5 })).goalWeight).toBe(80.5);
    expect((await put<User>('/api/v1/users/me', { goalWeight: null })).goalWeight).toBeNull();
  });

  it('changes the password when the current one is right', async () => {
    await loginDemo();
    const change = (body: unknown) => status(put('/api/v1/users/me/password', body));
    expect(await change({ currentPassword: 'wrong', newPassword: 'longenough' })).toBe(400);
    expect(await change({ currentPassword: DEMO_PASSWORD, newPassword: 'short' })).toBe(400);
    expect(await change({ currentPassword: DEMO_PASSWORD, newPassword: 'longenough' })).toBe('ok');

    await post('/api/v1/auth/logout', null);
    expect(await status(loginDemo())).toBe(401);
    expect(
      await status(post('/api/v1/auth/login', { email: DEMO_EMAIL, password: 'longenough' })),
    ).toBe('ok');
  });

  it('deletes the account and its weigh-ins only with the right password', async () => {
    await post('/api/v1/auth/register', { email: 'gone@b.is', password: 'longenough' });
    await post('/api/v1/weights', { weight: 80, waistInCm: null, neckInCm: null, hipInCm: null });
    const remove = (password: string) =>
      status(firstValueFrom(http.delete('/api/v1/users/me', { body: { password } })));

    expect(await remove('wrong')).toBe(400);
    expect(await remove('longenough')).toBe('ok');
    expect(await status(get('/api/v1/users/me'))).toBe(401);
    expect(
      await status(post('/api/v1/auth/login', { email: 'gone@b.is', password: 'longenough' })),
    ).toBe(401);
  });

  it('creates, updates and deletes weigh-ins, computing BMI from the profile', async () => {
    await post('/api/v1/auth/register', { email: 'new@b.is', password: 'longenough' });
    await put('/api/v1/users/me', { height: 2, dateOfBirth: '1990-01-01', male: true });

    const created = await post<Weight>('/api/v1/weights', {
      weight: 80,
      waistInCm: null,
      neckInCm: null,
      hipInCm: null,
    });
    expect(created.bmi).toBe(20);
    expect(created.fatPercentage).not.toBeNull();
    expect(created.fatMethod).toBe('bmi');

    const updated = await put<Weight>(`/api/v1/weights/${created.id}`, {
      weight: 100,
      waistInCm: 90,
      neckInCm: null,
      hipInCm: null,
    });
    expect(updated).toMatchObject({
      id: created.id,
      weight: 100,
      waistInCm: 90,
      bmi: 25,
      created: created.created,
    });

    await del(`/api/v1/weights/${created.id}`);
    expect(await get<Weight[]>('/api/v1/weights')).toEqual([]);
    expect(await status(del(`/api/v1/weights/${created.id}`))).toBe(404);
  });

  it('uses the Navy method with waist and neck for men, falling back to BMI without them', async () => {
    await post('/api/v1/auth/register', { email: 'navy@b.is', password: 'longenough' });
    await put('/api/v1/users/me', { height: 2, dateOfBirth: '1990-01-01', male: true });

    const navy = await post<Weight>('/api/v1/weights', {
      weight: 80,
      waistInCm: 90,
      neckInCm: 40,
      hipInCm: null,
    });
    expect(navy).toMatchObject({ neckInCm: 40, fatPercentage: 15.25, fatMethod: 'navy' });

    const waistOnly = await post<Weight>('/api/v1/weights', {
      weight: 80,
      waistInCm: 90,
      neckInCm: null,
      hipInCm: null,
    });
    expect(waistOnly.fatMethod).toBe('bmi');
  });

  it('needs the hip too for the Navy method for women', async () => {
    await post('/api/v1/auth/register', { email: 'hip@b.is', password: 'longenough' });
    await put('/api/v1/users/me', { height: 1.7, dateOfBirth: '1990-01-01', male: false });
    const body = { weight: 70, waistInCm: 80, neckInCm: 34, hipInCm: null };

    expect((await post<Weight>('/api/v1/weights', body)).fatMethod).toBe('bmi');
    expect(await post<Weight>('/api/v1/weights', { ...body, hipInCm: 100 })).toMatchObject({
      fatPercentage: 30.07,
      fatMethod: 'navy',
    });
  });

  it('rejects a waist not larger than the neck with 400', async () => {
    await post('/api/v1/auth/register', { email: 'neck@b.is', password: 'longenough' });
    await put('/api/v1/users/me', { height: 2, dateOfBirth: '1990-01-01', male: true });
    const body = { weight: 80, waistInCm: 40, neckInCm: 40, hipInCm: null };
    expect(await status(post('/api/v1/weights', body))).toBe(400);
  });

  it('rejects an invalid weight with 400', async () => {
    await loginDemo();
    expect(
      await status(
        post('/api/v1/weights', { weight: -1, waistInCm: null, neckInCm: null, hipInCm: null }),
      ),
    ).toBe(400);
  });

  it('keeps its data across reloads', async () => {
    await loginDemo();
    const created = await post<Weight>('/api/v1/weights', {
      weight: 77,
      waistInCm: null,
      neckInCm: null,
      hipInCm: null,
    });
    boot();
    const weights = await get<Weight[]>('/api/v1/weights');
    expect(weights.some((w) => w.id === created.id)).toBe(true);
  });

  it('hands out the reminder key and accepts only https push subscriptions', async () => {
    const { publicKey } = await get<{ publicKey: string }>('/api/v1/reminders/public-key');
    expect(publicKey).toHaveLength(87);
    const keys = { p256dh: 'pk', auth: 'au' };
    const url = '/api/v1/reminders/subscriptions';
    expect(await status(post(url, { endpoint: 'https://push.example.com/a', keys }))).toBe('ok');
    expect(await status(post(url, { endpoint: 'http://push.example.com/a', keys }))).toBe(400);
    expect(await status(post(url, { endpoint: 'https://push.example.com/a' }))).toBe(400);
  });

  it('has a routine for the demo user and allows one new routine every 90 days', async () => {
    const demo = await get<{ routine: { weeks: number } | null; nextGenerationAt: string | null }>(
      '/api/v1/routines/current',
    );
    expect(demo.routine?.weeks).toBe(13);
    expect(demo.nextGenerationAt).not.toBeNull();
    const input = {
      goal: 'strength',
      experience: 'beginner',
      daysPerWeek: 4,
      sessionMinutes: 60,
      equipment: 'gym',
      notes: null,
      language: 'en',
    };
    expect(await status(post('/api/v1/routines', input))).toBe(429);

    await post('/api/v1/auth/register', { email: 'new@b.is', password: 'longenough' });
    expect(await status(post('/api/v1/routines', { ...input, daysPerWeek: 9 }))).toBe(400);
    const routine = await post<{ plan: { weeks: { days: unknown[] }[] } }>(
      '/api/v1/routines',
      input,
    );
    expect(routine.plan.weeks[0].days).toHaveLength(4);
    expect(await status(post('/api/v1/routines', input))).toBe(429);
  });

  it('changes a starting weight of the routine', async () => {
    const { routine } = await get<{ routine: Routine }>('/api/v1/routines/current');
    const url = `/api/v1/routines/${routine.id}/starting-weight`;
    const changed = await put<Routine>(url, { week: 0, day: 0, exercise: 0, weightKg: 42.5 });
    expect(changed.plan.weeks[0].days[0].exercises[0].weightKg).toBe(42.5);
    expect(await status(put(url, { week: 0, day: 0, exercise: 0, weightKg: 0 }))).toBe(400);
    expect(await status(put(url, { week: 5, day: 0, exercise: 0, weightKg: 40 }))).toBe(400);
    expect(await status(put('/api/v1/routines/999/starting-weight', { weightKg: 40 }))).toBe(404);
  });

  it('remembers the finished exercises of the routine', async () => {
    const { routine } = await get<{ routine: Routine }>('/api/v1/routines/current');
    const url = `/api/v1/routines/${routine.id}/completions`;
    expect(await get<unknown[]>(url)).toEqual([]);
    expect(await status(put(url, { week: 2, day: 0, exercise: 0, done: true }))).toBe('ok');
    expect(await status(put(url, { week: 1, day: 0, exercise: 0, done: true }))).toBe('ok');
    const done = await get<{ week: number; day: number; exercise: number }[]>(url);
    expect(done.map((c) => [c.week, c.day, c.exercise])).toEqual([
      [1, 0, 0],
      [2, 0, 0],
    ]);
    await put(url, { week: 2, day: 0, exercise: 0, done: false });
    expect(await get<unknown[]>(url)).toHaveLength(1);
    expect(await status(put(url, { week: 14, day: 0, exercise: 0, done: true }))).toBe(400);
    expect(await status(put(url, { week: 1, day: 0, exercise: 99, done: true }))).toBe(400);
    expect(await status(get('/api/v1/routines/999/completions'))).toBe(404);
  });

  it('404s unknown API routes', async () => {
    await post('/api/v1/auth/logout', null);
    expect(await status(get('/api/v1/nope'))).toBe(404);
  });
});
