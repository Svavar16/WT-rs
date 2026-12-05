import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, map, of, tap, throwError } from 'rxjs';
import { User } from '../users/user.model';

/** Who is signed in. The session itself is an HttpOnly cookie the server manages. */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly currentUser = signal<User | null>(null);

  /** The signed-in user, or `null` when signed out. */
  public readonly user = this.currentUser.asReadonly();
  public readonly isLoggedIn = computed(() => this.currentUser() !== null);

  /** Asks the server who the session belongs to. A 401 means signed out, not an error. */
  public loadCurrentUser(): Observable<User | null> {
    return this.http.get<User>('/api/v1/users/me').pipe(
      catchError((err: unknown) =>
        err instanceof HttpErrorResponse && err.status === 401 ? of(null) : throwError(() => err),
      ),
      tap((user) => this.currentUser.set(user)),
    );
  }

  /** Signs in; the server sets the session cookie. Errors with 401 on bad credentials. */
  public login(email: string, password: string): Observable<User> {
    return this.http
      .post<User>('/api/v1/auth/login', { email, password })
      .pipe(tap((user) => this.currentUser.set(user)));
  }

  /** Creates the account and signs in. Errors with 409 if the email is taken. */
  public register(email: string, password: string): Observable<User> {
    return this.http
      .post<User>('/api/v1/auth/register', { email, password })
      .pipe(tap((user) => this.currentUser.set(user)));
  }

  /** Ends the session. The local user is cleared even if the call fails. */
  public logout(): Observable<void> {
    return this.http.post<void>('/api/v1/auth/logout', null).pipe(
      catchError(() => of(undefined)),
      tap(() => this.currentUser.set(null)),
      map(() => undefined),
    );
  }

  /** Replaces the cached user, e.g. after a profile update. */
  public setUser(user: User): void {
    this.currentUser.set(user);
  }

  /** Forgets the user locally, e.g. when the session expired. */
  public clear(): void {
    this.currentUser.set(null);
  }
}
