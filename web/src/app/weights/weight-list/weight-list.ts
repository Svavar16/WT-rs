import { DecimalPipe, formatDate } from '@angular/common';
import { ChangeDetectionStrategy, Component, LOCALE_ID, inject, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { filter, switchMap } from 'rxjs';
import { ConfirmService } from '../../shared/confirm.service';
import { NotifyService } from '../../shared/notify.service';
import { openWeightForm } from '../weight-form-dialog/weight-form-dialog';
import { Weight } from '../weight.model';
import { WeightService } from '../weight.service';
import { weightsText } from '../weights.lang';

@Component({
  selector: 'app-weight-list',
  imports: [
    DecimalPipe,
    MatButtonModule,
    MatCardModule,
    MatIconModule,
    MatListModule,
    MatProgressSpinnerModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './weight-list.html',
  styleUrl: './weight-list.css',
})
export class WeightList {
  private readonly weightService = inject(WeightService);
  private readonly confirmService = inject(ConfirmService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = inject(MatDialog);
  private readonly locale = inject(LOCALE_ID);

  protected readonly text = weightsText;
  protected readonly weights = this.weightService.weights;
  protected readonly loaded = this.weightService.loaded;
  protected readonly loadFailed = this.weightService.loadFailed;

  public constructor() {
    this.load();
  }

  protected load(): void {
    this.weightService
      .load()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: (err: unknown) => this.notify.error(err, weightsText.loadFailed) });
  }

  protected date(weight: Weight): string {
    return formatDate(weight.created, 'mediumDate', this.locale);
  }

  /** "Waist 88 cm · Neck 40 cm" on its own line, so a phone doesn't cut it off; '' without any. */
  protected measurements(weight: Weight): string {
    const parts: string[] = [];
    if (weight.waistInCm !== null) parts.push(weightsText.waist(weight.waistInCm));
    if (weight.neckInCm !== null) parts.push(weightsText.neck(weight.neckInCm));
    if (weight.hipInCm !== null) parts.push(weightsText.hip(weight.hipInCm));
    return parts.join(' · ');
  }

  protected edit(weight: Weight): void {
    openWeightForm(this.dialog, weight).subscribe();
  }

  protected remove(weight: Weight): void {
    const date = formatDate(weight.created, 'mediumDate', this.locale);
    this.confirmService
      .confirm({
        title: weightsText.deleteTitle,
        message: weightsText.deleteMessage(weight.weight, date),
        confirmLabel: weightsText.deleteConfirm,
      })
      .pipe(
        filter((confirmed) => confirmed),
        switchMap(() => this.weightService.remove(weight.id)),
      )
      .subscribe({
        next: () => this.notify.success(weightsText.deleted),
        error: (err: unknown) => this.notify.error(err, weightsText.deleteFailed),
      });
  }
}
