import { HttpInterceptorFn } from '@angular/common/http';

/** Extra interceptors for dev builds. Empty here; the `mock` configuration swaps in `dev-interceptors.mock.ts`. */
export const devInterceptors: HttpInterceptorFn[] = [];
