import { Coins, ShieldCheck } from 'lucide-react';

interface Terms {
  hostEarnsFees?: boolean;
  reqMinDepositUsd?: number;
  reqMinWagerUsd?: number;
  reqWagerWindowHours?: number;
  createdByUsername?: string;
}

/** One-line terms for a tournament: entry requirements (admin freerolls) and where entry fees go (user-hosted). */
export function PokerTerms({ t, className = '' }: { t: Terms; className?: string }) {
  const dep = Number(t.reqMinDepositUsd) || 0;
  const wag = Number(t.reqMinWagerUsd) || 0;
  if (!dep && !wag && !t.hostEarnsFees) return null;
  const hours = Number(t.reqWagerWindowHours) || 24;
  return (
    <div className={`flex flex-col gap-1 text-[11px] ${className}`}>
      {(dep > 0 || wag > 0) && (
        <span className="inline-flex items-start gap-1.5 text-sky-700 dark:text-sky-300">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            To enter:{' '}
            {dep > 0 && <b>${dep.toFixed(2)} total deposits</b>}
            {dep > 0 && wag > 0 && ' and '}
            {wag > 0 && (
              <b>
                ${wag.toFixed(2)} wagered in the last {hours >= 48 && hours % 24 === 0 ? `${hours / 24} days` : `${hours}h`}
              </b>
            )}
          </span>
        </span>
      )}
      {t.hostEarnsFees && (
        <span className="inline-flex items-start gap-1.5 text-emerald-700 dark:text-emerald-300">
          <Coins className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>Entry fees go to the host{t.createdByUsername ? ` (${t.createdByUsername})` : ''}; the prize pot is funded by the host.</span>
        </span>
      )}
    </div>
  );
}
