import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { apiRequest } from '../../../lib/api';
import { soundFX } from '../../../lib/sound';
import { ORIGINALS_CATALOG, type GameControlField } from '../../../data/originalsCatalog';
import type { BetRecord, ClientUser, RainConfig, WalletType } from '../../../types';
import { formatCryptoAmount } from '../../CryptoIcon';
import { BetControls } from '../BetControls';
import { calcPlinkoMultipliers, type RiskLevel } from '../../../utils/payoutMath';
import { calibratedWheelSegments } from '../../../lib/originalsMath';
import { PlinkoBoard, type PlinkoBoardHandle } from './kit/PlinkoBoard';
import { WheelStage, WHEEL_SPIN_MS } from './kit/WheelStage';
import { CrashStage, crashDurationMs } from './kit/CrashStage';
import { LimboStage, limboDurationMs } from './kit/LimboStage';
import { KenoBoard, kenoDurationMs } from './kit/KenoBoard';
import { PumpStage, pumpDurationMs } from './kit/PumpStage';
import { SlideTape, slideDurationMs } from './kit/SlideTape';
import { CoinStage, coinDurationMs } from './kit/CoinStage';
import { DartBoard, dartsDurationMs } from './kit/DartBoard';
import { RevolverStage, revolverDurationMs } from './kit/RevolverStage';
import { MolesBoard, molesDurationMs } from './kit/MolesBoard';
import { HuntWall, huntDurationMs } from './kit/HuntWall';
import { PackStage, packDurationMs } from './kit/PackStage';
import { FlappyStage, flappyDurationMs } from './kit/FlappyStage';
import { MarbleStage, marbleDurationMs } from './kit/MarbleStage';
import { LinesStage, linesDurationMs } from './kit/LinesStage';
import { BlitzStage, blitzDurationMs } from './kit/BlitzStage';
import { SliceStage, sliceDurationMs } from './kit/SliceStage';
import { BlackjackTable, blackjackDurationMs } from './kit/BlackjackTable';
import { StudioPatternGame } from '../studio/StudioPatternGame';
import { StudioKenoGame } from '../studio/StudioKenoGame';
import { HoldWinPaytable, HoldWinStage, holdWinDurationMs, type HoldWinRound } from './kit/HoldWinStage';
import { HexforgePaytable, HexforgeStage, hexforgeDurationMs, type HexforgeRound } from './kit/HexforgeStage';
import { SlotCabinet } from './kit/SlotCabinet';
import { FloatingBetDock } from './kit/FloatingBetDock';
import { SlotPaytable, SlotStage, slotDurationMs, type SlotRound } from './kit/SlotStage';
import { DuelStage, MultiplierTicker, TwoHandStage, cardsRevealMs, tickerMs } from './RevealStage';

interface Props {
  kitId: string;
  user: ClientUser | null;
  rates: RainConfig['rates'];
  houseEdge?: number;
  walletType?: WalletType;
  onWalletTypeChange?: (w: WalletType) => void;
  onUserUpdate: (u: ClientUser) => void;
  onBetCompleted: (b: BetRecord) => void;
  onRequireAuth: () => void;
  /** Close the surrounding game window (used by full-screen slots). */
  onExit?: () => void;
}

interface PlayResult {
  won: boolean;
  multiplier: number;
  payout: number;
  summary: string;
  data: Record<string, any>;
  bet: BetRecord;
  user: ClientUser;
}

interface Round {
  id: number;
  multiplier: number;
  won: boolean;
}

const KENO_PICK_LIMIT = 10;

/** The kit catalog lists UI actions for some games; these are the server-side parameters instead. */
const CONTROL_OVERRIDES: Record<string, GameControlField[]> = {
  blackjack: [{ key: 'standAt', label: 'Stand on', type: 'slider', defaultValue: 17, min: 12, max: 20 }],
  flappy: [
    { key: 'mode', label: 'Flight Pace', type: 'select', defaultValue: 'normal', options: ['normal', 'turbo'] },
    { key: 'gates', label: 'Gates to clear', type: 'slider', defaultValue: 5, min: 1, max: 10 },
  ],
  lines: [
    { key: 'lanes', label: 'Active Lines', type: 'slider', defaultValue: 3, min: 1, max: 5 },
    { key: 'chance', label: 'Chance per line (%)', type: 'number', defaultValue: 50, min: 5, max: 95 },
  ],
  blitz: [
    { key: 'rounds', label: 'Burst Length', type: 'slider', defaultValue: 5, min: 1, max: 16 },
    { key: 'winChance', label: 'Win chance per round (%)', type: 'number', defaultValue: 55, min: 10, max: 95 },
  ],
  slice: [
    { key: 'difficulty', label: 'Difficulty', type: 'select', defaultValue: 'medium', options: ['easy', 'medium', 'hard'] },
    { key: 'cuts', label: 'Cuts', type: 'slider', defaultValue: 3, min: 1, max: 12 },
  ],
  pump: [
    { key: 'difficulty', label: 'Pressure Risk', type: 'select', defaultValue: 'medium', options: ['easy', 'medium', 'hard', 'expert'] },
    { key: 'targetPumps', label: 'Pumps before cash out', type: 'slider', defaultValue: 4, min: 1, max: 11 },
  ],
};

/** Games whose pick is a cell on a grid: [columns, selection mode]. */
function gridFor(kitId: string, values: Record<string, string | number>): { dim: number; rows: number; multi: boolean } | null {
  if (kitId === 'moles') return { dim: 3, rows: 3, multi: true };
  if (kitId === 'cash-hunt') {
    const d = String(values.boardSize ?? '5x5') === '4x4' ? 4 : String(values.boardSize) === '6x6' ? 6 : 5;
    return { dim: d, rows: d, multi: false };
  }
  return null;
}
const inputCls =
  'w-full rounded-lg border border-slate-300 dark:border-amber-500/[0.14] bg-slate-50 dark:bg-[#11100E] px-2.5 py-2 text-xs font-mono text-slate-900 dark:text-slate-100';
const chip = (active: boolean) =>
  `px-3 py-2 rounded-lg border text-xs font-bold capitalize transition-colors cursor-pointer disabled:opacity-50 ${
    active
      ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-stone-950 border-amber-400/60'
      : 'bg-slate-50 dark:bg-[#11100E] border-slate-300 dark:border-amber-500/[0.14] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
  }`;

