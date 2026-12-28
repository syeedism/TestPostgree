import React, { useEffect, useRef, useState } from 'react';
import { Clock, RotateCcw, X } from 'lucide-react';
import { KENO_PAYTABLE, PLINKO_MULTIPLIERS, PLINKO_ROWS, RiskLevel } from '../../shared/payouts.ts';
import { apiRequest, ClientBet, ClientGameSession, ClientWallet, formatMoney, formatMultiplier } from '../../lib/api.ts';
import { oxAudio } from '../../lib/audio.ts';
import {
  AutoBetPanel,
  BetAmountInput,
  GameCommonProps,
  GameFrame,
  ManualAutoToggle,
  OxPrimaryButton,
  RiskSelector,
  useAutoBet,
  useSessionStats,
} from './GameFrame.tsx';

/* ============ CRASH (SMOOTH EXPONENTIAL 60FPS CURVE) ============ */
export const CrashGame: React.FC<GameCommonProps> = (props) => {
  const [betAmount, setBetAmount] = useState('1.00');
  const [autoCashout, setAutoCashout] = useState('2.00');
  const [phase, setPhase] = useState<'idle' | 'running' | 'crashed' | 'cashed'>('idle');
  const [mult, setMult] = useState(1.0);
  const [crashPoint, setCrashPoint] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<{ id: string; label: string; win: boolean }[]>([]);
  const { stats, push } = useSessionStats();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);
  const activeMultRef = useRef<number>(1);
  const runningRef = useRef(false);
  const balance = props.wallet?.balances[props.currency] ?? 0;

  const drawCurve = (currentMult: number, status: 'idle' | 'running' | 'crashed' | 'cashed') => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 4; i++) {
      const y = (h / 5) * i;
      ctx.beginPath();
      ctx.moveTo(44, y);
      ctx.lineTo(w - 16, y);
      ctx.stroke();
    }

    const padL = 48;
    const padB = 30;
    const maxT = Math.max(0.35, Math.log(Math.max(1.06, currentMult)) / 0.16);
    const maxM = Math.max(1.25, currentMult * 1.15);

    ctx.fillStyle = '#64748b';
    ctx.font = '600 11px JetBrains Mono, monospace';
    for (let i = 0; i <= 4; i++) {
      const mVal = 1 + ((maxM - 1) * i) / 4;
      const y = h - padB - ((h - padB - 20) * i) / 4;
      ctx.fillText(`${mVal.toFixed(1)}×`, 4, y + 4);
    }

    const steps = 60;
    const pts: [number, number][] = [];
    for (let i = 0; i <= steps; i++) {
      const frac = i / steps;
      const t = frac * maxT;
      const m = Math.min(currentMult, Math.exp(0.16 * t));
      const x = padL + frac * (w - padL - 28);
      const y = h - padB - ((m - 1) / (maxM - 1)) * (h - padB - 20);
      pts.push([x, y]);
    }

    if (pts.length > 1) {
      const lineColor = status === 'crashed' ? '#f04856' : status === 'cashed' ? '#10d473' : '#f7c948';
      const fillGrad = ctx.createLinearGradient(0, 0, 0, h - padB);
      fillGrad.addColorStop(0, status === 'crashed' ? 'rgba(240,72,86,0.28)' : status === 'cashed' ? 'rgba(16,212,115,0.28)' : 'rgba(247,201,72,0.26)');
      fillGrad.addColorStop(1, 'rgba(0,0,0,0)');

      ctx.beginPath();
      ctx.moveTo(pts[0][0], h - padB);
      for (const [x, y] of pts) ctx.lineTo(x, y);
      ctx.lineTo(pts[pts.length - 1][0], h - padB);
      ctx.closePath();
      ctx.fillStyle = fillGrad;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (const [x, y] of pts) ctx.lineTo(x, y);
      ctx.strokeStyle = lineColor;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.stroke();

      const [tx, ty] = pts[pts.length - 1];
      ctx.beginPath();
      ctx.arc(tx, ty, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(tx, ty, 13, 0, Math.PI * 2);
      ctx.strokeStyle = lineColor;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  };

  useEffect(() => {
    drawCurve(mult, phase);
  }, [mult, phase]);

  useEffect(() => {
    return () => {
      runningRef.current = false;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const stopLoop = () => {
    runningRef.current = false;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  const cashOutAt = async (target: number) => {
    if (!runningRef.current) return;
    stopLoop();
    try {
      const res = await apiRequest<{ session: ClientGameSession; bet?: ClientBet; wallet: ClientWallet }>('/games/session/action', {
        method: 'POST',
        body: JSON.stringify({ game: 'crash', action: 'cashout', payload: { multiplier: target } }),
      });
      props.onWalletUpdated(res.wallet);
      const cp = Number(res.session.publicState.crashPoint ?? target);
      setCrashPoint(cp);
      if (res.session.status === 'cashed_out') {
        setPhase('cashed');
        setMult(res.session.multiplier);
        if (!props.instantMode) oxAudio.win(res.session.multiplier);
      } else {
        setPhase('crashed');
        setMult(cp);
        if (!props.instantMode) oxAudio.boom();
      }
      if (res.bet) {
        props.onBetSettled(res.bet, res.wallet);
        push(res.bet);
        setHistory((h) => [{ id: res.bet!.id, label: `${cp.toFixed(2)}×`, win: res.bet!.win }, ...h.slice(0, 12)]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cashout failed.');
      setPhase('idle');
    }
  };

  const startRound = async () => {
    if (!props.signedIn) {
      props.onRequireAuth();
      return;
    }
    const amt = parseFloat(betAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Enter a valid bet amount.');
      return;
    }
    setError(null);
    setCrashPoint(null);
    if (!props.instantMode) oxAudio.bet();
    try {
      const res = await apiRequest<{ session: ClientGameSession; wallet: ClientWallet }>('/games/session/start', {
        method: 'POST',
        body: JSON.stringify({ game: 'crash', currency: props.currency, amount: amt, params: { autoCashout: parseFloat(autoCashout) || null } }),
      });
      props.onWalletUpdated(res.wallet);
      setPhase('running');
      setMult(1.0);
      activeMultRef.current = 1.0;
      startRef.current = performance.now();
      runningRef.current = true;
      const autoVal = Math.max(1.05, parseFloat(autoCashout) || 99999);

      if (props.instantMode) {
        void cashOutAt(Math.min(25, autoVal));
        return;
      }

      const tick = (now: number) => {
        if (!runningRef.current) return;
        const elapsedSec = (now - startRef.current) / 1000;
        const nextMult = Math.max(1.0, Math.floor(Math.exp(0.16 * elapsedSec) * 100) / 100);
        activeMultRef.current = nextMult;
        setMult(nextMult);
        if (nextMult >= autoVal) {
          void cashOutAt(autoVal);
          return;
        }
        if (nextMult >= 25) {
          void cashOutAt(25);
          return;
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not launch round.');
    }
  };

  return (
    <GameFrame
      meta={props.meta} error={error} history={history} instantMode={props.instantMode} onToggleInstant={props.onToggleInstant} onOpenFairness={() => props.onOpenFairness()} onBack={props.onBack} onOpenMount={props.onOpenMount} stats={stats} currency={props.currency}
      controls={
        <>
          {phase === 'running' ? (
            <OxPrimaryButton onClick={() => void cashOutAt(activeMultRef.current)} tone="green">
              Cashout {formatMoney((parseFloat(betAmount) || 0) * mult, props.currency)}
            </OxPrimaryButton>
          ) : (
            <OxPrimaryButton onClick={() => void startRound()}>Bet</OxPrimaryButton>
          )}
          <BetAmountInput value={betAmount} onChange={setBetAmount} balance={balance} currency={props.currency} disabled={phase === 'running'} />
          <div className="space-y-1">
            <label htmlFor="crash-auto" className="text-[11px] sm:text-xs text-[#9aa3b2] font-medium block">Cashout At (×)</label>
            <input
              id="crash-auto"
              type="number"
              step="0.1"
              min="1.05"
              value={autoCashout}
              disabled={phase === 'running'}
              onChange={(e) => setAutoCashout(e.target.value)}
              className="w-full px-3 h-9 rounded-xl bg-[#0f1116] border border-[#242a35] font-mono-num text-xs sm:text-sm text-white outline-none"
            />
          </div>
        </>
      }
      stage={
        <div className="relative w-full h-[210px] sm:h-[260px] lg:h-[340px]">
          <canvas ref={canvasRef} width={760} height={340} className="w-full h-full rounded-xl" />
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <div className={`font-display font-extrabold font-mono-num text-5xl sm:text-6xl drop-shadow-[0_4px_18px_rgba(0,0,0,0.85)] ${phase === 'crashed' ? 'text-[#f04856]' : phase === 'cashed' ? 'text-[#10d473]' : 'text-white'}`}>
              {mult.toFixed(2)}×
            </div>
            {phase === 'crashed' && crashPoint !== null && (
              <span className="mt-1 text-xs font-semibold text-[#fecdd3]">Crashed at {crashPoint.toFixed(2)}×</span>
            )}
            {phase === 'cashed' && (
              <span className="mt-1 text-xs font-semibold text-[#a7f3d0]">Cashed out ({crashPoint?.toFixed(2)}×)</span>
            )}
          </div>
        </div>
      }
    />
  );
};

/* ============ SLIDE (EXACT ox.mox.bet VERTICAL CARDS + PYRAMIDS + DIAMOND) ============ */
export const SlideGame: React.FC<GameCommonProps> = (props) => {
  const [betAmount, setBetAmount] = useState('1.00');
  const [lastBetAmount, setLastBetAmount] = useState('1.00');
  const [target, setTarget] = useState('2.00');
  const [busy, setBusy] = useState(false);
  const [sliding, setSliding] = useState(false);
  const [offset, setOffset] = useState(0);
  const [strip, setStrip] = useState<number[]>([39, 1.47, 1.97, 2.28, 1.1, 1.85, 3.4, 1.24, 5.2, 1.62, 2.1, 8.9, 1.3]);
  const [lastCrash, setLastCrash] = useState<{ val: number; win: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<{ id: string; label: string; win: boolean }[]>([]);
  const [showHist, setShowHist] = useState(false);
  const { stats, push } = useSessionStats();
  const balance = props.wallet?.balances[props.currency] ?? 0;

  const spinOnce = async (overrideAmt?: number): Promise<ClientBet | null> => {
    if (!props.signedIn) { props.onRequireAuth(); return null; }
    const amt = overrideAmt ?? (parseFloat(betAmount) || 0);
    if (amt > 0) setLastBetAmount(amt.toFixed(2));
    const tgt = Math.max(1.01, parseFloat(target) || 2);
    setBusy(true);
    setSliding(true);
    setError(null);
    if (!props.instantMode) oxAudio.bet();
    try {
      const res = await apiRequest<{ bet: ClientBet; wallet: ClientWallet }>('/games/bet', {
        method: 'POST',
        body: JSON.stringify({ game: 'slide', currency: props.currency, amount: amt, params: { target: tgt } }),
      });
      const cp = Number(res.bet.result.crashPoint ?? 1);
      // Put winning result right at index 18 centered under the yellow pointer
      const nextStrip = Array.from({ length: 24 }, (_, i) =>
        i === 18 ? cp : Number((1.02 + Math.pow(Math.random(), 2.6) * 16).toFixed(2)),
      );
      setStrip(nextStrip);
      setOffset(0);
      requestAnimationFrame(() => requestAnimationFrame(() => setOffset(1)));
      if (props.instantMode) {
        setLastCrash({ val: cp, win: res.bet.win });
        props.onBetSettled(res.bet, res.wallet);
        push(res.bet);
        setHistory((h) => [{ id: res.bet.id, label: `${cp.toFixed(2)}×`, win: res.bet.win }, ...h.slice(0, 12)]);
        setSliding(false);
        setBusy(false);
        return res.bet;
      }
      return await new Promise<ClientBet>((resolve) => {
        setTimeout(() => {
          setLastCrash({ val: cp, win: res.bet.win });
          props.onBetSettled(res.bet, res.wallet);
          push(res.bet);
          setHistory((h) => [{ id: res.bet.id, label: `${cp.toFixed(2)}×`, win: res.bet.win }, ...h.slice(0, 12)]);
          if (res.bet.win) oxAudio.win(res.bet.multiplier);
          else oxAudio.loss();
          setSliding(false);
          setBusy(false);
          resolve(res.bet);
        }, 880);
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Slide bet failed.');
      setSliding(false);
      setBusy(false);
      return null;
    }
  };

  const auto = useAutoBet({ betAmount, setBetAmount, currency: props.currency, turbo: props.instantMode, signedIn: props.signedIn, onRequireAuth: props.onRequireAuth, runOnce: spinOnce });

  // Card width 76px + gap 8px = 84px step; default preview shows indices 0..4 centered on index 2
  const idleCards = strip.slice(0, 5);
  const displayStrip = sliding || offset ? strip : idleCards;

  return (
    <GameFrame
      meta={props.meta} error={error} history={history} hideHistoryBar instantMode={props.instantMode} onToggleInstant={props.onToggleInstant} onOpenFairness={() => props.onOpenFairness()} onBack={props.onBack} onOpenMount={props.onOpenMount} stats={stats} currency={props.currency}
      controls={
        <>
          <OxPrimaryButton onClick={auto.mode === 'auto' ? auto.start : () => void spinOnce()} disabled={auto.mode === 'manual' && busy} tone={auto.running ? 'danger' : 'gold'}>
            {auto.mode === 'auto' ? (auto.running ? `Stop (${auto.played})` : 'Start Autoplay') : busy ? 'Sliding…' : 'Bet'}
          </OxPrimaryButton>
          <button
            type="button"
            onClick={() => setBetAmount(lastBetAmount)}
            disabled={auto.running || busy}
            className="w-full h-9 rounded-xl bg-[#272d3a] hover:bg-[#323a4a] text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
          >
            Re-Add Last Plays
          </button>
          <BetAmountInput value={betAmount} onChange={setBetAmount} balance={balance} currency={props.currency} disabled={auto.running} />
          <div className="space-y-1.5">
            <label htmlFor="slide-target" className="text-[11px] sm:text-xs text-[#9aa3b2] font-medium block">Target Multiplier</label>
            <div className="flex items-center bg-[#0f1116] border border-[#242a35] rounded-xl px-3 h-9">
              <input
                id="slide-target"
                type="number"
                step="0.1"
                min="1.01"
                value={target}
                disabled={auto.running}
                onChange={(e) => setTarget(e.target.value)}
                className="w-full min-w-0 bg-transparent font-mono-num text-xs sm:text-sm font-bold text-white outline-none"
              />
              <button
                type="button"
                onClick={() => setTarget('2.00')}
                className="text-[#7b8496] hover:text-white ml-1 cursor-pointer"
                aria-label="Reset target"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {['5', '10', '100'].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setTarget(`${val}.00`)}
                  disabled={auto.running}
                  className="h-8 rounded-lg bg-[#232833] hover:bg-[#2d3444] text-[11px] font-mono-num font-bold text-white cursor-pointer"
                >
                  {val}×
                </button>
              ))}
              <button
                type="button"
                onClick={() => setTarget('2.00')}
                disabled={auto.running}
                className="h-8 rounded-lg bg-[#232833] hover:bg-[#2d3444] text-[11px] font-bold text-white cursor-pointer"
                aria-label="Default target"
              >
                ⇄
              </button>
            </div>
          </div>
          <ManualAutoToggle mode={auto.mode} onChange={auto.setMode} disabled={auto.running} />
          {auto.mode === 'auto' && <AutoBetPanel config={auto.config} onChange={auto.setConfig} played={auto.played} running={auto.running} turbo={props.instantMode} onToggleTurbo={props.onToggleInstant} />}
        </>
      }
      stage={
        <div className="w-full max-w-md flex flex-col gap-3">
          {/* Top bar: history toggle right */}
          <div className="flex items-center justify-end min-h-[28px]">
            <button
              type="button"
              onClick={() => setShowHist((v) => !v)}
              className="p-1.5 rounded-lg bg-[#232833] text-[#9aa3b2] hover:text-white cursor-pointer"
              aria-label="Toggle slide history"
            >
              <Clock className="w-3.5 h-3.5" />
            </button>
          </div>

          {showHist && history.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
              {history.slice(0, 8).map((h) => (
                <span key={h.id} className={`px-2 py-0.5 rounded-md text-[10px] font-mono-num font-bold shrink-0 ${h.win ? 'bg-[#34d399] text-[#052e16]' : 'bg-[#252b38] text-[#cbd5e1]'}`}>
                  {h.label}
                </span>
              ))}
            </div>
          )}

          {/* Centered My Play badge */}
          <div className="flex justify-center">
            <div className="px-3.5 py-1.5 rounded-full bg-[#1e232e] border border-[#2b3242] text-[11px] font-semibold text-[#cbd5e1] flex items-center gap-1.5">
              <span>My Play</span>
              <span className="font-mono-num font-bold text-[#f28b66]">${(parseFloat(betAmount) || 0).toFixed(2)}</span>
            </div>
          </div>

          {/* Vertical cards sliding track matching screenshot */}
          <div className="relative overflow-hidden py-3">
            {sliding || offset ? (
              <div
                className="flex gap-2 items-center"
                style={{
                  transform: offset ? 'translateX(calc(50% - 1550px))' : 'translateX(0px)',
                  transition: offset && !props.instantMode ? 'transform 0.85s cubic-bezier(0.12, 0.9, 0.22, 1)' : 'none',
                }}
              >
                {displayStrip.map((val, i) => {
                  const isDiamond = val >= 2;
                  const isCenterWin = i === 18 && !sliding && lastCrash;
                  return (
                    <div
                      key={i}
                      className={`w-[76px] shrink-0 h-[126px] rounded-xl p-1.5 flex flex-col items-center justify-between border-2 transition-all ${
                        isDiamond
                          ? 'bg-gradient-to-b from-[#173645] to-[#112430] border-[#38bdf8]/65'
                          : 'bg-[#242a36] border-[#353d4f]'
                      } ${isCenterWin ? 'ring-2 ring-[#f7c948]' : ''}`}
                    >
                      <div className="flex-1 flex items-center justify-center">
                        {isDiamond ? (
                          <div className="w-8 h-8 rotate-45 rounded-[3px] bg-gradient-to-br from-[#7dd3fc] via-[#38bdf8] to-[#0284c7] shadow-[0_0_12px_rgba(56,189,248,0.5)]" />
                        ) : (
                          <svg viewBox="0 0 40 36" className="w-9 h-8" aria-hidden="true">
                            <polygon points="20,3 37,33 20,28" fill="#cbd5e1" />
                            <polygon points="20,3 3,33 20,28" fill="#94a3b8" />
                          </svg>
                        )}
                      </div>
                      <div className="w-full py-1 rounded-lg bg-[#11151d] text-center font-mono-num font-bold text-[11px] text-white">
                        {val >= 10 ? `${Math.round(val)}×` : `${val.toFixed(2)}×`}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex items-center justify-center gap-2">
                {idleCards.map((val, i) => {
                  const isDiamond = val >= 2;
                  const isMid = i === 2;
                  return (
                    <div
                      key={i}
                      className={`w-[62px] sm:w-[74px] shrink-0 h-[116px] sm:h-[126px] rounded-xl p-1.5 flex flex-col items-center justify-between border-2 ${
                        isDiamond
                          ? 'bg-gradient-to-b from-[#173645] to-[#112430] border-[#38bdf8]/65'
                          : 'bg-[#242a36] border-[#353d4f]'
                      } ${isMid ? 'scale-[1.04] border-[#94a3b8]' : 'opacity-90'}`}
                    >
                      <div className="flex-1 flex items-center justify-center">
                        {isDiamond ? (
                          <div className="w-7 h-7 sm:w-8 sm:h-8 rotate-45 rounded-[3px] bg-gradient-to-br from-[#7dd3fc] via-[#38bdf8] to-[#0284c7]" />
                        ) : (
                          <svg viewBox="0 0 40 36" className="w-8 h-7 sm:w-9 sm:h-8" aria-hidden="true">
                            <polygon points="20,3 37,33 20,28" fill="#cbd5e1" />
                            <polygon points="20,3 3,33 20,28" fill="#94a3b8" />
                          </svg>
                        )}
                      </div>
                      <div className="w-full py-1 rounded-lg bg-[#11151d] text-center font-mono-num font-bold text-[10px] sm:text-[11px] text-white">
                        {val >= 10 ? `${Math.round(val)}×` : `${val.toFixed(2)}×`}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Centered yellow upward pointer */}
            <div className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[6px] border-r-[6px] border-b-[9px] border-l-transparent border-r-transparent border-b-[#f7c948] z-10" />
          </div>

          {/* Subtle status footer */}
          <div className="flex items-center justify-between pt-2 border-t border-[#232936] text-[11px]">
            <span className="text-[#9aa3b2] font-medium">
              {sliding ? 'Sliding…' : lastCrash ? `Landed ${lastCrash.val.toFixed(2)}×` : 'Ready'}
            </span>
            {lastCrash && (
              <span className={`font-mono-num font-bold ${lastCrash.win ? 'text-[#34d399]' : 'text-[#f04856]'}`}>
                {lastCrash.win ? 'WIN' : 'MISS'}
              </span>
            )}
          </div>
        </div>
      }
    />
  );
};

/* ============ PLINKO (EXACT ox.mox.bet TEAL-MINT BUCKETS + AUTO + TURBO) ============ */
interface ActiveBall {
  path: number[];
  step: number;
  bet: ClientBet;
  wallet: ClientWallet;
  startTime: number;
}

export const PlinkoGame: React.FC<GameCommonProps> = (props) => {
  const [betAmount, setBetAmount] = useState('1.00');
  const [risk, setRisk] = useState<RiskLevel>('medium');
  const [rows, setRows] = useState<number>(16);
  const [error, setError] = useState<string | null>(null);
  const [hitBucket, setHitBucket] = useState<number | null>(null);
  const [history, setHistory] = useState<{ id: string; label: string; win: boolean }[]>([]);
  const { stats, push } = useSessionStats();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ballsRef = useRef<ActiveBall[]>([]);
  const pegFlashRef = useRef<Map<string, number>>(new Map());
  const turboRef = useRef(props.instantMode);
  turboRef.current = props.instantMode;
  const balance = props.wallet?.balances[props.currency] ?? 0;

  const mults = PLINKO_MULTIPLIERS[risk][rows];

  useEffect(() => {
    let raf = 0;
    const render = (now: number) => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);
          const topY = 18;
          const botY = h - 12;
          const gapY = (botY - topY) / rows;
          const maxCols = rows + 2;
          const gapX = Math.min(34, (w - 28) / maxCols);
          const pegR = Math.max(2.5, 5 - rows * 0.12);

          // Draw pegs with ripple flash
          for (let r = 0; r < rows; r++) {
            const count = r + 3;
            const rowW = (count - 1) * gapX;
            const startX = (w - rowW) / 2;
            const y = topY + r * gapY;
            for (let c = 0; c < count; c++) {
              const px = startX + c * gapX;
              const flashTime = pegFlashRef.current.get(`${r}-${c}`);
              if (flashTime && now - flashTime < 220) {
                const a = 1 - (now - flashTime) / 220;
                ctx.beginPath();
                ctx.arc(px, y, pegR + 7 * (1 - a), 0, Math.PI * 2);
                ctx.fillStyle = `rgba(110, 231, 183, ${a * 0.45})`;
                ctx.fill();
              }
              ctx.beginPath();
              ctx.arc(px, y, pegR, 0, Math.PI * 2);
              ctx.fillStyle = '#e5edf7';
              ctx.fill();
            }
          }

          const stepMs = turboRef.current ? 18 : 78;
          const remaining: ActiveBall[] = [];
          for (const ball of ballsRef.current) {
            const elapsed = now - ball.startTime;
            const rawStep = elapsed / stepMs;
            const s = Math.floor(rawStep);
            const frac = rawStep - s;

            if (s >= rows) {
              const bucket = Number(ball.bet.result.bucket ?? 0);
              setHitBucket(bucket);
              props.onBetSettled(ball.bet, ball.wallet);
              push(ball.bet);
              setHistory((prev) => [{ id: ball.bet.id, label: formatMultiplier(ball.bet.multiplier), win: ball.bet.win }, ...prev.slice(0, 14)]);
              if (!turboRef.current) {
                if (ball.bet.multiplier >= 1) oxAudio.win(ball.bet.multiplier);
                else oxAudio.loss();
              }
              continue;
            }

            const rightsBefore = ball.path.slice(0, s).reduce((a, b) => a + b, 0);
            if (s > ball.step) {
              ball.step = s;
              pegFlashRef.current.set(`${s}-${rightsBefore + 1}`, now);
              if (!turboRef.current) oxAudio.peg(s);
            }

            const rightsAfter = rightsBefore + ball.path[s];
            const posX = (rights: number, row: number) => w / 2 + (rights - row / 2) * gapX;
            const bx = posX(rightsBefore, s) + (posX(rightsAfter, s + 1) - posX(rightsBefore, s)) * frac;
            const bounce = Math.sin(frac * Math.PI) * -7;
            const by = topY + s * gapY + frac * gapY + bounce;

            ctx.beginPath();
            ctx.arc(bx, by, Math.max(5, 8.5 - rows * 0.14), 0, Math.PI * 2);
            ctx.fillStyle = '#f2744a';
            ctx.shadowColor = '#f2744a';
            ctx.shadowBlur = 10;
            ctx.fill();
            ctx.shadowBlur = 0;
            remaining.push(ball);
          }
          ballsRef.current = remaining;
        }
      }
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [rows]);

  const dropOnce = async (overrideAmt?: number): Promise<ClientBet | null> => {
    if (!props.signedIn) { props.onRequireAuth(); return null; }
    const amt = overrideAmt ?? parseFloat(betAmount);
    if (!Number.isFinite(amt) || amt <= 0) { setError('Enter a valid bet amount.'); return null; }
    setError(null);
    if (!turboRef.current) oxAudio.bet();
    try {
      const res = await apiRequest<{ bet: ClientBet; wallet: ClientWallet }>('/games/bet', {
        method: 'POST',
        body: JSON.stringify({ game: 'plinko', currency: props.currency, amount: amt, params: { rows, risk } }),
      });
      ballsRef.current.push({
        path: (res.bet.result.path as number[]) ?? [],
        step: -1,
        bet: res.bet,
        wallet: res.wallet,
        startTime: performance.now(),
      });
      return res.bet;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Plinko drop failed.');
      return null;
    }
  };

  const auto = useAutoBet({ betAmount, setBetAmount, currency: props.currency, turbo: props.instantMode, signedIn: props.signedIn, onRequireAuth: props.onRequireAuth, runOnce: dropOnce });

  // Exact ox.mox.bet mint-green -> teal-cyan gradient across buckets
  const bucketColor = (idx: number) => {
    const dist = Math.abs(idx - (mults.length - 1) / 2) / ((mults.length - 1) / 2);
    if (dist > 0.78) return '#86efac';
    if (dist > 0.56) return '#6ee7b7';
    if (dist > 0.36) return '#5eead4';
    if (dist > 0.18) return '#22d3ee';
    return '#06b6d4';
  };

  return (
    <GameFrame
      meta={props.meta} error={error} history={history} hideHistoryBar instantMode={props.instantMode} onToggleInstant={props.onToggleInstant} onOpenFairness={() => props.onOpenFairness()} onBack={props.onBack} onOpenMount={props.onOpenMount} stats={stats} currency={props.currency}
      controls={
        <>
          <OxPrimaryButton onClick={auto.mode === 'auto' ? auto.start : () => void dropOnce()} tone={auto.running ? 'danger' : 'gold'}>
            {auto.mode === 'auto' ? (auto.running ? `Stop Autoplay (${auto.played})` : 'Start Autoplay') : 'Bet'}
          </OxPrimaryButton>
          <BetAmountInput value={betAmount} onChange={setBetAmount} balance={balance} currency={props.currency} disabled={auto.running} />
          <div className="grid grid-cols-2 gap-2">
            <RiskSelector value={risk} onChange={setRisk} disabled={auto.running} />
            <div className="space-y-1">
              <label htmlFor="plinko-rows" className="text-[11px] sm:text-xs text-[#9aa3b2] font-medium block">Rows</label>
              <select id="plinko-rows" disabled={auto.running} value={rows} onChange={(e) => setRows(Number(e.target.value))} className="w-full px-2.5 h-9 rounded-xl bg-[#0f1116] border border-[#242a35] text-xs sm:text-sm text-white outline-none">
                {PLINKO_ROWS.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
          </div>
          <ManualAutoToggle mode={auto.mode} onChange={auto.setMode} disabled={auto.running} />
          {auto.mode === 'auto' && <AutoBetPanel config={auto.config} onChange={auto.setConfig} played={auto.played} running={auto.running} turbo={props.instantMode} onToggleTurbo={props.onToggleInstant} />}
        </>
      }
      stage={
        <div className="w-full max-w-[600px] flex flex-col items-center relative">
          <div className="w-full flex items-center justify-end gap-1 min-h-[22px] mb-1">
            {history.slice(0, 5).map((h) => (
              <span key={h.id} className={`px-1.5 py-0.5 rounded text-[10px] font-mono-num font-bold ${h.win ? 'bg-[#10d473] text-[#052e16]' : 'bg-[#202632] text-[#cbd5e1]'}`}>
                {h.label}
              </span>
            ))}
            {history.length > 0 && (
              <button type="button" onClick={() => setHistory([])} className="p-1 rounded bg-[#202632] text-[#9aa3b2] hover:text-white cursor-pointer" aria-label="Reset history">
                <RotateCcw className="w-3 h-3" />
              </button>
            )}
          </div>
          <canvas ref={canvasRef} width={580} height={300} className="w-full h-auto max-h-[270px] sm:max-h-[320px]" />
          <div className="flex gap-0.5 w-full px-1 mt-1">
            {mults.map((m, idx) => (
              <div
                key={idx}
                className={`flex-1 py-1 rounded text-center font-mono-num font-extrabold text-[8px] sm:text-[10px] text-[#06282a] transition-transform ${
                  hitBucket === idx ? 'translate-y-1 scale-110 ring-1 ring-white' : ''
                }`}
                style={{ backgroundColor: bucketColor(idx) }}
              >
                {m >= 100 ? m : m}
              </div>
            ))}
          </div>
        </div>
      }
    />
  );
};

/* ============ KENO (EXACT ox.mox.bet 8x5 GRID + ORANGE PICKS + EMERALD GEM HITS) ============ */
export const KenoGame: React.FC<GameCommonProps> = (props) => {
  const [betAmount, setBetAmount] = useState('1.00');
  const [risk, setRisk] = useState<RiskLevel>('medium');
  const [picks, setPicks] = useState<number[]>([3, 10, 15, 17, 22, 24, 30, 31, 37, 39]);
  const [drawn, setDrawn] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<{ id: string; label: string; win: boolean }[]>([]);
  const { stats, push } = useSessionStats();
  const balance = props.wallet?.balances[props.currency] ?? 0;

  const toggle = (num: number) => {
    setDrawn([]);
    setPicks((prev) => (prev.includes(num) ? prev.filter((x) => x !== num) : prev.length >= 10 ? prev : [...prev, num]));
  };

  const randomPick = () => {
    const pool = Array.from({ length: 40 }, (_, i) => i + 1);
    const chosen: number[] = [];
    for (let i = 0; i < 10; i++) {
      const idx = Math.floor(Math.random() * pool.length);
      chosen.push(pool[idx]);
      pool.splice(idx, 1);
    }
    setDrawn([]);
    setPicks(chosen.sort((a, b) => a - b));
  };

  const playOnce = async (overrideAmt?: number): Promise<ClientBet | null> => {
    if (!props.signedIn) { props.onRequireAuth(); return null; }
    if (picks.length === 0) { setError('Pick 1–10 tiles.'); return null; }
    setBusy(true);
    setError(null);
    if (!props.instantMode) oxAudio.bet();
    try {
      const res = await apiRequest<{ bet: ClientBet; wallet: ClientWallet }>('/games/bet', {
        method: 'POST',
        body: JSON.stringify({ game: 'keno', currency: props.currency, amount: overrideAmt ?? (parseFloat(betAmount) || 1), params: { picks, risk } }),
      });
      setDrawn((res.bet.result.drawn as number[]) ?? []);
      props.onBetSettled(res.bet, res.wallet);
      push(res.bet);
      setHistory((h) => [{ id: res.bet.id, label: formatMultiplier(res.bet.multiplier), win: res.bet.win }, ...h.slice(0, 12)]);
      if (!props.instantMode) {
        if (res.bet.win) oxAudio.win(res.bet.multiplier);
        else oxAudio.loss();
      }
      return res.bet;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Keno bet failed.');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const auto = useAutoBet({ betAmount, setBetAmount, currency: props.currency, turbo: props.instantMode, signedIn: props.signedIn, onRequireAuth: props.onRequireAuth, runOnce: playOnce });

  const drawSet = new Set(drawn);
  const pickSet = new Set(picks);
  const hitCount = picks.filter((p) => drawSet.has(p)).length;
  const multRow = (KENO_PAYTABLE[risk]?.[picks.length] ?? []) as number[];

  return (
    <GameFrame
      meta={props.meta} error={error} history={history} hideHistoryBar instantMode={props.instantMode} onToggleInstant={props.onToggleInstant} onOpenFairness={() => props.onOpenFairness()} onBack={props.onBack} onOpenMount={props.onOpenMount} stats={stats} currency={props.currency}
      controls={
        <>
          <OxPrimaryButton onClick={auto.mode === 'auto' ? auto.start : () => void playOnce()} disabled={(auto.mode === 'manual' && busy) || picks.length === 0} tone={auto.running ? 'danger' : 'gold'}>
            {auto.mode === 'auto' ? (auto.running ? `Stop Autoplay (${auto.played})` : 'Start Autoplay') : busy ? 'Drawing…' : 'Bet'}
          </OxPrimaryButton>
          <BetAmountInput value={betAmount} onChange={setBetAmount} balance={balance} currency={props.currency} disabled={auto.running} />
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={randomPick} disabled={auto.running || busy} className="h-9 rounded-xl bg-[#272d3a] hover:bg-[#323a4a] text-xs font-semibold text-white cursor-pointer">
              Random Pick
            </button>
            <button type="button" onClick={() => { setPicks([]); setDrawn([]); }} disabled={auto.running || busy} className="h-9 rounded-xl bg-[#272d3a] hover:bg-[#323a4a] text-xs font-semibold text-white cursor-pointer">
              Clear Table
            </button>
          </div>
          <RiskSelector value={risk} onChange={setRisk} disabled={auto.running} />
          <ManualAutoToggle mode={auto.mode} onChange={auto.setMode} disabled={auto.running} />
          {auto.mode === 'auto' && <AutoBetPanel config={auto.config} onChange={auto.setConfig} played={auto.played} running={auto.running} turbo={props.instantMode} onToggleTurbo={props.onToggleInstant} />}
        </>
      }
      stage={
        <div className="w-full max-w-lg flex flex-col gap-2.5">
          <div className="grid grid-cols-8 gap-1.5 w-full">
            {Array.from({ length: 40 }, (_, i) => {
              const num = i + 1;
              const picked = pickSet.has(num);
              const hit = picked && drawSet.has(num);
              const missedDraw = !picked && drawSet.has(num);
              return (
                <button
                  key={num}
                  type="button"
                  onClick={() => toggle(num)}
                  className={`relative overflow-hidden aspect-square rounded-lg font-mono-num font-bold text-xs sm:text-sm transition-all cursor-pointer flex items-center justify-center ${
                    hit
                      ? 'bg-[#073b29] text-white ring-2 ring-[#f2744a] shadow-[0_0_12px_rgba(16,185,129,0.5)] animate-gem-pop'
                      : picked
                        ? 'bg-[#f2744a] text-[#111318] shadow-[inset_0_-3px_0_rgba(0,0,0,0.22)]'
                        : missedDraw
                          ? 'bg-[#151820] text-[#8b95a7] border border-[#252c38]'
                          : 'bg-[#2a303c] hover:bg-[#343b49] text-white shadow-[inset_0_-2px_0_rgba(0,0,0,0.28)]'
                  }`}
                >
                  {hit ? (
                    <span className="relative flex items-center justify-center w-full h-full">
                      <span className="absolute w-7 h-7 sm:w-8 sm:h-8 rotate-45 rounded-[6px] bg-gradient-to-br from-[#34d399] via-[#10b981] to-[#047857] shadow-inner" />
                      <span className="relative z-10 text-white font-extrabold drop-shadow">{num}</span>
                    </span>
                  ) : (
                    num
                  )}
                </button>
              );
            })}
          </div>

          {multRow.length > 0 && (
            <div className="flex flex-wrap sm:flex-nowrap justify-center gap-1 pt-0.5">
              {multRow.map((m, idx) => {
                const isActive = drawn.length > 0 && hitCount === idx;
                return (
                  <div
                    key={idx}
                    className={`px-2 sm:px-1 py-1 rounded-md text-center font-mono-num text-[10px] sm:text-[9px] leading-tight border sm:flex-1 sm:min-w-0 ${
                      isActive
                        ? 'bg-[#0ea5e9]/25 border-[#38bdf8] text-white font-bold'
                        : 'bg-[#1c212c] border-[#262d3b] text-[#cbd5e1]'
                    }`}
                  >
                    <div className="font-bold truncate">{m >= 100 ? `${m}` : m.toFixed(2)}×</div>
                    <div className="text-[9px] text-[#8b95a7] flex items-center justify-center gap-0.5">
                      {idx}
                      <span className={`inline-block w-1.5 h-1.5 rounded-[2px] ${isActive ? 'bg-[#10d473]' : 'bg-[#64748b]'}`} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      }
    />
  );
};
