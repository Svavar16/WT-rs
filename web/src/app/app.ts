import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { AuthService } from './auth/auth.service';
import { AppUpdateService } from './shared/app-update.service';
import { Navbar } from './shared/navbar/navbar';
import { sharedText } from './shared/shared.lang';
import { openWeightForm } from './weights/weight-form-dialog/weight-form-dialog';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, MatButtonModule, MatIconModule, Navbar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-navbar />
    <main class="page">
      <router-outlet />
    </main>
    @if (showAddWeight()) {
      <button
        matFab
        class="add-weight"
        data-action="add-weight"
        [attr.aria-label]="text.addWeight"
        (click)="addWeight()"
      >
        <mat-icon>add</mat-icon>
      </button>
    }
  `,
  styles: `
    .add-weight {
      position: fixed;
      right: 32px;
      bottom: 32px;
    }
  `,
})
export class App {
  private readonly dialog = inject(MatDialog);

  protected readonly text = sharedText;
  private readonly loggedIn = inject(AuthService).isLoggedIn;
  private readonly router = inject(Router);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );
  /** Adding a weigh-in only makes sense where weigh-ins are shown: the overview and the list. */
  protected readonly showAddWeight = computed(
    () => this.loggedIn() && ['/', '/list'].includes(this.url().split('?')[0]),
  );

  public constructor() {
    inject(AppUpdateService).start();
  }

  protected addWeight(): void {
    openWeightForm(this.dialog, null).subscribe();
  }
}
