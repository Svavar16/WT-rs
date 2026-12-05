import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ConfirmService } from '../../shared/confirm.service';
import { UserDeleteAccount } from './user-delete-account';

describe('UserDeleteAccount', () => {
  let http: HttpTestingController;
  const confirm = vi.fn();

  async function submitWithPassword(password: string): Promise<void> {
    TestBed.configureTestingModule({
      imports: [UserDeleteAccount],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ConfirmService, useValue: { confirm } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(UserDeleteAccount);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const input = el.querySelector<HTMLInputElement>('input[formcontrolname="password"]');
    if (!input) throw new Error('no password input');
    input.value = password;
    input.dispatchEvent(new Event('input'));
    el.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
  }

  beforeEach(() => confirm.mockReset());
  afterEach(() => http.verify());

  it('needs the password before asking', async () => {
    await submitWithPassword('');
    expect(confirm).not.toHaveBeenCalled();
  });

  it('does not delete when the user cancels', async () => {
    confirm.mockReturnValue(of(false));
    await submitWithPassword('secret-pw');
    expect(confirm).toHaveBeenCalled();
    http.expectNone('/api/v1/users/me');
  });

  it('deletes after confirmation and leaves for the register page', async () => {
    confirm.mockReturnValue(of(true));
    await submitWithPassword('secret-pw');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const req = http.expectOne({ method: 'DELETE', url: '/api/v1/users/me' });
    expect(req.request.body).toEqual({ password: 'secret-pw' });
    req.flush(null, { status: 204, statusText: 'No Content' });
    expect(navigate).toHaveBeenCalledWith(['/register']);
  });
});
