import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, defer, map, tap } from 'rxjs';
import { Weight, WeightInput } from './weight.model';
import { newestFirst } from './weight-stats';

/** The signed-in user's weigh-ins, kept newest first. */
@Injectable({ providedIn: 'root' })
export class WeightService {
  private readonly http = inject(HttpClient);
  private readonly items = signal<Weight[]>([]);
  private readonly isLoaded = signal(false);
  private readonly hasLoadFailed = signal(false);

  public readonly weights = this.items.asReadonly();
  /** False until the first successful load, so pages can tell "loading" from "empty". */
  public readonly loaded = this.isLoaded.asReadonly();
  /** True after the latest load failed, so pages can offer a retry instead of spinning. */
  public readonly loadFailed = this.hasLoadFailed.asReadonly();

  public load(): Observable<Weight[]> {
    return defer(() => {
      this.hasLoadFailed.set(false);
      return this.http.get<Weight[]>('/api/v1/weights');
    }).pipe(
      map(newestFirst),
      tap({
        next: (weights) => {
          this.items.set(weights);
          this.isLoaded.set(true);
        },
        error: () => this.hasLoadFailed.set(true),
      }),
    );
  }

  public create(input: WeightInput): Observable<Weight> {
    return this.http
      .post<Weight>('/api/v1/weights', input)
      .pipe(tap((created) => this.items.update((list) => newestFirst([created, ...list]))));
  }

  public update(id: number, input: WeightInput): Observable<Weight> {
    return this.http
      .put<Weight>(`/api/v1/weights/${id}`, input)
      .pipe(
        tap((saved) =>
          this.items.update((list) => newestFirst(list.map((w) => (w.id === id ? saved : w)))),
        ),
      );
  }

  public remove(id: number): Observable<void> {
    return this.http
      .delete<void>(`/api/v1/weights/${id}`)
      .pipe(tap(() => this.items.update((list) => list.filter((w) => w.id !== id))));
  }

  /** Drops cached data, e.g. on logout, so the next user never sees it. */
  public reset(): void {
    this.items.set([]);
    this.isLoaded.set(false);
  }
}
