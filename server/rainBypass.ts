/** A rain bypass can have an end time. These are the pure rules; the server applies them on a timer. */
export const MAX_BYPASS_MINUTES = 365 * 24 * 60;

export interface BypassUser {
  rainBypassRequirements?: boolean;
  rainBypassUntil?: number;
}

/** minutes: empty or 0 = no end. */
export function setRainBypass(
  user: BypassUser,
  enabled: boolean,
  minutes: unknown,
  now: number
): string | null {
  const m = minutes === undefined || minutes === null || minutes === '' ? 0 : Math.round(Number(minutes));
  if (!Number.isFinite(m) || m < 0 || m > MAX_BYPASS_MINUTES) return 'Time must be from 1 minute to 365 days (0 = no end).';
  user.rainBypassRequirements = enabled;
  user.rainBypassUntil = enabled && m > 0 ? now + m * 60_000 : undefined;
  return null;
}

/** Turns off every bypass whose time is over and returns those users. */
export function expireRainBypasses<T extends BypassUser>(users: T[], now: number): T[] {
  const ended = users.filter((u) => u.rainBypassRequirements && u.rainBypassUntil && u.rainBypassUntil <= now);
  for (const u of ended) {
    u.rainBypassRequirements = false;
    u.rainBypassUntil = undefined;
  }
  return ended;
}
