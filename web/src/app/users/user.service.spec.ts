import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { UserUpdate } from './user.model';
import { testUser } from './user.testing';
import { UserService } from './user.service';

describe('UserService', () => {
  let http: HttpTestingController;
  let service: UserService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(UserService);
  });

  afterEach(() => http.verify());

  it('changes the password', async () => {
    const result = firstValueFrom(service.changePassword('old-pass', 'new-password'));
    const req = http.expectOne('/api/v1/users/me/password');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ currentPassword: 'old-pass', newPassword: 'new-password' });
    req.flush(null, { status: 204, statusText: 'No Content' });
    await result;
  });

  it('deletes the account with the password and signs out', async () => {
    TestBed.inject(AuthService).setUser(testUser);
    const result = firstValueFrom(service.deleteAccount('secret-pw'));
    const req = http.expectOne('/api/v1/users/me');
    expect(req.request.method).toBe('DELETE');
    expect(req.request.body).toEqual({ password: 'secret-pw' });
    req.flush(null, { status: 204, statusText: 'No Content' });
    await result;
    expect(TestBed.inject(AuthService).user()).toBeNull();
  });

  it('stays signed in when deleting fails', async () => {
    TestBed.inject(AuthService).setUser(testUser);
    const result = firstValueFrom(service.deleteAccount('wrong'));
    http
      .expectOne('/api/v1/users/me')
      .flush({ error: 'Password is wrong' }, { status: 400, statusText: 'Bad Request' });
    await expect(result).rejects.toBeTruthy();
    expect(TestBed.inject(AuthService).user()).toEqual(testUser);
  });

  it('PUTs the update and stores the returned user', async () => {
    const update: UserUpdate = {
      userName: testUser.userName,
      phoneNumber: null,
      height: 1.9,
      dateOfBirth: testUser.dateOfBirth,
      male: testUser.male,
      goalWeight: null,
    };
    const updated = { ...testUser, height: 1.9 };

    const result = firstValueFrom(service.updateMe(update));
    const req = http.expectOne('/api/v1/users/me');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(update);
    req.flush(updated);
    await result;

    expect(TestBed.inject(AuthService).user()).toEqual(updated);
  });
});
