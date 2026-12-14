import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { SwPush } from '@angular/service-worker';
import { Observable, from, map, of, switchMap, take, tap } from 'rxjs';
import { APP_LANGUAGE } from '../shared/language';

const API = '/api/v1/reminders';

/** Whether this device can get the weekly reminder, and if not, why. */
export type ReminderAvailability = 'available' | 'install-first' | 'unsupported' | 'blocked';

/** Pure decision behind `ReminderService.availability`. */
export function reminderAvailability(env: {
  pushManager: boolean;
  serviceWorker: boolean;
  permission: NotificationPermission;
}): ReminderAvailability {
  // iPhone Safari only has push inside the Home Screen app.
  if (!env.pushManager) return 'install-first';
  if (!env.serviceWorker) return 'unsupported';
  if (env.permission === 'denied') return 'blocked';
  return 'available';
}

/**
 * The Sunday reminder: a push notification the server sends on Sunday evening when
 * no weight was added that week. Subscriptions are per device (browser).
 */
@Injectable({ providedIn: 'root' })
export class ReminderService {
  private readonly http = inject(HttpClient);
  private readonly swPush = inject(SwPush);
  private readonly language = inject(APP_LANGUAGE);
  private readonly availabilityState = signal(this.checkAvailability());

  /** True while this device is subscribed. */
  public readonly enabled = toSignal(this.swPush.subscription.pipe(map((s) => s !== null)), {
    initialValue: false,
  });
  public readonly availability = this.availabilityState.asReadonly();

  /** Asks for notification permission, subscribes this device and registers it with the server. */
  public enable(): Observable<void> {
    return this.http.get<{ publicKey: string }>(`${API}/public-key`).pipe(
      switchMap(({ publicKey }) =>
        from(this.swPush.requestSubscription({ serverPublicKey: publicKey })),
      ),
      switchMap((subscription) =>
        this.http.post<void>(`${API}/subscriptions`, {
          ...subscription.toJSON(),
          language: this.language,
        }),
      ),
      // A refused permission prompt shows up as an error; re-check so the hint explains it.
      tap({ error: () => this.availabilityState.set(this.checkAvailability()) }),
    );
  }

  /** Removes this device from the server, then unsubscribes the browser. */
  public disable(): Observable<void> {
    return this.swPush.subscription.pipe(
      take(1),
      switchMap((subscription) =>
        subscription
          ? this.http
              .delete<void>(`${API}/subscriptions`, { body: { endpoint: subscription.endpoint } })
              .pipe(switchMap(() => from(this.swPush.unsubscribe())))
          : of(undefined),
      ),
    );
  }

  private checkAvailability(): ReminderAvailability {
    return reminderAvailability({
      pushManager: typeof window !== 'undefined' && 'PushManager' in window,
      serviceWorker: this.swPush.isEnabled,
      permission: typeof Notification === 'undefined' ? 'default' : Notification.permission,
    });
  }
}
