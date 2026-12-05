import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { testUser } from '../users/user.testing';

describe('AuthService', () => {
  let service: AuthService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads the current user', async () => {
    const result = firstValueFrom(service.loadCurrentUser());
    http.expectOne('/api/v1/users/me').flush(testUser);
    expect(await result).toEqual(testUser);
    expect(service.isLoggedIn()).toBe(true);
  });

  it('treats 401 from users/me as signed out', async () => {
    const result = firstValueFrom(service.loadCurrentUser());
    http
      .expectOne('/api/v1/users/me')
      .flush({ error: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });
    expect(await result).toBeNull();
    expect(service.user()).toBeNull();
  });

  it('rethrows other errors from users/me', async () => {
    const result = firstValueFrom(service.loadCurrentUser());
    http.expectOne('/api/v1/users/me').flush(null, { status: 500, statusText: 'Server Error' });
    await expect(result).rejects.toBeTruthy();
  });

  it('logs in and stores the user', async () => {
    const result = firstValueFrom(service.login('a@b.is', 'pw'));
    const req = http.expectOne('/api/v1/auth/login');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ email: 'a@b.is', password: 'pw' });
    req.flush(testUser);
    await result;
    expect(service.user()).toEqual(testUser);
  });

  it('registers and is then logged in', async () => {
    const result = firstValueFrom(service.register('a@b.is', 'pw'));
    http.expectOne('/api/v1/auth/register').flush(testUser, { status: 201, statusText: 'Created' });
    await result;
    expect(service.isLoggedIn()).toBe(true);
  });

  it('clears the user on logout even when the call fails', async () => {
    service.setUser(testUser);
    const result = firstValueFrom(service.logout());
    http.expectOne('/api/v1/auth/logout').flush(null, { status: 500, statusText: 'Server Error' });
    await result;
    expect(service.user()).toBeNull();
  });
});
