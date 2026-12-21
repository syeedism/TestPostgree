import './studio.css';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Info,
  Play,
  Repeat,
  Square,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { BET_STEPS } from '../../../games/studio/catalog';
import {
  createInitialArcadeGrid,
  createInitialHexBoard,
  createInitialMegawaysState,
  createInitialReactorGrid,
  createInitialVaultDisplay,
  createVaultRespinState,
} from '../../../games/studio/patterns';
import {
  DrumWinLine,
  HexCell,
  MegawaysCell,
  ReactorCell,
  ReactorModifierEvent,
  SlotDefinition,
  VaultOrb,
  VaultRespinState,
} from '../../../games/studio/types';
import { BrandIntro, STUDIO_INTRO_SRC } from '../../BrandIntro';
import { slotAudio } from '../../../lib/studioAudio';
import { gameMusic } from '../../../lib/gameMusic';
import { HourDropLogo } from './HourDropLogo';
import { ParticleCanvas, ParticleCanvasHandle } from './ParticleCanvas';
import { AutoplayModal, PaytableModal } from './SlotModals';
import type { StudioPlayResult, StudioSpinRec } from '../../../games/studio/replay';
import { ArcadeDrumBoard } from './boards/ArcadeDrumBoard';
import { HexagonalBoard } from './boards/HexagonalBoard';
import { HoldAndWinBoard } from './boards/HoldAndWinBoard';
import { MegawaysBoard } from './boards/MegawaysBoard';
import { Reactor7x7Board } from './boards/Reactor7x7Board';

interface PatternSlotCabinetProps {
  slot: SlotDefinition;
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
  /** Plays one full round on the server (bet is taken from the wallet there). Throws a user-facing Error. */
  onPlay: () => Promise<StudioPlayResult>;
  /** Called when the round animation has finished: the wrapper shows the new wallet balance. */
  onRoundDone: () => void;
}

const AMBIENT_ORBS = [
  { left: '8%', top: '20%', size: 120, delay: '0s' },
  { left: '86%', top: '28%', size: 150, delay: '1.6s' },
  { left: '16%', top: '76%', size: 100, delay: '3.1s' },
  { left: '80%', top: '72%', size: 130, delay: '2.2s' },
];

