import { ChangeDetectionStrategy, Component, LOCALE_ID, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormGroupDirective,
  NgForm,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { ErrorStateMatcher } from '@angular/material/core';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Observable } from 'rxjs';
import { AuthService } from '../../auth/auth.service';
import { NotifyService } from '../../shared/notify.service';
import {
  decimalRangeValidator,
  decimalValidator,
  formatDecimalInput,
  parseDecimal,
} from '../../shared/number';
import { Weight, WeightInput } from '../weight.model';
import { WeightService } from '../weight.service';
import { weightsText } from '../weights.lang';

export interface WeightFormData {
  /** The weigh-in to edit, or `null` to add a new one. */
  weight: Weight | null;
}

/** Opens the add/edit weight dialog. Emits `true` once saved. */
export function openWeightForm(
  dialog: MatDialog,
  weight: Weight | null,
): Observable<boolean | undefined> {
  return dialog
    .open<WeightFormDialog, WeightFormData, boolean>(WeightFormDialog, {
      data: { weight },
      width: '400px',
      autoFocus: 'first-tabbable',
    })
    .afterClosed();
}

@Component({
  selector: 'app-weight-form-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './weight-form-dialog.html',
  styles: `
    .hint {
      margin: 0;
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-body-small);
    }
  `,
})
export class WeightFormDialog {
  private readonly dialogRef = inject<MatDialogRef<WeightFormDialog, boolean>>(MatDialogRef);
  private readonly weights = inject(WeightService);
  private readonly notify = inject(NotifyService);
  private readonly locale = inject(LOCALE_ID);
  private readonly editing = inject<WeightFormData>(MAT_DIALOG_DATA).weight;

  protected readonly text = weightsText;
  /** Women need the hip as well for the Navy method; the profile guard makes sure sex is set. */
  protected readonly askHip = inject(AuthService).user()?.male === false;
  protected readonly neckErrors = new NeckErrorMatcher();
  protected readonly title = this.editing ? weightsText.editTitle : weightsText.newTitle;
  protected readonly saving = signal(false);
  protected readonly form = inject(NonNullableFormBuilder).group(
    {
      weight: [
        this.editing ? formatDecimalInput(this.editing.weight, this.locale) : '',
        [Validators.required, decimalValidator, decimalRangeValidator(20, 500)],
      ],
      waistInCm: [
        measurementText(this.editing?.waistInCm),
        [decimalValidator, decimalRangeValidator(30, 300)],
      ],
      neckInCm: [
        measurementText(this.editing?.neckInCm),
        [decimalValidator, decimalRangeValidator(20, 80)],
      ],
      hipInCm: [
        this.askHip ? measurementText(this.editing?.hipInCm) : '',
        [decimalValidator, decimalRangeValidator(50, 250)],
      ],
    },
    { validators: waistAboveNeck },
  );

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { weight, waistInCm, neckInCm, hipInCm } = this.form.getRawValue();
    const input: WeightInput = {
      weight: parseDecimal(weight) ?? 0,
      waistInCm: wholeCm(waistInCm),
      neckInCm: wholeCm(neckInCm),
      hipInCm: wholeCm(hipInCm),
    };

    this.saving.set(true);
    const request = this.editing
      ? this.weights.update(this.editing.id, input)
      : this.weights.create(input);
    request.subscribe({
      next: () => {
        this.notify.success(weightsText.saved);
        this.dialogRef.close(true);
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.notify.error(err, weightsText.saveFailed);
      },
    });
  }
}

function measurementText(cm: number | null | undefined): string {
  return cm == null ? '' : String(cm);
}

/** Measurements are stored in whole cm. */
function wholeCm(text: string): number | null {
  const value = parseDecimal(text);
  return value === null ? null : Math.round(value);
}

/** The Navy formula takes the log of waist (+ hip) minus neck, so the neck must be the smaller. */
function waistAboveNeck(group: AbstractControl): ValidationErrors | null {
  const waist = wholeCm(String(group.get('waistInCm')?.value ?? ''));
  const neck = wholeCm(String(group.get('neckInCm')?.value ?? ''));
  const hip = wholeCm(String(group.get('hipInCm')?.value ?? '')) ?? 0;
  return waist === null || neck === null || waist + hip > neck ? null : { neckTooLarge: true };
}

/** Shows the form-level `neckTooLarge` error on the neck field. */
class NeckErrorMatcher implements ErrorStateMatcher {
  public isErrorState(control: AbstractControl | null, form: FormGroupDirective | NgForm | null) {
    const touched = !!control?.touched || !!form?.submitted;
    return touched && (!!control?.invalid || !!form?.hasError('neckTooLarge'));
  }
}
