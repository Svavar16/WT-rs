import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, defer, map, switchMap, tap } from 'rxjs';
import { CurrentRoutine, Routine, RoutineInput, StartingWeightInput } from './routine.model';

const API = '/api/v1/routines';

/** The signed-in user's AI workout routine. One can be generated every 90 days. */
@Injectable({ providedIn: 'root' })
export class RoutineService {
  private readonly http = inject(HttpClient);
  private readonly state = signal<CurrentRoutine | null>(null);
  private readonly hasLoadFailed = signal(false);

  public readonly routine = computed(() => this.state()?.routine ?? null);
  /** When a new routine can be generated; null means now. */
  public readonly nextGenerationAt = computed(() => this.state()?.nextGenerationAt ?? null);
  /** False when the server isn't set up for generation. */
  public readonly available = computed(() => this.state()?.available ?? false);
  public readonly loaded = computed(() => this.state() !== null);
  public readonly loadFailed = this.hasLoadFailed.asReadonly();

  /** Fetches the current routine. Clears what it had first, so another user's never shows. */
  public load(): Observable<CurrentRoutine> {
    return defer(() => {
      this.state.set(null);
      this.hasLoadFailed.set(false);
      return this.http.get<CurrentRoutine>(`${API}/current`);
    }).pipe(
      tap({
        next: (current) => this.state.set(current),
        error: () => this.hasLoadFailed.set(true),
      }),
    );
  }

  /**
   * Asks the server to generate a routine (it calls Gemini; this can take up to a
   * minute), then reloads. Errors: 429 within 90 days of the last, 502 if Gemini failed.
   */
  public generate(input: RoutineInput): Observable<Routine> {
    return this.http
      .post<Routine>(API, input)
      .pipe(switchMap((routine) => this.load().pipe(map(() => routine))));
  }

  /** Changes one exercise's starting weight. Doesn't count toward the 90-day limit. */
  public setStartingWeight(id: number, input: StartingWeightInput): Observable<Routine> {
    return this.http
      .put<Routine>(`${API}/${id}/starting-weight`, input)
      .pipe(
        tap((routine) =>
          this.state.update((current) => (current ? { ...current, routine } : current)),
        ),
      );
  }
}
