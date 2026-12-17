import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, defer, map, of, switchMap, tap, throwError } from 'rxjs';
import {
  Completion,
  CompletionInput,
  CurrentRoutine,
  Routine,
  RoutineInput,
  StartingWeightInput,
} from './routine.model';

const API = '/api/v1/routines';

/** Identifies a finished exercise in the set of completions: week (1-based), day, exercise. */
export const completionKey = (week: number, day: number, exercise: number): string =>
  `${week}:${day}:${exercise}`;

function withKey(keys: ReadonlySet<string>, key: string, present: boolean): ReadonlySet<string> {
  const next = new Set(keys);
  if (present) {
    next.add(key);
  } else {
    next.delete(key);
  }
  return next;
}

/** The signed-in user's AI workout routine. One can be generated every 90 days. */
@Injectable({ providedIn: 'root' })
export class RoutineService {
  private readonly http = inject(HttpClient);
  private readonly state = signal<CurrentRoutine | null>(null);
  private readonly hasLoadFailed = signal(false);
  private readonly completed = signal<ReadonlySet<string>>(new Set());

  public readonly routine = computed(() => this.state()?.routine ?? null);
  /** When a new routine can be generated; null means now. */
  public readonly nextGenerationAt = computed(() => this.state()?.nextGenerationAt ?? null);
  /** False when the server isn't set up for generation. */
  public readonly available = computed(() => this.state()?.available ?? false);
  public readonly loaded = computed(() => this.state() !== null);
  public readonly loadFailed = this.hasLoadFailed.asReadonly();
  /** `completionKey`s of the finished exercises of the current routine. */
  public readonly completedKeys = this.completed.asReadonly();

  /** Fetches the current routine and its finished exercises. Clears what it had first, so another user's never shows. */
  public load(): Observable<CurrentRoutine> {
    return defer(() => {
      this.state.set(null);
      this.completed.set(new Set());
      this.hasLoadFailed.set(false);
      return this.http.get<CurrentRoutine>(`${API}/current`);
    }).pipe(
      tap({
        next: (current) => this.state.set(current),
        error: () => this.hasLoadFailed.set(true),
      }),
      switchMap((current) =>
        current.routine
          ? this.loadCompletions(current.routine.id).pipe(map(() => current))
          : of(current),
      ),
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

  /** Fetches which exercises of a routine are finished. */
  public loadCompletions(id: number): Observable<Completion[]> {
    return this.http
      .get<Completion[]>(`${API}/${id}/completions`)
      .pipe(
        tap((list) =>
          this.completed.set(new Set(list.map((c) => completionKey(c.week, c.day, c.exercise)))),
        ),
      );
  }

  /** Marks or unmarks one exercise. Shows the change at once; undoes it if the server refuses. */
  public setCompletion(
    id: number,
    position: Omit<CompletionInput, 'done'>,
    done: boolean,
  ): Observable<null> {
    const key = completionKey(position.week, position.day, position.exercise);
    this.completed.update((keys) => withKey(keys, key, done));
    return this.http.put<null>(`${API}/${id}/completions`, { ...position, done }).pipe(
      catchError((err: unknown) => {
        this.completed.update((keys) => withKey(keys, key, !done));
        return throwError(() => err);
      }),
    );
  }
}
