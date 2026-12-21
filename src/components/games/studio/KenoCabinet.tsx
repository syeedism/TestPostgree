import './studio.css';
import { useFitScale } from './useFitScale';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Info,
  Lock,
  Play,
  Shuffle,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Zap,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { BET_STEPS } from '../../../games/studio/catalog';
import {
  KENO_BOARD_SIZES,
  KENO_DRAW_COUNT,
  KENO_MAX_PICKS,
  KenoBoardSize,
  KenoDrawResult,
  KenoMode,
  generateAutoPicks,
  getKenoGridLayout,
  getKenoPayTable,
} from '../../../games/studio/kenoEngine';
import { slotAudio } from '../../../lib/studioAudio';
import { HourDropLogo } from './HourDropLogo';
import { BrandIntro, STUDIO_INTRO_SRC } from '../../BrandIntro';
import { ParticleCanvas, ParticleCanvasHandle } from './ParticleCanvas';
import { TransformerGoldenBall } from './TransformerGoldenBall';

export interface KenoPlayConfig {
  boardSize: KenoBoardSize;
  picks: number[];
  mode: KenoMode;
}

interface KenoCabinetProps {
  balance: number;
  bet: number;
  muted: boolean;
  turbo: boolean;
  walletLabel?: string;
  onWalletToggle?: () => void;
  onBackToLobby: () => void;
  onBetChange: (bet: number) => void;
  onToggleMute: () => void;
  onToggleTurbo: () => void;
  /** Plays one round on the server (bet is taken from the wallet there). Throws a user-facing Error. */
  onPlay: (cfg: KenoPlayConfig) => Promise<KenoDrawResult>;
  /** The reveal animation is over: the wrapper shows the new wallet balance. */
  onRoundDone: () => void;
}

const AMBIENT_ORBS = [
  { left: '10%', top: '24%', size: 120, color: '#f2b824', delay: '0s' },
  { left: '88%', top: '30%', size: 140, color: '#38bdf8', delay: '1.8s' },
  { left: '18%', top: '76%', size: 110, color: '#e26a2c', delay: '2.9s' },
  { left: '80%', top: '74%', size: 125, color: '#f2b824', delay: '1.1s' },
];

