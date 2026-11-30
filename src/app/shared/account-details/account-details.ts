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
      @if (useProfile) {
        <!-- a plain link: Safari takes the file over and asks to download the profile -->
        <a class="install" href="assets/app/arre.mobileconfig" (click)="showSteps.set(true)">
          <i class="fas fa-mobile-screen-button" aria-hidden="true"></i> ติดตั้งลงโทรศัพท์
        </a>
      } @else {
        <button class="install" type="button" (click)="install()" [attr.aria-expanded]="offer() ? null : showSteps()">
          <i class="fas fa-mobile-screen-button" aria-hidden="true"></i> ติดตั้งลงโทรศัพท์
        </button>
      }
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
    .install { display: flex; width: 100%; min-height: 46px; margin-bottom: 0.6rem; align-items: center; justify-content: center; gap: 0.5rem; border: 2px solid #c2410c; border-radius: 12px; background: transparent; color: #c2410c; font: inherit; font-weight: 600; cursor: pointer; box-sizing: border-box; text-decoration: none; }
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
  /** iPhone / iPad in Safari: no install prompt exists there, a web-clip profile is what a button can start */
  protected useProfile = false;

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
    const device = AccountDetails.deviceOf(navigator.userAgent, navigator.maxTouchPoints);
    this.useProfile = device.apple && !device.inApp && !device.otherBrowser;
    this.steps = AccountDetails.stepsFor(device);
  }

  private static deviceOf(agent: string, touchPoints: number) {
    return {
      apple: /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && touchPoints > 1),
      inApp: /Line\/|FBAN|FBAV|Instagram/.test(agent),
      otherBrowser: /CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(agent),
    };
  }

  /** what is left to tap by hand: after the profile download, or where there is no install button */
  private static stepsFor({ apple, inApp, otherBrowser }: ReturnType<typeof AccountDetails.deviceOf>): string[] {
    if (inApp || (apple && otherBrowser)) {
      return [`เปิดเว็บนี้ใน ${apple ? 'Safari' : 'Chrome'} ก่อน (ที่นี่ติดตั้งไม่ได้)`, 'แล้วกดปุ่มนี้อีกครั้ง'];
    }
    return apple
      ? ['กด "อนุญาต" แล้วกด "ปิด"', 'เปิดแอป "การตั้งค่า" แล้วกด "ดาวน์โหลดโปรไฟล์แล้ว"', 'กด "ติดตั้ง" และใส่รหัสเครื่อง (ถ้ามีคำเตือน กด "ติดตั้ง" อีกครั้ง)']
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
