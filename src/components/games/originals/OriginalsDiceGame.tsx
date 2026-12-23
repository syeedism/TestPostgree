import { WinFx } from './kit/WinFx';
import { useEffect, useRef, useState } from 'react';
import { Dices } from 'lucide-react';
import { apiRequest } from '../../../lib/api';
import { soundFX } from '../../../lib/sound';
import type { BetRecord, ClientUser, RainConfig, WalletType } from '../../../types';
import { calcDiceMultiplier, calcDiceWinChance, type DiceMode } from '../../../utils/payoutMath';
import { formatCryptoAmount } from '../../CryptoIcon';
import { BetControls } from '../BetControls';
import { BatchBetPanel } from '../BatchBetPanel';
import { PayoutToast } from './kit/PayoutToast';
import { gTimeout, gRaf, gNow } from '../../../lib/gameSpeed';

const ROLL_MS = 1150;

const DICE_CSS = `
.dc-cube{width:56px;height:56px;position:relative;transform-style:preserve-3d;transition:transform .7s cubic-bezier(.2,.8,.2,1.1)}
.dc-cube.dc-spin{animation:dc-tumble .9s linear infinite}
.dc-face{position:absolute;inset:0;border-radius:12px;background:linear-gradient(145deg,#fff5da,#e2b95e 55%,#a9741c);border:1px solid rgba(255,240,190,.8);box-shadow:inset 0 0 10px rgba(120,70,0,.45);display:grid;grid-template:repeat(3,1fr)/repeat(3,1fr);padding:9px;gap:2px}
.dc-pip{width:100%;height:100%;border-radius:50%;background:radial-gradient(circle at 35% 35%,#5a3a10,#1a0f03);transform:scale(.7)}
.dc-track{position:relative;height:14px;border-radius:999px;background:#1a1410;box-shadow:inset 0 2px 5px rgba(0,0,0,.8),0 0 0 1px rgba(229,169,60,.25);overflow:visible}
.dc-zone{position:absolute;top:0;bottom:0;transition:left .15s,width .15s,background .2s}
.dc-win{background:linear-gradient(180deg,#5ff0a8,#12a35f);box-shadow:0 0 14px rgba(52,211,153,.45)}
.dc-lose{background:linear-gradient(180deg,#a8362c,#5a1510)}
.dc-handle{position:absolute;top:50%;width:6px;height:28px;margin:-14px 0 0 -3px;border-radius:3px;background:linear-gradient(#fff,#d8c9a4);box-shadow:0 0 8px rgba(255,255,255,.6)}
.dc-puck{position:absolute;top:50%;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fffbe8,#f4c24d 45%,#a86a10);border:2px solid #fff3c2;box-shadow:0 4px 10px rgba(0,0,0,.6),0 0 16px rgba(244,194,77,.7);z-index:2}
.dc-puck.dc-win-p{background:radial-gradient(circle at 35% 30%,#eafff4,#4be39a 45%,#0b6b3d);border-color:#c6ffe3;box-shadow:0 4px 10px rgba(0,0,0,.6),0 0 22px rgba(52,211,153,.9)}
.dc-puck.dc-lose-p{background:radial-gradient(circle at 35% 30%,#ffe9e5,#ff7a68 45%,#7a1a10);border-color:#ffc2b8;box-shadow:0 4px 10px rgba(0,0,0,.6),0 0 22px rgba(255,90,70,.9)}
.dc-burst{position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px;border-radius:50%;background:#ffe08a;box-shadow:0 0 8px #f4c24d;pointer-events:none;animation:dc-burst .9s ease-out both}
.dc-readout{text-shadow:0 0 18px currentColor}
@keyframes dc-tumble{0%{transform:rotateX(0) rotateY(0) rotateZ(0)}100%{transform:rotateX(540deg) rotateY(720deg) rotateZ(360deg)}}
@keyframes dc-burst{from{transform:translate(0,0) scale(1);opacity:1}to{transform:translate(var(--dx),var(--dy)) scale(.2);opacity:0}}
@media (prefers-reduced-motion:reduce){.dc-cube.dc-spin,.dc-burst{animation:none!important}}
`;

