import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { SwPush } from '@angular/service-worker';
import { BehaviorSubject, firstValueFrom } from 'rxjs';
import { APP_LANGUAGE } from '../shared/language';
import { ReminderService, reminderAvailability } from './reminder.service';

describe('reminderAvailability', () => {
  const ready = { pushManager: true, serviceWorker: true, permission: 'default' } as const;

  it('is available with push, a service worker and no refusal', () => {
    expect(reminderAvailability(ready)).toBe('available');
    expect(reminderAvailability({ ...ready, permission: 'granted' })).toBe('available');
  });

  it('asks to install first when the browser has no push (iPhone Safari outside the app)', () => {
    expect(reminderAvailability({ ...ready, pushManager: false })).toBe('install-first');
  });

  it('is unsupported without the service worker (dev server)', () => {
    expect(reminderAvailability({ ...ready, serviceWorker: false })).toBe('unsupported');
  });

  it('is blocked once notifications were refused', () => {
    expect(reminderAvailability({ ...ready, permission: 'denied' })).toBe('blocked');
  });
});

describe('ReminderService', () => {
  const endpoint = 'https://push.example.com/abc';
  const subscription = {
    endpoint,
    toJSON: () => ({ endpoint, keys: { p256dh: 'pk', auth: 'au' } }),
  };
  let http: HttpTestingController;
  let service: ReminderService;
  let current: BehaviorSubject<typeof subscription | null>;
  let swPush: {
    isEnabled: boolean;
    subscription: BehaviorSubject<typeof subscription | null>;
    requestSubscription: ReturnType<typeof vi.fn>;
    unsubscribe: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    current = new BehaviorSubject<typeof subscription | null>(null);
    swPush = {
      isEnabled: true,
      subscription: current,
      requestSubscription: vi.fn(() => {
        current.next(subscription);
        return Promise.resolve(subscription);
      }),
      unsubscribe: vi.fn(() => {
        current.next(null);
        return Promise.resolve();
      }),
    };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SwPush, useValue: swPush },
        { provide: APP_LANGUAGE, useValue: 'is' },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(ReminderService);
  });

  afterEach(() => http.verify());

  it('subscribes with the server key and sends the subscription and language', async () => {
    expect(service.enabled()).toBe(false);
    const result = firstValueFrom(service.enable());

    http.expectOne('/api/v1/reminders/public-key').flush({ publicKey: 'server-key' });
    await vi.waitFor(() => expect(swPush.requestSubscription).toHaveBeenCalled());
    expect(swPush.requestSubscription).toHaveBeenCalledWith({ serverPublicKey: 'server-key' });
    const req = http.expectOne({ method: 'POST', url: '/api/v1/reminders/subscriptions' });
    expect(req.request.body).toEqual({
      endpoint,
      keys: { p256dh: 'pk', auth: 'au' },
      language: 'is',
    });
    req.flush(null, { status: 204, statusText: 'No Content' });
    await result;
    expect(service.enabled()).toBe(true);
  });

  it('tells the server first, then unsubscribes the browser', async () => {
    current.next(subscription);
    const result = firstValueFrom(service.disable());

    const req = http.expectOne({ method: 'DELETE', url: '/api/v1/reminders/subscriptions' });
    expect(req.request.body).toEqual({ endpoint });
    expect(swPush.unsubscribe).not.toHaveBeenCalled();
    req.flush(null, { status: 204, statusText: 'No Content' });
    await result;
    expect(swPush.unsubscribe).toHaveBeenCalled();
    expect(service.enabled()).toBe(false);
  });

  it('does nothing to disable when not subscribed', async () => {
    await firstValueFrom(service.disable());
    http.expectNone('/api/v1/reminders/subscriptions');
    expect(swPush.unsubscribe).not.toHaveBeenCalled();
  });
});