export const PatternSlotCabinet: React.FC<PatternSlotCabinetProps> = ({
  slot,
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
  // Shared controls
  const [isSpinning, setIsSpinning] = useState(false);
  const [lastWin, setLastWin] = useState(0);
  const [displayedWin, setDisplayedWin] = useState(0);
  const [banner, setBanner] = useState<string | null>(null);
  const [shake, setShake] = useState(false);
  const [bonusMode, setBonusMode] = useState(false);
  const [freeSpinsLeft, setFreeSpinsLeft] = useState(0);
  const [autoplayLeft, setAutoplayLeft] = useState(0);

  // Modals & Big Win
  const [showPaytable, setShowPaytable] = useState(false);
  const [showAutoplay, setShowAutoplay] = useState(false);
  const [bigWinOverlay, setBigWinOverlay] = useState<{
    tier: 'BIG' | 'MEGA' | 'EPIC';
    amount: number;
    mult: number;
  } | null>(null);

  // 1. Megaways state
  const [mwInit] = useState(() => createInitialMegawaysState());
  const [mwHeights, setMwHeights] = useState<number[]>(mwInit.heights);
  const [mwCols, setMwCols] = useState<MegawaysCell[][]>(mwInit.columns);
  const [mwTracker, setMwTracker] = useState<MegawaysCell[]>(mwInit.tracker);
  const [mwWays, setMwWays] = useState(() => mwInit.heights.reduce((p, h) => p * h, 1));
  const [mwMult, setMwMult] = useState(1);
  const [mwSpinCols, setMwSpinCols] = useState<boolean[]>([false, false, false, false, false, false]);
  const [mwWinMain, setMwWinMain] = useState<Set<string>>(new Set());
  const [mwWinTracker, setMwWinTracker] = useState<Set<number>>(new Set());

  // 2. Hexagonal state
  const [hexBoard, setHexBoard] = useState<HexCell[]>(() => createInitialHexBoard());
  const [hexMult, setHexMult] = useState(1);
  const [hexWinIdx, setHexWinIdx] = useState<Set<number>>(new Set());

  // 3. Hold & Win Vault state
  const [vaultInit] = useState(() => createInitialVaultDisplay());
  const [vaultBase, setVaultBase] = useState<string[]>(vaultInit.baseSymbols);
  const [vaultOrbs, setVaultOrbs] = useState<(VaultOrb | null)[]>(vaultInit.lockedOrbs);
  const [vaultHold, setVaultHold] = useState<VaultRespinState | null>(null);

  // 4. Reactor 7x7 state
  const [rxGrid, setRxGrid] = useState<ReactorCell[][]>(() => createInitialReactorGrid());
  const [rxCharge, setRxCharge] = useState(0);
  const [rxWinKeys, setRxWinKeys] = useState<Set<string>>(new Set());
  const [rxModifier, setRxModifier] = useState<ReactorModifierEvent | null>(null);

  // 5. Arcade Drum 3x3 state
  const [drGrid, setDrGrid] = useState<string[][]>(() => createInitialArcadeGrid());
  const [drMult, setDrMult] = useState(1);
  const [drSpinningCols, setDrSpinningCols] = useState<boolean[]>([false, false, false]);
  const [drDrumSpinning, setDrDrumSpinning] = useState(false);
  const [drWinLines, setDrWinLines] = useState<DrumWinLine[]>([]);
  const [drNudged, setDrNudged] = useState(false);

  const timersRef = useRef<number[]>([]);
  const particlesRef = useRef<ParticleCanvasHandle | null>(null);
  const aliveRef = useRef(true);
  const roundRef = useRef<{ res: StudioPlayResult; running: number; left: number[] } | null>(null);
  const isSpinningRef = useRef(false);
  const bonusModeRef = useRef(false);
  const freeSpinsRef = useRef(0);
  const vaultHoldRef = useRef<VaultRespinState | null>(null);
  const autoplayRef = useRef(0);

  isSpinningRef.current = isSpinning;
  bonusModeRef.current = bonusMode;
  freeSpinsRef.current = freeSpinsLeft;
  vaultHoldRef.current = vaultHold;
  autoplayRef.current = autoplayLeft;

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

  // Reset per-game state cleanly on switch
  useEffect(() => {
    clearTimers();
    setIsSpinning(false);
    isSpinningRef.current = false;
    setLastWin(0);
    setDisplayedWin(0);
    setBanner(null);
    setBonusMode(false);
    bonusModeRef.current = false;
    setFreeSpinsLeft(0);
    freeSpinsRef.current = 0;
    setAutoplayLeft(0);
    setBigWinOverlay(null);
    setVaultHold(null);
    vaultHoldRef.current = null;
    setMwWinMain(new Set());
    setMwWinTracker(new Set());
    setHexWinIdx(new Set());
    setRxWinKeys(new Set());
    setRxModifier(null);
    setRxCharge(0);
    setDrWinLines([]);
    setDrNudged(false);
    setDrDrumSpinning(false);
  }, [slot.id]);

  // Smooth win counter tick-up
  useEffect(() => {
    if (lastWin <= 0) {
      setDisplayedWin(0);
      return;
    }
    const start = performance.now();
    const dur = Math.min(580, 220 + lastWin * 1.5);
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / dur);
      setDisplayedWin(lastWin * (1 - Math.pow(1 - t, 3)));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [lastWin]);

  const triggerShake = () => {
    setShake(true);
    schedule(() => setShake(false), 320);
  };

  // ─── Round replay ───────────────────────────────────────────────
  // The server plays the whole round (base spin, free spins, hold & win respins); here we only animate it.

  const completeRound = useCallback(() => {
    const cur = roundRef.current;
    if (!cur) return;
    const { res } = cur;
    const payout = res.payout;
    const mult = res.bet > 0 ? payout / res.bet : 0;
    setLastWin(payout);
    if (mult >= 10) {
      slotAudio.playBigWin();
      particlesRef.current?.burst(slot.accent, slot.accentSecondary, 56);
      setBigWinOverlay({ tier: mult >= 50 ? 'EPIC' : mult >= 25 ? 'MEGA' : 'BIG', amount: payout, mult });
    }
    if (res.round.bonusSpins > 0) setBanner(payout > 0 ? `${slot.bonusName} Complete!` : 'Bonus Complete!');
    setBonusMode(false);
    bonusModeRef.current = false;
    setFreeSpinsLeft(0);
    freeSpinsRef.current = 0;
    if (autoplayRef.current > 0 && res.round.triggered && slot.id !== 'vault-breaker') {
      setAutoplayLeft(0);
      autoplayRef.current = 0;
    } else if (autoplayRef.current > 0) {
      const nextAuto = autoplayRef.current - 1;
      setAutoplayLeft(nextAuto);
      autoplayRef.current = nextAuto;
    }
    roundRef.current = null;
    onRoundDone();
    setIsSpinning(false);
    isSpinningRef.current = false;
  }, [onRoundDone, slot]);

  const playSpinRef = useRef<(i: number) => void>(() => {});

  const afterSpin = useCallback(
    (i: number) => {
      const cur = roundRef.current;
      if (!cur) return;
      const speed = turbo ? 0.48 : 1;
      const rec = cur.res.round.spins[i];
      const winAmt = rec.winX * cur.res.bet;
      cur.running += winAmt;
      if (winAmt > 0) {
        setLastWin(Math.min(cur.running, cur.res.payout || cur.running));
        if (winAmt / cur.res.bet < 10) {
          slotAudio.playWinSmall();
          particlesRef.current?.burst(slot.accent, '#ffffff', 20);
        }
      }
      const next = i + 1;
      if (next >= cur.res.round.spins.length) {
        schedule(() => completeRound(), Math.round(250 * speed));
        return;
      }
      const triggeredNow = rec.phase === 'base' && slot.id !== 'vault-breaker' && rec.outcome?.triggeredBonus;
      if (triggeredNow) {
        slotAudio.playBonusTrigger();
        particlesRef.current?.burst(slot.accent, slot.accentSecondary, 55);
        setBanner(`${slot.bonusName} Triggered!`);
        setAutoplayLeft(0);
        autoplayRef.current = 0;
      }
      schedule(() => playSpinRef.current(next), Math.round((triggeredNow ? 1500 : 800) * speed));
    },
    [completeRound, slot, turbo]
  );

  const playSpin = useCallback(
    (i: number) => {
      const cur = roundRef.current;
      if (!cur || !aliveRef.current) return;
      const rec: StudioSpinRec = cur.res.round.spins[i];
      const bet = cur.res.bet;
      const isBonus = rec.phase === 'bonus';
      const speed = turbo ? 0.48 : 1;
      const finish = () => afterSpin(i);

      if (isBonus && slot.id !== 'vault-breaker') {
        setBonusMode(true);
        bonusModeRef.current = true;
        const left = cur.left[i];
        setFreeSpinsLeft(left);
        freeSpinsRef.current = left;
      }
      if (i > 0) {
        setBanner(null);
        slotAudio.playSpinStart();
      }

      // ─── 1. MEGAWAYS ────────────────────────────────────────────
      if (slot.id === 'iron-megaways') {
        const out = rec.outcome;
        setMwWinMain(new Set());
        setMwWinTracker(new Set());
        setMwSpinCols([true, true, true, true, true, true]);
        if (!isBonus) setMwMult(1);

        const base = Math.round(240 * speed);
        const step = Math.round(105 * speed);
        for (let c = 0; c < 6; c++) {
          schedule(() => {
            setMwHeights((prev) => {
              const n = [...prev];
              n[c] = out.heights[c];
              return n;
            });
            setMwCols((prev) => {
              const n = prev.map((col) => [...col]);
              n[c] = out.initialColumns[c];
              return n;
            });
            if (c === 3) {
              setMwTracker(out.initialTracker);
              setMwWays(out.waysCount);
            }
            setMwSpinCols((prev) => {
              const n = [...prev];
              n[c] = false;
              return n;
            });
            slotAudio.playReelStop(c);
          }, base + c * step);
        }

        const afterStop = base + 6 * step + Math.round(120 * speed);
        schedule(() => {
          setMwWays(out.waysCount);
          if (out.reactions.length === 0) {
            finish();
            return;
          }
          const rDur = Math.round(580 * speed);
          out.reactions.forEach((rx: any, idx: number) => {
            schedule(() => {
              slotAudio.playCascadePop(idx);
              setMwCols(rx.columnsBefore);
              setMwTracker(rx.trackerBefore);
              setMwWinMain(new Set<string>(rx.winningMainKeys));
              setMwWinTracker(new Set<number>(rx.winningTrackerIndices));
              setMwMult(rx.multiplier);
              setBanner(`Avalanche ×${rx.multiplier} — $${rx.stepWin.toFixed(2)}`);
              if (idx > 0) triggerShake();
              particlesRef.current?.burst('#f2b824', '#c8372d', 18);

              schedule(() => {
                setMwWinMain(new Set());
                setMwWinTracker(new Set());
                setMwCols(rx.columnsAfter);
                setMwTracker(rx.trackerAfter);
              }, Math.round(300 * speed));
            }, idx * rDur);
          });
          schedule(finish, out.reactions.length * rDur + Math.round(180 * speed));
        }, afterStop);
        return;
      }

      // ─── 2. HEXAGONAL HONEYCOMB ─────────────────────────────────
      if (slot.id === 'solar-hive') {
        const out = rec.outcome;
        setHexWinIdx(new Set());
        setHexMult(1);

        schedule(() => {
          setHexBoard(out.initialBoard);
          slotAudio.playReelStop(2);
          if (out.steps.length === 0) {
            finish();
            return;
          }
          const sDur = Math.round(620 * speed);
          out.steps.forEach((st: any, k: number) => {
            schedule(() => {
              slotAudio.playCascadePop(k + 1);
              setHexBoard(st.boardBefore);
              setHexWinIdx(new Set<number>(st.clearedIndices));
              setHexMult(st.multiplier);
              setBanner(`Hex Burst ×${st.multiplier} — $${st.stepWin.toFixed(2)}`);
              triggerShake();
              particlesRef.current?.burst('#38bdf8', '#f2b824', 22);
              schedule(() => {
                setHexWinIdx(new Set());
                setHexBoard(st.boardAfter);
              }, Math.round(320 * speed));
            }, k * sDur);
          });
          schedule(finish, out.steps.length * sDur + Math.round(200 * speed));
        }, Math.round(380 * speed));
        return;
      }

      // ─── 3. HOLD & WIN VAULT ────────────────────────────────────
      if (slot.id === 'vault-breaker') {
        const out = rec.outcome;
        schedule(() => {
          setVaultBase(out.baseSymbols);
          setVaultOrbs(out.lockedOrbs);
          if (out.orbCount > 0) slotAudio.playCoinFlip(out.orbCount);
          else slotAudio.playReelStop(2);

          const respins = rec.respins ?? [];
          if (!out.triggeredHoldWin || respins.length === 0) {
            finish();
            return;
          }
          slotAudio.playBonusTrigger();
          triggerShake();
          particlesRef.current?.burst('#f2b824', '#10b981', 45);
          const hs = createVaultRespinState(out.lockedOrbs, bet);
          setVaultHold(hs);
          vaultHoldRef.current = hs;
          setBonusMode(true);
          bonusModeRef.current = true;
          setBanner('HOLD & WIN LOCKED — 3 RESPINS!');
          setAutoplayLeft(0);
          autoplayRef.current = 0;

          const stepDur = Math.round(900 * speed);
          respins.forEach((next, k) => {
            schedule(() => {
              slotAudio.playSpinStart();
              schedule(() => {
                setVaultHold(next);
                vaultHoldRef.current = next;
                if (next.lastNewIndices.length > 0) {
                  slotAudio.playCoinFlip(next.lastNewIndices.length);
                  triggerShake();
                  particlesRef.current?.burst('#f2b824', '#10b981', 26);
                  setBanner(
                    next.collectorIndex !== null
                      ? 'COLLECTOR DRILL SWEPT ALL ORBS!'
                      : `+${next.lastNewIndices.length} Locked — Respins Reset to 3`
                  );
                } else {
                  slotAudio.playReelStop(2);
                  setBanner(next.spinsLeft > 0 ? `${next.spinsLeft} Respins Remaining` : 'Vault Complete!');
                }
                if (!next.active && next.grandAwarded) {
                  setBanner('GRAND 1,000× JACKPOT!');
                  particlesRef.current?.burst('#f2b824', '#e879f9', 80);
                }
              }, Math.round(420 * speed));
            }, 1100 + k * stepDur);
          });
          schedule(() => {
            setVaultHold(null);
            vaultHoldRef.current = null;
            setBonusMode(false);
            bonusModeRef.current = false;
            finish();
          }, 1100 + respins.length * stepDur + Math.round(900 * speed));
        }, Math.round(450 * speed));
        return;
      }

      // ─── 4. REACTOR 7×7 MEGA-CLUSTER ────────────────────────────
      if (slot.id === 'forge-reactor') {
        const out = rec.outcome;
        setRxWinKeys(new Set());
        setRxModifier(null);
        setRxCharge(isBonus ? 8 : 0);

        schedule(() => {
          setRxGrid(out.initialGrid);
          slotAudio.playReelStop(3);
          if (out.steps.length === 0) {
            finish();
            return;
          }
          const sDur = Math.round(620 * speed);
          out.steps.forEach((st: any, k: number) => {
            schedule(() => {
              setRxGrid(st.gridBefore);
              setRxCharge(st.chargeAfter);
              if (st.modifier) {
                slotAudio.playDuelExpand();
                triggerShake();
                setRxModifier(st.modifier);
                setRxWinKeys(new Set<string>(st.modifier.affectedKeys));
                particlesRef.current?.burst('#a3e635', '#fb923c', 36);
              } else {
                slotAudio.playCascadePop(k);
                setRxModifier(null);
                setRxWinKeys(new Set<string>(st.clearedKeys));
                particlesRef.current?.burst('#fb923c', '#facc15', 16);
              }
              schedule(() => {
                setRxWinKeys(new Set());
                setRxModifier(null);
                setRxGrid(st.gridAfter);
              }, Math.round(310 * speed));
            }, k * sDur);
          });
          schedule(finish, out.steps.length * sDur + Math.round(200 * speed));
        }, Math.round(400 * speed));
        return;
      }

      // ─── 5. ARCADE 3×3 + 4TH MULTIPLIER DRUM ────────────────────
      if (slot.id === 'neon-drum') {
        const out = rec.outcome;
        setDrWinLines([]);
        setDrNudged(false);
        setDrSpinningCols([true, true, true]);
        setDrDrumSpinning(true);

        const base = Math.round(240 * speed);
        const step = Math.round(135 * speed);
        for (let c = 0; c < 3; c++) {
          schedule(() => {
            setDrGrid((prev) => {
              const n = prev.map((col) => [...col]);
              n[c] = out.grid[c];
              return n;
            });
            setDrSpinningCols((prev) => {
              const n = [...prev];
              n[c] = false;
              return n;
            });
            slotAudio.playReelStop(c);
          }, base + c * step);
        }

        schedule(() => {
          setDrDrumSpinning(false);
          setDrMult(out.drumMultiplier);
          setDrNudged(out.nudged);
          setDrWinLines(out.winLines);
          if (out.nudged) {
            slotAudio.playClawSwallow();
            triggerShake();
            setBanner(`HYPER NUDGE → ×${out.drumMultiplier}!`);
          } else if (out.drumMultiplier >= 10 && out.winLines.length > 0) {
            triggerShake();
            particlesRef.current?.burst('#e879f9', '#2dd4bf', 40);
          } else {
            slotAudio.playReelStop(4);
          }
          finish();
        }, base + 3 * step + Math.round(240 * speed));
      }
    },
    [afterSpin, slot, turbo]
  );
  playSpinRef.current = playSpin;

  const performSpin = useCallback(async () => {
    if (isSpinningRef.current) return;
    setBigWinOverlay(null);
    setIsSpinning(true);
    isSpinningRef.current = true;
    setLastWin(0);
    setBanner(null);
    slotAudio.playSpinStart();

    let res: StudioPlayResult;
    try {
      res = await onPlay();
    } catch (err) {
      if (!aliveRef.current) return;
      setAutoplayLeft(0);
      autoplayRef.current = 0;
      setBanner(err instanceof Error ? err.message : 'Could not play. Try again.');
      setIsSpinning(false);
      isSpinningRef.current = false;
      return;
    }
    if (!aliveRef.current) return;

    // Counter shown while spin i plays = bonus spins still to come, including this one.
    const shown = res.round.spins.map((_, i) => {
      let n = 0;
      for (let k = i; k < res.round.spins.length; k++) if (res.round.spins[k].phase === 'bonus') n++;
      return n;
    });
    roundRef.current = { res, running: 0, left: shown };
    playSpin(0);
  }, [onPlay, playSpin, slot]);

  // Autoplay loop
  useEffect(() => {
    if (autoplayLeft > 0 && !isSpinning && !bonusMode && !vaultHold) {
      const id = window.setTimeout(() => {
        if (autoplayRef.current > 0 && !isSpinningRef.current) performSpin();
      }, turbo ? 260 : 540);
      return () => window.clearTimeout(id);
    }
  }, [autoplayLeft, isSpinning, bonusMode, vaultHold, performSpin, turbo]);

  // Spacebar spin
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showPaytable || showAutoplay) {
        if (e.key === 'Escape') {
          setShowPaytable(false);
          setShowAutoplay(false);
        }
        return;
      }
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        if (bigWinOverlay) setBigWinOverlay(null);
        else if (autoplayRef.current > 0) setAutoplayLeft(0);
        else performSpin();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showPaytable, showAutoplay, bigWinOverlay, performSpin]);

  const adjustBet = (dir: -1 | 1) => {
    if (isSpinning || bonusMode || vaultHold) return;
    slotAudio.playClick();
    const idx = BET_STEPS.findIndex((b) => b >= bet);
    const cur = idx === -1 ? 4 : idx;
    onBetChange(BET_STEPS[Math.max(0, Math.min(BET_STEPS.length - 1, cur + dir))]);
  };

  // Fit-to-screen: shrink the board area so the bet bar never needs scrolling.
  const stageRef = useRef<HTMLElement | null>(null);
  const fitRef = useRef<HTMLDivElement | null>(null);
  const [fit, setFit] = useState({ s: 1, y: 0 });
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const content = fitRef.current;
    if (!stage || !content) return;
    const measure = () => {
      const h = stage.clientHeight;
      const nat = content.offsetHeight;
      if (!h || !nat) return;
      const s = Math.min(1, Math.max(0.4, (h - 8) / nat));
      const y = Math.max(0, (h - nat * s) / 2);
      setFit((f) => (Math.abs(f.s - s) < 0.005 && Math.abs(f.y - y) < 1 ? f : { s, y }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(stage);
    ro.observe(content);
    return () => ro.disconnect();
  }, []);

  // Bonus / hold-and-win rounds get a more driving version of the music.
  useEffect(() => {
    gameMusic.setIntensity(bonusMode || vaultHold ? 1 : 0);
    return () => gameMusic.setIntensity(0);
  }, [bonusMode, vaultHold]);

  const boardMaxWidthClass =
    slot.patternTag === 'megaways'
      ? 'max-w-[680px]'
      : slot.patternTag === 'holdnwin'
        ? 'max-w-[650px]'
        : slot.patternTag === 'hexagonal'
          ? 'max-w-[540px]'
          : 'max-w-[560px]';

  return (
    <div
      className="fixed inset-0 z-[60] overflow-hidden flex flex-col select-none"
      style={{
        backgroundColor: slot.theme.bgPrimary,
        backgroundImage: `radial-gradient(circle at 50% 42%, ${slot.theme.glowRgba} 0%, ${slot.theme.bgSecondary} 44%, ${slot.theme.bgPrimary} 84%)`,
      }}
    >
      {/* Per-Game Ambient Glow Orbs VFX (lightweight radial gradients, zero blur filter) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {AMBIENT_ORBS.map((o, i) => {
          const orbColor = i % 2 === 0 ? slot.accent : slot.accentSecondary;
          const orbSize = o.size * 2.6;
          return (
            <div
              key={i}
              className="absolute rounded-full anim-ambient-orb"
              style={{
                left: `calc(${o.left} - ${orbSize / 2}px)`,
                top: `calc(${o.top} - ${orbSize / 2}px)`,
                width: orbSize,
                height: orbSize,
                background: `radial-gradient(circle, ${orbColor}2e 0%, ${orbColor}10 42%, transparent 72%)`,
                animationDelay: o.delay,
              }}
            />
          );
        })}
        <div
          className="absolute inset-0 opacity-[0.045]"
          style={{
            backgroundImage: `linear-gradient(${slot.accent} 1px, transparent 1px), linear-gradient(90deg, ${slot.accent} 1px, transparent 1px)`,
            backgroundSize: '44px 44px',
          }}
        />
      </div>

      <BrandIntro variant="cover" src={STUDIO_INTRO_SRC} seenKey={`slot:${slot.id}`} label="HourDrop Studio" />
      <ParticleCanvas ref={particlesRef} />

      {/* Compact Top Bar with Furnished Animated HourDrop Crest */}
      <header className="h-11 shrink-0 px-3 sm:px-5 flex items-center justify-between gap-4 border-b border-white/10 bg-black/60 z-20">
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

          <div className="font-display text-lg font-extrabold text-white truncate">
            {slot.title}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:inline text-xs text-slate-400 mr-2">
            {slot.gridLabel}
          </span>
          <button
            type="button"
            onClick={() => setShowPaytable(true)}
            aria-label="Open paytable and rules"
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

      {/* Main Dynamic Pattern Stage */}
      <main
        ref={stageRef}
        className={`flex-1 min-h-0 relative overflow-hidden z-10 ${
          shake ? 'anim-cabinet-shake' : ''
        }`}
      >
        <div
          ref={fitRef}
          className="absolute inset-x-0 top-0 px-3 flex justify-center"
          style={{ transform: `translateY(${fit.y}px) scale(${fit.s})`, transformOrigin: 'top center' }}
        >
        <div className={`w-full ${boardMaxWidthClass} flex flex-col items-center gap-2`}>
          <div className="w-full flex items-baseline justify-between px-1">
            <div className="flex items-baseline gap-2.5 min-w-0">
              <h1
                className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight leading-none truncate"
                style={{ color: slot.accent }}
              >
                {slot.title}
              </h1>
              <span className="hidden sm:inline text-xs text-slate-400">
                {slot.mechanicName}
              </span>
            </div>
            {bonusMode && slot.id !== 'vault-breaker' ? (
              <span className="font-mono text-xs sm:text-sm font-bold tabular-nums" style={{ color: slot.accent }}>
                Free Spins: {freeSpinsLeft}
              </span>
            ) : (
              <span className="text-xs text-slate-400 whitespace-nowrap">Max {slot.maxWinLabel}</span>
            )}
          </div>

          {/* Route to Dedicated Pattern Board */}
        {slot.patternTag === 'megaways' && (
          <MegawaysBoard
            slot={slot}
            heights={mwHeights}
            columns={mwCols}
            tracker={mwTracker}
            waysCount={mwWays}
            multiplier={mwMult}
            spinningCols={mwSpinCols}
            winMainKeys={mwWinMain}
            winTrackerIndices={mwWinTracker}
            reactionBanner={banner}
          />
        )}
        {slot.patternTag === 'hexagonal' && (
          <HexagonalBoard
            slot={slot}
            board={hexBoard}
            multiplier={hexMult}
            isSpinning={isSpinning && hexWinIdx.size === 0}
            winIndices={hexWinIdx}
            reactionBanner={banner}
          />
        )}
        {slot.patternTag === 'holdnwin' && (
          <HoldAndWinBoard
            slot={slot}
            bet={bet}
            baseSymbols={vaultBase}
            orbs={vaultOrbs}
            holdState={vaultHold}
            spinningCells={isSpinning}
            banner={banner}
          />
        )}
        {slot.patternTag === 'reactor' && (
          <Reactor7x7Board
            slot={slot}
            grid={rxGrid}
            charge={rxCharge}
            isSpinning={isSpinning && rxWinKeys.size === 0}
            winKeys={rxWinKeys}
            activeModifier={rxModifier}
          />
        )}
        {slot.patternTag === 'drum' && (
          <ArcadeDrumBoard
            slot={slot}
            grid={drGrid}
            drumMultiplier={drMult}
            drumSpinning={drDrumSpinning}
            spinningCols={drSpinningCols}
            winLines={drWinLines}
            nudged={drNudged}
          />
        )}
        </div>
        </div>
      </main>

      {/* Pinned bet bar: always on screen, never scrolls */}
      <footer className="shrink-0 px-3 pt-1 pb-[max(8px,env(safe-area-inset-bottom))] flex justify-center z-20 bg-black/40">
        <div className={`w-full ${boardMaxWidthClass} flex flex-col items-center gap-1`}>
          {/* Direct Under-Board Action Bar — Pixel-Aligned to Board Width */}
          <div
            className="w-full rounded-xl border border-white/15 bg-[#0e121a]/95 px-2 py-1.5 flex items-center justify-between gap-1.5 shadow-xl"
            data-testid="slot-action-bar"
          >
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onToggleTurbo}
                aria-label={turbo ? 'Disable turbo mode' : 'Enable turbo mode'}
                className={`h-9 w-8 sm:w-9 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                  turbo
                    ? 'border-[#38bdf8] bg-[#38bdf8]/20 text-[#38bdf8]'
                    : 'border-white/12 bg-white/5 text-slate-300 hover:bg-white/10'
                }`}
              >
                <Zap className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
              <button
                type="button"
                disabled={bonusMode || Boolean(vaultHold)}
                onClick={() => {
                  if (autoplayLeft > 0) setAutoplayLeft(0);
                  else setShowAutoplay(true);
                }}
                aria-label={autoplayLeft > 0 ? 'Stop autoplay' : 'Open autoplay settings'}
                className={`h-9 px-2 rounded-lg border flex items-center gap-1 text-xs font-bold transition-colors disabled:opacity-40 cursor-pointer ${
                  autoplayLeft > 0
                    ? 'border-rose-400 bg-rose-500/20 text-rose-300'
                    : 'border-white/12 bg-white/5 text-slate-300 hover:bg-white/10'
                }`}
              >
                {autoplayLeft > 0 ? (
                  <>
                    <Square className="w-3 h-3 fill-current" />
                    <span className="font-mono tabular-nums">{autoplayLeft}</span>
                  </>
                ) : (
                  <Repeat className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <div className="leading-tight hidden sm:block">
                <div className="text-[8px] text-slate-400 uppercase">
                  {onWalletToggle ? (
                    <button type="button" onClick={onWalletToggle} disabled={isSpinning} className="uppercase underline decoration-dotted cursor-pointer">
                      Bal · {walletLabel}
                    </button>
                  ) : (
                    'Bal'
                  )}
                </div>
                <div data-testid="balance-display" className="font-mono text-xs font-bold text-white tabular-nums">
                  ${balance.toFixed(2)}
                </div>
              </div>
              {(slot.patternTag === 'megaways' || slot.patternTag === 'holdnwin') && (
                <div className="leading-tight hidden md:block min-w-[46px]">
                  <div className="text-[8px] text-slate-400 uppercase">Win</div>
                  <div
                    data-testid="win-display"
                    className="font-mono text-xs font-bold tabular-nums"
                    style={{ color: displayedWin > 0 ? slot.accent : '#64748b' }}
                  >
                    ${displayedWin.toFixed(2)}
                  </div>
                </div>
              )}
              <div className="flex items-center gap-0.5 sm:gap-1 rounded-lg border border-white/12 bg-black/50 px-1 py-0.5">
                <button
                  type="button"
                  disabled={isSpinning || bonusMode || Boolean(vaultHold) || bet <= BET_STEPS[0]}
                  onClick={() => adjustBet(-1)}
                  aria-label="Decrease bet"
                  className="h-7 w-6 sm:w-7 rounded-md bg-white/8 hover:bg-white/16 flex items-center justify-center disabled:opacity-35 cursor-pointer"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
                <div className="px-1 text-center leading-tight min-w-[42px] sm:min-w-[46px]">
                  <div className="text-[8px] text-slate-400 uppercase">Bet</div>
                  <div data-testid="bet-display" className="font-mono text-[11px] sm:text-xs font-bold text-white tabular-nums">
                    ${bet.toFixed(2)}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isSpinning || bonusMode || Boolean(vaultHold) || bet >= BET_STEPS[BET_STEPS.length - 1]}
                  onClick={() => adjustBet(1)}
                  aria-label="Increase bet"
                  className="h-7 w-6 sm:w-7 rounded-md bg-white/8 hover:bg-white/16 flex items-center justify-center disabled:opacity-35 cursor-pointer"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <button
              type="button"
              data-testid="spin-button"
              disabled={isSpinning}
              onClick={() => {
                if (autoplayLeft > 0) setAutoplayLeft(0);
                else performSpin();
              }}
              aria-label={vaultHold ? 'Spin hold and win respin' : bonusMode ? 'Play free spin' : 'Place bet and spin reels'}
              className="h-9 sm:h-10 px-3 sm:px-4 rounded-lg font-display text-sm sm:text-base font-extrabold tracking-wide flex items-center justify-center gap-1.5 shrink-0 transition-transform active:scale-95 disabled:opacity-60 cursor-pointer shadow-lg"
              style={{
                backgroundColor: slot.accent,
                color: slot.theme.accentText,
                boxShadow: `0 0 20px -4px ${slot.theme.glowRgba}`,
              }}
            >
              {isSpinning ? (
                <div className="h-4 w-4 rounded-full border-[2.5px] border-current border-t-transparent animate-spin" />
              ) : vaultHold ? (
                <span className="font-display text-sm sm:text-base font-extrabold whitespace-nowrap">RESPIN ({vaultHold.spinsLeft})</span>
              ) : bonusMode ? (
                <span className="font-display text-sm sm:text-base font-extrabold whitespace-nowrap">FREE ({freeSpinsLeft})</span>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current shrink-0" />
                  <span className="whitespace-nowrap">SPIN</span>
                </>
              )}
            </button>
          </div>
          {/* Mobile balance / win micro-strip directly below bar */}
          <div className="w-full flex sm:hidden items-center justify-between px-1 text-[11px] font-mono">
            <span className="text-slate-400">{onWalletToggle ? <button type="button" onClick={onWalletToggle} disabled={isSpinning} className="underline decoration-dotted mr-1 cursor-pointer">{walletLabel}</button> : null}BAL <span className="text-white font-bold">${balance.toFixed(2)}</span></span>
            <span className="text-slate-400">WIN <span className="font-bold" style={{ color: displayedWin > 0 ? slot.accent : '#64748b' }}>${displayedWin.toFixed(2)}</span></span>
          </div>
        </div>
      </footer>

      {/* Big Win Overlay */}
      {bigWinOverlay && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 cursor-pointer"
          onClick={() => setBigWinOverlay(null)}
          role="dialog"
          aria-label="Big win celebration"
        >
          <div className="text-center anim-big-win px-6">
            <div className="font-display text-6xl sm:text-8xl font-extrabold italic leading-none" style={{ color: slot.accent }}>
              {bigWinOverlay.tier} WIN
            </div>
            <div className="font-mono text-4xl sm:text-6xl font-bold text-white tabular-nums mt-3">
              ${bigWinOverlay.amount.toFixed(2)}
            </div>
            <div className="font-mono text-lg text-slate-300 tabular-nums mt-1">
              {bigWinOverlay.mult.toFixed(1)}× Bet
            </div>
            <div className="text-xs text-slate-400 mt-5">Tap anywhere or press Space to continue</div>
          </div>
        </div>
      )}

      {showPaytable && <PaytableModal slot={slot} bet={bet} onClose={() => setShowPaytable(false)} />}
      {showAutoplay && (
        <AutoplayModal
          onStart={(c) => {
            setShowAutoplay(false);
            setAutoplayLeft(c);
            autoplayRef.current = c;
          }}
          onClose={() => setShowAutoplay(false)}
        />
      )}
    </div>
  );
};
