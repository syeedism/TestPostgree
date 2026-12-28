import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatCryptoAmount } from '../../../CryptoIcon';

export interface PayoutToastResult {
  won: boolean;
  multiplier: number;
  payout: number;
  summary?: string;
}

/**
 * Win / loss notice that floats over the top of the screen. It is fixed-position and rendered in a
 * portal, so showing or hiding it can never push the game board, paytable or bet panel around.
 */
export function PayoutToast({ result, showSummary = false, holdMs = 2600 }: { result: PayoutToastResult | null; showSummary?: boolean; holdMs?: number }) {
  const [shown, setShown] = useState<PayoutToastResult | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!result) { setShown(null); return; }
    setShown(result);
    setTick((n) => n + 1);
    const id = window.setTimeout(() => setShown(null), holdMs);
    return () => window.clearTimeout(id);
  }, [result, holdMs]);

  if (!shown || typeof document === 'undefined') return null;
  const win = shown.payout > 0;
  const x = `${shown.multiplier.toFixed(2)}x`;

  return createPortal(
    <div
      key={tick}
      aria-live="polite"
      className="pointer-events-none fixed left-1/2 z-[200] w-max max-w-[min(80vw,240px)]"
      style={{ top: 'calc(env(safe-area-inset-top, 0px) + 64px)', transform: 'translateX(-50%)' }}
    >
      <style>{`
        @keyframes pt-win{0%{opacity:0;transform:translateY(-26px) scale(.7)}18%{opacity:1;transform:translateY(0) scale(1.08)}30%{transform:scale(1)}85%{opacity:1}100%{opacity:0;transform:translateY(-14px) scale(.96)}}
        @keyframes pt-lose{0%{opacity:0;transform:translateY(-18px)}16%{opacity:1;transform:translateY(0)}22%{transform:translateX(-5px)}28%{transform:translateX(4px)}34%{transform:translateX(0)}85%{opacity:1}100%{opacity:0;transform:translateY(-10px)}}
        @keyframes pt-shine{0%{transform:translateX(-120%)}100%{transform:translateX(120%)}}
      `}</style>
      <div
        className={`relative overflow-hidden rounded-xl border px-3.5 py-1.5 text-center backdrop-blur-md ${
          win
            ? 'border-emerald-300/70 bg-emerald-600/90 text-white shadow-[0_0_22px_rgba(16,185,129,.45)]'
            : 'border-rose-300/40 bg-slate-900/90 text-rose-100 shadow-[0_8px_30px_rgba(0,0,0,.55)]'
        }`}
        style={{ animation: `${win ? 'pt-win' : 'pt-lose'} ${holdMs}ms ease-out forwards` }}
      >
        {win && (
          <span aria-hidden className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/35 to-transparent" style={{ animation: 'pt-shine 900ms ease-out 150ms 1' }} />
        )}
        <div className="relative text-[9px] font-bold uppercase tracking-[0.18em] opacity-90">{win ? 'You won' : 'No win'}</div>
        <div className="relative text-lg sm:text-xl font-black font-mono tabular-nums leading-tight">
          {win ? `+${formatCryptoAmount(shown.payout, 'USDT')} USDT` : x}
        </div>
        <div className="relative text-[10px] font-mono opacity-90">
          {win ? x : 'Better luck next round'}
          {showSummary && shown.summary ? ` · ${shown.summary}` : ''}
        </div>
      </div>
    </div>,
    document.body,
  );
}
