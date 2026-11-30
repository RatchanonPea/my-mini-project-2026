import { effect, untracked, afterNextRender, AfterViewInit, Component, ElementRef, Injector, Input, OnChanges, OnDestroy, SimpleChanges, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { ThemeService } from '../../services/theme';
import { DonutChart, DonutSlice } from '../donut-chart/donut-chart';
import Chart, { ChartType, Plugin, ScriptableContext } from 'chart.js/auto';

/** one ring of the "วงกลม" view */
export interface ChartPie {
  title: string;
  palette: 'money' | 'rank';
  slices: DonutSlice[];
  centerLabel: string;
  centerValue: number;
  note?: string;
  /** the same ring for one period at a time, offered in a list above it */
  parts?: { label: string; pie: ChartPie }[];
}

export interface ReportChartSeries {
  label: string;
  data: number[];
  color: string;
}

/** phones are narrow but tall: bars lie sideways there, and this many periods show at first */
const PHONE = '(max-width: 600px)';
const PHONE_BAR_PERIODS = 7;

/** lines are drawn from the oldest period to the newest, like a pen moving across the card */
const DRAW_MS = 1300;

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

/** soft area under a line: the series colour fading out towards the bottom of the plot (colour is #rrggbb) */
function areaFill(color: string) {
  return ({ chart }: ScriptableContext<ChartType>) => {
    const area = chart.chartArea;
    // first layout pass: the plot has no size yet
    if (!area) return color + '1f';
    const gradient = chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
    gradient.addColorStop(0, color + '4d');
    gradient.addColorStop(1, color + '00');
    return gradient;
  };
}

/** shows the plot only as far as the pen has got */
const penSweep = (reached: () => number): Plugin => ({
  id: 'penSweep',
  beforeDatasetsDraw(chart) {
    const { ctx, chartArea, height } = chart;
    ctx.save();
    ctx.beginPath();
    // a little past the plot on both sides, so the first and last dots are whole once it is done
    ctx.rect(chartArea.left - 8, 0, (chartArea.width + 16) * reached(), height);
    ctx.clip();
  },
  afterDatasetsDraw(chart) {
    chart.ctx.restore();
  },
});

/** thin vertical guide through the hovered period on the line chart */
const hoverGuide = (color: string): Plugin => ({
  id: 'hoverGuide',
  beforeDatasetsDraw(chart) {
    const active = chart.tooltip?.getActiveElements()[0];
    if (!active || (chart.config as { type?: ChartType }).type !== 'line') return;
    const { ctx, chartArea } = chart;
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = color;
    ctx.moveTo(active.element.x, chartArea.top);
    ctx.lineTo(active.element.x, chartArea.bottom);
    ctx.stroke();
    ctx.restore();
  },
});

/** figure above each bar (below for negatives) */
const barValues = (labelColor: string, fontFamily: string): Plugin => ({
  id: 'barValues',
  // drawn once, after every bar, so a neighbouring bar can't paint over a figure
  afterDatasetsDraw(chart) {
    if ((chart.config as { type?: ChartType }).type !== 'bar') return;
    const { ctx, data } = chart;
    if (chart.options.indexAxis === 'y') {
      // sideways bars: every bar has a row of its own, so every figure fits at its end
      ctx.save();
      ctx.font = `700 13px ${fontFamily}`;
      ctx.fillStyle = labelColor;
      ctx.textBaseline = 'middle';
      data.datasets.forEach((set, d) => {
        if (!chart.isDatasetVisible(d)) return;
        chart.getDatasetMeta(d).data.forEach((element, i) => {
          const value = Number((set.data as number[])[i]);
          if (!value) return;
          const { x, y } = element.getProps(['x', 'y']) as { x: number; y: number };
          ctx.textAlign = value < 0 ? 'right' : 'left';
          ctx.fillText(compact.format(value), value < 0 ? x - 5 : x + 5, y);
        });
      });
      ctx.restore();
      return;
    }
    const labels: { text: string; x: number; y: number; below: boolean; width: number }[] = [];
    ctx.save();
    ctx.font = `700 14px ${fontFamily}`;
    data.datasets.forEach((set, d) => {
      if (!chart.isDatasetVisible(d)) return;
      chart.getDatasetMeta(d).data.forEach((element, i) => {
        const value = Number((set.data as number[])[i]);
        if (!value) return;
        const { x, y } = element.getProps(['x', 'y']) as { x: number; y: number };
        const text = compact.format(value);
        const below = value < 0;
        labels.push({ text, below, x, y: below ? y + 4 : y - 4, width: ctx.measureText(text).width });
      });
    });

    // all or nothing: if any two figures would touch, show none (the tooltip still has them all).
    // Showing only some would look like the rest have no value.
    const crowded = labels.some((a, i) =>
      labels.slice(i + 1).some((b) => Math.abs(a.x - b.x) < (a.width + b.width) / 2 + 6 && Math.abs(a.y - b.y) < 18));
    if (!crowded) {
      ctx.fillStyle = labelColor;
      ctx.textAlign = 'center';
      labels.forEach((label) => {
        ctx.textBaseline = label.below ? 'top' : 'bottom';
        ctx.fillText(label.text, label.x, label.y);
      });
    }
    ctx.restore();
  },
});

// A small line/bar toggle-able chart used on both Reports and Dashboard, built directly on
// Chart.js (same "use the JS library directly" pattern as Leaflet in location-picker.ts) rather
// than pulling in an Angular wrapper package for it.
@Component({
  selector: 'app-report-chart',
  standalone: true,
  imports: [CommonModule, MatButtonToggleModule, DonutChart],
  template: `
    <div class="chart-toolbar">
      <mat-button-toggle-group [value]="chartType" (change)="setType($event.value)" aria-label="ชนิดกราฟ">
        @if (pies.length) {
          <mat-button-toggle value="pie"><i class="fas fa-chart-pie"></i> วงกลม</mat-button-toggle>
        }
        <mat-button-toggle value="line"><i class="fas fa-chart-line"></i> เส้น</mat-button-toggle>
        <mat-button-toggle value="bar"><i class="fas fa-chart-column"></i> แท่ง</mat-button-toggle>
      </mat-button-toggle-group>
    </div>
    @if (chartType === 'pie') {
      <div class="pies">
        <!-- tracked by object: new figures make a new ring, which is drawn again -->
        @for (pie of pies; track pie) {
          <section>
            @if (pie.parts?.length) {
              <label class="pie-pick">
                <span>ดูช่วง</span>
                <select (change)="pick(pie.palette, $any($event.target).value)">
                  <option value="" [selected]="shownPie(pie) === pie">รวมทั้งช่วง</option>
                  @for (part of pie.parts; track part.label) {
                    <option [value]="part.label" [selected]="shownPie(pie) === part.pie">{{ part.label }}</option>
                  }
                </select>
              </label>
            }
            <!-- tracked by object: picking another period makes a new ring, which is drawn again -->
            @for (shown of [shownPie(pie)]; track shown) {
              <h6>{{ shown.title }}</h6>
              @if (shown.note) {
                <p class="pie-note">{{ shown.note }}</p>
              }
              @if (shown.slices.length) {
                <app-donut-chart [palette]="shown.palette" [slices]="shown.slices" [centerLabel]="shown.centerLabel" [centerValue]="shown.centerValue" />
              } @else {
                <p class="no-data">ยังไม่มีข้อมูลสำหรับช่วงนี้</p>
              }
            }
          </section>
        }
      </div>
    }
    <div class="chart-wrap" [hidden]="chartType === 'pie'" [class.empty]="!labels.length" [style.height.px]="sidewaysHeight">
      @if (labels.length) {
        <canvas #canvas></canvas>
      } @else {
        <p class="no-data">ยังไม่มีข้อมูลสำหรับช่วงนี้</p>
      }
    </div>
    @if (canShowAll) {
      <button class="show-all" type="button" (click)="toggleAllPeriods()">
        {{ showAllPeriods ? 'ดูเฉพาะช่วงล่าสุด' : 'ดูครบทุกช่วง (' + labels.length + ')' }}
      </button>
    }
  `,
  styles: `
    :host { display: block; }
    .chart-toolbar { display: flex; justify-content: flex-end; margin-bottom: 0.75rem; }
    .chart-wrap { position: relative; height: 320px; }
    .chart-wrap[hidden] { display: none; }
    .pies { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(380px, 100%), 1fr)); gap: 1.5rem 2rem; }
    .pies section { min-width: 0; }
    .pies h6 { margin: 0 0 0.75rem; font-size: 1rem; font-weight: 700; }
    // the phone's own picker list: large, familiar, and quick through many months
    .pie-pick { display: flex; align-items: center; gap: 0.75rem; margin-bottom: 0.85rem; font-weight: 600; }
    .pie-pick span { flex: none; }
    .pie-pick select { flex: 1; min-width: 0; max-width: 320px; min-height: 48px; padding: 0 0.9rem; border: 1px solid var(--app-border); border-radius: 12px; background: var(--app-surface); color: var(--app-text); font: inherit; font-size: 1rem; cursor: pointer; }
    .pie-note { margin: 0 0 0.75rem; font-weight: 600; color: #b91c1c; }
    :host-context(html.dark-theme) .pie-note { color: #fca5a5; }
    @media (max-width: 600px) { .chart-wrap { height: 230px; } }
    .chart-wrap.empty { display: grid; place-items: center; }
    .show-all { display: block; width: 100%; min-height: 48px; margin-top: 0.5rem; border: 0; border-top: 1px solid var(--app-hairline); background: none; color: var(--app-accent-strong); font: inherit; font-weight: 600; cursor: pointer; }
    @media (max-width: 600px), (pointer: coarse) { ::ng-deep app-report-chart .mat-button-toggle-label-content { line-height: 2.75 !important; } }
    .no-data { margin: 0; opacity: 0.6; font-size: 0.9rem; }

    ::ng-deep .mat-button-toggle-group {
      border-radius: 999px !important;
      overflow: hidden;
      border-color: rgba(124, 45, 18, 0.25) !important;
    }
    ::ng-deep .mat-button-toggle-checked {
      background-color: #ea580c !important;
      color: #fff !important;
    }
    ::ng-deep .mat-button-toggle-label-content {
      display: flex;
      align-items: center;
      gap: 0.35rem;
      font-size: 0.875rem;
      line-height: 2.2 !important;
      padding: 0 0.9rem !important;
    }
  `,
})
export class ReportChart implements AfterViewInit, OnChanges, OnDestroy {
  @ViewChild('canvas') canvasRef?: ElementRef<HTMLCanvasElement>;
  @Input() labels: string[] = [];
  @Input() series: ReportChartSeries[] = [];
  /** rings for the "วงกลม" view; without them the choice is not offered */
  @Input() pies: ChartPie[] = [];
  private readonly injector = inject(Injector);

  private theme = inject(ThemeService);
  private chart: Chart | null = null;
  private readonly phone = window.matchMedia(PHONE);
  private readonly onScreenChange = () => {
    if (this.viewReady) this.render();
  };
  showAllPeriods = false;
  /** set while sideways bars are shown: the chart grows with the number of rows */
  sidewaysHeight: number | null = null;
  canShowAll = false;
  chartType: ChartType | 'pie' = 'pie';
  private penFrame = 0;
  private viewReady = false;

  constructor() {
    // the chart's text and grid colours are fixed when it is drawn: draw it again whenever the theme changes
    effect(() => {
      this.theme.mode();
      untracked(() => {
        if (this.viewReady) this.render();
      });
    });
  }

  ngAfterViewInit(): void {
    this.viewReady = true;
    this.phone.addEventListener('change', this.onScreenChange);
    // after this change-detection pass: render() sets the height the template binds to
    queueMicrotask(() => this.render());
  }

  toggleAllPeriods(): void {
    this.showAllPeriods = !this.showAllPeriods;
    this.render();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if ((changes['labels'] || changes['series']) && this.viewReady) {
      this.render();
    }
  }

  /** which period each ring is open on; '' or a period that is gone means the whole range */
  private picked: Partial<Record<ChartPie['palette'], string>> = {};

  pick(ring: ChartPie['palette'], label: string): void {
    this.picked[ring] = label;
  }

  shownPie(pie: ChartPie): ChartPie {
    return pie.parts?.find((part) => part.label === this.picked[pie.palette])?.pie ?? pie;
  }

  setType(type: ChartType | 'pie'): void {
    const wasPie = this.chartType === 'pie';
    this.chartType = type;
    // coming back from the rings the canvas is still hidden: draw once it has its size again
    if (wasPie) afterNextRender(() => this.render(), { injector: this.injector });
    else this.render();
  }

  private render(): void {
    const type = this.chartType;
    if (type === 'pie' || !this.canvasRef || !this.labels.length) {
      this.chart?.destroy();
      this.chart = null;
      this.sidewaysHeight = null;
      this.canShowAll = false;
      return;
    }
    const isDark = this.theme.mode() === 'dark';
    const gridColor = isDark ? 'rgba(255,255,255,0.09)' : 'rgba(67,20,7,0.09)';
    const tickColor = isDark ? '#dccbbf' : '#4a3a31';
    const surface = isDark ? '#241a15' : '#ffffff';
    const font = { family: getComputedStyle(document.body).fontFamily, size: 14 };
    const isLine = type === 'line';
    const sideways = !isLine && this.phone.matches;
    this.canShowAll = sideways && this.labels.length > PHONE_BAR_PERIODS;
    const from = this.canShowAll && !this.showAllPeriods ? this.labels.length - PHONE_BAR_PERIODS : 0;
    // on a phone the year is dropped from day labels to leave room for the bars
    const labels = this.labels.slice(from).map((l) => (sideways ? l.replace(/^(\d{2}\/\d{2})\/\d{4}$/, '$1') : l));
    this.sidewaysHeight = sideways ? Math.max(230, 80 + labels.length * (this.series.length * 22 + 18)) : null;

    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // bars rise one period after another, the whole run taking about the same time however many there are
    const step = 800 / Math.max(labels.length, 1);
    let pen = isLine && !still ? 0 : 1;
    cancelAnimationFrame(this.penFrame);

    this.chart?.destroy();
    this.chart = new Chart(this.canvasRef.nativeElement, {
      type,
      plugins: [
        ...(isLine ? [penSweep(() => pen)] : []),
        hoverGuide(isDark ? 'rgba(253,186,116,0.5)' : 'rgba(194,65,12,0.4)'),
        barValues(isDark ? '#f7eee8' : '#1f1410', font.family),
      ],
      data: {
        labels,
        datasets: this.series.map((s) => ({
          label: s.label,
          data: s.data.slice(from),
          borderColor: s.color,
          backgroundColor: isLine ? areaFill(s.color) : s.color,
          fill: isLine,
          // monotone: smooth without overshooting, so the curve never shows values that don't exist
          cubicInterpolationMode: 'monotone' as const,
          borderWidth: isLine ? 2.5 : 0,
          borderRadius: isLine ? 0 : 4,
          maxBarThickness: sideways ? 22 : 34,
          categoryPercentage: sideways ? 0.84 : 0.72,
          barPercentage: sideways ? 0.92 : 0.85,
          // a small dot on every period, ringed in the card colour
          pointRadius: isLine ? 3.5 : 0,
          pointHoverRadius: 6,
          pointBackgroundColor: s.color,
          pointBorderColor: surface,
          pointBorderWidth: 1.5,
          pointHoverBackgroundColor: s.color,
          pointHoverBorderColor: surface,
          pointHoverBorderWidth: 3,
        })),
      },
      options: {
        responsive: true,
        animation: still || isLine
          ? false
          : {
              duration: 700,
              easing: 'easeOutBack' as const,
              delay: (c: { type: string; mode?: string; dataIndex: number; datasetIndex: number }) =>
                c.type === 'data' && c.mode === 'default' ? c.dataIndex * step + c.datasetIndex * 70 : 0,
            },
        maintainAspectRatio: false,
        indexAxis: sideways ? ('y' as const) : ('x' as const),
        interaction: { mode: 'index', intersect: false, axis: sideways ? 'y' : 'x' },
        // head room for the figures above the bars (beside them when sideways)
        layout: { padding: { top: 8, right: sideways ? 44 : 0 } },
        plugins: {
          legend: {
            align: 'start',
            labels: { color: tickColor, font, usePointStyle: true, pointStyle: 'circle', boxWidth: 8, boxHeight: 8, padding: 18 },
          },
          tooltip: {
            backgroundColor: surface,
            titleColor: isDark ? '#f7eee8' : '#1f1410',
            bodyColor: tickColor,
            borderColor: isDark ? 'rgba(253,186,116,0.25)' : 'rgba(124,45,18,0.15)',
            borderWidth: 1,
            cornerRadius: 12,
            padding: 12,
            boxPadding: 6,
            usePointStyle: true,
            titleFont: { ...font, size: 15, weight: 'bold' },
            bodyFont: font,
            callbacks: {
              label: (ctx) => `${ctx.dataset.label}: ${Number(sideways ? ctx.parsed.x : ctx.parsed.y).toLocaleString('th-TH')} บาท`,
            },
          },
        },
        scales: this.scales(sideways, tickColor, gridColor, font),
      },
    });
    if (pen < 1) this.drawLines(this.chart, (reached) => (pen = reached));
    else if (!isLine && !still) {
      // back to the baseline and up again: a freshly made chart can otherwise appear already full height
      this.chart.reset();
      this.chart.update();
    }
  }

  /** moves the pen across a freshly made line chart */
  private drawLines(chart: Chart, move: (reached: number) => void): void {
    let start = 0;
    const frame = (now: number) => {
      if (this.chart !== chart) return; // replaced or destroyed meanwhile
      start ||= now;
      const done = Math.min((now - start) / DRAW_MS, 1);
      move(done < 0.5 ? 2 * done * done : 1 - (-2 * done + 2) ** 2 / 2);
      chart.draw();
      if (done < 1) this.penFrame = requestAnimationFrame(frame);
    };
    this.penFrame = requestAnimationFrame(frame);
  }

  /** the category axis and the money axis, swapped when the bars lie sideways */
  private scales(sideways: boolean, tickColor: string, gridColor: string, font: { family: string; size: number }) {
    const periods = { grid: { display: false }, border: { display: false }, ticks: { color: tickColor, font, maxRotation: 0, autoSkip: !sideways, autoSkipPadding: 16 } };
    const amounts = {
      grid: { color: gridColor },
      border: { display: false },
      grace: '12%',
      ticks: { color: tickColor, font, maxTicksLimit: sideways ? 4 : 6, padding: 8, callback: (v: string | number) => compact.format(Number(v)) },
    };
    return sideways ? { x: amounts, y: periods } : { x: periods, y: amounts };
  }

  ngOnDestroy(): void {
    this.phone.removeEventListener('change', this.onScreenChange);
    cancelAnimationFrame(this.penFrame);
    this.chart?.destroy();
  }
}
