import { HttpErrorResponse } from '@angular/common/http';

/** The server's `{ "error": "..." }` message, or `fallback` when there isn't one. */
export function apiErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof HttpErrorResponse) {
    const body: unknown = err.error;
    if (
      typeof body === 'object' &&
      body !== null &&
      'error' in body &&
      typeof body.error === 'string'
    ) {
      return body.error;
    }
  }
  return fallback;
}
