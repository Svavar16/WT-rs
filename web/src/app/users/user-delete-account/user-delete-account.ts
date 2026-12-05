import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { filter, switchMap, tap } from 'rxjs';
import { ConfirmService } from '../../shared/confirm.service';
import { NotifyService } from '../../shared/notify.service';
import { WeightService } from '../../weights/weight.service';
import { UserService } from '../user.service';
import { usersText } from '../users.lang';

@Component({
  selector: 'app-user-delete-account',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './user-delete-account.html',
  styleUrl: './user-delete-account.css',
})
export class UserDeleteAccount {
  private readonly users = inject(UserService);
  private readonly weights = inject(WeightService);
  private readonly confirmService = inject(ConfirmService);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);

  protected readonly text = usersText;
  protected readonly deleting = signal(false);
  protected readonly form = inject(NonNullableFormBuilder).group({
    password: ['', Validators.required],
  });

  protected remove(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { password } = this.form.getRawValue();
    this.confirmService
      .confirm({
        title: usersText.deleteConfirmTitle,
        message: usersText.deleteConfirmMessage,
        confirmLabel: usersText.deleteConfirm,
      })
      .pipe(
        filter((confirmed) => confirmed),
        tap(() => this.deleting.set(true)),
        switchMap(() => this.users.deleteAccount(password)),
      )
      .subscribe({
        next: () => {
          this.weights.reset();
          this.notify.success(usersText.deleted);
          void this.router.navigate(['/register']);
        },
        error: (err: unknown) => {
          this.deleting.set(false);
          this.notify.error(err, usersText.deleteFailed);
        },
      });
  }
}
