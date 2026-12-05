import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormGroupDirective,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { NotifyService } from '../../shared/notify.service';
import { UserService } from '../user.service';
import { usersText } from '../users.lang';

/** Group validator: `newPassword` and `confirmPassword` must match. */
export function passwordsMatch(group: AbstractControl): ValidationErrors | null {
  const value = group.value as { newPassword?: string; confirmPassword?: string };
  return value.newPassword === value.confirmPassword ? null : { mismatch: true };
}

@Component({
  selector: 'app-user-password-form',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './user-password-form.html',
})
export class UserPasswordForm {
  private readonly users = inject(UserService);
  private readonly notify = inject(NotifyService);

  protected readonly text = usersText;
  protected readonly saving = signal(false);
  protected readonly form = inject(NonNullableFormBuilder).group(
    {
      currentPassword: ['', Validators.required],
      newPassword: ['', [Validators.required, Validators.minLength(8)]],
      confirmPassword: ['', Validators.required],
    },
    { validators: passwordsMatch },
  );

  protected save(formDirective: FormGroupDirective): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { currentPassword, newPassword } = this.form.getRawValue();
    this.saving.set(true);
    this.users.changePassword(currentPassword, newPassword).subscribe({
      next: () => {
        this.saving.set(false);
        // Resetting through the directive also clears "submitted", so no red errors on the empty form.
        formDirective.resetForm();
        this.notify.success(usersText.passwordChanged);
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.notify.error(err, usersText.passwordFailed);
      },
    });
  }
}
