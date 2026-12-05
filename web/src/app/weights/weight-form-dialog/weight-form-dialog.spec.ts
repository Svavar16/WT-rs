import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { WeightFormDialog, WeightFormData } from './weight-form-dialog';
import { Weight } from '../weight.model';

const existing: Weight = {
  id: 7,
  weight: 88.4,
  waistInCm: 94,
  created: '2026-11-08T08:00:00Z',
  bmi: 27.3,
  fatPercentage: 24,
};

describe('WeightFormDialog', () => {
  let http: HttpTestingController;
  const close = vi.fn();

  async function open(data: WeightFormData): Promise<HTMLElement> {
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

  it('creates a weight, accepting comma decimals and rounding the waist', async () => {
    const el = await open({ weight: null });
    type(el, 'weight', '82,5');
    type(el, 'waistInCm', '90,6');
    submit(el);

    const req = http.expectOne('/api/v1/weights');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ weight: 82.5, waistInCm: 91 });
    req.flush({ ...existing, id: 8, weight: 82.5, waistInCm: 91 });
    expect(close).toHaveBeenCalledWith(true);
  });

  it('sends a blank waist as null', async () => {
    const el = await open({ weight: null });
    type(el, 'weight', '80');
    submit(el);
    expect(http.expectOne('/api/v1/weights').request.body).toEqual({ weight: 80, waistInCm: null });
  });

  it('edits an existing weight with its values prefilled', async () => {
    const el = await open({ weight: existing });
    expect(el.querySelector<HTMLInputElement>('input[formcontrolname="weight"]')?.value).toBe(
      '88.4',
    );
    submit(el);
    const req = http.expectOne('/api/v1/weights/7');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ weight: 88.4, waistInCm: 94 });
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
