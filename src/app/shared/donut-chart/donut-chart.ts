import { DecimalPipe } from '@angular/common';
import { Component, DestroyRef, ElementRef, Input, inject, signal } from '@angular/core';

export interface DonutSlice {
  label: string;
  value: number;
}

interface Arc extends DonutSlice {
  percent: number;
  /** stroke-dasharray / offset on a ring whose circumference is 100 */
  dash: string;
  offset: number;
  /** its turn in the sweep: each part starts where the one before it ends */
  delay: number;
  duration: number;
}

const GAP = 0.7; // surface showing between neighbours
/** the least of the ring a part is drawn with, so that a tiny one can still be seen and tapped */
const MIN_ARC = 2.5;
/** how long the ring takes to be drawn all the way round */
const SWEEP_MS = 1300;

/**
 * Parts of a whole as a ring, with every part also written out beside it (name, baht, percent), so nothing
 * depends on telling colours apart. Pointing at or tapping a part shows it in the middle of the ring.
 */
@Component({
  selector: 'app-donut-chart',
  standalone: true,
  imports: [DecimalPipe],
  host: { '[class]': "'palette-' + palette", '[class.waiting]': 'waiting()' },
  template: `
    <div class="ring">
      <svg viewBox="0 0 42 42" aria-hidden="true">
        <circle class="track" cx="21" cy="21" r="15.9155" />
        @for (arc of arcs; track arc.label; let i = $index) {
          <circle class="arc" cx="21" cy="21" r="15.9155" [style.stroke]="'var(--c' + i + ')'"
                  [attr.stroke-dasharray]="arc.dash" [attr.stroke-dashoffset]="arc.offset"
                  [style.animation-delay.ms]="arc.delay" [style.animation-duration.ms]="arc.duration"
                  [class.dim]="active() !== null && active() !== i"
                  (pointerenter)="active.set(i)" (pointerleave)="active.set(null)" (click)="toggle(i)" />
        }
      </svg>
      <div class="middle" aria-live="polite">
        @if (activeArc; as arc) {
          <span>{{ arc.label }}</span>
          <strong>{{ arc.percent | number: '1.0-1' }}%</strong>
        } @else {
          <span>{{ centerLabel }}</span>
          <strong>฿ {{ centerValue * progress() | number: '1.0-0' }}</strong>
        }
      </div>
    </div>

    <ul>
      @for (arc of arcs; track arc.label; let i = $index) {
        <li [style.animation-delay.ms]="250 + i * 180">
          <button type="button" [class.on]="active() === i" [attr.aria-pressed]="active() === i"
                  (click)="toggle(i)" (pointerenter)="active.set(i)" (pointerleave)="active.set(null)">
            <i [style.background]="'var(--c' + i + ')'" aria-hidden="true"></i>
            <span class="name">{{ arc.label }}</span>
            <span class="figure">฿ {{ arc.value | number: '1.0-0' }}</span>
            <span class="percent">{{ arc.percent | number: '1.0-1' }}%</span>
          </button>
        </li>
      }
    </ul>
  `,
  styles: `
    :host { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 1rem 1.5rem; container-type: inline-size; }
    :host.palette-money { --c0: #f47230; --c1: #257de0; --c2: #00b894; }
    :host.palette-rank { --c0: #257de0; --c1: #f47230; --c2: #00b894; --c3: #f2a600; --c4: #6a4ce2; }
    :host-context(html.dark-theme).palette-money { --c0: #e76624; --c1: #338ced; --c2: #00a888; }
    :host-context(html.dark-theme).palette-rank { --c0: #338ced; --c1: #e76624; --c2: #00a888; --c3: #d28e05; --c4: #9887ef; }

    .ring { position: relative; flex: none; width: min(190px, 100%); aspect-ratio: 1; }
    svg { display: block; width: 100%; height: 100%; transform: rotate(-90deg); }
    circle { fill: none; stroke-width: 6; }
    .track { stroke: var(--app-hairline); }
    // drawn clockwise from nothing to its share (the end is the length set on the element)
    .arc { cursor: pointer; transition: opacity 0.2s ease, stroke-width 0.2s ease; animation-name: sweep; animation-timing-function: linear; animation-fill-mode: backwards; }
    @keyframes sweep { from { stroke-dasharray: 0 100; } }
    .arc:not(.dim):hover { stroke-width: 7; }
    .ring { animation: ring-in 0.6s cubic-bezier(0.34, 1.4, 0.64, 1) backwards; }
    @keyframes ring-in { from { opacity: 0; transform: scale(0.8) rotate(-30deg); } }
    li { animation: row-in 0.4s ease-out backwards; }
    @keyframes row-in { from { opacity: 0; transform: translateX(14px); } }
    .arc.dim { opacity: 0.35; }
    .middle { position: absolute; inset: 22%; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; pointer-events: none; }
    .middle span { max-width: 100%; overflow: hidden; font-size: 0.875rem; line-height: 1.3; color: var(--app-text-muted); text-overflow: ellipsis; white-space: nowrap; }
    .middle strong { font-size: 1.15rem; line-height: 1.35; font-variant-numeric: tabular-nums; color: var(--app-text); }

    ul { flex: 1 1 240px; min-width: 0; margin: 0; padding: 0; list-style: none; }
    li + li { border-top: 1px solid var(--app-hairline); }
    button { display: grid; grid-template-columns: 14px minmax(0, 1fr) auto; align-items: center; column-gap: 0.65rem; width: 100%; min-height: 50px; padding: 0.35rem 0.4rem; border: 0; border-radius: 8px; background: transparent; color: var(--app-text); font: inherit; text-align: left; cursor: pointer; }
    button.on { background: color-mix(in srgb, var(--app-text) 6%, transparent); }
    i { grid-row: 1 / 3; width: 14px; height: 14px; border-radius: 4px; }
    .name { overflow: hidden; font-size: 0.9375rem; text-overflow: ellipsis; white-space: nowrap; }
    .figure { grid-row: 1 / 3; grid-column: 3; font-size: 1.05rem; font-weight: 700; font-variant-numeric: tabular-nums; }
    .percent { grid-column: 2; font-size: 0.875rem; line-height: 1.2; color: var(--app-text-muted); }
    // held at the first frame until the chart is scrolled into view
    :host.waiting .arc, :host.waiting .ring, :host.waiting li { animation-play-state: paused; }
    @media (prefers-reduced-motion: reduce) { .arc { transition: none; } .arc, .ring, li { animation: none; } }
  `,
})
export class DonutChart {
  @Input() palette: 'money' | 'rank' = 'rank';
  @Input() centerLabel = '';
  @Input() centerValue = 0;

