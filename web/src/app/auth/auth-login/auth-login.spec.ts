import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthLogin } from './auth-login';
import { authText } from '../auth.lang';
import { testUser } from '../../users/user.testing';

describe('AuthLogin', () => {
  let http: HttpTestingController;
  let el: HTMLElement;

  async function fillAndSubmit(): Promise<void> {
    const fixture = TestBed.createComponent(AuthLogin);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    for (const [name, value] of [
      ['email', 'a@b.is'],
      ['password', 'secret'],
    ]) {
      const input = el.querySelector<HTMLInputElement>(`input[formcontrolname="${name}"]`);
      if (!input) throw new Error(`no ${name} input`);
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    el.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    await fixture.whenStable();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [AuthLogin],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('shows the invalid-credentials message on 401', async () => {
    await fillAndSubmit();
    http
      .expectOne('/api/v1/auth/login')
      .flush({ error: 'invalid email or password' }, { status: 401, statusText: 'Unauthorized' });
    TestBed.tick();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(authText.loginFailed);
  });

  it('shows the try-later message on 429', async () => {
    await fillAndSubmit();
    http
      .expectOne('/api/v1/auth/login')
      .flush(
        { error: 'Too many failed attempts. Try again in 15 minutes.' },
        { status: 429, statusText: 'Too Many Requests' },
      );
    TestBed.tick();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(authText.tooManyAttempts);
  });

  it('navigates home after logging in', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await fillAndSubmit();
    const req = http.expectOne('/api/v1/auth/login');
    expect(req.request.body).toEqual({ email: 'a@b.is', password: 'secret' });
    req.flush(testUser);
    expect(navigate).toHaveBeenCalledWith(['/']);
  });

  it('does not submit an empty form', async () => {
    const fixture = TestBed.createComponent(AuthLogin);
    await fixture.whenStable();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('button[type="submit"]')
      ?.click();
    http.expectNone('/api/v1/auth/login');
  });
});
