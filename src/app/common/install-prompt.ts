import { signal } from '@angular/core';

/** Android / desktop Chrome's offer to install the site. iPhone has no such event. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const installOffer = signal<InstallPromptEvent | null>(null);

/** Call before the app starts: the browser fires this once, often before any component exists. */
export function watchInstallOffer(): void {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault(); // keep it for our own button
    installOffer.set(event as InstallPromptEvent);
  });
  window.addEventListener('appinstalled', () => installOffer.set(null));
}

/** already opened from the home-screen icon */
export const runsAsApp = (): boolean =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
