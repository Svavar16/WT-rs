import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  TestRequest,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { of } from 'rxjs';
import { ConfirmService } from '../../shared/confirm.service';
import { WeightList } from './weight-list';
import { Weight } from '../weight.model';

const weight: Weight = {
  id: 3,
  weight: 85,
  waistInCm: null,
  neckInCm: null,
  hipInCm: null,
  created: '2026-11-08T08:00:00Z',
  bmi: 26.2,
  fatPercentage: 22,
  fatMethod: 'bmi',
};

describe('WeightList', () => {
  let http: HttpTestingController;
  const confirm = vi.fn();

  async function render(
    respond: (req: TestRequest) => void = (req) => req.flush([weight]),
  ): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [WeightList],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ConfirmService, useValue: { confirm } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(WeightList);
    respond(http.expectOne('/api/v1/weights'));
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  const failLoad = (req: TestRequest) =>
    req.flush({ error: 'boom' }, { status: 500, statusText: 'Server Error' });

  function clickDelete(el: HTMLElement): void {
    el.querySelector<HTMLButtonElement>('button.warn')?.click();
  }

  afterEach(() => http.verify());

  it('lists the weigh-ins', async () => {
    const el = await render();
    expect(el.textContent).toContain('85 kg');
  });

  it('puts the measurements on their own line, only when there are any', async () => {
    const measured = { ...weight, id: 4, waistInCm: 90, neckInCm: 40 };
    const el = await render((req) => req.flush([measured, weight]));
    const rows = el.querySelectorAll('mat-list-item');
    expect(rows[0].querySelectorAll('[matListItemLine]').length).toBe(2);
    expect(rows[0].textContent).toContain('Waist 90 cm · Neck 40 cm');
    expect(rows[1].querySelectorAll('[matListItemLine]').length).toBe(1);
  });

  it('shows a retry button instead of a spinner when loading fails, and retries', async () => {
    const el = await render(failLoad);
    expect(el.querySelector('mat-spinner')).toBeNull();
    el.querySelector<HTMLButtonElement>('[data-action="retry-load"]')?.click();
    http.expectOne('/api/v1/weights').flush([weight]);
    await TestBed.inject(ApplicationRef).whenStable();
    expect(el.textContent).toContain('85 kg');
  });

  it('deletes only after the user confirms', async () => {
    confirm.mockReturnValue(of(true));
    const el = await render();
    clickDelete(el);
    expect(confirm).toHaveBeenCalled();
    http
      .expectOne({ method: 'DELETE', url: '/api/v1/weights/3' })
      .flush(null, { status: 204, statusText: 'No Content' });
  });

  it('does not delete when the user cancels', async () => {
    confirm.mockReturnValue(of(false));
    const el = await render();
    clickDelete(el);
    http.expectNone({ method: 'DELETE' });
  });
});
