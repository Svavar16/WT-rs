import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { User, UserUpdate } from './user.model';

@Injectable({ providedIn: 'root' })
export class UserService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  /** Partially updates the signed-in user and refreshes `AuthService.user`. */
  public updateMe(update: UserUpdate): Observable<User> {
    return this.http
      .put<User>('/api/v1/users/me', update)
      .pipe(tap((user) => this.auth.setUser(user)));
  }

  /** Changes the password. Errors with 400 (and a message) if `currentPassword` is wrong or `newPassword` is too weak. */
  public changePassword(currentPassword: string, newPassword: string): Observable<void> {
    return this.http.put<void>('/api/v1/users/me/password', { currentPassword, newPassword });
  }

  /** Permanently deletes the account and all its weigh-ins, then signs out. Errors with 400 on a wrong password. */
  public deleteAccount(password: string): Observable<void> {
    return this.http
      .delete<void>('/api/v1/users/me', { body: { password } })
      .pipe(tap(() => this.auth.clear()));
  }
}
