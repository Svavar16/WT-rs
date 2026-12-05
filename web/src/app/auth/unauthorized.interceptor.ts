import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthService } from './auth.service';

/** When the session expires mid-use (401), forget the user and go to /login. */
export const unauthorizedInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const handlesOwn401 = req.url.startsWith('/api/v1/auth/') || req.url === '/api/v1/users/me';

  return next(req).pipe(
    catchError((err: unknown) => {
      if (!handlesOwn401 && err instanceof HttpErrorResponse && err.status === 401) {
        auth.clear();
        void router.navigate(['/login']);
      }
      return throwError(() => err);
    }),
  );
};
