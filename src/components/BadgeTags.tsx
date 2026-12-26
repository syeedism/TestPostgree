import { useBadges } from '../lib/badges';

const STYLE: Record<string, [string, string]> = {
  mod: ['MOD', 'bg-emerald-500/15 border-emerald-500/45 text-emerald-700 dark:text-emerald-300'],
  support: ['SUPPORT', 'bg-sky-500/15 border-sky-500/45 text-sky-700 dark:text-sky-300'],
  streamer: ['STREAMER', 'bg-rose-500/15 border-rose-500/45 text-rose-700 dark:text-rose-300'],
  dev: ['DEV', 'bg-violet-500/15 border-violet-500/45 text-violet-700 dark:text-violet-300'],
  degen: ['DEGEN', 'bg-amber-500/15 border-amber-500/50 text-amber-700 dark:text-amber-300'],
};

export function BadgeTags({ userId }: { userId: string }) {
  const badges = useBadges(userId);
  return (
    <>
      {badges.map((b) => (
        <span key={b} className={`shrink-0 rounded border px-1 py-px text-[9px] font-bold ${STYLE[b]?.[1] ?? ''}`}>
          {STYLE[b]?.[0] ?? b}
        </span>
      ))}
    </>
  );
}
