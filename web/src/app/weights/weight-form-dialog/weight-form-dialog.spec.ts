import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { WeightFormDialog, WeightFormData } from './weight-form-dialog';
import { Weight } from '../weight.model';
import { AuthService } from '../../auth/auth.service';
import { testUser } from '../../users/user.testing';

const existing: Weight = {
  id: 7,
  weight: 88.4,
  waistInCm: 94,
  neckInCm: 41,
  hipInCm: null,
  created: '2026-11-08T08:00:00Z',
  bmi: 27.3,
  fatPercentage: 24,
  fatMethod: 'navy',
};

describe('WeightFormDialog', () => {
  let http: HttpTestingController;
  const close = vi.fn();

  async function open(data: WeightFormData, male = true): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [WeightFormDialog],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(AuthService).setUser({ ...testUser, male });
    const fixture = TestBed.createComponent(WeightFormDialog);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  function type(el: HTMLElement, name: string, value: string): void {
    const input = el.querySelector<HTMLInputElement>(`input[formcontrolname="${name}"]`);
    if (!input) throw new Error(`no ${name} input`);
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  function submit(el: HTMLElement): void {
    el.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
  }

  beforeEach(() => close.mockReset());
  afterEach(() => http.verify());

  it('creates a weight, accepting comma decimals and rounding the measurements', async () => {
    const el = await open({ weight: null });
    type(el, 'weight', '82,5');
    type(el, 'waistInCm', '90,6');
    type(el, 'neckInCm', '39,7');
    submit(el);

    const req = http.expectOne('/api/v1/weights');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ weight: 82.5, waistInCm: 91, neckInCm: 40, hipInCm: null });
    req.flush({ ...existing, id: 8, weight: 82.5, waistInCm: 91, neckInCm: 40 });
    expect(close).toHaveBeenCalledWith(true);
  });

  it('sends blank measurements as null', async () => {
    const el = await open({ weight: null });
    type(el, 'weight', '80');
    submit(el);
    expect(http.expectOne('/api/v1/weights').request.body).toEqual({
      weight: 80,
      waistInCm: null,
      neckInCm: null,
      hipInCm: null,
    });
  });

  it('asks for the hip only for women', async () => {
    expect((await open({ weight: null })).querySelector('[formcontrolname="hipInCm"]')).toBeNull();
    TestBed.resetTestingModule();

    const el = await open({ weight: null }, false);
    type(el, 'weight', '70');
    type(el, 'waistInCm', '80');
    type(el, 'neckInCm', '34');
    type(el, 'hipInCm', '100');
    submit(el);
    expect(http.expectOne('/api/v1/weights').request.body).toEqual({
      weight: 70,
      waistInCm: 80,
      neckInCm: 34,
      hipInCm: 100,
    });
  });

  it('does not submit a neck as large as the waist', async () => {
    const el = await open({ weight: null });
    type(el, 'weight', '80');
    type(el, 'waistInCm', '40');
    type(el, 'neckInCm', '40');
    submit(el);
    http.expectNone('/api/v1/weights');
  });

  it('edits an existing weight with its values prefilled', async () => {
    const el = await open({ weight: existing });
    expect(el.querySelector<HTMLInputElement>('input[formcontrolname="weight"]')?.value).toBe(
      '88.4',
    );
    submit(el);
    const req = http.expectOne('/api/v1/weights/7');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ weight: 88.4, waistInCm: 94, neckInCm: 41, hipInCm: null });
  });

  it('does not submit an out-of-range weight', async () => {
    const el = await open({ weight: null });
    type(el, 'weight', '5');
    submit(el);
    http.expectNone('/api/v1/weights');
  });

  it('stays open when saving fails', async () => {
    const el = await open({ weight: null });
    type(el, 'weight', '80');
    submit(el);
    http
      .expectOne('/api/v1/weights')
      .flush({ error: 'boom' }, { status: 500, statusText: 'Server Error' });
    expect(close).not.toHaveBeenCalled();
  });
});
