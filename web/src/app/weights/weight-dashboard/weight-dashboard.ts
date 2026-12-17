import { DecimalPipe, formatNumber } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  LOCALE_ID,
  computed,
  inject,
  signal,
  DestroyRef,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AuthService } from '../../auth/auth.service';
import { NotifyService } from '../../shared/notify.service';
import { ChartSeries, WeightChart } from '../weight-chart/weight-chart';
import { openWeightForm } from '../weight-form-dialog/weight-form-dialog';
import { goalProgress } from '../weight-goal';
import { CHART_RANGES, ChartRange, inRange } from '../weight-range';
import { chronological, fatMethodOf, idealWeight, latestChange } from '../weight-stats';
import { WeightService } from '../weight.service';
import { weightsText } from '../weights.lang';

@Component({
  selector: 'app-weight-dashboard',
  imports: [
    DecimalPipe,
    MatButtonModule,
    MatButtonToggleModule,
    MatCardModule,
    MatProgressBarModule,
    MatProgressSpinnerModule,
    WeightChart,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './weight-dashboard.html',
  styleUrl: './weight-dashboard.css',
})
export class WeightDashboard {
  private readonly weightService = inject(WeightService);
  private readonly auth = inject(AuthService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = inject(MatDialog);
  private readonly locale = inject(LOCALE_ID);

  protected readonly text = weightsText;
  protected readonly loaded = this.weightService.loaded;
  protected readonly loadFailed = this.weightService.loadFailed;
  protected readonly weights = this.weightService.weights;
  protected readonly latest = computed(() => this.weights().at(0) ?? null);

  protected readonly greeting = computed(() => {
    const user = this.auth.user();
    return weightsText.greeting(user?.userName || user?.email || '');
  });

  protected readonly ranges = CHART_RANGES.map((value) => ({
    value,
    label: weightsText.ranges[value],
  }));
  protected readonly range = signal<ChartRange>('3m');
  private readonly timeline = computed(() =>
    chronological(inRange(this.weights(), this.range(), new Date())),
  );
  protected readonly times = computed(() => this.timeline().map((w) => Date.parse(w.created)));
  protected readonly weightSeries = computed<ChartSeries[]>(() => [
    {
      label: weightsText.chartWeight,
      data: this.timeline().map((w) => w.weight),
      color: 'primary',
      dashed: false,
      markers: [],
    },
    ...this.goalSeries(),
  ]);
  protected readonly bodySeries = computed<ChartSeries[]>(() => [
    {
      label: weightsText.chartBmi,
      data: this.timeline().map((w) => round1(w.bmi)),
      color: 'tertiary',
      dashed: false,
      markers: [],
    },
    {
      label: weightsText.chartFat,
      data: this.timeline().map((w) => round1(w.fatPercentage)),
      color: 'secondary',
      dashed: false,
      markers: this.timeline().map((w) =>
        fatMethodOf(w) === 'navy'
          ? { shape: 'triangle', note: weightsText.methodNavy }
          : { shape: 'circle', note: w.fatPercentage === null ? '' : weightsText.methodBmi },
      ),
    },
  ]);
  /** The shape key under the body chart, only needed once a Navy point is in view. */
  protected readonly showMethodLegend = computed(() =>
    this.timeline().some((w) => fatMethodOf(w) === 'navy'),
  );
  protected readonly latestFat = computed(() => {
    const latest = this.latest();
    if (latest === null || latest.fatPercentage === null) return '';
    const value = formatNumber(latest.fatPercentage, this.locale, '1.0-1');
    return fatMethodOf(latest) === 'navy' ? weightsText.fatNavy(value) : weightsText.fatBmi(value);
  });

  protected readonly goal = computed(() =>
    goalProgress(this.weights(), this.auth.user()?.goalWeight ?? null),
  );
  protected readonly goalLines = computed(() => {
    const goal = this.goal();
    if (!goal) {
      return { target: '', status: '' };
    }
    return {
      target: weightsText.goalTarget(this.format(goal.goal)),
      status: goal.reached
        ? weightsText.goalReached
        : weightsText.goalRemaining(this.format(goal.remaining), String(goal.percent)),
    };
  });

  protected readonly changeLines = computed(() => {
    const change = latestChange(this.weights());
    if (!change) {
      return [];
    }
    const kg = this.format(Math.abs(change.weight));
    const lines = [
      change.weight > 0
        ? weightsText.gained(kg)
        : change.weight < 0
          ? weightsText.lost(kg)
          : weightsText.unchanged,
    ];
    if (change.bmi !== null && change.bmi !== 0) {
      const points = this.format(Math.abs(change.bmi));
      lines.push(change.bmi > 0 ? weightsText.bmiUp(points) : weightsText.bmiDown(points));
    }
    return lines;
  });

  protected readonly idealLine = computed(() => {
    const height = this.auth.user()?.height ?? null;
    return height === null
      ? ''
      : weightsText.idealWeight(formatNumber(idealWeight(height), this.locale, '1.0-0'));
  });

  public constructor() {
    this.load();
  }

  protected load(): void {
    this.weightService
      .load()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: (err: unknown) => this.notify.error(err, weightsText.loadFailed) });
  }

  protected addWeight(): void {
    openWeightForm(this.dialog, null).subscribe();
  }

  private goalSeries(): ChartSeries[] {
    const goal = this.auth.user()?.goalWeight ?? null;
    return goal === null
      ? []
      : [
          {
            label: weightsText.chartGoal,
            data: this.timeline().map(() => goal),
            color: 'outline',
            dashed: true,
            markers: [],
          },
        ];
  }

  private format(value: number): string {
    return formatNumber(value, this.locale, '1.0-2');
  }
}

function round1(value: number | null): number | null {
  return value === null ? null : Math.round(value * 10) / 10;
}
