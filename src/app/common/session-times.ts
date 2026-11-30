/** Times read from the stored tokens, for display only: the server is what actually enforces them. */
export interface SessionTimes {
  signedInAt: Date | null;
  /** when the password has to be typed again */
  endsAt: Date | null;
}

function claims(token: string | null): { iat?: number; exp?: number } {
  try {
    const body = token!.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(body.padEnd(Math.ceil(body.length / 4) * 4, '=')));
  } catch {
    return {};
  }
}

const fromSeconds = (seconds?: number): Date | null => (seconds ? new Date(seconds * 1000) : null);

/**
 * The refresh token is the sign-in itself: issued at login and never re-issued. The short access token is
 * renewed silently while it lasts, so its expiry would only alarm people.
 */
export function readSessionTimes(): SessionTimes {
  const { iat, exp } = claims(localStorage.getItem('refreshToken'));
  return { signedInAt: fromSeconds(iat), endsAt: fromSeconds(exp) };
}

export function timeLeft(until: Date, now = Date.now()): string {
  const minutes = Math.floor((until.getTime() - now) / 60_000);
  if (minutes <= 0) return 'หมดเวลาแล้ว';
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  if (days) return `ประมาณ ${days} วัน ${hours} ชม.`;
  if (hours) return `ประมาณ ${hours} ชม. ${minutes % 60} นาที`;
  return `ประมาณ ${minutes} นาที`;
}
