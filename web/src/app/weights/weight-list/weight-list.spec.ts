import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { of } from 'rxjs';
import { ConfirmService } from '../../shared/confirm.service';
import { WeightList } from './weight-list';
import { Weight } from '../weight.model';

const weight: Weight = {
  id: 3,
  weight: 85,
  waistInCm: null,
  created: '2026-11-08T08:00:00Z',
  bmi: 26.2,
  fatPercentage: 22,
};

describe('WeightList', () => {
  let http: HttpTestingController;
  const confirm = vi.fn();

  async function render(): Promise<HTMLElement> {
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
    http.expectOne('/api/v1/weights').flush([weight]);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  function clickDelete(el: HTMLElement): void {
    el.querySelector<HTMLButtonElement>('button.warn')?.click();
  }

  afterEach(() => http.verify());

  it('lists the weigh-ins', async () => {
    const el = await render();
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
