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
import { Weight, WeightInput } from '../weights/weight.model';

/**
 * An in-browser fake of the Rust API, for working on the frontend without the server.
 * Only `ng serve --configuration mock` includes it. It follows the agreed contract,
 * so it doubles as a reference for the real endpoints. Data lives in localStorage
 * under `wt.mock-backend.v4`; delete that key to start over.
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
const STORAGE_KEY = 'wt.mock-backend.v4';
const API = '/api/v1';

interface Account {
  user: Omit<User, 'age'>;
  password: string;
  weights: Weight[];
}

interface MockState {
  accounts: Account[];
  /** The account the "session cookie" belongs to; `null` when signed out. */
  sessionUserId: number | null;
  nextId: number;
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
  if (path === '/weights' && method === 'GET') return (a) => ok(newestFirst(a.weights));
  if (path === '/weights' && method === 'POST') return (a) => createWeight(state, a, body);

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
  };
  state.accounts.push(account);
  state.sessionUserId = account.user.id;
  return { status: 201, body: toUser(account) };
}

function login(state: MockState, body: unknown): Reply {
  const { email, password } = credentials(body);
  const account = findByEmail(state, email);
  if (!account || account.password !== password) return error(401, 'invalid email or password');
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
  const weight: Weight = {
    id: state.nextId++,
    ...input,
    created: new Date().toISOString(),
    ...bodyStats(account.user, input.weight),
  };
  account.weights.push(weight);
  return { status: 201, body: weight };
}

function updateWeight(account: Account, id: number, body: unknown): Reply {
  const existing = account.weights.find((w) => w.id === id);
  if (!existing) return error(404, 'NotFound');
  const input = weightInput(body);
  if (!input) return error(400, 'weight must be a positive number');
  Object.assign(existing, input, bodyStats(account.user, input.weight));
  return ok(existing);
}

function deleteWeight(account: Account, id: number): Reply {
  const index = account.weights.findIndex((w) => w.id === id);
  if (index < 0) return error(404, 'NotFound');
  account.weights.splice(index, 1);
  return { status: 204, body: null };
}

/** BMI, and fat % by the Deurenberg formula; `null` when the profile lacks what they need. */
function bodyStats(user: Account['user'], weight: number): Pick<Weight, 'bmi' | 'fatPercentage'> {
  if (user.height === null) return { bmi: null, fatPercentage: null };
  const bmi = weight / user.height ** 2;
  const age = ageOf(user.dateOfBirth);
  const fatPercentage =
    age === null || user.male === null
      ? null
      : 1.2 * bmi + 0.23 * age - 10.8 * (user.male ? 1 : 0) - 5.4;
  return { bmi: round2(bmi), fatPercentage: fatPercentage === null ? null : round2(fatPercentage) };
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
  const waist = body['waistInCm'];
  return { weight: body['weight'], waistInCm: typeof waist === 'number' ? waist : null };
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
    return {
      id: i + 2,
      weight,
      waistInCm: i % 4 === 0 ? 100 - i : null,
      created: created.toISOString(),
      ...bodyStats(user, weight),
    };
  });
  return {
    accounts: [{ user, password: DEMO_PASSWORD, weights }],
    // Start signed in so the app opens on the dashboard; Log out to see the auth pages.
    sessionUserId: user.id,
    nextId: weeks + 2,
  };
}
