import { DOCUMENT, DestroyRef, Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatSnackBar } from '@angular/material/snack-bar';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { filter } from 'rxjs';
import { sharedText } from './shared.lang';

/** Tells the user when a new version of the installed app has downloaded, and offers to reload into it. */
@Injectable({ providedIn: 'root' })
export class AppUpdateService {
  private readonly updates = inject(SwUpdate);
  private readonly snackBar = inject(MatSnackBar);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  /** Starts listening. A no-op when the service worker is off (dev builds, unsupported browsers). */
  public start(): void {
    if (!this.updates.isEnabled) {
      return;
    }
    this.updates.versionUpdates
      .pipe(
        filter((event): event is VersionReadyEvent => event.type === 'VERSION_READY'),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() =>
        this.snackBar
          .open(sharedText.updateReady, sharedText.updateReload)
          .onAction()
          .subscribe(() => this.reload()),
      );
    // The cached version can't be served any more (e.g. the browser evicted files): reloading fetches a fresh one.
    this.updates.unrecoverable
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.reload());

    // An installed PWA can stay open for days; look for a new version each time it comes back to the foreground.
    const onVisible = (): void => {
      if (this.document.visibilityState === 'visible') {
        void this.updates.checkForUpdate().catch(() => false);
      }
    };
    this.document.addEventListener('visibilitychange', onVisible);
    this.destroyRef.onDestroy(() =>
      this.document.removeEventListener('visibilitychange', onVisible),
    );
  }

  /** Reloads the page; separate so tests can replace it. */
  public reload(): void {
    this.document.location.reload();
  }
}
