/** Pure rules for player timers, shared by the admin routes and the assistant. */
export interface PlayerTimer {
  title: string;
  message: string;
  endsAt: number;
  createdAt: number;
}

export const MAX_TIMER_MINUTES = 30 * 24 * 60;

export function validatePlayerTimer(
  input: { title?: unknown; message?: unknown; minutes?: unknown },
  now: number
): { ok: true; timer: PlayerTimer; minutes: number } | { ok: false; error: string } {
  const title = String(input.title ?? '').trim() || 'Notice';
  const message = String(input.message ?? '').trim();
  const minutes = Math.round(Number(input.minutes));
  if (!message) return { ok: false, error: 'Write the notice the player should see.' };
  if (title.length > 60) return { ok: false, error: 'Title can be at most 60 characters.' };
  if (message.length > 300) return { ok: false, error: 'Notice can be at most 300 characters.' };
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > MAX_TIMER_MINUTES) {
    return { ok: false, error: 'Time must be from 1 minute to 30 days.' };
  }
  return { ok: true, minutes, timer: { title, message, endsAt: now + minutes * 60_000, createdAt: now } };
}
