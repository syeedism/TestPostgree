import { useState } from 'react';
import { pokerHint } from '../../../lib/pokerHint';
import type { PokerCard } from '../../../types';

export function PokerHandHint({ hole, board }: { hole: PokerCard[]; board: PokerCard[] }) {
  const [open, setOpen] = useState(true);
  const hint = pokerHint(hole, board);
  if (!hint) return null;
  return (
    <button type="button" onClick={() => setOpen(!open)}
      className="absolute z-30 top-2 left-2 max-w-[15rem] rounded-xl border border-amber-400/50 bg-slate-950/85 px-3 py-2 text-left text-white cursor-pointer">
      {open ? (
        <>
          <span className="block text-xs font-bold text-amber-300">{hint.title}</span>
          <span className="my-1 flex gap-1" aria-label={`Strength ${hint.strength} of 5`}>
            {[1, 2, 3, 4, 5].map((i) => <i key={i} className={`h-1.5 w-6 rounded ${i <= hint.strength ? 'bg-amber-400' : 'bg-slate-700'}`} />)}
          </span>
          <span className="block text-[11px] text-slate-300">{hint.tip}</span>
        </>
      ) : <span className="text-[11px] font-semibold text-amber-300">Show hint</span>}
    </button>
  );
}