/** Request body `params` per game, built from the control values. */
function buildParams(kitId: string, v: Record<string, string | number>, picks: number[]): Record<string, unknown> {
  switch (kitId) {
    case 'limbo':
      return { targetMultiplier: Number(v.targetMultiplier) };
    case 'wheel':
      return { risk: v.risk, segments: Number(v.segments) };
    case 'keno':
      return { risk: v.risk, picks };
    case 'plinko':
      return { risk: v.risk, rows: Number(v.rows) };
    case 'slide':
      return { target: Number(v.target) };
    case 'russian-roulette':
      return { bullets: Number(v.bullets) };
    case 'crash':
      return { autoCashout: Number(v.autoCashout) };
    case 'blackjack':
      return { standAt: Number(v.standAt) };
    case 'flappy':
      return { mode: v.mode, gates: Number(v.gates) };
    case 'lines':
      return { lanes: Number(v.lanes), chance: Number(v.chance) };
    case 'blitz':
      return { rounds: Number(v.rounds), winChance: Number(v.winChance) };
    case 'slice':
      return { difficulty: v.difficulty, cuts: Number(v.cuts) };
    case 'pump':
      return { difficulty: v.difficulty, targetPumps: Number(v.targetPumps) };
    case 'moles':
      return { holes: Number(v.holes), picks };
    case 'cash-hunt':
      return { boardSize: v.boardSize, pick: Math.min(picks[0] ?? 0, (v.boardSize === '4x4' ? 16 : v.boardSize === '6x6' ? 36 : 25) - 1) };
    default:
      return { ...v };
  }
}

function fmtX(n: number) {
  return `${n.toFixed(2)}x`;
}