export const KenoCabinet: React.FC<KenoCabinetProps> = ({
  balance,
  bet,
  muted,
  turbo,
  walletLabel,
  onWalletToggle,
  onBackToLobby,
  onBetChange,
  onToggleMute,
  onToggleTurbo,
  onPlay,
  onRoundDone,
}) => {
  const [boardSize, setBoardSize] = useState<KenoBoardSize>(40);
  const [mode, setMode] = useState<KenoMode>('standard');
  const [picks, setPicks] = useState<number[]>(() => generateAutoPicks(40, 6));
  const [isDrawing, setIsDrawing] = useState(false);

  // Live reveal state
  const [revealedBalls, setRevealedBalls] = useState<number[]>([]);
  const [revealedGolden, setRevealedGolden] = useState<number | null>(null);
  const [tfOverlay, setTfOverlay] = useState<{
    phase: 'charging' | 'reveal' | 'hit' | 'miss';
    ballNumber: number;
    multiplier: number;
    payout: number;
  } | null>(null);
  const [lastResult, setLastResult] = useState<KenoDrawResult | null>(null);
  const [lastWin, setLastWin] = useState(0);
  const [displayedWin, setDisplayedWin] = useState(0);
  const [banner, setBanner] = useState<string | null>(null);
  const [shake, setShake] = useState(false);
  const fitScale = useFitScale();
  const [showRules, setShowRules] = useState(false);
  const aliveRef = useRef(true);

  const timersRef = useRef<number[]>([]);
  const particlesRef = useRef<ParticleCanvasHandle | null>(null);
  const balanceRef = useRef(balance);
  const isDrawingRef = useRef(false);

  balanceRef.current = balance;
  isDrawingRef.current = isDrawing;

  const schedule = (fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  };
  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  useEffect(() => {
    document.body.dataset.state = 'playing';
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      clearTimers();
    };
  }, []);

  // Smooth win counter animation
  useEffect(() => {
    if (lastWin <= 0) {
      setDisplayedWin(0);
      return;
    }
    const start = performance.now();
    const dur = Math.min(540, 200 + lastWin * 1.4);
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / dur);
      setDisplayedWin(lastWin * (1 - Math.pow(1 - t, 3)));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [lastWin]);

  const layout = useMemo(() => getKenoGridLayout(boardSize), [boardSize]);
  const pickSet = useMemo(() => new Set(picks), [picks]);
  const drawnSet = useMemo(() => new Set(revealedBalls), [revealedBalls]);

  const liveTable = useMemo(
    () => getKenoPayTable(boardSize, Math.max(1, picks.length), mode),
    [boardSize, picks.length, mode]
  );

  const currentStandardHits = useMemo(
    () => revealedBalls.filter((b) => pickSet.has(b)).length,
    [revealedBalls, pickSet]
  );
  const currentGoldenHit = revealedGolden !== null && pickSet.has(revealedGolden);
  const currentDisplayMatches = currentStandardHits + (currentGoldenHit ? 1 : 0);

  const handleBoardSizeChange = (nextSize: KenoBoardSize) => {
    if (isDrawing) return;
    slotAudio.playClick();
    setBoardSize(nextSize);
    setRevealedBalls([]);
    setRevealedGolden(null);
    setTfOverlay(null);
    setLastResult(null);
    setLastWin(0);
    setBanner(null);
    // Keep valid picks or re-pick cleanly if none stay in range
    setPicks((prev) => {
      const kept = prev.filter((n) => n <= nextSize);
      return kept.length > 0 ? kept : generateAutoPicks(nextSize, Math.min(6, prev.length || 6));
    });
  };

  const handleModeChange = (nextMode: KenoMode) => {
    if (isDrawing) return;
    slotAudio.playClick();
    setMode(nextMode);
    setRevealedBalls([]);
    setRevealedGolden(null);
    setTfOverlay(null);
    setLastResult(null);
    setLastWin(0);
    setBanner(null);
  };

  const togglePick = (num: number) => {
    if (isDrawing) return;
    slotAudio.playClick();
    setRevealedBalls([]);
    setRevealedGolden(null);
    setLastResult(null);
    setBanner(null);
    setPicks((prev) => {
      if (prev.includes(num)) return prev.filter((n) => n !== num);
      if (prev.length >= KENO_MAX_PICKS) return prev;
      return [...prev, num].sort((a, b) => a - b);
    });
  };

  const handleAutoPick = () => {
    if (isDrawing) return;
    slotAudio.playClick();
    const targetCount = picks.length > 0 && picks.length <= KENO_MAX_PICKS ? picks.length : 6;
    setPicks(generateAutoPicks(boardSize, targetCount));
    setRevealedBalls([]);
    setRevealedGolden(null);
    setLastResult(null);
    setBanner(null);
  };

  const handleClear = () => {
    if (isDrawing) return;
    slotAudio.playClick();
    setPicks([]);
    setRevealedBalls([]);
    setRevealedGolden(null);
    setLastResult(null);
    setLastWin(0);
    setBanner(null);
  };

  const triggerShake = () => {
    setShake(true);
    schedule(() => setShake(false), 320);
  };

  const playDraw = useCallback(async () => {
    if (isDrawingRef.current) return;
    if (picks.length === 0) {
      setBanner('Pick at least 1 number (or tap Auto Pick)');
      return;
    }
    if (balanceRef.current < bet) {
      setBanner('Insufficient balance — lower bet or refill in Lobby');
      return;
    }

    clearTimers();
    setIsDrawing(true);
    isDrawingRef.current = true;
    setRevealedBalls([]);
    setRevealedGolden(null);
    setTfOverlay(null);
    setLastResult(null);
    setLastWin(0);
    setBanner(null);
    slotAudio.playSpinStart();

    let result: KenoDrawResult;
    try {
      result = await onPlay({ boardSize, picks, mode });
    } catch (err) {
      if (!aliveRef.current) return;
      setBanner(err instanceof Error ? err.message : 'Could not play. Try again.');
      setIsDrawing(false);
      isDrawingRef.current = false;
      return;
    }
    if (!aliveRef.current) return;
    const speed = turbo ? 0.5 : 1;
    const ballInterval = Math.round(125 * speed);

    // Phase 1: Drop 10 standard balls sequentially
    result.standardBalls.forEach((ball, idx) => {
      schedule(() => {
        const isHit = result.picks.includes(ball);
        setRevealedBalls((prev) => [...prev, ball]);
        slotAudio.playKenoBall(idx, isHit);
        if (isHit) {
          particlesRef.current?.burst('#38bdf8', '#f2b824', 12);
        }
      }, ballInterval * (idx + 1));
    });

    const afterTen = ballInterval * KENO_DRAW_COUNT + Math.round(220 * speed);

    if (mode === 'standard') {
      schedule(() => {
        setLastResult(result);
        if (result.payout > 0) {
          setLastWin(result.payout);
          if (result.multiplier >= 10) {
            slotAudio.playBigWin();
            particlesRef.current?.burst('#f2b824', '#38bdf8', 56);
            triggerShake();
          } else {
            slotAudio.playWinSmall();
            particlesRef.current?.burst('#38bdf8', '#ffffff', 24);
          }
          setBanner(`${result.standardMatches.length} Matches · ×${result.multiplier} (+$${result.payout.toFixed(2)})`);
        } else {
          setBanner(`${result.standardMatches.length} Matches — No win`);
        }
        onRoundDone();
        setIsDrawing(false);
        isDrawingRef.current = false;
      }, afterTen);
    } else {
      // Phase 2: DRAMATIC TRANSFORMER GOLDEN BALL DROP (11th ball)
      const golden = result.goldenBall!;
      schedule(() => {
        slotAudio.playTransformerCharge();
        setTfOverlay({
          phase: 'charging',
          ballNumber: golden,
          multiplier: result.multiplier,
          payout: result.payout,
        });
      }, afterTen);

      // Reveal & morph golden ball
      schedule(() => {
        setRevealedGolden(golden);
        triggerShake();
        if (result.goldenHit) {
          slotAudio.playTransformerHit();
          particlesRef.current?.burst('#f2b824', '#38bdf8', 70);
          setTfOverlay({
            phase: 'hit',
            ballNumber: golden,
            multiplier: result.multiplier,
            payout: result.payout,
          });
        } else {
          slotAudio.playGoldenMiss();
          particlesRef.current?.burst('#ef4444', '#f97316', 32);
          setTfOverlay({
            phase: 'miss',
            ballNumber: golden,
            multiplier: 0,
            payout: 0,
          });
        }
      }, afterTen + Math.round(780 * speed));

      // Clear overlay & settle round
      schedule(() => {
        setTfOverlay(null);
        setLastResult(result);
        if (result.goldenHit && result.payout > 0) {
          setLastWin(result.payout);
          if (result.multiplier >= 10) {
            slotAudio.playBigWin();
          }
          setBanner(`GOLDEN HIT #${golden}! ${result.totalMatches} Matches · ×${result.multiplier} (+$${result.payout.toFixed(2)})`);
        } else if (result.voidedByGoldenMiss) {
          setBanner(`Golden #${golden} missed — ${result.standardMatches.length} standard matches voided ($0.00)`);
        } else {
          setBanner(`Golden #${golden} missed — No payout`);
        }
        onRoundDone();
        setIsDrawing(false);
        isDrawingRef.current = false;
      }, afterTen + Math.round(2050 * speed));
    }
  }, [bet, boardSize, mode, onPlay, onRoundDone, picks, turbo]);

  // Spacebar to play
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showRules) {
        if (e.key === 'Escape') {
          setShowRules(false);
        }
        return;
      }
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        void playDraw();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [playDraw, showRules]);

  const adjustBet = (dir: -1 | 1) => {
    if (isDrawing) return;
    slotAudio.playClick();
    const idx = BET_STEPS.findIndex((b) => b >= bet);
    const cur = idx === -1 ? 4 : idx;
    onBetChange(BET_STEPS[Math.max(0, Math.min(BET_STEPS.length - 1, cur + dir))]);
  };

  // Tune tile sizing crisply for 20..70 tiles so even 70 fits cleanly inside desktop & mobile
  const tileHeightClass =
    boardSize <= 20
      ? 'h-14 sm:h-[68px] text-lg sm:text-xl'
      : boardSize <= 30
        ? 'h-12 sm:h-[58px] text-base sm:text-lg'
        : boardSize <= 40
          ? 'h-11 sm:h-[54px] text-sm sm:text-base'
          : boardSize <= 50
            ? 'h-10 sm:h-[48px] text-xs sm:text-base'
            : boardSize <= 60
              ? 'h-9 sm:h-[44px] text-xs sm:text-sm'
              : 'h-8 sm:h-[40px] text-[11px] sm:text-sm';

  return (
    <div
      className="fixed inset-0 z-[60] overflow-hidden flex flex-col select-none"
      style={{
        backgroundColor: '#090b10',
        backgroundImage:
          mode === 'bonus'
            ? 'radial-gradient(circle at 50% 38%, rgba(242,184,36,0.18) 0%, #101218 46%, #07080c 85%)'
            : 'radial-gradient(circle at 50% 38%, rgba(56,189,248,0.14) 0%, #0d1118 46%, #07080c 85%)',
      }}
    >
      {/* Lightweight radial-gradient ambient orbs */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {AMBIENT_ORBS.map((o, i) => {
          const sz = o.size * 2.6;
          return (
            <div
              key={i}
              className="absolute rounded-full anim-ambient-orb"
              style={{
                left: `calc(${o.left} - ${sz / 2}px)`,
                top: `calc(${o.top} - ${sz / 2}px)`,
                width: sz,
                height: sz,
                background: `radial-gradient(circle, ${o.color}28 0%, ${o.color}0d 42%, transparent 72%)`,
                animationDelay: o.delay,
              }}
            />
          );
        })}
        <div
          className="absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage: `linear-gradient(${mode === 'bonus' ? '#f2b824' : '#38bdf8'} 1px, transparent 1px), linear-gradient(90deg, ${mode === 'bonus' ? '#f2b824' : '#38bdf8'} 1px, transparent 1px)`,
            backgroundSize: '44px 44px',
          }}
        />
      </div>

      <BrandIntro variant="cover" src={STUDIO_INTRO_SRC} seenKey="slot:golden-keno" label="HourDrop Studio" />
      <ParticleCanvas ref={particlesRef} />

      {/* Shared Top Bar */}
      <header className="h-11 shrink-0 px-3 sm:px-5 flex items-center justify-between gap-3 border-b border-white/10 bg-black/65 z-20">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToLobby}
            aria-label="Back to lobby"
            className="h-7 px-2 rounded-lg border border-white/15 bg-white/5 hover:bg-white/12 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <HourDropLogo size={20} />
          </button>

          <div className="font-display text-lg font-extrabold text-[#f2b824] truncate">
            Golden Keno
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:inline text-xs text-slate-400 mr-1">
            {boardSize} Tiles · {mode === 'bonus' ? '10 + Golden' : '10 Balls'}
          </span>
          <button
            type="button"
            onClick={() => setShowRules(true)}
            aria-label="Open keno rules and multipliers"
            className="h-8 w-8 rounded-lg border border-white/12 bg-white/5 hover:bg-white/12 text-slate-200 flex items-center justify-center cursor-pointer"
          >
            <Info className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            className="h-8 w-8 rounded-lg border border-white/12 bg-white/5 hover:bg-white/12 text-slate-200 flex items-center justify-center cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Keno Stage */}
      <main
        ref={fitScale.stageRef}
        className={`flex-1 min-h-0 relative overflow-hidden z-10 ${
          shake ? 'anim-cabinet-shake' : ''
        }`}
      >
        <div
          ref={fitScale.fitRef}
          className="absolute inset-x-0 top-0 px-2.5 sm:px-4 flex justify-center"
          style={fitScale.style}
        >
        <div className="w-full max-w-[760px] flex flex-col gap-1.5 sm:gap-2">
          {/* Top Control Row: Title + Tile Size (20/30/40/50/60/70) + Mode Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#f2b824] leading-none">
                Golden Keno
              </h1>
              <span
                className="text-[11px] font-semibold px-2 py-0.5 rounded-md border"
                style={{
                  borderColor: mode === 'bonus' ? 'rgba(242,184,36,0.5)' : 'rgba(56,189,248,0.45)',
                  backgroundColor: mode === 'bonus' ? 'rgba(242,184,36,0.12)' : 'rgba(56,189,248,0.1)',
                  color: mode === 'bonus' ? '#fef08a' : '#7dd3fc',
                }}
              >
                {picks.length}/{KENO_MAX_PICKS} Picked
              </span>
            </div>

            {/* Standard vs Golden Ball Bonus Mode Switch */}
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#11141c] border border-white/10">
              <button
                type="button"
                data-testid="keno-mode-standard"
                disabled={isDrawing}
                onClick={() => handleModeChange('standard')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                  mode === 'standard'
                    ? 'bg-[#38bdf8] text-[#05141e]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Standard (10)
              </button>
              <button
                type="button"
                data-testid="keno-mode-bonus"
                disabled={isDrawing}
                onClick={() => handleModeChange('bonus')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                  mode === 'bonus'
                    ? 'bg-[#f2b824] text-[#140e06]'
                    : 'text-amber-300/80 hover:text-[#fef08a]'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                <span>Golden Bonus</span>
              </button>
            </div>
          </div>

          {/* Tile Size Selector (20 / 30 / 40 / 50 / 60 / 70) + Quick Pick/Clear */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#11141c] border border-white/10 overflow-x-auto">
              <span className="text-[10px] font-semibold text-slate-400 px-1.5 uppercase tracking-wider">
                Tiles
              </span>
              {KENO_BOARD_SIZES.map((sz) => (
                <button
                  key={sz}
                  type="button"
                  data-testid={`keno-size-${sz}`}
                  disabled={isDrawing}
                  onClick={() => handleBoardSizeChange(sz)}
                  className={`h-7 px-2.5 rounded-lg font-mono text-xs font-bold tabular-nums transition-colors cursor-pointer disabled:opacity-50 ${
                    boardSize === sz
                      ? mode === 'bonus'
                        ? 'bg-[#f2b824] text-[#140e06]'
                        : 'bg-[#38bdf8] text-[#05141e]'
                      : 'text-slate-300 hover:bg-white/8 hover:text-white'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="keno-autopick"
                disabled={isDrawing}
                onClick={handleAutoPick}
                className="h-8 px-3 rounded-lg border border-white/15 bg-white/6 hover:bg-white/12 text-xs font-semibold text-slate-100 flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Shuffle className="w-3.5 h-3.5 text-[#38bdf8]" />
                <span>Auto Pick</span>
              </button>
              <button
                type="button"
                data-testid="keno-clear"
                disabled={isDrawing || picks.length === 0}
                onClick={handleClear}
                className="h-8 px-2.5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/12 text-xs font-semibold text-slate-300 flex items-center gap-1 cursor-pointer disabled:opacity-35"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Clear</span>
              </button>
            </div>
          </div>

          {/* Drawn Balls Strip (10 Standard + 11th Golden Slot in Bonus Mode) */}
          <div className="rounded-xl border border-white/10 bg-[#0d1016]/90 px-2.5 py-1.5 flex items-center justify-between gap-2 overflow-x-auto">
            <div className="flex items-center gap-1 sm:gap-1.5">
              {Array.from({ length: KENO_DRAW_COUNT }, (_, idx) => {
                const ball = revealedBalls[idx];
                const isHit = ball !== undefined && pickSet.has(ball);
                return (
                  <div
                    key={idx}
                    className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full border flex items-center justify-center font-mono text-[11px] sm:text-xs font-bold tabular-nums shrink-0 transition-all ${
                      ball === undefined
                        ? 'border-white/10 bg-black/40 text-slate-600'
                        : isHit
                          ? 'border-[#38bdf8] bg-[#0ea5e9]/25 text-[#e0f2fe] anim-keno-pop shadow-[0_0_12px_rgba(56,189,248,0.45)]'
                          : 'border-white/20 bg-[#1e2430] text-slate-300 anim-keno-pop'
                    }`}
                  >
                    {ball ?? '·'}
                  </div>
                );
              })}

              {mode === 'bonus' && (
                <>
                  <span className="text-amber-400/70 font-display font-bold text-sm px-0.5">+</span>
                  <div
                    data-testid="keno-golden-slot"
                    className={`w-8 h-8 sm:w-9 sm:h-9 hex-clip flex items-center justify-center font-mono text-xs sm:text-sm font-extrabold tabular-nums shrink-0 transition-all ${
                      revealedGolden === null
                        ? 'bg-amber-500/20 text-amber-300/60'
                        : currentGoldenHit
                          ? 'bg-gradient-to-br from-[#fef08a] via-[#f59e0b] to-[#b45309] text-[#140e06] anim-keno-gold'
                          : 'bg-gradient-to-br from-[#ef4444] to-[#7f1d1d] text-white anim-keno-strike'
                    }`}
                    title="Golden Ball (must match one of your picks to win in Bonus Mode)"
                  >
                    {revealedGolden ?? '★'}
                  </div>
                </>
              )}
            </div>

            {banner ? (
              <div
                data-testid="keno-status-banner"
                className={`text-[11px] sm:text-xs font-bold whitespace-nowrap px-2 py-0.5 rounded-md ${
                  lastResult?.voidedByGoldenMiss || (lastResult && mode === 'bonus' && !lastResult.goldenHit)
                    ? 'text-[#fca5a5] bg-rose-500/15'
                    : lastWin > 0
                      ? 'text-[#fef08a] bg-amber-500/15'
                      : 'text-slate-300'
                }`}
              >
                {banner}
              </div>
            ) : mode === 'bonus' ? (
              <div className="hidden md:flex items-center gap-1 text-[11px] text-amber-300/90 whitespace-nowrap">
                <Lock className="w-3 h-3" />
                <span>Golden Ball must be picked to pay</span>
              </div>
            ) : null}
          </div>

          {/* Keno Interactive Tile Board + Transformer Golden Ball Overlay */}
          <div
            className="rounded-2xl border-2 bg-[#0d1016] p-2 sm:p-2.5 relative overflow-hidden shadow-2xl"
            style={{
              borderColor: mode === 'bonus' ? 'rgba(242,184,36,0.58)' : 'rgba(56,189,248,0.42)',
              boxShadow:
                mode === 'bonus'
                  ? '0 20px 55px -16px rgba(0,0,0,0.9), 0 0 36px -14px rgba(242,184,36,0.38)'
                  : '0 20px 55px -16px rgba(0,0,0,0.9), 0 0 36px -14px rgba(56,189,248,0.3)',
            }}
          >
            <div
              className="grid gap-1 sm:gap-1.5 relative z-10"
              style={{
                gridTemplateColumns: `repeat(${layout.cols}, minmax(0, 1fr))`,
              }}
              data-testid="keno-grid"
              data-board-size={boardSize}
              data-mode={mode}
            >
              {Array.from({ length: boardSize }, (_, idx) => {
                const num = idx + 1;
                const isPicked = pickSet.has(num);
                const isDrawn = drawnSet.has(num);
                const isGolden = revealedGolden === num;
                const isStdHit = isPicked && isDrawn;
                const isVoidedHit = isStdHit && mode === 'bonus' && revealedGolden !== null && !currentGoldenHit;

                let tileClass =
                  'border-white/10 bg-[#171c26] text-slate-300 hover:border-white/30 hover:bg-[#1e2533]';

                if (isGolden && isPicked) {
                  tileClass =
                    'border-[#fef08a] bg-gradient-to-br from-[#fef08a] via-[#f59e0b] to-[#b45309] text-[#140e06] anim-keno-gold z-20 ring-2 ring-[#fef08a]';
                } else if (isGolden && !isPicked) {
                  tileClass =
                    'border-[#ef4444] bg-gradient-to-br from-[#991b1b] to-[#450a0a] text-[#fecaca] anim-keno-strike z-20 ring-2 ring-[#ef4444]/80';
                } else if (isVoidedHit) {
                  tileClass =
                    'border-rose-400/60 bg-rose-950/60 text-rose-200 line-through opacity-85';
                } else if (isStdHit) {
                  tileClass =
                    'border-[#38bdf8] bg-gradient-to-br from-[#38bdf8] to-[#0284c7] text-[#04141f] anim-keno-hit shadow-[0_0_16px_rgba(56,189,248,0.55)] z-10';
                } else if (isDrawn) {
                  tileClass = 'border-white/8 bg-[#0b0d12] text-slate-600 anim-keno-pop';
                } else if (isPicked) {
                  tileClass =
                    mode === 'bonus'
                      ? 'border-[#f2b824] bg-[#f2b824]/22 text-[#fef08a] shadow-[inset_0_0_12px_rgba(242,184,36,0.22)]'
                      : 'border-[#f2b824] bg-[#f2b824]/20 text-[#fef08a]';
                }

                return (
                  <button
                    key={num}
                    type="button"
                    data-testid={`keno-tile-${num}`}
                    aria-pressed={isPicked}
                    disabled={isDrawing}
                    onClick={() => togglePick(num)}
                    className={`${tileHeightClass} rounded-lg border font-mono font-bold tabular-nums flex items-center justify-center relative transition-all duration-150 cursor-pointer disabled:cursor-default ${tileClass}`}
                  >
                    <span>{num}</span>
                    {isGolden && isPicked && (
                      <span className="absolute -top-1 -right-1 text-[9px] leading-none">★</span>
                    )}
                    {isVoidedHit && (
                      <Lock className="w-2.5 h-2.5 text-rose-300 absolute top-0.5 right-0.5" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Transformer Golden Ball Overlay */}
            {tfOverlay && (
              <TransformerGoldenBall
                phase={tfOverlay.phase}
                ballNumber={tfOverlay.ballNumber}
                multiplier={tfOverlay.multiplier}
                payout={tfOverlay.payout}
              />
            )}
          </div>

          {/* Live Multiplier Strip (shows exact match multipliers for current board size & mode) */}
          <div className="rounded-xl border border-white/10 bg-[#0d1016]/90 p-1.5 overflow-x-auto">
            <div className="flex items-stretch gap-1 min-w-max">
              {liveTable.map((tier) => {
                const isActive =
                  lastResult !== null
                    ? mode === 'bonus'
                      ? lastResult.goldenHit && lastResult.totalMatches === tier.matches
                      : lastResult.standardMatches.length === tier.matches
                    : (revealedBalls.length > 0 || revealedGolden !== null) &&
                      currentDisplayMatches === tier.matches;

                const isLockedBonus = mode === 'bonus' && tier.multiplier > 0;
                const displayText =
                  tier.multiplier >= 1000
                    ? `${(tier.multiplier / 1000).toFixed(tier.multiplier % 1000 === 0 ? 0 : 1)}k×`
                    : `${tier.multiplier}×`;

                return (
                  <div
                    key={tier.matches}
                    data-testid={`keno-tier-${tier.matches}`}
                    className={`flex-1 min-w-[54px] px-2 py-1 rounded-lg border text-center transition-all ${
                      isActive && tier.multiplier > 0
                        ? mode === 'bonus'
                          ? 'border-[#fef08a] bg-[#f2b824] text-[#140e06] anim-big-win'
                          : 'border-[#38bdf8] bg-[#38bdf8] text-[#05141e]'
                        : isActive
                          ? 'border-white/30 bg-white/12 text-white'
                          : isLockedBonus
                            ? 'border-amber-500/30 bg-amber-500/8 text-amber-200'
                            : 'border-white/8 bg-[#151822] text-slate-400'
                    }`}
                  >
                    <div className="font-mono text-xs font-extrabold tabular-nums leading-tight">
                      {displayText}
                    </div>
                    <div className="text-[9px] opacity-80 flex items-center justify-center gap-0.5 leading-tight mt-0.5">
                      <span>{tier.matches} Hit</span>
                      {isLockedBonus && !isActive && <Lock className="w-2.5 h-2.5" />}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        </div>
      </main>

      {/* Pinned bet bar: always on screen, never scrolls */}
      <footer className="shrink-0 px-2.5 sm:px-4 pt-1 pb-[max(8px,env(safe-area-inset-bottom))] flex justify-center z-20 bg-black/40">
        <div className="w-full max-w-[760px] flex flex-col gap-1">
          {/* Direct Under-Board Action Bar: Bet + Place Bet / Draw + Bonus + Balance */}
          <div
            className="w-full rounded-xl border border-white/15 bg-[#0e121a]/95 px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 shadow-xl"
            data-testid="keno-action-bar"
          >
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onToggleTurbo}
                aria-label={turbo ? 'Disable turbo mode' : 'Enable turbo mode'}
                className={`h-9 w-9 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                  turbo
                    ? 'border-[#38bdf8] bg-[#38bdf8]/20 text-[#38bdf8]'
                    : 'border-white/12 bg-white/5 text-slate-300 hover:bg-white/10'
                }`}
              >
                <Zap className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={isDrawing}
                onClick={() => handleModeChange(mode === 'bonus' ? 'standard' : 'bonus')}
                className={`h-9 px-2.5 rounded-lg font-display text-xs sm:text-sm font-extrabold tracking-wide flex items-center gap-1 whitespace-nowrap cursor-pointer transition-transform active:scale-95 disabled:opacity-45 ${
                  mode === 'bonus'
                    ? 'bg-[#f2b824] text-[#140e06]'
                    : 'border border-[#f2b824]/50 bg-[#f2b824]/15 text-[#fef08a]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{mode === 'bonus' ? 'GOLDEN ON' : 'BONUS'}</span>
              </button>
            </div>

            <div className="flex items-center gap-3 sm:gap-5">
              <div className="leading-tight hidden sm:block">
                <div className="text-[9px] text-slate-400">
                  {onWalletToggle ? (
                    <button type="button" onClick={onWalletToggle} disabled={isDrawing} className="underline decoration-dotted cursor-pointer">
                      BALANCE · {walletLabel}
                    </button>
                  ) : (
                    'BALANCE'
                  )}
                </div>
                <div data-testid="balance-display" className="font-mono text-xs sm:text-sm font-bold text-white tabular-nums">
                  ${balance.toFixed(2)}
                </div>
              </div>
              <div className="leading-tight min-w-[54px] hidden md:block">
                <div className="text-[9px] text-slate-400">WIN</div>
                <div
                  data-testid="win-display"
                  className="font-mono text-xs sm:text-sm font-bold tabular-nums"
                  style={{ color: displayedWin > 0 ? '#f2b824' : '#64748b' }}
                >
                  ${displayedWin.toFixed(2)}
                </div>
              </div>
              <div className="flex items-center gap-1 rounded-lg border border-white/12 bg-black/50 px-1 py-0.5">
                <button
                  type="button"
                  disabled={isDrawing || bet <= BET_STEPS[0]}
                  onClick={() => adjustBet(-1)}
                  aria-label="Decrease bet"
                  className="h-7 w-7 rounded-md bg-white/8 hover:bg-white/16 flex items-center justify-center disabled:opacity-35 cursor-pointer"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
                <div className="px-1.5 text-center leading-tight min-w-[48px]">
                  <div className="text-[8px] text-slate-400 uppercase">Bet</div>
                  <div data-testid="bet-display" className="font-mono text-xs font-bold text-white tabular-nums">
                    ${bet.toFixed(2)}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isDrawing || bet >= BET_STEPS[BET_STEPS.length - 1]}
                  onClick={() => adjustBet(1)}
                  aria-label="Increase bet"
                  className="h-7 w-7 rounded-md bg-white/8 hover:bg-white/16 flex items-center justify-center disabled:opacity-35 cursor-pointer"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <button
              type="button"
              data-testid="keno-play-button"
              disabled={isDrawing}
              onClick={playDraw}
              aria-label="Place bet and draw keno balls"
              className="flex-1 sm:flex-initial min-w-[140px] h-10 px-4 rounded-lg font-display text-lg font-extrabold tracking-wide flex items-center justify-center gap-1.5 shrink-0 transition-transform active:scale-95 disabled:opacity-60 cursor-pointer shadow-lg"
              style={{
                backgroundColor: mode === 'bonus' ? '#f2b824' : '#38bdf8',
                color: mode === 'bonus' ? '#140e06' : '#04141f',
                boxShadow:
                  mode === 'bonus'
                    ? '0 0 22px -4px rgba(242,184,36,0.65)'
                    : '0 0 22px -4px rgba(56,189,248,0.6)',
              }}
            >
              {isDrawing ? (
                <div className="h-4 w-4 rounded-full border-[2.5px] border-current border-t-transparent animate-spin" />
              ) : (
                <Play className="w-4 h-4 fill-current shrink-0" />
              )}
              <span className="whitespace-nowrap">
                {isDrawing ? 'DRAWING…' : `PLACE BET ($${bet.toFixed(2)})`}
              </span>
            </button>
          </div>
          {/* Mobile balance / win micro-strip directly below bar */}
          <div className="flex sm:hidden items-center justify-between px-1 text-[11px] font-mono">
            <span className="text-slate-400">BAL <span className="text-white font-bold">${balance.toFixed(2)}</span></span>
            <span className="text-slate-400">WIN <span className="font-bold" style={{ color: displayedWin > 0 ? '#f2b824' : '#64748b' }}>${displayedWin.toFixed(2)}</span></span>
          </div>
        </div>
      </footer>

      {/* Keno Rules & Payout Modal */}
      {showRules && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setShowRules(false)}
          role="dialog"
          aria-label="Golden Keno Rules"
        >
          <div
            className="w-full max-w-md rounded-2xl border border-white/15 bg-[#12151d] p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-extrabold text-[#f2b824]">
                Golden Keno Rules
              </h2>
              <button
                type="button"
                onClick={() => setShowRules(false)}
                aria-label="Close rules"
                className="h-8 w-8 rounded-lg bg-white/8 hover:bg-white/15 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs text-slate-300 leading-relaxed">
              <p>
                Choose a board size from <strong className="text-white">20, 30, 40, 50, 60, or 70 tiles</strong>, pick up to <strong className="text-white">10 numbers</strong>, and press Play to draw <strong className="text-white">10 balls</strong>.
              </p>
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 space-y-1">
                <div className="font-display text-sm font-extrabold text-[#fef08a] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Golden Ball Bonus Mode</span>
                </div>
                <p>
                  After the 10 standard balls land, <strong className="text-white">1 transforming Golden Ball</strong> drops.
                </p>
                <p className="text-amber-200/90">
                  • If the Golden Ball is <strong>NOT</strong> one of your chosen numbers, <strong>no winnings are paid ($0.00)</strong>.
                </p>
                <p className="text-amber-200/90">
                  • If the Golden Ball <strong>IS</strong> one of your chosen numbers, you win <strong>much higher multipliers with fewer matches</strong> (even 1 match pays!).
                </p>
              </div>
            </div>

            <div className="max-h-52 overflow-y-auto rounded-xl border border-white/10">
              <table className="w-full text-xs">
                <thead className="bg-black/40 text-slate-400">
                  <tr>
                    <th className="py-2 px-3 text-left">Matches</th>
                    <th className="py-2 px-3 text-right">Standard</th>
                    <th className="py-2 px-3 text-right text-[#f2b824]">Golden Bonus*</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6">
                  {getKenoPayTable(boardSize, Math.max(1, picks.length), 'standard').map((stdTier, i) => {
                    const bonusTier = getKenoPayTable(boardSize, Math.max(1, picks.length), 'bonus')[i];
                    return (
                      <tr key={stdTier.matches}>
                        <td className="py-1.5 px-3 font-mono text-white">{stdTier.matches}</td>
                        <td className="py-1.5 px-3 font-mono text-right text-slate-300">
                          {stdTier.multiplier}×
                        </td>
                        <td className="py-1.5 px-3 font-mono text-right font-bold text-[#fef08a]">
                          {bonusTier?.multiplier ?? 0}×
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-[10px] text-slate-500">
              *Bonus multipliers apply only when the Golden Ball matches one of your chosen tiles.
            </p>
          </div>
        </div>
      )}

    </div>
  );
};
