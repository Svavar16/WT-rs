import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { User } from './user.model';

/** BMI and fat % need height, date of birth and sex. */
export function isProfileComplete(user: User | null): boolean {
  return user !== null && user.height !== null && user.dateOfBirth !== null && user.male !== null;
}

/** Sends users with an incomplete profile to /profile first. */
export const profileCompleteGuard: CanActivateFn = () =>
  isProfileComplete(inject(AuthService).user()) || inject(Router).createUrlTree(['/profile']);
