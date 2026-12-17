import { formatDate, formatNumber } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  LOCALE_ID,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { filter, switchMap, tap } from 'rxjs';
import { ConfirmService } from '../../shared/confirm.service';
import { NotifyService } from '../../shared/notify.service';
import { RoutineForm } from '../routine-form/routine-form';
import { Exercise, RoutineInput } from '../routine.model';
import { currentWeek, planForWeek } from '../routine-progression';
import { RoutineService, completionKey } from '../routine.service';
import { routinesText } from '../routines.lang';

@Component({
  selector: 'app-routine-page',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    RoutineForm,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './routine-page.html',
  styleUrl: './routine-page.css',
})
export class RoutinePage implements OnInit {
  private readonly routines = inject(RoutineService);
  private readonly confirmService = inject(ConfirmService);
  private readonly notify = inject(NotifyService);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly chosenWeek = signal(0);

  protected readonly text = routinesText;
  protected readonly routine = this.routines.routine;
  protected readonly available = this.routines.available;
  protected readonly loaded = this.routines.loaded;
  protected readonly loadFailed = this.routines.loadFailed;
  protected readonly generating = signal(false);
  protected readonly showForm = signal(false);
  /** The exercise whose starting weight is being changed, by its place in the week shown. */
  protected readonly editing = signal<{ day: number; exercise: number } | null>(null);
  protected readonly savingWeight = signal(false);
  protected readonly weightForm = new FormGroup({
    weightKg: new FormControl<number | null>(null, [
      Validators.required,
      Validators.min(0.5),
      Validators.max(500),
    ]),
  });

  protected readonly todayWeek = computed(() => {
    const routine = this.routine();
    return routine ? currentWeek(routine.created, routine.weeks, new Date()) : 1;
  });
  /** The week on screen: today's, until the user picks another. */
  protected readonly week = computed(() => this.chosenWeek() || this.todayWeek());
  protected readonly days = computed(() => {
    const routine = this.routine();
    return routine ? planForWeek(routine.plan, this.week()) : [];
  });
  protected readonly nextOn = computed(() => {
    const next = this.routines.nextGenerationAt();
    return next ? routinesText.nextOn(formatDate(next, 'mediumDate', this.locale)) : '';
  });
  /** The form shows by itself before the first routine; after that, on request. */
  protected readonly formVisible = computed(
    () =>
      this.available() &&
      !this.nextOn() &&
      !this.generating() &&
      (this.showForm() || this.routine() === null),
  );

  public ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.routines
      .load()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: (err: unknown) => this.notify.error(err, routinesText.loadFailed) });
  }

  protected moveWeek(by: number): void {
    const routine = this.routine();
    if (!routine) return;
    this.chosenWeek.set(Math.min(routine.weeks, Math.max(1, this.week() + by)));
    this.editing.set(null);
  }

  protected isDone(day: number, exercise: number): boolean {
    return this.routines.completedKeys().has(completionKey(this.week(), day, exercise));
  }

  /** Marks or unmarks an exercise in the week on screen. */
  protected toggleDone(day: number, exercise: number): void {
    const routine = this.routine();
    if (!routine) return;
    this.routines
      .setCompletion(routine.id, { week: this.week(), day, exercise }, !this.isDone(day, exercise))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        error: (err: unknown) => this.notify.error(err, routinesText.completionFailed),
      });
  }

  /** Which of the two template weeks the week on screen comes from. */
  private templateWeek(): number {
    const routine = this.routine();
    return routine ? (this.week() - 1) % routine.plan.weeks.length : 0;
  }

  /** Opens the editor with the stored starting weight (not this week's grown one). */
  protected editWeight(day: number, exercise: number): void {
    const start = this.routine()?.plan.weeks[this.templateWeek()]?.days[day]?.exercises[exercise];
    this.weightForm.reset({ weightKg: start?.weightKg ?? null });
    this.editing.set({ day, exercise });
  }

  protected isEditing(day: number, exercise: number): boolean {
    const editing = this.editing();
    return editing?.day === day && editing.exercise === exercise;
  }

  protected saveWeight(): void {
    const routine = this.routine();
    const editing = this.editing();
    const weightKg = this.weightForm.controls.weightKg.value;
    if (!routine || !editing || weightKg === null || this.weightForm.invalid) {
      this.weightForm.markAllAsTouched();
      return;
    }
    this.savingWeight.set(true);
    this.routines
      .setStartingWeight(routine.id, { week: this.templateWeek(), ...editing, weightKg })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.savingWeight.set(false);
          this.editing.set(null);
          this.notify.success(routinesText.weightSaved);
        },
        error: (err: unknown) => {
          this.savingWeight.set(false);
          this.notify.error(err, routinesText.weightSaveFailed);
        },
      });
  }

  protected describe(exercise: Exercise): string {
    const parts = [
      exercise.seconds !== null && exercise.reps === null
        ? routinesText.setsSeconds(exercise.sets, exercise.seconds)
        : routinesText.setsReps(exercise.sets, exercise.reps ?? 0),
    ];
    if (exercise.weightKg !== null) {
      parts.push(routinesText.weight(formatNumber(exercise.weightKg, this.locale, '1.0-1')));
    }
    if (exercise.restSeconds > 0) {
      parts.push(routinesText.rest(exercise.restSeconds));
    }
    return parts.join(' · ');
  }

  protected generate(input: RoutineInput): void {
    this.confirmService
      .confirm({
        title: routinesText.confirmTitle,
        message: routinesText.confirmMessage,
        confirmLabel: routinesText.confirmButton,
      })
      .pipe(
        filter((confirmed) => confirmed),
        tap(() => this.generating.set(true)),
        switchMap(() => this.routines.generate(input)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.generating.set(false);
          this.showForm.set(false);
          this.chosenWeek.set(0);
          this.notify.success(routinesText.generated);
        },
        error: (err: unknown) => {
          this.generating.set(false);
          this.notify.error(err, routinesText.generateFailed);
        },
      });
  }
}
