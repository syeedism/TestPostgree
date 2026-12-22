import { useEffect, useRef, useState } from 'react';
import type { PlayingCard } from '../../../utils/extendedGameEngines';
import { PlayingCardView } from './kit/PlayingCardView';
import { gRaf, gNow } from '../../../lib/gameSpeed';

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/** Time (ms) the reveal animation of a finished server round takes, so money updates can wait for it. */
export const CARD_STEP_MS = 260;
export function cardsRevealMs(count: number): number {
  return prefersReducedMotion() ? 0 : count * CARD_STEP_MS + 450;
}
export function tickerMs(target: number): number {
  if (prefersReducedMotion()) return 0;
  return Math.round(Math.min(2200, 650 + Math.log10(Math.max(1.01, target)) * 700));
}

/** Climbs 1.00x -> target on an ease-out curve (crash-style), then settles. */
export function MultiplierTicker({
  target,
  durationMs,
  won,
  label,
}: {
  target: number;
  durationMs: number;
  won: boolean;
  label?: string;
}) {
  const [value, setValue] = useState(durationMs > 0 ? 1 : target);
  const [done, setDone] = useState(durationMs <= 0);
  const raf = useRef<number | null>(null);

  useEffect(() => {
    if (durationMs <= 0) {
      setValue(target);
      setDone(true);
      return;
    }
    setDone(false);
    const t0 = gNow();
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      // Log-space interpolation so huge multipliers still sweep smoothly.
      setValue(Math.exp(Math.log(Math.max(1, target)) * eased));
      if (p < 1) raf.current = gRaf(step);
      else {
        setValue(target);
        setDone(true);
      }
    };
    raf.current = gRaf(step);
    return () => {
      if (raf.current !== null) cancelAnimationFrame(raf.current);
    };
  }, [target, durationMs]);

  const color = !done ? 'text-amber-400' : won ? 'text-emerald-400' : 'text-rose-400';
  return (
    <div className={`text-center ${done && !won ? 'hd-shake' : ''} ${done && won ? 'hd-win-pulse' : ''}`}>
      {label && <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-1">{label}</div>}
      <div className={`text-5xl font-black font-mono tabular-nums ${color}`} aria-live="off">
        {value.toFixed(2)}x
      </div>
    </div>
  );
}

function Hand({ title, cards, total, startAt, winner }: { title: string; cards: PlayingCard[]; total: number; startAt: number; winner?: boolean }) {
  return (
    <div className="text-center">
      <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-1.5">
        {title} · {total}
      </div>
      <div className="flex gap-1.5 justify-center">
        {cards.map((c, i) => (
          <PlayingCardView key={`${c.label}-${i}`} card={c} size="md" className="hd-card-deal" delayMs={(startAt + i) * CARD_STEP_MS} winner={winner} />
        ))}
      </div>
    </div>
  );
}

/** Two hands dealt card by card (Baccarat, Blackjack). */
export function TwoHandStage({
  left,
  right,
  winnerSide,
}: {
  left: { title: string; cards: PlayingCard[]; total: number };
  right: { title: string; cards: PlayingCard[]; total: number };
  winnerSide?: 'left' | 'right' | null;
}) {
  return (
    <div className="flex justify-center gap-8 flex-wrap hd-felt-table rounded-xl p-4 w-full">
      <Hand {...left} startAt={0} winner={winnerSide === 'left'} />
      <Hand {...right} startAt={left.cards.length} winner={winnerSide === 'right'} />
    </div>
  );
}

/** Dragon vs Tiger single-card showdown. */
export function DuelStage({ dragon, tiger, winner }: { dragon: PlayingCard; tiger: PlayingCard; winner: 'dragon' | 'tiger' | 'tie' }) {
  return (
    <div className="flex justify-center gap-10 hd-felt-table-crimson rounded-xl p-4 w-full">
      {([['Dragon', dragon, 0], ['Tiger', tiger, 1]] as const).map(([name, card, i]) => (
        <div key={name} className="text-center">
          <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1.5">{name}</div>
          <PlayingCardView
            card={card}
            size="lg"
            className="hd-card-deal"
            delayMs={i * 380}
            winner={winner === name.toLowerCase()}
          />
        </div>
      ))}
    </div>
  );
}
