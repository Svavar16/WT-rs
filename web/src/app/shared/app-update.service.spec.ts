import { TestBed } from '@angular/core/testing';
import { SwUpdate, VersionEvent } from '@angular/service-worker';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Subject } from 'rxjs';
import { AppUpdateService } from './app-update.service';
import { sharedText } from './shared.lang';

describe('AppUpdateService', () => {
  const versionUpdates = new Subject<VersionEvent>();
  const unrecoverable = new Subject<{ type: 'UNRECOVERABLE_STATE'; reason: string }>();
  const checkForUpdate = vi.fn(() => Promise.resolve(false));
  const reload = vi.fn();
  const open = vi.fn();
  let action: Subject<void>;

  function setup(isEnabled: boolean): void {
    action = new Subject<void>();
    open.mockReturnValue({ onAction: () => action });
    TestBed.configureTestingModule({
      providers: [
        {
          provide: SwUpdate,
          useValue: { isEnabled, versionUpdates, unrecoverable, checkForUpdate },
        },
        { provide: MatSnackBar, useValue: { open } },
      ],
    });
    vi.spyOn(TestBed.inject(AppUpdateService), 'reload').mockImplementation(reload);
    TestBed.inject(AppUpdateService).start();
  }

  beforeEach(() => vi.clearAllMocks());

  it('offers a reload once a new version is ready, and reloads when accepted', () => {
    setup(true);
    versionUpdates.next({ type: 'VERSION_DETECTED', version: { hash: 'b' } });
    expect(open).not.toHaveBeenCalled();

    versionUpdates.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'a' },
      latestVersion: { hash: 'b' },
    });
    expect(open).toHaveBeenCalledWith(sharedText.updateReady, sharedText.updateReload);
    expect(reload).not.toHaveBeenCalled();
    action.next();
    expect(reload).toHaveBeenCalled();
  });

  it('checks for updates when the app comes back to the foreground', () => {
    setup(true);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(checkForUpdate).toHaveBeenCalled();
  });

  it('reloads right away if the service worker can no longer serve this version', () => {
    setup(true);
    unrecoverable.next({ type: 'UNRECOVERABLE_STATE', reason: 'cache gone' });
    expect(reload).toHaveBeenCalled();
  });

  it('does nothing when the service worker is off (dev builds)', () => {
    setup(false);
    versionUpdates.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'a' },
      latestVersion: { hash: 'b' },
    });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(open).not.toHaveBeenCalled();
    expect(checkForUpdate).not.toHaveBeenCalled();
  });
});
