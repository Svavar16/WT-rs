import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { APP_LANGUAGE } from '../../shared/language';
import { Equipment, Experience, Goal, RoutineInput } from '../routine.model';
import { routinesText } from '../routines.lang';

/** The questions behind a routine. Emits the answers; the page confirms and generates. */
@Component({
  selector: 'app-routine-form',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './routine-form.html',
  styles: `
    .privacy {
      margin: 0;
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-body-small);
    }
  `,
})
export class RoutineForm {
  private readonly language = inject(APP_LANGUAGE);

  /** Shows a Cancel button (when a routine already exists). */
  public readonly cancellable = input(false);
  public readonly submitted = output<RoutineInput>();
  public readonly cancelled = output();

  protected readonly text = routinesText;
  protected readonly goals: { value: Goal; label: string }[] = [
    { value: 'strength', label: routinesText.goalStrength },
    { value: 'muscle', label: routinesText.goalMuscle },
    { value: 'fatLoss', label: routinesText.goalFatLoss },
    { value: 'fitness', label: routinesText.goalFitness },
  ];
  protected readonly experiences: { value: Experience; label: string }[] = [
    { value: 'beginner', label: routinesText.beginner },
    { value: 'intermediate', label: routinesText.intermediate },
    { value: 'advanced', label: routinesText.advanced },
  ];
  protected readonly equipments: { value: Equipment; label: string }[] = [
    { value: 'gym', label: routinesText.equipmentGym },
    { value: 'dumbbells', label: routinesText.equipmentDumbbells },
    { value: 'bodyweight', label: routinesText.equipmentBodyweight },
  ];
  protected readonly dayOptions = [2, 3, 4, 5, 6];
  protected readonly minuteOptions = [30, 45, 60, 75, 90, 120];
  protected readonly form = inject(NonNullableFormBuilder).group({
    goal: ['strength' as Goal],
    experience: ['beginner' as Experience],
    daysPerWeek: [3],
    sessionMinutes: [60],
    equipment: ['gym' as Equipment],
    notes: ['', Validators.maxLength(500)],
  });

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const value = this.form.getRawValue();
    this.submitted.emit({
      ...value,
      notes: value.notes.trim() || null,
      language: this.language,
    });
  }
}
