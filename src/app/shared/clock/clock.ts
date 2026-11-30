import { Component, DestroyRef, computed, inject, signal } from '@angular/core';

const MONTHS = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];
const two = (n: number) => String(n).padStart(2, '0');

interface Card {
  id: 'hour' | 'minute';
  now: string;
  before: string;
}

/**
 * The app's one clock, a split-flap desk clock in the title bar that every page shows:
 * Thai time on a 24-hour dial, with the date underneath.
 */
@Component({
  selector: 'app-clock',
  standalone: true,
  template: `
    <time [attr.datetime]="reading().iso" [attr.aria-label]="'เวลา ' + reading().hour + ':' + reading().minute + ' น. วันที่ ' + reading().date">
      <span class="flaps" aria-hidden="true">
        @for (card of cards(); track card.id) {
          <span class="flap">
            <!-- behind the moving leaves: the new top half, and the old bottom half until it is covered -->
            <span class="half top"><b>{{ card.now }}</b></span>
            <span class="half bottom"><b>{{ card.before }}</b></span>
            <!-- tracked by value, so a new number brings new leaves and the flip plays again -->
            @for (value of [card.now]; track value) {
              <span class="half top leaf fall" [class.still]="card.before === value"><b>{{ card.before }}</b></span>
              <span class="half bottom leaf land" [class.still]="card.before === value"><b>{{ value }}</b></span>
            }
          </span>
        }
      </span>
      <span class="date" aria-hidden="true">{{ reading().date }}</span>
    </time>
  `,
  styles: `
    :host { display: block; flex: none; margin-left: auto; }
    time { display: flex; flex-direction: column; align-items: center; gap: 2px; }

    .flaps { position: relative; display: flex; gap: 9px; }
    // the chrome post that holds the two cards
    .flaps::before {
      content: '';
      position: absolute;
      top: -2px;
      bottom: -2px;
      left: calc(50% - 2px);
      width: 4px;
      border-radius: 2px;
      background: linear-gradient(90deg, #6b7280, #f8fafc 45%, #9ca3af);
    }

    .flap { position: relative; width: 38px; height: 34px; perspective: 120px; }
    // the hinge across the middle
    .flap::after { content: ''; position: absolute; z-index: 3; top: calc(50% - 0.5px); right: 0; left: 0; height: 1px; background: rgba(0, 0, 0, 0.85); box-shadow: 0 1px 0 rgba(255, 255, 255, 0.14); }

    .half { position: absolute; left: 0; width: 100%; height: 50%; overflow: hidden; backface-visibility: hidden; }
    .half b { display: block; width: 100%; height: 34px; font-size: 22px; font-weight: 700; line-height: 34px; text-align: center; font-variant-numeric: tabular-nums; color: #fff; }
    .top { top: 0; border-radius: 6px 6px 0 0; background: linear-gradient(#2f2f33, #1d1d20); }
    .bottom { bottom: 0; border-radius: 0 0 6px 6px; background: linear-gradient(#111113, #1f1f22); }
    .bottom b { transform: translateY(-50%); }

    .leaf { z-index: 2; }
    .fall { transform-origin: bottom; animation: fall 0.28s ease-in forwards; }
    .land { transform-origin: top; animation: land 0.28s ease-out 0.28s both; }
    .fall.still { display: none; }
    .land.still { animation: none; }

    @keyframes fall { to { transform: rotateX(-90deg); } }
    @keyframes land { from { transform: rotateX(90deg); } to { transform: rotateX(0); } }

    .date { font-size: 0.8125rem; font-weight: 600; line-height: 1.35; white-space: nowrap; opacity: 0.8; }

    :host-context(html.dark-theme) .half { box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.16); }

    @media (prefers-reduced-motion: reduce) {
      .fall { display: none; }
      .land { animation: none; }
    }
  `,
})
export class Clock {
  private readonly now = signal(new Date());
  private shown = { hour: '', minute: '' };
  private timer: ReturnType<typeof setTimeout> | undefined;

  /** the app shows Thai time wherever the device thinks it is */
  protected readonly reading = computed(() => {
    const t = new Date(this.now().getTime() + 7 * 3_600_000);
    const hour = two(t.getUTCHours());
    const minute = two(t.getUTCMinutes());
    return {
      hour,
      minute,
      date: `${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]} ${t.getUTCFullYear()}`,
      iso: `${t.getUTCFullYear()}-${two(t.getUTCMonth() + 1)}-${two(t.getUTCDate())}T${hour}:${minute}+07:00`,
    };
  });

  /** each card remembers what it showed last: that is the half that falls away */
  protected readonly cards = computed<Card[]>(() => {
    const { hour, minute } = this.reading();
    const previous = this.shown;
    this.shown = { hour, minute };
    return [
      { id: 'hour', now: hour, before: previous.hour || hour },
      { id: 'minute', now: minute, before: previous.minute || minute },
    ];
  });

  constructor() {
    // wakes just after each minute turns; a phone that slept catches up as soon as it is looked at again
    const tick = () => {
      clearTimeout(this.timer);
      const next = new Date();
      if (Math.floor(next.getTime() / 60_000) !== Math.floor(this.now().getTime() / 60_000)) this.now.set(next);
      this.timer = setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
    };
    const onVisible = () => document.visibilityState === 'visible' && tick();
    tick();
    document.addEventListener('visibilitychange', onVisible);
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.timer);
      document.removeEventListener('visibilitychange', onVisible);
    });
  }
}
