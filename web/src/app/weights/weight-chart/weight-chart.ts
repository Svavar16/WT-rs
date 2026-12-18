import { formatDate, formatNumber } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  LOCALE_ID,
  effect,
  inject,
  input,
  viewChild,
} from '@angular/core';
import {
  Chart,
  ChartOptions,
  Legend,
  LineController,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
} from 'chart.js';
import { ColorSchemeService } from '../../shared/color-scheme.service';
import { timeAxisBounds } from '../weight-range';

Chart.register(LineController, LineElement, PointElement, LinearScale, Tooltip, Legend);

/** A Material 3 colour role; the chart reads its `--mat-sys-<role>` value from the theme. */
export type ThemeColor = 'primary' | 'secondary' | 'tertiary' | 'outline';

/** How one point is drawn: its shape, and a note added to its tooltip ('' for none). */
export interface PointMarker {
  shape: 'circle' | 'triangle';
  note: string;
}

/** One line on the chart. `data[i]` is the value at `times[i]`; `null` is a gap the line bridges. */
export interface ChartSeries {
  label: string;
  data: (number | null)[];
  color: ThemeColor;
  /** A dashed line without points, for reference values such as a goal. */
  dashed: boolean;
  /** `markers[i]` draws the point at `times[i]`; empty means plain circles. */
  markers: PointMarker[];
}

const DAY_MS = 86_400_000;

/**
 * A line chart over time, coloured from the Material theme and recoloured when dark mode toggles.
 * Points are spaced by real time. `times` (epoch ms) and every series' `data` must be the same length.
 */
@Component({
  selector: 'app-weight-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="chart-box"><canvas #canvas></canvas></div>`,
  styles: `
    .chart-box {
      position: relative;
      height: 280px;
    }
    @media (max-width: 600px) {
      .chart-box {
        height: 190px;
      }
    }
  `,
})
export class WeightChart {
  public readonly times = input.required<number[]>();
  public readonly series = input.required<ChartSeries[]>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly colorScheme = inject(ColorSchemeService);
  private readonly locale = inject(LOCALE_ID);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private chart: Chart<'line', { x: number; y: number | null }[]> | null = null;

  public constructor() {
    effect(() => {
      // Reading dark() makes this effect re-run, and so re-read the theme colours, when the scheme flips.
      this.colorScheme.dark();
      this.render(this.canvas().nativeElement, this.times(), this.series());
    });
    inject(DestroyRef).onDestroy(() => this.chart?.destroy());
  }

  private render(canvas: HTMLCanvasElement, times: number[], series: ChartSeries[]): void {
    const bounds = timeAxisBounds(times);
    const datasets = series.map((s) => {
      const color = this.themeColor(s.color);
      const points = times.map((x, i) => ({ x, y: s.data[i] ?? null }));
      // A reference line through a single point has no length: stretch it across the axis.
      const data =
        s.dashed && points.length === 1
          ? [
              { x: bounds.min, y: points[0].y },
              { x: bounds.max, y: points[0].y },
            ]
          : points;
      return {
        label: s.label,
        data,
        borderColor: color,
        backgroundColor: color,
        spanGaps: true,
        borderDash: s.dashed ? [6, 4] : [],
        pointStyle: s.markers.length ? s.markers.map((m) => m.shape) : 'circle',
        // A triangle at the same radius looks smaller than a circle.
        pointRadius: s.dashed
          ? 0
          : s.markers.length
            ? s.markers.map((m) => (m.shape === 'triangle' ? 5 : 3))
            : 3,
        // Monotone curves never overshoot past a data point, unlike a plain tension spline.
        cubicInterpolationMode: 'monotone' as const,
      };
    });

    if (this.chart) {
      this.chart.data.datasets = datasets;
      this.chart.options = this.themedOptions(times, series);
      this.chart.update();
      return;
    }
    this.chart = new Chart(canvas, {
      type: 'line',
      data: { datasets },
      options: this.themedOptions(times, series),
    });
  }

  private themedOptions(times: number[], series: ChartSeries[]): ChartOptions<'line'> {
    const text = this.themeColor('on-surface');
    const mutedText = this.themeColor('on-surface-variant');
    const grid = this.themeColor('outline-variant');
    const family = getComputedStyle(this.host.nativeElement)
      .getPropertyValue('--mat-sys-body-medium-font')
      .trim();
    const font = family ? { family } : {};
    const axis = { grid: { color: grid }, border: { color: grid } };

    // Long periods label months ("Sep 26"), short ones days ("4 Sep"); phones get fewer, flat ticks.
    const { min: first, max: last } = timeAxisBounds(times);
    const span = last - first;
    const tickFormat = span > 150 * DAY_MS ? 'MMM yy' : 'd MMM';
    const narrow = this.host.nativeElement.clientWidth < 500;

    return {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'nearest', axis: 'x', intersect: false },
      color: text,
      font,
      scales: {
        x: {
          ...axis,
          type: 'linear',
          // Stop at the first and last weigh-in instead of rounding out to a "nice" (possibly future) date.
          min: first,
          max: last,
          ticks: {
            color: mutedText,
            font,
            maxRotation: 0,
            maxTicksLimit: narrow ? 4 : 8,
            callback: (value) => formatDate(Number(value), tickFormat, this.locale),
          },
        },
        y: {
          ...axis,
          grace: '5%',
          ticks: {
            color: mutedText,
            font,
            callback: (value) => formatNumber(Number(value), this.locale, '1.0-1'),
          },
        },
      },
      plugins: {
        // A fixed legend shape, since a series' first point may be a triangle.
        legend: { labels: { color: text, font, usePointStyle: true, pointStyle: 'circle' } },
        tooltip: {
          backgroundColor: this.themeColor('inverse-surface'),
          titleColor: this.themeColor('inverse-on-surface'),
          bodyColor: this.themeColor('inverse-on-surface'),
          titleFont: font,
          bodyFont: font,
          usePointStyle: true,
          callbacks: {
            title: (items) =>
              items.length ? formatDate(items[0].parsed.x ?? 0, 'mediumDate', this.locale) : '',
            label: (item) => {
              const note = series[item.datasetIndex]?.markers[item.dataIndex]?.note ?? '';
              const label = `${item.dataset.label ?? ''}: ${item.formattedValue}`;
              return note ? `${label} (${note})` : label;
            },
          },
        },
      },
    };
  }

  /** Resolves `--mat-sys-<role>` to an `rgb()` string; a probe element also resolves `light-dark()` and nested vars. */
  private themeColor(role: string): string {
    const probe = this.host.nativeElement.ownerDocument.createElement('span');
    probe.style.display = 'none';
    probe.style.color = `var(--mat-sys-${role})`;
    this.host.nativeElement.appendChild(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }
}
