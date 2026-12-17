import {
  HttpErrorResponse,
  HttpEvent,
  HttpInterceptorFn,
  HttpRequest,
  HttpResponse,
} from '@angular/common/http';
import { InjectionToken, inject } from '@angular/core';
import { Observable, delay, mergeMap, of, throwError, timer } from 'rxjs';
import { User } from '../users/user.model';
import {
  Completion,
  CompletionInput,
  Plan,
  Routine,
  RoutineInput,
  StartingWeightInput,
} from '../routines/routine.model';
import { Weight, WeightInput } from '../weights/weight.model';

/**
 * An in-browser fake of the Rust API, for working on the frontend without the server.
 * Only `ng serve --configuration mock` includes it. It follows the agreed contract,
 * so it doubles as a reference for the real endpoints. Data lives in localStorage
 * under `wt.mock-backend.v5`; delete that key to start over.
 */

/** Seeded account with a complete profile and about 14 months of weekly weigh-ins. The mock starts signed in as it. */
export const DEMO_EMAIL = 'test';
export const DEMO_PASSWORD = 'test';

/** Fake network delay, so loading states are visible. Tests set it to 0. */
export const MOCK_LATENCY_MS = new InjectionToken<number>('MOCK_LATENCY_MS', {
  providedIn: 'root',
  factory: () => 300,
});

// Bump the suffix when the seed changes, so stale browser data is ignored.
const STORAGE_KEY = 'wt.mock-backend.v8';
const API = '/api/v1';

interface Account {
  user: Omit<User, 'age'>;
  password: string;
  weights: Weight[];
  /** The latest generated routine. */
  routine: Routine | null;
  /** Finished exercises of `routine`. */
  completions: Completion[];
}

interface MockState {
  accounts: Account[];
  /** The account the "session cookie" belongs to; `null` when signed out. */
  sessionUserId: number | null;
  nextId: number;
  /** Failed logins per email, like the server's limiter: `since` is the first failure's epoch ms. */
  loginFailures: Record<string, { count: number; since: number }>;
}

interface Reply {
  status: number;
  body: unknown;
}

export const mockBackendInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(`${API}/`)) {
    return next(req);
  }
  const state = loadState();
  const reply = route(req, state);
  saveState(state);
  return respond(req, reply, inject(MOCK_LATENCY_MS));
};

function route(req: HttpRequest<unknown>, state: MockState): Reply {
  const path = req.url.slice(API.length);
  const method = req.method;

  if (path === '/health' && method === 'GET') return ok('ok');
  if (path === '/auth/register' && method === 'POST') return register(state, req.body);
  if (path === '/auth/login' && method === 'POST') return login(state, req.body);
  if (path === '/auth/logout' && method === 'POST') {
    state.sessionUserId = null;
    return { status: 204, body: null };
  }

  const handler = protectedHandler(path, method, req.body, state);
  if (!handler) return error(404, 'NotFound');
  const account = state.accounts.find((a) => a.user.id === state.sessionUserId);
  return account ? handler(account) : error(401, 'Unauthorized');
}

/** The handler for a route that needs a session, or `null` if no such route exists. */
function protectedHandler(
  path: string,
  method: string,
  body: unknown,
  state: MockState,
): ((account: Account) => Reply) | null {
  if (path === '/users/me' && method === 'GET') return (a) => ok(toUser(a));
  if (path === '/users/me' && method === 'PUT') return (a) => updateMe(a, body);
  if (path === '/users/me' && method === 'DELETE') return (a) => deleteAccount(state, a, body);
  if (path === '/users/me/password' && method === 'PUT') return (a) => changePassword(a, body);
  if (path === '/reminders/public-key' && method === 'GET')
    return () => ok({ publicKey: MOCK_VAPID_KEY });
  if (path === '/reminders/subscriptions' && method === 'POST') return () => subscribe(body);
  if (path === '/reminders/subscriptions' && method === 'DELETE')
    return () => ({ status: 204, body: null });
  if (path === '/routines/current' && method === 'GET') return (a) => ok(currentRoutine(a));
  if (path === '/routines' && method === 'POST') return (a) => generateRoutine(state, a, body);
  if (path === '/weights' && method === 'GET') return (a) => ok(newestFirst(a.weights));
  if (path === '/weights' && method === 'POST') return (a) => createWeight(state, a, body);

  const startingWeight = /^\/routines\/(\d+)\/starting-weight$/.exec(path);
  if (startingWeight && method === 'PUT') {
    return (a) => setStartingWeight(a, Number(startingWeight[1]), body);
  }

  const completions = /^\/routines\/(\d+)\/completions$/.exec(path);
  if (completions) {
    const id = Number(completions[1]);
    if (method === 'GET') return (a) => listCompletions(a, id);
    if (method === 'PUT') return (a) => setCompletion(a, id, body);
  }

  const match = /^\/weights\/(\d+)$/.exec(path);
  if (match) {
    const id = Number(match[1]);
    if (method === 'PUT') return (a) => updateWeight(a, id, body);
    if (method === 'DELETE') return (a) => deleteWeight(a, id);
  }
  return null;
}

