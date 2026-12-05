import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
  isDevMode,
} from '@angular/core';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { provideRouter, TitleStrategy, withComponentInputBinding } from '@angular/router';
import {
  MAT_FORM_FIELD_DEFAULT_OPTIONS,
  MatFormFieldDefaultOptions,
} from '@angular/material/form-field';
import { catchError, firstValueFrom, of } from 'rxjs';
import { routes } from './app.routes';
import { AuthService } from './auth/auth.service';
import { unauthorizedInterceptor } from './auth/unauthorized.interceptor';
import { devInterceptors } from './dev-interceptors';
import { AppTitleStrategy } from './shared/app-title-strategy';
import { provideServiceWorker } from '@angular/service-worker';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    { provide: TitleStrategy, useClass: AppTitleStrategy },
    {
      provide: MAT_FORM_FIELD_DEFAULT_OPTIONS,
      // Dynamic subscripts let long hints (e.g. translated ones) wrap instead of overlapping the next field.
      useValue: {
        appearance: 'outline',
        subscriptSizing: 'dynamic',
      } satisfies MatFormFieldDefaultOptions,
    },
    provideHttpClient(withFetch(), withInterceptors([unauthorizedInterceptor, ...devInterceptors])),
    // Know who is signed in before the first route guard runs; an unreachable server boots signed out.
    provideAppInitializer(() =>
      firstValueFrom(
        inject(AuthService)
          .loadCurrentUser()
          .pipe(catchError(() => of(null))),
      ),
    ),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
  ],
};
