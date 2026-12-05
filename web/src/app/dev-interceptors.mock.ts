import { HttpInterceptorFn } from '@angular/common/http';
import { DEMO_EMAIL, DEMO_PASSWORD, mockBackendInterceptor } from './mock/mock-backend';

console.info(
  `[mock backend] No server needed. Signed in already; after logging out, log in as ${DEMO_EMAIL} / ${DEMO_PASSWORD}.`,
);

export const devInterceptors: HttpInterceptorFn[] = [mockBackendInterceptor];
