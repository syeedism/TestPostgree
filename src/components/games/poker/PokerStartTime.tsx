import { useEffect, useState } from 'react';
import { CalendarClock } from 'lucide-react';

export function formatPokerCountdown(ms: number): string {
  if (ms <= 0) return 'starting…';
  const total = Math.floor(ms / 1000);
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Shows "Starts <local time> · in 12:30" for scheduled tournaments. */
export function PokerStartTime({ startsAt, className = '' }: { startsAt?: string; className?: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!startsAt) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [startsAt]);
  if (!startsAt) return null;
  const at = Date.parse(startsAt);
  if (!Number.isFinite(at)) return null;
  const when = new Date(at).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  return (
    <span className={`inline-flex items-center gap-1 text-amber-400 font-medium ${className}`}>
      <CalendarClock className="w-3.5 h-3.5 shrink-0" />
      <span>{when}</span>
      <span className="font-mono tabular-nums">· {formatPokerCountdown(at - now)}</span>
    </span>
  );
}