// A valid P-256 public key, so a real browser could subscribe with it (nothing is ever sent).
const MOCK_VAPID_KEY =
  'BLn9b-VR0ca83knDNZ32dCHGyjJp-1riX9ZTN40MqV8K_LpQmLqxC_DoHvqvFXO_nGdAB4W9dogZb_sM-uV4JbY';

/** Like the server: only https push endpoints with both keys. Nothing is stored. */
function subscribe(body: unknown): Reply {
  const sub = (body ?? {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (typeof sub.endpoint !== 'string' || !sub.endpoint.startsWith('https://')) {
    return error(400, 'endpoint must be an https URL');
  }
  if (typeof sub.keys?.p256dh !== 'string' || typeof sub.keys.auth !== 'string') {
    return error(400, 'Invalid subscription keys');
  }
  return { status: 204, body: null };
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Like the server: one routine every 90 days, repeated over 13 weeks. */
const ROUTINE_DAYS_BETWEEN = 90;

function currentRoutine(account: Account): unknown {
  const routine = account.routine;
  const next = routine ? new Date(routine.created).getTime() + ROUTINE_DAYS_BETWEEN * DAY_MS : 0;
  return {
    routine,
    nextGenerationAt: next > Date.now() ? new Date(next).toISOString() : null,
    available: true,
  };
}

/** Instead of asking Gemini, builds a fixed plan with the requested number of days. */
function generateRoutine(state: MockState, account: Account, body: unknown): Reply {
  const input = body as RoutineInput;
  if (!(input.daysPerWeek >= 2 && input.daysPerWeek <= 6)) {
    return error(400, 'daysPerWeek must be 2 to 6');
  }
  const { nextGenerationAt } = currentRoutine(account) as { nextGenerationAt: string | null };
  if (nextGenerationAt) {
    return error(429, `You can generate a new routine on ${nextGenerationAt.slice(0, 10)}`);
  }
  account.routine = {
    id: state.nextId++,
    created: new Date().toISOString(),
    weeks: 13,
    input,
    plan: mockPlan(input.daysPerWeek),
  };
  return { status: 201, body: account.routine };
}

/** Like the server: one exercise's starting weight, by its place in the two-week template. */
function setStartingWeight(account: Account, id: number, body: unknown): Reply {
  const routine = account.routine;
  if (!routine || routine.id !== id) return error(404, 'NotFound');
  const input = body as StartingWeightInput;
  if (!(Number.isFinite(input.weightKg) && input.weightKg > 0 && input.weightKg <= 500)) {
    return error(400, 'weightKg must be above 0 and at most 500');
  }
  const exercise = routine.plan.weeks[input.week]?.days[input.day]?.exercises[input.exercise];
  if (!exercise) return error(400, 'No such exercise in this routine');
  exercise.weightKg = Math.round(input.weightKg * 100) / 100;
  return ok(routine);
}

/** Like the server: the finished exercises, in week, day, exercise order. */
function listCompletions(account: Account, id: number): Reply {
  if (account.routine?.id !== id) return error(404, 'NotFound');
  const sorted = [...account.completions].sort(
    (a, b) => a.week - b.week || a.day - b.day || a.exercise - b.exercise,
  );
  return ok(sorted);
}

/** Like the server: marks or unmarks one exercise; marking it again keeps the first time. */
function setCompletion(account: Account, id: number, body: unknown): Reply {
  const routine = account.routine;
  if (!routine || routine.id !== id) return error(404, 'NotFound');
  const input = body as CompletionInput;
  const weekInRange = input.week >= 1 && input.week <= routine.weeks;
  const exercise = weekInRange
    ? routine.plan.weeks[(input.week - 1) % 2]?.days[input.day]?.exercises[input.exercise]
    : undefined;
  if (!exercise) return error(400, 'No such exercise in this routine');
  const same = (c: Completion) =>
    c.week === input.week && c.day === input.day && c.exercise === input.exercise;
  account.completions = account.completions.filter((c) => !same(c) || input.done);
  if (input.done && !account.completions.some(same)) {
    account.completions.push({
      week: input.week,
      day: input.day,
      exercise: input.exercise,
      completedAt: new Date().toISOString(),
    });
  }
  return { status: 204, body: null };
}

function mockPlan(daysPerWeek: number): Plan {
  const day = (n: number) => ({
    name: `Day ${n}: ${n % 2 ? 'Lower body' : 'Upper body'}`,
    exercises: [
      n % 2
        ? {
            name: 'Back squat',
            sets: 3,
            reps: 8,
            seconds: null,
            weightKg: 60,
            restSeconds: 120,
            progression: 'weight' as const,
            weeklyMultiplier: 1.02,
            notes: 'Keep your chest up',
          }
        : {
            name: 'Bench press',
            sets: 3,
            reps: 8,
            seconds: null,
            weightKg: 50,
            restSeconds: 120,
            progression: 'weight' as const,
            weeklyMultiplier: 1.02,
            notes: null,
          },
      {
        name: 'Push-ups',
        sets: 3,
        reps: 10,
        seconds: null,
        weightKg: null,
        restSeconds: 60,
        progression: 'reps' as const,
        weeklyMultiplier: 1.04,
        notes: null,
      },
      {
        name: 'Plank',
        sets: 3,
        reps: null,
        seconds: 30,
        weightKg: null,
        restSeconds: 45,
        progression: 'seconds' as const,
        weeklyMultiplier: 1.05,
        notes: null,
      },
    ],
  });
  const week = { days: Array.from({ length: daysPerWeek }, (_, i) => day(i + 1)) };
  return {
    title: 'Strength foundations',
    summary: `A ${daysPerWeek}-day plan alternating lower and upper body, adding a little each week.`,
    weeks: [week, week],
  };
}

/** The demo account's routine: made three weeks ago, so the next is weeks away. */
function seedRoutine(): Routine {
  return {
    id: 1000,
    created: new Date(Date.now() - 20 * DAY_MS).toISOString(),
    weeks: 13,
    input: {
      goal: 'strength',
      experience: 'intermediate',
      daysPerWeek: 3,
      sessionMinutes: 60,
      equipment: 'gym',
      notes: null,
      language: 'en',
    },
    plan: mockPlan(3),
  };
}

function register(state: MockState, body: unknown): Reply {
  const { email, password } = credentials(body);
  if (!email.includes('@')) return error(400, 'Invalid email');
  if (password.length < 8) return error(400, 'Password must be at least 8 characters');
  if (findByEmail(state, email)) return error(409, 'Email already registered');

  const account: Account = {
    user: {
      id: state.nextId++,
      email,
      userName: null,
      phoneNumber: null,
      height: null,
      dateOfBirth: null,
      male: null,
      goalWeight: null,
    },
    password,
    weights: [],
    routine: null,
    completions: [],
  };
  state.accounts.push(account);
  state.sessionUserId = account.user.id;
  return { status: 201, body: toUser(account) };
}

const MAX_LOGIN_FAILURES = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

/** Like the server: five wrong passwords for an email lock it for 15 minutes from the first. */
function login(state: MockState, body: unknown): Reply {
  const { email, password } = credentials(body);
  const key = email.toLowerCase();
  const now = Date.now();
  const failures = state.loginFailures[key];
  const inWindow = failures !== undefined && now < failures.since + LOGIN_WINDOW_MS;
  if (inWindow && failures.count >= MAX_LOGIN_FAILURES) {
    const minutes = Math.ceil((failures.since + LOGIN_WINDOW_MS - now) / 60_000);
    return error(429, `Too many failed attempts. Try again in ${minutes} minutes.`);
  }
  const account = findByEmail(state, email);
  if (!account || account.password !== password) {
    state.loginFailures[key] = inWindow
      ? { count: failures.count + 1, since: failures.since }
      : { count: 1, since: now };
    return error(401, 'invalid email or password');
  }
  delete state.loginFailures[key];
  state.sessionUserId = account.user.id;
  return ok(toUser(account));
}

// PUT replaces the whole profile, like the server: a missing or null field is cleared.
function updateMe(account: Account, body: unknown): Reply {
  const patch = isRecord(body) ? body : {};
  const number = (value: unknown) => (typeof value === 'number' ? value : null);
  const height = number(patch['height']);
  if (height !== null && (height < 0.5 || height > 2.5)) {
    return error(400, 'height must be in metres, between 0.5 and 2.5');
  }
  const user = account.user;
  user.userName = stringOrNull(patch['userName']);
  user.phoneNumber = stringOrNull(patch['phoneNumber']);
  user.dateOfBirth = stringOrNull(patch['dateOfBirth']);
  user.height = height;
  user.male = typeof patch['male'] === 'boolean' ? patch['male'] : null;
  user.goalWeight = number(patch['goalWeight']);
  return ok(toUser(account));
}

// A wrong current password is 400, not 401: the client treats 401 as "session expired" and logs out.
function changePassword(account: Account, body: unknown): Reply {
  const record = isRecord(body) ? body : {};
  if (record['currentPassword'] !== account.password)
    return error(400, 'Current password is wrong');
  const next = record['newPassword'];
  if (typeof next !== 'string' || next.length < 8) {
    return error(400, 'Password must be at least 8 characters');
  }
  account.password = next;
  return { status: 204, body: null };
}

function deleteAccount(state: MockState, account: Account, body: unknown): Reply {
  const record = isRecord(body) ? body : {};
  if (record['password'] !== account.password) return error(400, 'Password is wrong');
  state.accounts = state.accounts.filter((a) => a !== account);
  state.sessionUserId = null;
  return { status: 204, body: null };
}

function createWeight(state: MockState, account: Account, body: unknown): Reply {
  const input = weightInput(body);
  if (!input) return error(400, 'weight must be a positive number');
  const stats = bodyStats(account.user, input);
  if (!stats) return error(400, NECK_ERROR);
  const weight: Weight = {
    id: state.nextId++,
    ...input,
    created: new Date().toISOString(),
    ...stats,
  };
  account.weights.push(weight);
  return { status: 201, body: weight };
}

function updateWeight(account: Account, id: number, body: unknown): Reply {
  const existing = account.weights.find((w) => w.id === id);
  if (!existing) return error(404, 'NotFound');
  const input = weightInput(body);
  if (!input) return error(400, 'weight must be a positive number');
  const stats = bodyStats(account.user, input);
  if (!stats) return error(400, NECK_ERROR);
  Object.assign(existing, input, stats);
  return ok(existing);
}

function deleteWeight(account: Account, id: number): Reply {
  const index = account.weights.findIndex((w) => w.id === id);
  if (index < 0) return error(404, 'NotFound');
  account.weights.splice(index, 1);
  return { status: 204, body: null };
}

const NECK_ERROR = 'waist must be larger than neck';

type BodyStats = Pick<Weight, 'bmi' | 'fatPercentage' | 'fatMethod'>;

/**
 * BMI, and fat % by the Navy method when the weigh-in has the measurements it needs (waist and
 * neck, plus hip for women), else by Deurenberg; `null` fields when the profile lacks what they
 * need. Returns `null` when Navy applies but the waist (+ hip) is not larger than the neck.
 */
function bodyStats(user: Account['user'], input: WeightInput): BodyStats | null {
  if (user.height === null) return { bmi: null, fatPercentage: null, fatMethod: null };
  const exactBmi = input.weight / user.height ** 2;
  const bmi = round2(exactBmi);
  const navy = navyFat(user.height * 100, user.male, input);
  if (navy !== 'missing') {
    return navy === null ? null : { bmi, fatPercentage: round2(navy), fatMethod: 'navy' };
  }
  const age = ageOf(user.dateOfBirth);
  if (age === null || user.male === null) return { bmi, fatPercentage: null, fatMethod: null };
  const deurenberg = 1.2 * exactBmi + 0.23 * age - 10.8 * (user.male ? 1 : 0) - 5.4;
  return { bmi, fatPercentage: round2(deurenberg), fatMethod: 'bmi' };
}

/** U.S. Navy body fat %, lengths in cm; `'missing'` without the measurements, `null` if they can't be right. */
function navyFat(
  heightCm: number,
  male: boolean | null,
  { waistInCm: waist, neckInCm: neck, hipInCm: hip }: WeightInput,
): number | 'missing' | null {
  if (male === null || waist === null || neck === null) return 'missing';
  if (male) {
    if (waist <= neck) return null;
    return (
      495 / (1.0324 - 0.19077 * Math.log10(waist - neck) + 0.15456 * Math.log10(heightCm)) - 450
    );
  }
  if (hip === null) return 'missing';
  if (waist + hip <= neck) return null;
  return (
    495 / (1.29579 - 0.35004 * Math.log10(waist + hip - neck) + 0.221 * Math.log10(heightCm)) - 450
  );
}

function toUser(account: Account): User {
  return { ...account.user, age: ageOf(account.user.dateOfBirth) };
}

function ageOf(dateOfBirth: string | null, now = new Date()): number | null {
  if (dateOfBirth === null) return null;
  const born = new Date(dateOfBirth);
  const hadBirthday =
    now.getMonth() > born.getMonth() ||
    (now.getMonth() === born.getMonth() && now.getDate() >= born.getDate());
  return now.getFullYear() - born.getFullYear() - (hadBirthday ? 0 : 1);
}

function weightInput(body: unknown): WeightInput | null {
  if (!isRecord(body) || typeof body['weight'] !== 'number' || body['weight'] <= 0) return null;
  return {
    weight: body['weight'],
    waistInCm: numberOrNull(body['waistInCm']),
    neckInCm: numberOrNull(body['neckInCm']),
    hipInCm: numberOrNull(body['hipInCm']),
  };
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' ? value : null;
}

function credentials(body: unknown): { email: string; password: string } {
  const record = isRecord(body) ? body : {};
  const email = record['email'];
  const password = record['password'];
  return {
    email: typeof email === 'string' ? email.trim() : '',
    password: typeof password === 'string' ? password : '',
  };
}

function findByEmail(state: MockState, email: string): Account | undefined {
  return state.accounts.find((a) => a.user.email.toLowerCase() === email.toLowerCase());
}

function newestFirst(weights: Weight[]): Weight[] {
  return [...weights].sort((a, b) => Date.parse(b.created) - Date.parse(a.created));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function ok(body: unknown): Reply {
  return { status: 200, body };
}

function error(status: number, message: string): Reply {
  return { status, body: { error: message } };
}

function respond(
  req: HttpRequest<unknown>,
  reply: Reply,
  latency: number,
): Observable<HttpEvent<unknown>> {
  if (reply.status >= 400) {
    const err = new HttpErrorResponse({ status: reply.status, error: reply.body, url: req.url });
    return timer(latency).pipe(mergeMap(() => throwError(() => err)));
  }
  return of(new HttpResponse({ status: reply.status, body: reply.body, url: req.url })).pipe(
    delay(latency),
  );
}

function loadState(): MockState {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored) {
    try {
      return JSON.parse(stored) as MockState;
    } catch {
      // Corrupt data: fall through and reseed.
    }
  }
  return seedState();
}

function saveState(state: MockState): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function seedState(): MockState {
  const user: Account['user'] = {
    id: 1,
    email: DEMO_EMAIL,
    userName: 'test',
    phoneNumber: null,
    height: 1.84,
    dateOfBirth: '1990-04-02',
    male: true,
    goalWeight: 85,
  };
  const weeks = 60;
  const weights: Weight[] = Array.from({ length: weeks }, (_, i) => {
    const weight = round2(98 - i * 0.15 + Math.sin(i / 4) * 1.2 + (i % 3) * 0.3);
    const created = new Date(Date.now() - (weeks - 1 - i) * 7 * 24 * 60 * 60 * 1000);
    // Waist every 4th week, and from week 32 the neck too, so the chart mixes Navy and BMI points.
    const input: WeightInput = {
      weight,
      waistInCm: i % 4 === 0 ? Math.round(100 - i / 4) : null,
      neckInCm: i % 4 === 0 && i >= 32 ? 40 : null,
      hipInCm: null,
    };
    return {
      id: i + 2,
      ...input,
      created: created.toISOString(),
      ...(bodyStats(user, input) ?? { bmi: null, fatPercentage: null, fatMethod: null }),
    };
  });
  return {
    accounts: [{ user, password: DEMO_PASSWORD, weights, routine: seedRoutine(), completions: [] }],
    // Start signed in so the app opens on the dashboard; Log out to see the auth pages.
    sessionUserId: user.id,
    nextId: weeks + 2,
    loginFailures: {},
  };
}
