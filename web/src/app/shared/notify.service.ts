import { Injectable, inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { apiErrorMessage } from './api-error';
import { sharedText } from './shared.lang';

/** Short snackbar messages for the outcome of user actions. */
@Injectable({ providedIn: 'root' })
export class NotifyService {
  private readonly snackBar = inject(MatSnackBar);

  public success(message: string): void {
    this.snackBar.open(message, sharedText.close, { duration: 3000 });
  }

  /** Shows the server's error message if it sent one, else `fallback`. */
  public error(err: unknown, fallback: string): void {
    this.snackBar.open(apiErrorMessage(err, fallback), sharedText.close, { duration: 6000 });
  }
}
