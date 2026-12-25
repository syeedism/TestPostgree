import { useEffect, useState } from 'react';
import { Timer } from 'lucide-react';
import { apiRequest } from '../lib/api';

interface PlayerTimer {
  title: string;
  message: string;
  endsAt: number;
}

/** How long "Time is up" stays on the home page after the countdown ends. */
const KEEP_AFTER_END_MS = 24 * 60 * 60 * 1000;

function countdown(ms: number): string {
  const s = Math.ceil(ms / 1000);
  const d = Math.floor(s / 86400);
  const two = (n: number) => String(n).padStart(2, '0');
  const clock = `${two(Math.floor((s % 86400) / 3600))}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`;
  return d > 0 ? `${d}d ${clock}` : clock;
}

export function PlayerTimerCard({ userId }: { userId: string }) {
  const [timer, setTimer] = useState<PlayerTimer | null>(null);
  // Server time minus device time, so a wrong phone clock does not change the countdown.
  const [skew, setSkew] = useState(0);
  const [, tick] = useState(0);

  useEffect(() => {
    let alive = true;
    const load = () => {
      apiRequest<{ timer: PlayerTimer | null; now: number }>('/api/timer/me')
        .then((r) => {
          if (!alive) return;
          setTimer(r.timer);
          setSkew(r.now - Date.now());
        })
        .catch(() => { /* keep what is shown; the next poll tries again */ });
    };
    setTimer(null);
    load();
    const poll = window.setInterval(load, 30_000);
    return () => { alive = false; window.clearInterval(poll); };
  }, [userId]);

  useEffect(() => {
    if (!timer) return;
    const id = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, [timer]);

  if (!timer) return null;
  const left = timer.endsAt - (Date.now() + skew);
  if (left < -KEEP_AFTER_END_MS) return null;

  return (
    <section className="rounded-2xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-start gap-3 min-w-0">
        <Timer className="w-5 h-5 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
        <div className="min-w-0">
          <h2 className="font-bold text-slate-900 dark:text-white break-words">{timer.title}</h2>
          <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words">{timer.message}</p>
        </div>
      </div>
      <div className="font-mono font-bold text-xl tabular-nums text-amber-700 dark:text-amber-300">
        {left > 0 ? countdown(left) : 'Time is up'}
      </div>
    </section>
  );
}