  protected arcs: Arc[] = [];
  protected readonly active = signal<number | null>(null);
  /** 0 to 1 while the ring is drawn: the total in the middle counts up with it */
  protected readonly progress = signal(1);
  private frame = 0;

  protected readonly waiting = signal(true);

  constructor() {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!still) this.progress.set(0);
    // the ring is drawn when someone can see it, not while it is still below the fold
    const watcher = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        watcher.disconnect();
        this.waiting.set(false);
        if (!still) this.countUp();
      },
      { threshold: 0.35 },
    );
    watcher.observe(inject<ElementRef<HTMLElement>>(ElementRef).nativeElement);
    inject(DestroyRef).onDestroy(() => {
      watcher.disconnect();
      cancelAnimationFrame(this.frame);
    });
  }

  private countUp(): void {
    let start = 0;
    const step = (now: number) => {
      start ||= now;
      const done = Math.min((now - start) / SWEEP_MS, 1);
      this.progress.set(1 - (1 - done) ** 3);
      if (done < 1) this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }

  /** a part of nothing (or below zero) keeps its colour slot and its line in the list, with no arc */
  @Input() set slices(slices: DonutSlice[]) {
    const total = slices.reduce((sum, s) => sum + Math.max(s.value, 0), 0);
    const shared = slices.filter((s) => s.value > 0).length > 1;
    const real = slices.map((s) => (total ? (Math.max(s.value, 0) / total) * 100 : 0));
    // on the ring only: tiny parts are widened and the others give up that room between them.
    // The percentages written beside the ring stay the true ones.
    const floor = MIN_ARC + GAP;
    const small = real.map((share) => share > 0 && share < floor);
    const needed = real.reduce((sum, share, i) => sum + (small[i] ? floor : 0), 0);
    const roomy = real.reduce((sum, share, i) => sum + (small[i] ? 0 : share), 0);
    const drawn = real.map((share, i) => (small[i] ? floor : roomy ? (share * (100 - needed)) / roomy : share));
    let passed = 0;
    this.arcs = slices.map((slice, i) => {
      const length = Math.max(drawn[i] - (shared ? GAP : 0), 0);
      const arc = {
        ...slice, percent: real[i], dash: `${length} ${100 - length}`, offset: -passed,
        delay: (passed / 100) * SWEEP_MS, duration: Math.max((drawn[i] / 100) * SWEEP_MS, 1),
      };
      passed += drawn[i];
      return arc;
    });
    this.active.set(null);
  }

  protected get activeArc(): Arc | null {
    const index = this.active();
    return index === null ? null : (this.arcs[index] ?? null);
  }

  protected toggle(index: number): void {
    this.active.update((current) => (current === index ? null : index));
  }
}
