import { DatePipe } from '@angular/common';
import { Component, Input, signal } from '@angular/core';
import { installOffer, runsAsApp } from '../../common/install-prompt';
import { SessionTimes, readSessionTimes, timeLeft } from '../../common/session-times';

/** The lower part of the user menu: who is signed in, for how long, and "put the app on this phone". */
@Component({
  selector: 'app-account-details',
  standalone: true,
  imports: [DatePipe],
  template: `
    <dl>
      @if (username) {
        <div><dt>ชื่อผู้ใช้</dt><dd>{{ username }}</dd></div>
      }
      @if (session.signedInAt) {
        <div><dt>เข้าสู่ระบบเมื่อ</dt><dd>{{ session.signedInAt | date: 'dd/MM/yyyy HH:mm' : '+0700' }} น.</dd></div>
      }
      @if (session.endsAt) {
        <div>
          <dt>เวลาเข้าสู่ระบบคงเหลือ</dt>
          <dd>{{ remaining }}<small>ถึง {{ session.endsAt | date: 'dd/MM/yyyy HH:mm' : '+0700' }} น.</small></dd>
        </div>
      }
    </dl>

    @if (canInstall) {
      <button class="install" type="button" (click)="install()" [attr.aria-expanded]="offer() ? null : showSteps()">
        <i class="fas fa-mobile-screen-button" aria-hidden="true"></i> ติดตั้งลงโทรศัพท์
      </button>
      @if (showSteps()) {
        <ol>
          @for (step of steps; track step) {
            <li>{{ step }}</li>
          }
        </ol>
      }
    }
  `,
  styles: `
    dl { margin: 0 0 0.85rem; border-top: 1px solid rgba(124, 45, 18, 0.16); }
    dl > div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.15rem 0.75rem; padding: 0.5rem 0; border-bottom: 1px solid rgba(124, 45, 18, 0.16); font-size: 0.9375rem; }
    dt { font-weight: 400; opacity: 0.75; }
    dd { margin: 0 0 0 auto; font-weight: 600; text-align: right; font-variant-numeric: tabular-nums; }
    small { display: block; font-size: 0.875rem; font-weight: 600; color: #c2410c; }
    .install { display: flex; width: 100%; min-height: 46px; margin-bottom: 0.6rem; align-items: center; justify-content: center; gap: 0.5rem; border: 2px solid #c2410c; border-radius: 12px; background: transparent; color: #c2410c; font: inherit; font-weight: 600; cursor: pointer; }
    ol { margin: 0 0 0.75rem; padding-left: 1.25rem; font-size: 0.9375rem; line-height: 1.6; }
    :host-context(html.dark-theme) {
      dl, dl > div { border-color: rgba(253, 186, 116, 0.22); }
      small, .install { color: #fdba74; }
      .install { border-color: #fdba74; }
    }
  `,
})
export class AccountDetails {
  /** the figures are read each time the menu is opened */
  @Input() set open(isOpen: boolean) {
    this.showSteps.set(false);
    if (isOpen) this.refresh();
  }

  protected readonly offer = installOffer;
  protected readonly showSteps = signal(false);
  protected username = '';
  protected session: SessionTimes = { signedInAt: null, endsAt: null };
  protected remaining = '';
  protected steps: string[] = [];
  protected canInstall = false;

  private refresh(): void {
    try {
      this.username = JSON.parse(localStorage.getItem('userInfo') ?? '{}')?.username ?? '';
    } catch {
      this.username = '';
    }
    this.session = readSessionTimes();
    this.remaining = this.session.endsAt ? timeLeft(this.session.endsAt) : '';
    // offered on phones and tablets (or wherever the browser itself offers it), not inside the installed app
    this.canInstall = !runsAsApp() && (!!this.offer() || window.matchMedia('(pointer: coarse)').matches);
    this.steps = AccountDetails.stepsFor(navigator.userAgent, navigator.maxTouchPoints);
  }

  /** what to tap by hand, for browsers that give a page no install button of its own */
  private static stepsFor(agent: string, touchPoints: number): string[] {
    const apple = /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && touchPoints > 1);
    if (/Line\/|FBAN|FBAV|Instagram/.test(agent)) {
      return [`เปิดเว็บนี้ใน ${apple ? 'Safari' : 'Chrome'} ก่อน (ในแอปนี้ติดตั้งไม่ได้)`, 'แล้วกดปุ่มนี้อีกครั้ง'];
    }
    return apple
      ? ['กดปุ่ม แชร์ ของเบราว์เซอร์ (สี่เหลี่ยมมีลูกศรชี้ขึ้น)', 'เลือก "เพิ่มไปยังหน้าจอโฮม"', 'กด "เพิ่ม"']
      : ['กดเมนู ⋮ ของเบราว์เซอร์', 'เลือก "ติดตั้งแอป" หรือ "เพิ่มลงในหน้าจอหลัก"', 'กด "ติดตั้ง"'];
  }

  protected async install(): Promise<void> {
    const offer = this.offer();
    if (!offer) {
      this.showSteps.update((shown) => !shown);
      return;
    }
    await offer.prompt();
    await offer.userChoice;
    installOffer.set(null); // an offer can be used only once
  }
}
