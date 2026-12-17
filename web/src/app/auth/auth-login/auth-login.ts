import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { apiErrorMessage } from '../../shared/api-error';
import { sharedText } from '../../shared/shared.lang';
import { AuthService } from '../auth.service';
import { authText } from '../auth.lang';

@Component({
  selector: 'app-auth-login',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './auth-login.html',
})
export class AuthLogin {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly text = authText;
  protected readonly submitting = signal(false);
  protected readonly errorMessage = signal('');
  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', Validators.required],
    password: ['', Validators.required],
  });

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { email, password } = this.form.getRawValue();
    this.submitting.set(true);
    this.errorMessage.set('');
    this.auth.login(email.trim(), password).subscribe({
      next: () => void this.router.navigate(['/']),
      error: (err: unknown) => {
        this.submitting.set(false);
        const status = err instanceof HttpErrorResponse ? err.status : 0;
        this.errorMessage.set(
          status === 401
            ? authText.loginFailed
            : status === 429
              ? authText.tooManyAttempts
              : apiErrorMessage(err, sharedText.unexpectedError),
        );
      },
    });
  }
}
