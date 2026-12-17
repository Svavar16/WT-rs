import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { WeightService } from './weight.service';
import { Weight } from './weight.model';

const older: Weight = {
  id: 1,
  weight: 90,
  waistInCm: null,
  neckInCm: null,
  hipInCm: null,
  created: '2026-11-01T08:00:00Z',
  bmi: 27.8,
  fatPercentage: 25,
  fatMethod: 'bmi',
};
const newer: Weight = {
  id: 2,
  weight: 89,
  waistInCm: 95,
  neckInCm: null,
  hipInCm: null,
  created: '2026-11-08T08:00:00Z',
  bmi: 27.5,
  fatPercentage: 24.6,
  fatMethod: 'bmi',
};

describe('WeightService', () => {
  let service: WeightService;
  let http: HttpTestingController;

  async function loadWith(weights: Weight[]): Promise<void> {
    const result = firstValueFrom(service.load());
    http.expectOne('/api/v1/weights').flush(weights);
    await result;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(WeightService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads weights newest first and marks them loaded', async () => {
    expect(service.loaded()).toBe(false);
    await loadWith([older, newer]);
    expect(service.weights()).toEqual([newer, older]);
    expect(service.loaded()).toBe(true);
  });

  it('marks a failed load, and clears that when it loads again', async () => {
    const failed = firstValueFrom(service.load());
    http
      .expectOne('/api/v1/weights')
      .flush({ error: 'boom' }, { status: 500, statusText: 'Server Error' });
    await expect(failed).rejects.toBeTruthy();
    expect(service.loadFailed()).toBe(true);

    const retry = firstValueFrom(service.load());
    expect(service.loadFailed()).toBe(false);
    http.expectOne('/api/v1/weights').flush([older]);
    await retry;
    expect(service.loaded()).toBe(true);
  });

  it('adds a created weight in date order', async () => {
    await loadWith([older]);
    const result = firstValueFrom(
      service.create({ weight: 89, waistInCm: 95, neckInCm: null, hipInCm: null }),
    );
    const req = http.expectOne('/api/v1/weights');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ weight: 89, waistInCm: 95, neckInCm: null, hipInCm: null });
    req.flush(newer);
    await result;
    expect(service.weights()).toEqual([newer, older]);
  });

  it('replaces an updated weight', async () => {
    await loadWith([newer, older]);
    const saved = { ...older, weight: 91 };
    const result = firstValueFrom(
      service.update(1, { weight: 91, waistInCm: null, neckInCm: null, hipInCm: null }),
    );
    const req = http.expectOne('/api/v1/weights/1');
    expect(req.request.method).toBe('PUT');
    req.flush(saved);
    await result;
    expect(service.weights()).toEqual([newer, saved]);
  });

  it('removes a deleted weight', async () => {
    await loadWith([newer, older]);
    const result = firstValueFrom(service.remove(2));
    const req = http.expectOne('/api/v1/weights/2');
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
    await result;
    expect(service.weights()).toEqual([older]);
  });

  it('keeps the list when a write fails', async () => {
    await loadWith([older]);
    const result = firstValueFrom(service.remove(1));
    http
      .expectOne('/api/v1/weights/1')
      .flush({ error: 'NotFound' }, { status: 404, statusText: 'Not Found' });
    await expect(result).rejects.toBeTruthy();
    expect(service.weights()).toEqual([older]);
  });
});
