import { useEffect, useRef, useState } from 'react';
import { Dices } from 'lucide-react';
import { apiRequest } from '../../../lib/api';
import { soundFX } from '../../../lib/sound';
import type { BetRecord, ClientUser, RainConfig, WalletType } from '../../../types';
import { calcDiceMultiplier, calcDiceWinChance, type DiceMode } from '../../../utils/payoutMath';
import { formatCryptoAmount } from '../../CryptoIcon';
import { BetControls } from '../BetControls';

const ROLL_MS = 520;

interface OriginalsDiceGameProps {
  user: ClientUser | null;
  rates: RainConfig['rates'];
  houseEdge?: number;
  walletType?: WalletType;
  onWalletTypeChange?: (w: WalletType) => void;
  onUserUpdate: (u: ClientUser) => void;
  onBetCompleted: (b: BetRecord) => void;
  onRequireAuth: () => void;
}

interface OriginalsDiceRound {
  id: number;
  roll: number;
  won: boolean;
  payout: number;
  multiplier: number;
}

/** HourDrop Originals — Dice, settled by the server with the Originals Kit dice engine. */
export function OriginalsDiceGame({
  user,
  rates,
  houseEdge = 1,
  walletType: controlledWalletType,
  onWalletTypeChange,
  onUserUpdate,
  onBetCompleted,
  onRequireAuth,
}: OriginalsDiceGameProps) {
  const [internalWalletType, setInternalWalletType] = useState<WalletType>('main');
  const walletType = controlledWalletType ?? internalWalletType;
  const setWalletType = onWalletTypeChange ?? setInternalWalletType;

  const [betAmount, setBetAmount] = useState('10.0000');
  const [mode, setMode] = useState<DiceMode>('over');
  const [target, setTarget] = useState(50.5);
  const [loading, setLoading] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const [displayRoll, setDisplayRoll] = useState<number | null>(null);
  const [lastRound, setLastRound] = useState<OriginalsDiceRound | null>(null);
  const [history, setHistory] = useState<OriginalsDiceRound[]>([]);
  const [error, setError] = useState('');
  const seqRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    []
  );

  const edgePct = Math.min(25, Math.max(0.1, Number(houseEdge) || 1));
  const clampedTarget = Math.min(98, Math.max(2, Math.round(target * 100) / 100));
  const winChance = calcDiceWinChance(clampedTarget, mode);
  const multiplier = calcDiceMultiplier(winChance, edgePct);
  const numericBet = Number(betAmount) || 0;
  const projectedPayout = numericBet * multiplier;
  const busy = loading || revealing;
  const settled = !busy && lastRound !== null;

  const handleRoll = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setError('');
    setLoading(true);
    try {
      soundFX.click();
      const res = await apiRequest<{
        roll: number;
        won: boolean;
        multiplier: number;
        payout: number;
        winChance: number;
        bet: BetRecord;
        user: ClientUser;
      }>('/api/games/originals/dice/roll', {
        method: 'POST',
        body: JSON.stringify({
          currency: 'USDT',
          walletType,
          betAmount: numericBet,
          mode,
          target: clampedTarget,
        }),
      });

      onUserUpdate(res.user);
      onBetCompleted(res.bet);

      const round: OriginalsDiceRound = {
        id: ++seqRef.current,
        roll: res.roll,
        won: res.won,
        payout: res.payout,
        multiplier: res.multiplier,
      };

      // The server has already settled; the roll animation only reveals the result.
      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      setLastRound(null);
      setRevealing(true);

      if (reduced) {
        setDisplayRoll(res.roll);
        setRevealing(false);
        setLastRound(round);
        setHistory((prev) => [round, ...prev].slice(0, 12));
        if (res.won) soundFX.win();
        else soundFX.bust();
      } else {
        const startedAt = performance.now();
        const animate = (now: number) => {
          const t = Math.min(1, (now - startedAt) / ROLL_MS);
          const jitter = t < 1 ? Math.random() * (100 - t * 60) : 0;
          setDisplayRoll(Math.min(100, Math.round((jitter + res.roll * t) * 100) / 100));
          if (t < 1) {
            rafRef.current = window.requestAnimationFrame(animate);
          } else {
            setDisplayRoll(res.roll);
          }
        };
        rafRef.current = window.requestAnimationFrame(animate);
        if (timerRef.current !== null) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => {
          setRevealing(false);
          setLastRound(round);
          setHistory((prev) => [round, ...prev].slice(0, 12));
          if (res.won) soundFX.win();
          else soundFX.bust();
        }, ROLL_MS);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Roll failed.');
    } finally {
      setLoading(false);
    }
  };

  const rollValue = displayRoll ?? lastRound?.roll ?? null;

  return (
    <div className="flex flex-col gap-3.5">
      <div
        className={`rounded-2xl border border-stone-800 bg-[#0D0C0A] p-4 sm:p-6 flex flex-col justify-between gap-5 min-h-[300px] relative overflow-hidden ${
          settled && lastRound && !lastRound.won ? 'animate-board-shake' : ''
        }`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 left-1/3 w-72 h-72 rounded-full bg-[#C84300]/20 blur-3xl animate-ambient-float"
        />

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#E5A93C] to-[#C84300] text-[#0D0C0A] flex items-center justify-center shadow-md shadow-[#E5A93C]/25">
              <Dices className="w-4 h-4" />
            </div>
            <div>
              <span className="text-xs sm:text-sm font-bold text-[#F4F0E8]">Dice</span>
              <span className="ml-2 text-[11px] font-mono text-[#F4F0E8]/60">
                {(100 - edgePct).toFixed(1)}% RTP · 0.00–100.00
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {history.length === 0 ? (
              <span className="text-[11px] font-mono text-[#F4F0E8]/50">
                Recent rolls will appear here
              </span>
            ) : (
              history.map((item) => (
                <span
                  key={item.id}
                  title={`${item.won ? 'Win' : 'Loss'} · rolled ${item.roll.toFixed(2)}`}
                  className={`px-2 py-0.5 rounded-lg text-[11px] font-mono font-semibold border ${
                    item.won
                      ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300'
                      : 'bg-[#151412] border-[#302C26] text-[#F4F0E8]/60'
                  }`}
                >
                  {item.roll.toFixed(2)}
                </span>
              ))
            )}
          </div>
        </div>

        <div className="relative z-10 flex flex-col items-center justify-center py-2 gap-4">
          <div
            className={`px-6 py-4 rounded-2xl border font-mono tabular-nums text-4xl sm:text-5xl font-bold transition-colors ${
              busy
                ? 'border-[#E5A93C]/60 bg-[#1C1A17] text-[#E5A93C]'
                : settled && lastRound
                  ? lastRound.won
                    ? 'border-emerald-400/60 bg-emerald-500/10 text-emerald-300 animate-game-pop'
                    : 'border-[#D32F2F]/60 bg-[#D32F2F]/10 text-[#F4F0E8]'
                  : 'border-[#302C26] bg-[#151412] text-[#F4F0E8]/70'
            }`}
          >
            {rollValue === null ? '—.——' : rollValue.toFixed(2)}
          </div>

          <div className="w-full max-w-md">
            <div className="flex items-center justify-between text-[11px] font-mono text-[#F4F0E8]/60 mb-1">
              <span>Roll Under {clampedTarget.toFixed(2)}</span>
              <span>
                Roll Over {clampedTarget.toFixed(2)}
              </span>
            </div>
            <div className="relative h-2.5 rounded-full bg-gradient-to-r from-[#E5A93C] via-[#C84300] to-[#D32F2F]">
              <div
                className="absolute -top-1 w-0.5 h-[18px] bg-[#F4F0E8] rounded"
                style={{ left: `${clampedTarget}%` }}
                aria-hidden="true"
              />
              {rollValue !== null && (
                <div
                  className="absolute -top-1.5 w-1.5 h-[18px] rounded-full bg-white shadow"
                  style={{ left: `calc(${Math.min(100, Math.max(0, rollValue))}% - 3px)` }}
                  aria-hidden="true"
                />
              )}
            </div>
            <div className="flex justify-between text-[10px] font-mono text-[#F4F0E8]/40 mt-1">
              <span>0.00</span>
              <span>50.00</span>
              <span>100.00</span>
            </div>
          </div>

          <div className="min-h-[28px] flex items-center justify-center">
            {busy ? (
              <span className="text-xs font-mono text-[#E5A93C]">Rolling…</span>
            ) : settled && lastRound ? (
              <div
                className={`px-3.5 py-1 rounded-xl border text-xs font-mono tabular-nums font-semibold ${
                  lastRound.won
                    ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                    : 'bg-[#D32F2F]/15 border-[#D32F2F]/50 text-[#F4F0E8]/80'
                }`}
              >
                {lastRound.won
                  ? `Won ${formatCryptoAmount(lastRound.payout, 'USDT')} USDT · ${lastRound.multiplier.toFixed(2)}x`
                  : `Missed · rolled ${lastRound.roll.toFixed(2)}`}
              </div>
            ) : (
              <span className="text-xs text-[#F4F0E8]/60">
                Pick over or under, set your target, and roll
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-[#1A1815] border border-slate-200 dark:border-amber-500/[0.14] rounded-2xl p-3.5 sm:p-4">
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_210px] gap-3.5 items-end">
          <BetControls
            user={user}
            rates={rates}
            walletType={walletType}
            setWalletType={setWalletType}
            betAmount={betAmount}
            setBetAmount={setBetAmount}
            disabled={busy}
            layout="horizontal"
          />

          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              {(['under', 'over'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={busy}
                  onClick={() => setMode(m)}
                  className={`py-2 rounded-lg border text-xs font-bold capitalize transition-colors cursor-pointer disabled:opacity-50 ${
                    mode === m
                      ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-stone-950 border-amber-400/60'
                      : 'bg-slate-50 dark:bg-[#11100E] border-slate-300 dark:border-amber-500/[0.14] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Roll {m}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_74px] gap-2 text-[10px] text-slate-600 dark:text-slate-400">
              <label className="flex flex-col gap-1">
                <span>Target {clampedTarget.toFixed(2)}</span>
                <input
                  type="range"
                  min={2}
                  max={98}
                  step={0.1}
                  disabled={busy}
                  value={clampedTarget}
                  onChange={(e) => setTarget(Number(e.target.value))}
                  className="w-full accent-amber-500 cursor-pointer"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span>Exact</span>
                <input
                  type="number"
                  min={2}
                  max={98}
                  step={0.01}
                  disabled={busy}
                  value={clampedTarget}
                  onChange={(e) => setTarget(Number(e.target.value))}
                  className="w-full bg-slate-50 dark:bg-[#11100E] border border-slate-300 dark:border-amber-500/[0.16] rounded-lg px-2 py-1 text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
              </label>
            </div>
            <div className="bg-slate-50 dark:bg-[#11100E] border border-slate-200 dark:border-amber-500/[0.14] rounded-lg px-2.5 py-1.5 text-[10px] text-slate-600 dark:text-slate-400 space-y-0.5">
              <div className="flex justify-between">
                <span>Win Chance</span>
                <span className="font-mono tabular-nums font-semibold text-amber-600 dark:text-amber-400">
                  {winChance.toFixed(2)}%
                </span>
              </div>
              <div className="flex justify-between">
                <span>Multiplier</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                  {multiplier.toFixed(2)}x
                </span>
              </div>
              <div className="flex justify-between">
                <span>Payout</span>
                <span className="font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                  {formatCryptoAmount(projectedPayout, 'USDT')}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            {error && (
              <div className="text-[11px] text-rose-700 dark:text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-lg px-2.5 py-1.5">
                {error}
              </div>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={handleRoll}
              data-auto-bet-play="true"
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-stone-950 font-bold text-xs sm:text-sm transition-all shadow-lg shadow-amber-500/25 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {busy ? 'Rolling...' : user ? 'Roll Dice' : 'Sign In to Play'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
