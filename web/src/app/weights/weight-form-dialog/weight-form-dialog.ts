import { ChangeDetectionStrategy, Component, LOCALE_ID, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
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
})
export class WeightFormDialog {
  private readonly dialogRef = inject<MatDialogRef<WeightFormDialog, boolean>>(MatDialogRef);
  private readonly weights = inject(WeightService);
  private readonly notify = inject(NotifyService);
  private readonly locale = inject(LOCALE_ID);
  private readonly editing = inject<WeightFormData>(MAT_DIALOG_DATA).weight;

  protected readonly text = weightsText;
  protected readonly title = this.editing ? weightsText.editTitle : weightsText.newTitle;
  protected readonly saving = signal(false);
  protected readonly form = inject(NonNullableFormBuilder).group({
    weight: [
      this.editing ? formatDecimalInput(this.editing.weight, this.locale) : '',
      [Validators.required, decimalValidator, decimalRangeValidator(20, 500)],
    ],
    waistInCm: [
      this.editing?.waistInCm != null ? String(this.editing.waistInCm) : '',
      [decimalValidator, decimalRangeValidator(30, 300)],
    ],
  });

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { weight, waistInCm } = this.form.getRawValue();
    const waist = parseDecimal(waistInCm);
    const input: WeightInput = {
      weight: parseDecimal(weight) ?? 0,
      waistInCm: waist === null ? null : Math.round(waist),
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
