import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import {
  ActivatedRouteSnapshot,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
  CanActivateFn,
} from '@angular/router';
import { AuthService } from './auth.service';
import { authGuard, guestGuard } from './auth.guards';
import { profileCompleteGuard } from '../users/profile-complete.guard';
import { testUser } from '../users/user.testing';

function run(guard: CanActivateFn): unknown {
  return TestBed.runInInjectionContext(() =>
    guard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
  );
}

function redirect(result: unknown): string {
  return result instanceof UrlTree ? result.toString() : String(result);
}

describe('route guards', () => {
  let auth: AuthService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    auth = TestBed.inject(AuthService);
  });

  it('authGuard redirects signed-out users to /login', () => {
    expect(redirect(run(authGuard))).toBe('/login');
    auth.setUser(testUser);
    expect(run(authGuard)).toBe(true);
  });

  it('guestGuard redirects signed-in users home', () => {
    expect(run(guestGuard)).toBe(true);
    auth.setUser(testUser);
    expect(redirect(run(guestGuard))).toBe('/');
  });

  it('profileCompleteGuard requires height, date of birth and sex', () => {
    auth.setUser({ ...testUser, height: null });
    expect(redirect(run(profileCompleteGuard))).toBe('/profile');
    auth.setUser(testUser);
    expect(run(profileCompleteGuard)).toBe(true);
  });
});
