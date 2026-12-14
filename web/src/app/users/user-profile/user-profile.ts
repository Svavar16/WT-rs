import {
  ChangeDetectionStrategy,
  Component,
  LOCALE_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { AuthService } from '../../auth/auth.service';
import { NotifyService } from '../../shared/notify.service';
import {
  decimalRangeValidator,
  decimalValidator,
  formatDecimalInput,
  parseDecimal,
} from '../../shared/number';
import { ReminderSettings } from '../../reminders/reminder-settings/reminder-settings';
import { isProfileComplete } from '../profile-complete.guard';
import { UserDeleteAccount } from '../user-delete-account/user-delete-account';
import { UserPasswordForm } from '../user-password-form/user-password-form';
import { UserService } from '../user.service';
import { usersText } from '../users.lang';

@Component({
  selector: 'app-user-profile',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    ReminderSettings,
    UserPasswordForm,
    UserDeleteAccount,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './user-profile.html',
})
export class UserProfile {
  private readonly auth = inject(AuthService);
  private readonly users = inject(UserService);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);
  private readonly locale = inject(LOCALE_ID);
  private readonly user = this.auth.user();

  protected readonly text = usersText;
  protected readonly saving = signal(false);
  protected readonly incomplete = computed(() => !isProfileComplete(this.auth.user()));
  protected readonly form = inject(NonNullableFormBuilder).group({
    userName: [this.user?.userName ?? ''],
    phoneNumber: [this.user?.phoneNumber ?? ''],
    height: [
      this.user?.height != null ? formatDecimalInput(this.user.height, this.locale) : '',
      [Validators.required, decimalValidator, decimalRangeValidator(0.5, 2.5)],
    ],
    dateOfBirth: [this.user?.dateOfBirth?.slice(0, 10) ?? '', Validators.required],
    male: [this.user?.male ?? null, Validators.required],
    goalWeight: [
      this.user?.goalWeight != null ? formatDecimalInput(this.user.goalWeight, this.locale) : '',
      [decimalValidator, decimalRangeValidator(20, 500)],
    ],
  });

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const wasIncomplete = this.incomplete();
    const value = this.form.getRawValue();
    this.saving.set(true);
    this.users
      .updateMe({
        userName: value.userName.trim() || null,
        phoneNumber: value.phoneNumber.trim() || null,
        height: parseDecimal(value.height),
        dateOfBirth: value.dateOfBirth,
        male: value.male,
        goalWeight: parseDecimal(value.goalWeight),
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.notify.success(usersText.saved);
          if (wasIncomplete) {
            void this.router.navigate(['/']);
          }
        },
        error: (err: unknown) => {
          this.saving.set(false);
          this.notify.error(err, usersText.saveFailed);
        },
      });
  }
}