function ResultVisual({ kitId, data }: { kitId: string; data: Record<string, any> }) {
  const cell = 'rounded-md border text-[11px] font-mono text-center';
  if (kitId === 'keno') {
    const picks = new Set<number>(data.picks);
    const drawn = new Set<number>(data.drawn);
    return (
      <div className="grid grid-cols-10 gap-1 max-w-md mx-auto" aria-label="Keno result">
        {Array.from({ length: 40 }, (_, i) => i + 1).map((n) => {
          const hit = picks.has(n) && drawn.has(n);
          return (
            <div
              key={n}
              className={`${cell} py-1.5 ${
                hit
                  ? 'bg-emerald-500 text-stone-950 border-emerald-400'
                  : drawn.has(n)
                    ? 'bg-amber-500/25 border-amber-500/60 text-amber-700 dark:text-amber-300'
                    : picks.has(n)
                      ? 'border-rose-400/70 text-rose-500'
                      : 'border-slate-200 dark:border-white/10 text-slate-400'
              }`}
            >
              {n}
            </div>
          );
        })}
      </div>
    );
  }
  if (kitId === 'plinko') {
    const mults: number[] = data.multipliers;
    return (
      <div className="flex gap-0.5 justify-center overflow-x-auto" aria-label="Plinko pockets">
        {mults.map((m, i) => (
          <div
            key={i}
            className={`${cell} px-1 py-1.5 min-w-[34px] ${
              i === data.pocket ? 'bg-amber-500 text-stone-950 border-amber-400 font-bold' : 'border-slate-200 dark:border-white/10 text-slate-500'
            }`}
          >
            {m}x
          </div>
        ))}
      </div>
    );
  }
  if (kitId === 'wheel') {
    const segs: { multiplier: number }[] = data.segments;
    return (
      <div className="flex flex-wrap gap-1 justify-center" aria-label="Wheel segments">
        {segs.map((s, i) => (
          <div
            key={i}
            className={`${cell} px-2 py-1.5 ${
              i === data.index ? 'bg-amber-500 text-stone-950 border-amber-400 font-bold' : 'border-slate-200 dark:border-white/10 text-slate-500'
            }`}
          >
            {s.multiplier}x
          </div>
        ))}
      </div>
    );
  }
  if (kitId === 'dragon-tiger') {
    return (
      <div className="flex justify-center gap-6">
        {(['dragon', 'tiger'] as const).map((k) => (
          <div key={k} className="text-center">
            <div className="text-[10px] uppercase tracking-wider text-slate-500">{k}</div>
            <div
              className={`mt-1 w-16 h-22 py-5 rounded-lg border-2 text-xl font-bold ${
                data.winner === k ? 'border-emerald-400 text-emerald-500' : 'border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200'
              }`}
            >
              {data[k].label}
            </div>
          </div>
        ))}
      </div>
    );
  }
  if (kitId === 'darts') {
    const r = Number(data.radius);
    const a = (Number(data.angleDeg) * Math.PI) / 180;
    const rings: { maxR: number }[] = data.rings;
    return (
      <svg viewBox="-110 -110 220 220" className="w-44 h-44 mx-auto" role="img" aria-label="Dart board">
        {[...rings].reverse().map((ring, i) => (
          <circle key={i} r={ring.maxR * 100} fill="none" stroke="currentColor" className="text-amber-500/50" strokeWidth={1.5} />
        ))}
        <circle cx={Math.cos(a) * r * 100} cy={Math.sin(a) * r * 100} r={5} className="fill-rose-500" />
      </svg>
    );
  }
  if (kitId === 'marble-race') {
    return (
      <ol className="flex justify-center gap-2 text-xs font-mono capitalize">
        {(data.order as string[]).map((m, i) => (
          <li key={m} className={`${cell} px-2 py-1.5 ${m === data.marble ? 'border-amber-400 text-amber-500' : 'border-slate-200 dark:border-white/10 text-slate-500'}`}>
            {i + 1}. {m}
          </li>
        ))}
      </ol>
    );
  }
  if (kitId === 'baccarat' || kitId === 'blackjack') {
    const hands: [string, { label: string }[], number][] =
      kitId === 'baccarat'
        ? [['Player', data.player, data.playerTotal], ['Banker', data.banker, data.bankerTotal]]
        : [['You', data.player, data.playerTotal], ['Dealer', data.dealer, data.dealerTotal]];
    return (
      <div className="flex justify-center gap-8 flex-wrap">
        {hands.map(([name, cards, total]) => (
          <div key={name} className="text-center">
            <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-1">
              {name} · {total}
            </div>
            <div className="flex gap-1 justify-center">
              {cards.map((c, i) => (
                <span key={i} className="px-2 py-3 rounded-md border border-slate-300 dark:border-white/15 text-sm font-bold text-slate-800 dark:text-slate-100">
                  {c.label}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }
  if (kitId === 'cash-hunt') {
    const wall: number[] = data.wall;
    const dim = Math.sqrt(wall.length);
    return (
      <div className="grid gap-1 max-w-sm mx-auto" style={{ gridTemplateColumns: `repeat(${dim}, minmax(0, 1fr))` }}>
        {wall.map((m, i) => (
          <div
            key={i}
            className={`${cell} py-1.5 ${
              i === data.pick ? 'bg-amber-500 text-stone-950 border-amber-400 font-bold' : 'border-slate-200 dark:border-white/10 text-slate-500'
            }`}
          >
            {m}x
          </div>
        ))}
      </div>
    );
  }
  if (kitId === 'moles') {
    return (
      <div className="grid grid-cols-3 gap-1 w-40 mx-auto">
        {Array.from({ length: 9 }, (_, i) => {
          const trap = (data.traps as number[]).includes(i);
          const picked = (data.picks as number[]).includes(i);
          return (
            <div
              key={i}
              className={`${cell} py-2 min-h-[34px] ${
                trap ? 'bg-rose-500/30 border-rose-400 text-rose-500' : picked ? 'bg-emerald-500 text-stone-950 border-emerald-400' : 'border-slate-200 dark:border-white/10 text-slate-400'
              }`}
            >
              {trap ? '✕' : picked ? '✓' : ''}
            </div>
          );
        })}
      </div>
    );
  }
  if (kitId === 'packs') {
    return <div className="text-center text-lg font-bold capitalize text-amber-500">{String(data.rarity)}</div>;
  }
  if (kitId === 'flip') {
    return <div className="text-center text-lg font-bold capitalize text-amber-500">{String(data.landed)}</div>;
  }
  if (kitId === 'rock-paper-scissors') {
    return (
      <div className="text-center text-sm font-mono capitalize text-slate-700 dark:text-slate-200">
        You {String(data.playerThrow)} · House {String(data.houseThrow)}
      </div>
    );
  }
  return null;
}

function tickerTarget(kitId: string, data: Record<string, any>): number {
  return Number(kitId === 'limbo' ? data.result : kitId === 'slide' ? data.result : data.crashPoint) || 1;
}

/** HourDrop Originals — generic play screen for single-shot Originals Kit games, settled by the server. */
function OriginalsSingleShotInner({
  kitId,
  user,
  rates,
  houseEdge = 1,
  walletType: controlledWalletType,
  onWalletTypeChange,
  onUserUpdate,
  onBetCompleted,
  onRequireAuth,
  onExit,
}: Props) {
  const spec = useMemo(() => ORIGINALS_CATALOG.find((g) => g.id === kitId), [kitId]);
  const [internalWalletType, setInternalWalletType] = useState<WalletType>('main');
  const walletType = controlledWalletType ?? internalWalletType;
  const setWalletType = onWalletTypeChange ?? setInternalWalletType;

  const [betAmount, setBetAmount] = useState('10.0000');
  const [values, setValues] = useState<Record<string, string | number>>(() =>
    Object.fromEntries((CONTROL_OVERRIDES[kitId] ?? spec?.controls ?? []).map((c) => [c.key, c.defaultValue as string | number]))
  );
  const [picks, setPicks] = useState<number[]>(kitId === 'keno' ? [3, 9, 14, 22, 31] : [0]);
  /** Keno: draw a fresh random set of numbers (same count) for every bet, so auto bet never repeats picks. */
  const [randomKeno, setRandomKeno] = useState(false);
  const betBtnRef = useRef<HTMLButtonElement | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<PlayResult | null>(null);
  const [history, setHistory] = useState<Round[]>([]);
  // Money/result updates wait until the animation for the round has finished.
  const [pending, setPending] = useState<PlayResult | null>(null);
  const [roundKey, setRoundKey] = useState(0);
  const [slotSkipped, setSlotSkipped] = useState(false);
  const slotFinishRef = useRef<(() => void) | null>(null);
  const plinkoRef = useRef<PlinkoBoardHandle | null>(null);
  const [plinkoHistory, setPlinkoHistory] = useState<{ multiplier: number; bucket: number; profit: number }[]>([]);
  const [wheelAngle, setWheelAngle] = useState(0);
  const [wheelSpins, setWheelSpins] = useState(0);
  const [wheelBusy, setWheelBusy] = useState(false);
  const [wheelHistory, setWheelHistory] = useState<number[]>([]);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  if (!spec) return <div className="p-4 text-sm text-slate-500">Unknown game.</div>;

  const numericBet = Number(betAmount) || 0;
  const isKeno = kitId === 'keno';
  const grid = gridFor(kitId, values);
  const controls = (CONTROL_OVERRIDES[kitId] ?? spec.controls).filter((c) => !(isKeno && c.key === 'picks'));

  const setValue = (key: string, v: string | number) => setValues((p) => ({ ...p, [key]: v }));
  const toggleCell = (i: number) =>
    setPicks((p) => (grid?.multi ? (p.includes(i) ? p.filter((x) => x !== i) : [...p, i].sort((a, b) => a - b)) : [i]));
  const randomKenoPicks = (count: number) => {
    const pool = Array.from({ length: 40 }, (_, i) => i + 1);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, Math.min(KENO_PICK_LIMIT, Math.max(1, count))).sort((a, b) => a - b);
  };
  const togglePick = (n: number) =>
    setPicks((p) => (p.includes(n) ? p.filter((x) => x !== n) : p.length >= KENO_PICK_LIMIT ? p : [...p, n].sort((a, b) => a - b)));

  const play = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    const sendPicks = isKeno && randomKeno ? randomKenoPicks(picks.length || 5) : picks;
    if (isKeno && randomKeno) setPicks(sendPicks);
    setError('');
    setLoading(true);
    try {
      soundFX.click();
      const res = await apiRequest<PlayResult>(`/api/games/originals/${kitId}/play`, {
        method: 'POST',
        body: JSON.stringify({ walletType, betAmount: numericBet, params: buildParams(kitId, values, sendPicks) }),
      });
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        onUserUpdate(res.user);
        onBetCompleted(res.bet);
        setResult(res);
        setPending(null);
        setHistory((h) => [{ id: Date.now(), multiplier: res.multiplier, won: res.won }, ...h].slice(0, 12));
        if (res.won) soundFX.win?.();
        if (kitId === 'wheel') {
          setWheelBusy(false);
          setWheelHistory((h) => [res.multiplier, ...h].slice(0, 8));
        }
      };
      const later = (ms: number) => {
        timers.current.push(window.setTimeout(finish, ms));
      };
      setResult(null);
      setPending(res);
      setRoundKey((k) => k + 1);
      setSlotSkipped(false);
      slotFinishRef.current = finish;

      if (kitId === 'plinko' && plinkoRef.current) {
        const d = res.data;
        plinkoRef.current.launchBall({
          path: d.path,
          bucket: d.pocket,
          multiplier: res.multiplier,
          betAmount: numericBet,
          payout: res.payout,
          onLand: () => {
            setPlinkoHistory((h) => [{ multiplier: res.multiplier, bucket: d.pocket, profit: res.payout - numericBet }, ...h].slice(0, 12));
            finish();
          },
        });
        later(9000); // safety net if the tab is hidden and the canvas stops animating
      } else if (kitId === 'wheel') {
        const count = (res.data.segments as unknown[]).length;
        const slice = 360 / count;
        const targetMod = 360 - res.data.index * slice - slice / 2;
        const currentMod = wheelAngle % 360;
        setWheelBusy(true);
        setWheelAngle((a) => a + 1800 + ((targetMod - currentMod + 360) % 360));
        setWheelSpins((n) => n + 1);
        later(WHEEL_SPIN_MS + 250);
      } else if (kitId === 'blackjack') {
        later(blackjackDurationMs((res.data.player as unknown[]).length, (res.data.dealer as unknown[]).length));
      } else if (kitId === 'baccarat') {
        later(cardsRevealMs((res.data.player?.length ?? 2) + (res.data[kitId === 'baccarat' ? 'banker' : 'dealer']?.length ?? 2)));
      } else if (kitId === 'dragon-tiger') {
        later(cardsRevealMs(2) + 400);
      } else if (kitId === 'crash') {
        later(crashDurationMs({ won: res.won, cashout: Number(res.data.cashout) || 1.01, crashPoint: Number(res.data.crashPoint) || 1 }));
      } else if (kitId === 'studio-slot') {
        later(slotDurationMs(res.data.replay, values.turbo === 'turbo'));
      } else if (kitId === 'hourglass-vault') {
        later(holdWinDurationMs(res.data.replay, values.turbo === 'turbo'));
      } else if (kitId === 'hexforge') {
        later(hexforgeDurationMs(res.data.replay, values.turbo === 'turbo'));
      } else if (kitId === 'pump') {
        later(pumpDurationMs({ won: res.won, target: Number(res.data.target) || 1, popAt: Number(res.data.popAt) || 1 }));
      } else if (kitId === 'keno') {
        later(kenoDurationMs((res.data.drawn as number[]).length));
      } else if (kitId === 'limbo') {
        later(limboDurationMs(Number(res.data.result) || 1));
      } else if (kitId === 'slice') {
        later(sliceDurationMs((res.data.results as unknown[]).length));
      } else if (kitId === 'blitz') {
        later(blitzDurationMs((res.data.results as unknown[]).length));
      } else if (kitId === 'lines') {
        later(linesDurationMs((res.data.rolls as unknown[]).length));
      } else if (kitId === 'marble-race') {
        later(marbleDurationMs());
      } else if (kitId === 'flappy') {
        later(flappyDurationMs({ gates: Number(res.data.gates), cleared: Number(res.data.cleared), mode: String(res.data.mode) }));
      } else if (kitId === 'packs') {
        later(packDurationMs());
      } else if (kitId === 'cash-hunt') {
        later(huntDurationMs((res.data.wall as number[]).length));
      } else if (kitId === 'moles') {
        later(molesDurationMs());
      } else if (kitId === 'russian-roulette') {
        later(revolverDurationMs());
      } else if (kitId === 'darts') {
        later(dartsDurationMs());
      } else if (kitId === 'flip') {
        later(coinDurationMs());
      } else if (kitId === 'slide') {
        later(slideDurationMs());
      } else if (kitId === 'trenball') {
        later(tickerMs(tickerTarget(kitId, res.data)) + 250);
      } else {
        finish();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bet failed.');
    } finally {
      setLoading(false);
    }
  };

  const renderControl = (c: GameControlField) => {
    const v = values[c.key];
    if (c.type === 'select') {
      return (
        <div key={c.key}>
          <div className="text-[11px] text-slate-600 dark:text-slate-400 mb-1">{c.label}</div>
          <div className="flex flex-wrap gap-1.5">
            {(c.options ?? []).map((o) => (
              <button key={o} type="button" disabled={loading} onClick={() => setValue(c.key, o)} className={chip(String(v) === o)}>
                {o}
              </button>
            ))}
          </div>
        </div>
      );
    }
    if (c.type === 'slider') {
      return (
        <div key={c.key}>
          <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-400 mb-1">
            <span>{c.label}</span>
            <span className="font-mono">{String(v)}</span>
          </div>
          <input
            type="range"
            min={c.min}
            max={c.max}
            value={Number(v)}
            disabled={loading}
            onChange={(e) => setValue(c.key, Number(e.target.value))}
            className="w-full accent-amber-500"
          />
        </div>
      );
    }
    return (
      <div key={c.key}>
        <div className="text-[11px] text-slate-600 dark:text-slate-400 mb-1">{c.label}</div>
        <input
          type="number"
          step="0.01"
          min={c.min}
          max={c.max}
          value={String(v)}
          disabled={loading}
          onChange={(e) => setValue(c.key, e.target.value)}
          className={inputCls}
        />
      </div>
    );
  };

  const shown = pending ?? result;
  const animating = pending !== null;

  const animatedVisual = (r: PlayResult) => {
    const d = r.data;
    if (kitId === 'baccarat') {
      return (
        <TwoHandStage
          left={{ title: 'Player', cards: d.player, total: d.playerTotal }}
          right={{ title: 'Banker', cards: d.banker, total: d.bankerTotal }}
          winnerSide={d.winner === 'player' ? 'left' : d.winner === 'banker' ? 'right' : null}
        />
      );
    }
    if (kitId === 'blackjack') {
      return (
        <TwoHandStage
          left={{ title: 'You', cards: d.player, total: d.playerTotal }}
          right={{ title: 'Dealer', cards: d.dealer, total: d.dealerTotal }}
          winnerSide={r.won ? 'left' : d.outcome === 'loss' ? 'right' : null}
        />
      );
    }
    if (kitId === 'dragon-tiger') return <DuelStage dragon={d.dragon} tiger={d.tiger} winner={d.winner} />;
    if (kitId === 'trenball') {
      const target = tickerTarget(kitId, d);
      const wonRound = kitId === 'trenball' ? r.multiplier > 0 : r.multiplier > 0;
      return <MultiplierTicker key={roundKey} target={target} durationMs={tickerMs(target)} won={wonRound} label="Result" />;
    }
    return null;
  };

  const renderStage = () => {
    if (kitId === 'plinko') {
      const rows = Number(values.rows) as 8 | 12 | 16;
      const risk = String(values.risk) as RiskLevel;
      return (
        <div className="space-y-2">
          <PlinkoBoard
            ref={plinkoRef}
            rows={rows}
            risk={risk}
            multipliers={calcPlinkoMultipliers(rows, risk, houseEdge)}
            betAmount={numericBet}
            history={plinkoHistory}
          />
          {result && (
            <div className={`text-center text-sm font-mono ${result.won ? 'text-emerald-500' : 'text-amber-500'}`} aria-live="polite">
              {fmtX(result.multiplier)} · {result.payout > 0 ? `Payout ${formatCryptoAmount(result.payout, 'USDT')} USDT` : 'No payout'}
            </div>
          )}
        </div>
      );
    }
    if (kitId === 'blackjack') {
      return (
        <div className="space-y-2">
          <BlackjackTable
            round={shown ? { key: roundKey, player: shown.data.player, dealer: shown.data.dealer, playerTotal: Number(shown.data.playerTotal), dealerTotal: Number(shown.data.dealerTotal), outcome: String(shown.data.outcome), won: shown.won } : null}
          />
          {result && (
            <div className={`text-center text-sm font-mono ${result.won ? 'text-emerald-500' : 'text-amber-500'}`} aria-live="polite">
              {fmtX(result.multiplier)} · {result.payout > 0 ? `Payout ${formatCryptoAmount(result.payout, 'USDT')} USDT` : 'No payout'}
            </div>
          )}
        </div>
      );
    }
    if (kitId === 'slice') {
      return (
        <div className="space-y-2">
          <SliceStage
            round={shown ? { key: roundKey, results: shown.data.results as boolean[], won: shown.won } : null}
            cuts={Number(values.cuts) || 3}
            difficulty={String(values.difficulty ?? 'medium')}
          />
          {result && (
            <div className={`text-center text-sm font-mono ${result.won ? 'text-emerald-500' : 'text-amber-500'}`} aria-live="polite">
              {result.summary} · {fmtX(result.multiplier)} · {result.payout > 0 ? `Payout ${formatCryptoAmount(result.payout, 'USDT')} USDT` : 'No payout'}
            </div>
          )}
        </div>
      );
    }
    if (kitId === 'blitz') {
      return (
        <div className="space-y-2">
          <BlitzStage
            round={shown ? { key: roundKey, winChance: Number(shown.data.winChance), results: shown.data.results as boolean[], won: shown.won } : null}
            rounds={Number(values.rounds) || 5}
            winChance={Number(values.winChance) || 55}
          />
          {result && (
            <div className={`text-center text-sm font-mono ${result.won ? 'text-emerald-500' : 'text-amber-500'}`} aria-live="polite">
              {result.summary} · {fmtX(result.multiplier)} · {result.payout > 0 ? `Payout ${formatCryptoAmount(result.payout, 'USDT')} USDT` : 'No payout'}
            </div>
          )}
        </div>
      );
    }
    if (kitId === 'lines') {
      return (
        <div className="space-y-2">
          <LinesStage
            round={shown ? { key: roundKey, chance: Number(shown.data.chance), rolls: shown.data.rolls as { roll: number; hit: boolean }[], won: shown.won } : null}
            lanes={Number(values.lanes) || 3}
            chance={Number(values.chance) || 50}
          />
          {result && (
            <div className={`text-center text-sm font-mono ${result.won ? 'text-emerald-500' : 'text-amber-500'}`} aria-live="polite">
              {result.summary} · {fmtX(result.multiplier)} · {result.payout > 0 ? `Payout ${formatCryptoAmount(result.payout, 'USDT')} USDT` : 'No payout'}
            </div>
          )}
        </div>
      );
    }
    if (kitId === 'marble-race') {
      return (
        <div className="space-y-2">
          <MarbleStage
            round={shown ? { key: roundKey, marble: String(shown.data.marble), order: shown.data.order as string[], winner: String(shown.data.winner), won: shown.won } : null}
            pick={String(values.marble ?? 'amber')}
          />
          {result && (
            <div className={`text-center text-sm font-mono ${result.won ? 'text-emerald-500' : 'text-amber-500'}`} aria-live="polite">
              {fmtX(result.multiplier)} · {result.payout > 0 ? `Payout ${formatCryptoAmount(result.payout, 'USDT')} USDT` : 'No payout'}
            </div>
          )}
        </div>
      );
    }
    if (kitId === 'flappy') {
      return (
        <div className="space-y-2">
          <FlappyStage
            round={shown ? { key: roundKey, gates: Number(shown.data.gates), cleared: Number(shown.data.cleared), mode: String(shown.data.mode) } : null}
            idleGates={Number(values.gates) || 5}
          />
          {result && (
            <div className={`text-center text-sm font-mono ${result.won ? 'text-emerald-500' : 'text-amber-500'}`} aria-live="polite">
              {result.summary} · {fmtX(result.multiplier)} · {result.payout > 0 ? `Payout ${formatCryptoAmount(result.payout, 'USDT')} USDT` : 'No payout'}
            </div>
          )}
        </div>
      );
    }
    if (kitId === 'packs') {
      return (
        <div className="space-y-2">
          <PackStage
            round={shown ? { key: roundKey, tier: String(shown.data.tier), rarity: String(shown.data.rarity), multiplier: shown.multiplier } : null}
            tier={String(values.tier ?? 'standard')}
          />
          {result && (
            <div className={`text-center text-sm font-mono ${result.won ? 'text-emerald-500' : 'text-amber-500'}`} aria-live="polite">
              {fmtX(result.multiplier)} · {result.payout > 0 ? `Payout ${formatCryptoAmount(result.payout, 'USDT')} USDT` : 'No payout'}
            </div>
          )}
        </div>
      );
    }
    if (kitId === 'cash-hunt' && grid) {
      const sameHunt = shown && Number(shown.data.pick) === picks[0] && (shown.data.wall as number[]).length === grid.dim * grid.dim;
      return (
        <div className="space-y-2">
          <HuntWall
            dim={grid.dim}
            pick={picks[0] ?? 0}
            wall={sameHunt ? (shown!.data.wall as number[]) : null}
            animate={animating}
            roundKey={roundKey}
            disabled={loading || animating}
            onPick={(i) => toggleCell(i)}
          />
          {result && sameHunt && (
            <div className={`text-center text-sm font-mono ${result.won ? 'text-emerald-500' : 'text-amber-500'}`} aria-live="polite">
              {fmtX(result.multiplier)} · {result.payout > 0 ? `Payout ${formatCryptoAmount(result.payout, 'USDT')} USDT` : 'No payout'}
            </div>
          )}
        </div>
      );
    }
    if (kitId === 'moles') {
      const same = shown && Array.isArray(shown.data.picks) && shown.data.picks.length === picks.length && shown.data.picks.every((x: number) => picks.includes(x));
      return (
        <div className="space-y-2">
          <MolesBoard
            picks={picks}
            traps={same ? (shown!.data.traps as number[]) : null}
            animate={animating}
            roundKey={roundKey}
            disabled={loading || animating}
            onToggle={toggleCell}
          />
          {result && same && (
            <div className={`text-center text-sm font-mono ${result.won ? 'text-emerald-500' : 'text-amber-500'}`} aria-live="polite">
              {result.summary} · {fmtX(result.multiplier)} · {result.payout > 0 ? `Payout ${formatCryptoAmount(result.payout, 'USDT')} USDT` : 'No payout'}
            </div>
          )}
        </div>
      );
    }
    if (kitId === 'russian-roulette') {
      return (
        <div className="space-y-2">
          <RevolverStage
            round={shown ? { key: roundKey, bullets: Number(shown.data.bullets), chamber: Number(shown.data.chamber), survived: Boolean(shown.data.survived) } : null}
            bullets={Number(values.bullets) || 1}
          />
          {result && (
            <div className={`text-center text-sm font-mono ${result.won ? 'text-emerald-500' : 'text-amber-500'}`} aria-live="polite">
              {fmtX(result.multiplier)} · {result.payout > 0 ? `Payout ${formatCryptoAmount(result.payout, 'USDT')} USDT` : 'No payout'}
            </div>
          )}
        </div>
      );
    }
    if (kitId === 'darts') {
      return (
        <div className="space-y-2">
          <DartBoard
            round={shown ? { key: roundKey, radius: Number(shown.data.radius), angleDeg: Number(shown.data.angleDeg), ring: Number(shown.data.ring), rings: shown.data.rings, multiplier: shown.multiplier } : null}
            difficulty={String(values.difficulty ?? 'medium')}
          />
          {result && (
            <div className={`text-center text-sm font-mono ${result.won ? 'text-emerald-500' : 'text-amber-500'}`} aria-live="polite">
              {fmtX(result.multiplier)} · {result.payout > 0 ? `Payout ${formatCryptoAmount(result.payout, 'USDT')} USDT` : 'No payout'}
            </div>
          )}
        </div>
      );
    }
    if (kitId === 'flip') {
      return (
        <div className="space-y-2">
          <CoinStage
            round={shown ? { key: roundKey, landed: shown.data.landed, side: shown.data.side, won: shown.won } : null}
            side={String(values.side) === 'tails' ? 'tails' : 'heads'}
          />
          {result && (
            <div className={`text-center text-sm font-mono ${result.won ? 'text-emerald-500' : 'text-amber-500'}`} aria-live="polite">
              {fmtX(result.multiplier)} · {result.payout > 0 ? `Payout ${formatCryptoAmount(result.payout, 'USDT')} USDT` : 'No payout'}
            </div>
          )}
        </div>
      );
    }
    if (kitId === 'slide') {
      return (
        <div className="space-y-2">
          <SlideTape
            round={shown ? { key: roundKey, result: Number(shown.data.result) || 1, target: Number(shown.data.target) || 1.01, won: shown.won } : null}
            target={Number(values.target) || 2.5}
          />
          {result && (
            <div className={`text-center text-sm font-mono ${result.won ? 'text-emerald-500' : 'text-amber-500'}`} aria-live="polite">
              {fmtX(result.multiplier)} · {result.payout > 0 ? `Payout ${formatCryptoAmount(result.payout, 'USDT')} USDT` : 'No payout'}
            </div>
          )}
        </div>
      );
    }
    if (kitId === 'studio-slot') {
      const slotRound: SlotRound | null =
        shown && shown.data.replay
          ? { key: roundKey, replay: shown.data.replay, bet: Number(shown.bet?.betAmount) || numericBet, totalX: shown.multiplier }
          : null;
      return (
        <div className="space-y-3">
          <SlotStage
            bare
            round={slotRound}
            turbo={values.turbo === 'turbo'}
            skipped={slotSkipped}
            animating={animating}
            onSkip={() => {
              setSlotSkipped(true);
              slotFinishRef.current?.();
            }}
          />
        </div>
      );
    }
    if (kitId === 'hourglass-vault') {
      const hwRound: HoldWinRound | null =
        shown && shown.data.replay
          ? { key: roundKey, replay: shown.data.replay, bet: Number(shown.bet?.betAmount) || numericBet, totalX: shown.multiplier }
          : null;
      return (
        <div className="space-y-3">
          <HoldWinStage
            bare
            round={hwRound}
            turbo={values.turbo === 'turbo'}
            skipped={slotSkipped}
            animating={animating}
            onSkip={() => {
              setSlotSkipped(true);
              slotFinishRef.current?.();
            }}
          />
        </div>
      );
    }
    if (kitId === 'hexforge') {
      const hfRound: HexforgeRound | null =
        shown && shown.data.replay
          ? { key: roundKey, replay: shown.data.replay, bet: Number(shown.bet?.betAmount) || numericBet, totalX: shown.multiplier }
          : null;
      return (
        <div className="space-y-3">
          <HexforgeStage
            bare
            round={hfRound}
            turbo={values.turbo === 'turbo'}
            skipped={slotSkipped}
            animating={animating}
            onSkip={() => {
              setSlotSkipped(true);
              slotFinishRef.current?.();
            }}
          />
        </div>
      );
    }
    if (kitId === 'pump') {
      return (
        <div className="space-y-2">
          <PumpStage
            round={shown ? { key: roundKey, won: shown.won, target: Number(shown.data.target) || 1, popAt: Number(shown.data.popAt) || 1, max: Number(shown.data.max) || 12 } : null}
            idleTarget={Number(values.targetPumps) || 4}
          />
          {result && (
            <div className={`text-center text-sm font-mono ${result.won ? 'text-emerald-500' : 'text-amber-500'}`} aria-live="polite">
              {result.summary} · {fmtX(result.multiplier)} · {result.payout > 0 ? `Payout ${formatCryptoAmount(result.payout, 'USDT')} USDT` : 'No payout'}
            </div>
          )}
        </div>
      );
    }
    if (kitId === 'keno') {
      const same = shown && Array.isArray(shown.data.picks) && shown.data.picks.length === picks.length && shown.data.picks.every((x: number) => picks.includes(x));
      return (
        <div className="space-y-2">
          <KenoBoard
            picks={picks}
            limit={KENO_PICK_LIMIT}
            drawn={same ? (shown!.data.drawn as number[]) : null}
            animate={animating}
            roundKey={roundKey}
            disabled={loading || animating}
            onToggle={togglePick}
          />
          <div className="mx-auto flex max-w-[520px] flex-wrap items-center justify-center gap-2 text-xs" data-testid="keno-random">
            <button
              type="button"
              disabled={loading || animating}
              onClick={() => setPicks(randomKenoPicks(picks.length || 5))}
              className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 font-bold text-amber-700 dark:text-amber-300 disabled:opacity-50"
            >
              🎲 Random picks
            </button>
            <button
              type="button"
              disabled={loading || animating || picks.length === 0}
              onClick={() => setPicks([])}
              className="rounded-lg border border-slate-300 dark:border-white/10 px-3 py-1.5 font-bold text-slate-600 dark:text-slate-300 disabled:opacity-50"
            >
              Clear
            </button>
            <label className="flex cursor-pointer items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <input type="checkbox" checked={randomKeno} onChange={(e) => setRandomKeno(e.target.checked)} className="accent-amber-500" />
              New random picks every bet (auto bet)
            </label>
          </div>
          {result && same && (
            <div className={`text-center text-sm font-mono ${result.won ? 'text-emerald-500' : 'text-amber-500'}`} aria-live="polite">
              {result.summary} · {fmtX(result.multiplier)} · {result.payout > 0 ? `Payout ${formatCryptoAmount(result.payout, 'USDT')} USDT` : 'No payout'}
            </div>
          )}
        </div>
      );
    }
    if (kitId === 'limbo') {
      return (
        <div className="space-y-2">
          <LimboStage
            round={shown ? { key: roundKey, result: Number(shown.data.result) || 1, target: Number(shown.data.target) || 1.01, won: shown.won } : null}
            target={Number(values.targetMultiplier) || 2}
          />
          {result && (
            <div className={`text-center text-sm font-mono ${result.won ? 'text-emerald-500' : 'text-amber-500'}`} aria-live="polite">
              {fmtX(result.multiplier)} · {result.payout > 0 ? `Payout ${formatCryptoAmount(result.payout, 'USDT')} USDT` : 'No payout'}
            </div>
          )}
        </div>
      );
    }
    if (kitId === 'crash') {
      const sh = shown;
      return (
        <div className="space-y-2">
          <CrashStage
            round={sh ? { key: roundKey, won: sh.won, cashout: Number(sh.data.cashout) || 1.01, crashPoint: Number(sh.data.crashPoint) || 1 } : null}
            cashout={Number(values.autoCashout) || 2}
          />
          {result && (
            <div className={`text-center text-sm font-mono ${result.won ? 'text-emerald-500' : 'text-amber-500'}`} aria-live="polite">
              {fmtX(result.multiplier)} · {result.payout > 0 ? `Payout ${formatCryptoAmount(result.payout, 'USDT')} USDT` : 'No payout'}
            </div>
          )}
        </div>
      );
    }
    if (kitId === 'wheel') {
      const segments = calibratedWheelSegments(Number(values.segments) as 10 | 20 | 30, String(values.risk) as RiskLevel, houseEdge);
      return (
        <div className="space-y-2">
<WheelStage
            angle={wheelAngle}
            spinning={wheelBusy}
            lastMult={result ? result.multiplier : null}
            segments={segments}
            history={wheelHistory}
          />
          {result && (
            <div className={`text-center text-sm font-mono ${result.won ? 'text-emerald-500' : 'text-amber-500'}`} aria-live="polite">
              {fmtX(result.multiplier)} · {result.payout > 0 ? `Payout ${formatCryptoAmount(result.payout, 'USDT')} USDT` : 'No payout'}
            </div>
          )}
        </div>
      );
    }
    return (
      <div className="min-h-[150px] flex flex-col items-center justify-center gap-3 rounded-xl bg-slate-50 dark:bg-[#11100E] border border-slate-200 dark:border-white/[0.06] p-4">
        {shown ? (
          <>
            {!animating && (
              <>
                <div
                  className={`text-4xl font-black font-mono ${shown.won ? 'text-emerald-500' : shown.multiplier > 0 ? 'text-amber-500' : 'text-rose-500'}`}
                  aria-live="polite"
                >
                  {fmtX(shown.multiplier)}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300 text-center">{shown.summary}</div>
                <div className="text-xs font-mono text-slate-500">
                  {shown.payout > 0 ? `Payout ${formatCryptoAmount(shown.payout, 'USDT')} USDT` : 'No payout'}
                </div>
              </>
            )}
            {animatedVisual(shown) ?? <ResultVisual kitId={kitId} data={shown.data} />}
          </>
        ) : (
          <div className="text-xs text-slate-500">Place a bet to play. Every round is provably fair.</div>
        )}
      </div>
    );
  };

  const rtp = (100 - houseEdge).toFixed(2);

  if (kitId === 'studio-slot' || kitId === 'hourglass-vault' || kitId === 'hexforge') {
    const vault = kitId === 'hourglass-vault';
    const forge = kitId === 'hexforge';
    return (
      <SlotCabinet
        title={spec.name}
        accent={forge ? 'forge' : vault ? 'gold' : 'crimson'}
        aspect={forge ? 0.9 : vault ? 5 / 3 : 6 / 5}
        chromeH={forge ? 90 : vault ? 150 : 100}
        paytable={forge ? <HexforgePaytable defaultOpen /> : vault ? <HoldWinPaytable defaultOpen /> : <SlotPaytable defaultOpen />}
        user={user}
        walletType={walletType}
        onWalletType={setWalletType}
        bet={numericBet}
        setBet={(n) => setBetAmount(n.toFixed(4))}
        minBet={spec.minBet}
        maxBet={spec.maxBet}
        busy={loading || animating}
        animating={animating}
        onSpin={() => void play()}
        onSkip={() => {
          setSlotSkipped(true);
          slotFinishRef.current?.();
        }}
        turbo={values.turbo === 'turbo'}
        setTurbo={(b) => setValue('turbo', b ? 'turbo' : 'normal')}
        result={result}
        error={error}
        rtp={rtp}
        onExit={onExit}
      >
        {renderStage()}
      </SlotCabinet>
    );
  }

  return (
    <div className="space-y-3" data-testid={`originals-${kitId}`}>
      <div className="bg-white dark:bg-[#1A1815] border border-slate-200 dark:border-amber-500/[0.14] rounded-2xl p-3 sm:p-4 space-y-3">
        <div className="flex items-center justify-between gap-3 px-1">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">{spec.name}</h2>
          <span className="shrink-0 font-mono text-[11px] text-emerald-600 dark:text-emerald-400">RTP {rtp}%</span>
        </div>

        {renderStage()}

        {history.length > 0 && (
          <div className="flex gap-1.5 overflow-x-auto" aria-label="Recent rounds">
            {history.map((h) => (
              <span
                key={h.id}
                className={`shrink-0 rounded-md px-2 py-1 text-[11px] font-mono border ${
                  h.won
                    ? 'border-emerald-500/50 text-emerald-600 dark:text-emerald-400'
                    : h.multiplier > 0
                      ? 'border-amber-500/50 text-amber-600 dark:text-amber-400'
                      : 'border-slate-300 dark:border-white/10 text-slate-500'
                }`}
              >
                {fmtX(h.multiplier)}
              </span>
            ))}
          </div>
        )}

        <button
          ref={betBtnRef}
          type="button"
          data-auto-bet-play="true"
          onClick={() => void play()}
          disabled={loading || animating || numericBet <= 0 || ((isKeno || kitId === 'moles') && picks.length === 0 && !(isKeno && randomKeno))}
          className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-stone-950 text-sm font-black cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-2"
        >
          {(loading || animating) && <Loader2 className="w-4 h-4 animate-spin" />}
          {user ? 'Bet' : 'Sign in to play'}
        </button>
        <FloatingBetDock anchorRef={betBtnRef}>
          <button
            type="button"
            onClick={() => void play()}
            disabled={loading || animating || numericBet <= 0 || ((isKeno || kitId === 'moles') && picks.length === 0 && !(isKeno && randomKeno))}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-stone-950 text-sm font-black shadow-[0_8px_24px_rgba(0,0,0,0.45)] disabled:opacity-60 inline-flex items-center justify-center gap-2"
          >
            {(loading || animating) && <Loader2 className="w-4 h-4 animate-spin" />}
            {user ? `Bet ${numericBet || ''}` : 'Sign in to play'}
          </button>
        </FloatingBetDock>

        {grid && kitId !== 'moles' && kitId !== 'cash-hunt' && (
          <div>
            <div className="text-[11px] text-slate-600 dark:text-slate-400 mb-1.5">
              {grid.multi ? 'Pick the holes to dig (more picks = bigger multiplier, more risk)' : 'Pick a cell on the wall'}
            </div>
            <div className="grid gap-1 max-w-xs" style={{ gridTemplateColumns: `repeat(${grid.dim}, minmax(0, 1fr))` }}>
              {Array.from({ length: grid.dim * grid.rows }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  disabled={loading}
                  aria-pressed={picks.includes(i)}
                  aria-label={`Cell ${i + 1}`}
                  onClick={() => toggleCell(i)}
                  className={`rounded-md border py-2 text-[11px] font-mono cursor-pointer ${
                    picks.includes(i)
                      ? 'bg-amber-500 text-stone-950 border-amber-400 font-bold'
                      : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:border-amber-400/60'
                  }`}
                >
                  {i + 1}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
          <BetControls
            user={user}
            rates={rates}
            walletType={walletType}
            setWalletType={setWalletType}
            betAmount={betAmount}
            setBetAmount={setBetAmount}
            disabled={loading}
            layout="horizontal"
          />
          <div className="space-y-2.5">{controls.map(renderControl)}</div>
        </div>
        {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
      </div>
    </div>
  );
}

const STUDIO_PATTERN_KITS = new Set(['iron-megaways', 'solar-hive', 'vault-breaker', 'forge-reactor', 'neon-drum']);

/** Single-shot Originals; the HourDrop Studio pattern slots have their own cabinet. */
export function OriginalsSingleShotGame(props: Props) {
  if (props.kitId === 'golden-keno') {
    return (
      <StudioKenoGame
        user={props.user}
        walletType={props.walletType}
        onWalletTypeChange={props.onWalletTypeChange}
        onUserUpdate={props.onUserUpdate}
        onBetCompleted={props.onBetCompleted}
        onRequireAuth={props.onRequireAuth}
        onExit={props.onExit}
      />
    );
  }
  if (STUDIO_PATTERN_KITS.has(props.kitId)) {
    return (
      <StudioPatternGame
        kitId={props.kitId}
        user={props.user}
        walletType={props.walletType}
        onWalletTypeChange={props.onWalletTypeChange}
        onUserUpdate={props.onUserUpdate}
        onBetCompleted={props.onBetCompleted}
        onRequireAuth={props.onRequireAuth}
        onExit={props.onExit}
      />
    );
  }
  return <OriginalsSingleShotInner {...props} />;
}