const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const BURST = Array.from({ length: 14 }, (_, i) => {
  const a = (i / 14) * Math.PI * 2;
  const r = 50 + (i % 3) * 18;
  return { dx: Math.round(Math.cos(a) * r), dy: Math.round(Math.sin(a) * r * 0.6) };
});

function DiceFace({ n }: { n: number }) {
  return (
    <>
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className={PIPS[n].includes(i) ? 'dc-pip' : ''} />
      ))}
    </>
  );
}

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
        if (res.won) soundFX.winTier(res.multiplier);
        else soundFX.bust();
      } else {
        const startedAt = gNow();
        let lastBucket = -1;
        const animate = (now: number) => {
          const t = Math.min(1, (now - startedAt) / ROLL_MS);
          const e = 1 - Math.pow(1 - t, 3);
          // The puck sweeps wildly at first, then damps onto the real result.
          const swing = 46 * Math.pow(1 - e, 2) * Math.sin(t * 34);
          const wob = 14 * (1 - e) * Math.sin(t * 71 + 1.3);
          const pos = t < 1 ? Math.min(100, Math.max(0, res.roll + swing + wob)) : res.roll;
          const bucket = Math.floor(pos / 4);
          if (bucket !== lastBucket && t < 0.95) {
            lastBucket = bucket;
            soundFX.pegTick(bucket);
          }
          setDisplayRoll(Math.round(pos * 100) / 100);
          if (t < 1) {
            rafRef.current = gRaf(animate);
          } else {
            setDisplayRoll(res.roll);
          }
        };
        soundFX.diceRattle();
        rafRef.current = gRaf(animate);
        if (timerRef.current !== null) window.clearTimeout(timerRef.current);
        timerRef.current = gTimeout(() => {
          setRevealing(false);
          setLastRound(round);
          setHistory((prev) => [round, ...prev].slice(0, 12));
          if (res.won) soundFX.winTier(res.multiplier);
          else soundFX.bust();
        }, ROLL_MS + 80);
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
        <WinFx show={settled && !!lastRound?.won} trigger={lastRound} multiplier={lastRound?.multiplier ?? 1} />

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
          <style>{DICE_CSS}</style>
          <div className="flex items-center gap-5">
            <div style={{ perspective: 400 }} aria-hidden="true">
              <div
                className={`dc-cube ${busy ? 'dc-spin' : ''}`}
                style={busy ? undefined : { transform: `rotateX(${-18 + (lastRound ? (lastRound.id % 2) * 20 : 0)}deg) rotateY(${lastRound ? 28 : -20}deg)` }}
              >
                <div className="dc-face" style={{ transform: 'translateZ(28px)' }}>
                  <DiceFace n={(Math.floor(rollValue ?? 0) % 6) + 1} />
                </div>
                <div className="dc-face" style={{ transform: 'rotateY(90deg) translateZ(28px)' }}>
                  <DiceFace n={((Math.floor(rollValue ?? 0) + 1) % 6) + 1} />
                </div>
                <div className="dc-face" style={{ transform: 'rotateX(90deg) translateZ(28px)' }}>
                  <DiceFace n={((Math.floor(rollValue ?? 0) + 2) % 6) + 1} />
                </div>
                <div className="dc-face" style={{ transform: 'rotateY(180deg) translateZ(28px)' }}>
                  <DiceFace n={((Math.floor(rollValue ?? 0) + 3) % 6) + 1} />
                </div>
                <div className="dc-face" style={{ transform: 'rotateY(-90deg) translateZ(28px)' }}>
                  <DiceFace n={((Math.floor(rollValue ?? 0) + 4) % 6) + 1} />
                </div>
                <div className="dc-face" style={{ transform: 'rotateX(-90deg) translateZ(28px)' }}>
                  <DiceFace n={((Math.floor(rollValue ?? 0) + 5) % 6) + 1} />
                </div>
              </div>
            </div>
            <div
              className={`dc-readout font-mono tabular-nums text-5xl sm:text-6xl font-black transition-colors ${
                busy
                  ? 'text-[#E5A93C]'
                  : settled && lastRound
                    ? lastRound.won
                      ? 'text-emerald-300 animate-game-pop'
                      : 'text-[#ff7c6c]'
                    : 'text-[#F4F0E8]/70'
              }`}
            >
              {rollValue === null ? '—.——' : rollValue.toFixed(2)}
            </div>
          </div>

          <div className="w-full max-w-md px-1">
            <div className="flex items-center justify-between text-[11px] font-mono text-[#F4F0E8]/60 mb-2">
              <span>{mode === 'under' ? 'WIN' : 'LOSE'} · under {clampedTarget.toFixed(2)}</span>
              <span>{mode === 'over' ? 'WIN' : 'LOSE'} · over {clampedTarget.toFixed(2)}</span>
            </div>
            <div className="dc-track">
              <div className={`dc-zone ${mode === 'under' ? 'dc-win' : 'dc-lose'}`} style={{ left: 0, width: `${clampedTarget}%`, borderRadius: '999px 0 0 999px' }} />
              <div className={`dc-zone ${mode === 'over' ? 'dc-win' : 'dc-lose'}`} style={{ left: `${clampedTarget}%`, width: `${100 - clampedTarget}%`, borderRadius: '0 999px 999px 0' }} />
              <div className="dc-handle" style={{ left: `${clampedTarget}%` }} aria-hidden="true" />
              {rollValue !== null && (
                <div
                  className={`dc-puck ${settled && lastRound ? (lastRound.won ? 'dc-win-p' : 'dc-lose-p') : ''}`}
                  style={{ left: `${Math.min(100, Math.max(0, rollValue))}%` }}
                  aria-hidden="true"
                >
                  {settled && lastRound?.won && BURST.map((b, i) => (
                    <span key={`${lastRound.id}-${i}`} className="dc-burst" style={{ ['--dx' as never]: `${b.dx}px`, ['--dy' as never]: `${b.dy}px` }} />
                  ))}
                </div>
              )}
            </div>
            <div className="flex justify-between text-[10px] font-mono text-[#F4F0E8]/40 mt-2">
              <span>0.00</span>
              <span>50.00</span>
              <span>100.00</span>
            </div>
          </div>

          <div className="min-h-[28px] flex items-center justify-center">
            {busy ? (
              <span className="text-xs font-mono text-[#E5A93C]">Rolling…</span>
            ) : settled && lastRound ? (
              <><PayoutToast result={lastRound} /><div
                className={`px-3.5 py-1 rounded-xl border text-xs font-mono tabular-nums font-semibold ${
                  lastRound.won
                    ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                    : 'bg-[#D32F2F]/15 border-[#D32F2F]/50 text-[#F4F0E8]/80'
                }`}
              >
                {lastRound.won
                  ? `Won ${formatCryptoAmount(lastRound.payout, 'USDT')} USDT · ${lastRound.multiplier.toFixed(2)}x`
                  : `Missed · rolled ${lastRound.roll.toFixed(2)}`}
              </div></>
            ) : (
              <span className="text-xs text-[#F4F0E8]/60">
                Pick over or under, set your target, and roll
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-[#1A1815] border border-slate-200 dark:border-amber-500/[0.14] rounded-2xl p-3.5 sm:p-4">
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_210px] gap-3 items-end">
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

          <div className="space-y-2 order-first lg:order-none">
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
        <div className="mt-3">
          <BatchBetPanel
            kitId="dice"
            user={user}
            walletType={walletType}
            betAmount={numericBet}
            getParams={() => ({ mode, target: clampedTarget })}
            onRequireAuth={onRequireAuth}
            onUserUpdate={onUserUpdate}
            onBetCompleted={onBetCompleted}
            disabled={busy}
          />
        </div>
      </div>
    </div>
  );
}
