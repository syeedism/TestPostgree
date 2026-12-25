import { WinFx } from './kit/WinFx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FloatingBetDock } from './kit/FloatingBetDock';
import { Loader2 } from 'lucide-react';
import { apiRequest } from '../../../lib/api';
import { soundFX } from '../../../lib/sound';
import { StudioSnakesGame } from '../studio/StudioSnakesGame';
import { ORIGINALS_CATALOG } from '../../../data/originalsCatalog';
import type { BetRecord, ClientUser, RainConfig, WalletType } from '../../../types';
import { calcChickenMultiplier, calcDragonTowerMultiplier, calcHiloMultiplier } from '../../../utils/extendedGameEngines';
import { calcMinesMultiplier } from '../../../utils/payoutMath';
import { formatCryptoAmount } from '../../CryptoIcon';
import { BetControls } from '../BetControls';
import { PlayingCardView } from './kit/PlayingCardView';
import { MinesBoard } from './kit/MinesBoard';
import { TowerBoard } from './kit/TowerBoard';
import { ChickenRoad } from './kit/ChickenRoad';
import { HiloTable } from './kit/HiloTable';
import { SnakesBoard } from './kit/SnakesBoard';
import { PayoutToast } from './kit/PayoutToast';
import { gTimeout } from '../../../lib/gameSpeed';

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
  onExit?: () => void;
}

type Session = NonNullable<ClientUser['activeOriginals']>;

interface Finished {
  won: boolean;
  multiplier: number;
  payout: number;
  note: string;
  state: Record<string, any>;
  reveal: Record<string, any> | null;
}

const TOWER_COLS: Record<string, number> = { easy: 4, medium: 3, hard: 2, expert: 3, master: 4 };
const TOWER_ROWS = 9;

const btn =
  'px-3 py-2 rounded-lg border text-xs font-bold capitalize transition-colors cursor-pointer disabled:opacity-50';
const chip = (active: boolean) =>
  `${btn} ${
    active
      ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-stone-950 border-amber-400/60'
      : 'bg-slate-50 dark:bg-night-950 border-slate-300 dark:border-[var(--hd-line)] text-slate-600 dark:text-slate-400'
  }`;
const bigBtn =
  'w-full py-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-stone-950 text-sm font-black cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-2';

/** HourDrop Originals — stepwise games (Mines, Hilo, Chicken, Dragon Tower, Snakes), run by the server. */
function OriginalsStepwiseInner({
  kitId,
  user,
  rates,
  houseEdge = 1,
  walletType: controlledWalletType,
  onWalletTypeChange,
  onUserUpdate,
  onBetCompleted,
  onRequireAuth,
}: Props) {
  const spec = useMemo(() => ORIGINALS_CATALOG.find((g) => g.id === kitId), [kitId]);
  const [internalWalletType, setInternalWalletType] = useState<WalletType>('main');
  const walletType = controlledWalletType ?? internalWalletType;
  /** Briefly locks the settings after a round ends so spam-taps on the Bet button cannot change the wallet or bet. */
  const [settleLock, setSettleLock] = useState(false);
  const setWalletType = onWalletTypeChange ?? setInternalWalletType;

  const [betAmount, setBetAmount] = useState('10.0000');
  const [mines, setMines] = useState(3);
  const [difficulty, setDifficulty] = useState(kitId === 'chicken' ? 'medium' : kitId === 'snakes' ? 'medium' : 'medium');
  const [session, setSession] = useState<Session | null>(null);
  const [finished, setFinished] = useState<Finished | null>(null);
  const [winFx, setWinFx] = useState<{ k: number; m: number } | null>(null);
  useEffect(() => {
    if (!finished) return;
    setSettleLock(true);
    const t = gTimeout(() => setSettleLock(false), 900);
    return () => window.clearTimeout(t);
  }, [finished]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [lastTile, setLastTile] = useState<number | null>(null);
  const [lastChoice, setLastChoice] = useState<string | null>(null);
  const [error, setError] = useState('');
  /** Auto pick: when set, tiles are picked at random until this many safe steps, then (optionally) cash out. */
  const [autoTarget, setAutoTarget] = useState<number | null>(null);
  const [autoSteps, setAutoSteps] = useState(3);
  const [autoCash, setAutoCash] = useState(true);
  const actionBtnRef = useRef<HTMLButtonElement | null>(null);

  // Resume a round that is already in progress (page reload, other device, server restart).
  useEffect(() => {
    const active = user?.activeOriginals;
    if (active && active.kitId === kitId) setSession(active);
    else if (!active) setSession(null);
  }, [user?.activeOriginals, kitId]);

  useEffect(() => {
    if (autoTarget === null) return;
    const sess = session?.state as Record<string, any> | undefined;
    if (!session) {
      setAutoTarget(null);
      return;
    }
    if (busy) return;
    const step = Number(sess?.step ?? 0);
    const t = gTimeout(() => {
      if (step >= autoTarget) {
        setAutoTarget(null);
        if (autoCash && step >= 1) void cashOut();
        return;
      }
      autoPickOne();
    }, 550);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoTarget, session, busy]);

  if (!spec) return <div className="p-4 text-sm text-slate-500">Unknown game.</div>;

  const numericBet = Number(betAmount) || 0;
  const otherGame = user?.activeOriginals && user.activeOriginals.kitId !== kitId ? user.activeOriginals.kitId : null;

  const call = async (path: string, body: Record<string, unknown>) => {
    if (!user) {
      onRequireAuth();
      return null;
    }
    setError('');
    setBusy(true);
    try {
      soundFX.click();
      return await apiRequest<any>(`/api/games/originals/${kitId}/${path}`, { method: 'POST', body: JSON.stringify(body) });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handleResponse = (res: any) => {
    onUserUpdate(res.user);
    if (res.finished) {
      onBetCompleted(res.bet);
      setSession(null);
      setNote(res.note);
      setFinished({ won: res.won, multiplier: res.multiplier, payout: res.payout, note: res.note, state: res.state, reveal: res.reveal });
      if (res.won) {
        soundFX.winTier(res.multiplier);
        setWinFx({ k: Date.now(), m: Number(res.multiplier) || 1 });
      }
    } else {
      setSession(res.session);
      setNote(res.note ?? '');
    }
  };

  const start = async () => {
    setFinished(null);
    setNote('');
    const params = kitId === 'mines' ? { minesCount: mines } : kitId === 'hilo' ? {} : { difficulty };
    const res = await call('start', { walletType, betAmount: numericBet, params });
    if (res) {
      onUserUpdate(res.user);
      setSession(res.session);
    }
  };
  const act = async (action: Record<string, unknown>) => {
    const res = await call('step', { action });
    if (res) handleResponse(res);
  };
  const cashOut = async () => {
    const res = await call('cashout', {});
    if (res) handleResponse(res);
  };

  /** Picks one random safe-looking tile (mines) or column (tower); the server still decides the outcome. */
  const autoPickOne = () => {
    const st = (session?.state ?? null) as Record<string, any> | null;
    if (kitId === 'mines') {
      const taken = new Set<number>(st?.revealed ?? []);
      const free = Array.from({ length: 25 }, (_, i) => i).filter((i) => !taken.has(i));
      if (!free.length) return;
      const i = free[Math.floor(Math.random() * free.length)];
      setLastTile(i);
      void act({ tile: i });
    } else {
      const cols = TOWER_COLS[String(st?.difficulty ?? difficulty)] ?? 3;
      const c = Math.floor(Math.random() * cols);
      setLastTile(c);
      void act({ column: c });
    }
  };

  const state = (session?.state ?? finished?.state ?? null) as Record<string, any> | null;
  const live = Boolean(session);
  const mult = Number(state?.multiplier ?? 1);
  const canCash = live && Number(state?.step ?? 0) >= 1;

  /* ---------- boards ---------- */
  const board = (() => {
    if (kitId === 'mines') {
      const revealed: number[] = state?.revealed ?? [];
      const reveal = finished?.reveal?.mines as number[] | undefined;
      const lost = Boolean(finished && finished.multiplier === 0);
      return (
        <MinesBoard
          revealed={revealed}
          mines={reveal}
          live={live}
          busy={busy}
          lastClick={lastTile}
          lost={lost}
          cashed={Boolean(finished && !lost)}
          minesCount={Number(state?.minesCount ?? mines)}
          onPick={(i) => {
            setLastTile(i);
            void act({ tile: i });
          }}
        />
      );
    }
    if (kitId === 'hilo') {
      const card = state?.card as { label: string; rank: number } | undefined;
      const history = (state?.history ?? []) as { label: string }[];
      const lostH = Boolean(finished && finished.multiplier === 0);
      return (
        <HiloTable
          card={card}
          cardKey={`${state?.cardIndex}-${card?.label ?? 'x'}`}
          history={history}
          live={live}
          busy={busy}
          higherMult={card ? calcHiloMultiplier(card.rank, 'higher', houseEdge) : 0}
          lowerMult={card ? calcHiloMultiplier(card.rank, 'lower', houseEdge) : 0}
          lastChoice={lastChoice}
          lost={lostH}
          onChoice={(c) => {
            setLastChoice(c);
            void act({ choice: c });
          }}
        />
      );
    }
    if (kitId === 'chicken') {
      const step = Number(state?.step ?? 0);
      const diff = (state?.difficulty ?? difficulty) as 'easy' | 'medium' | 'hard';
      return (
        <div className="space-y-3 text-center">
          <ChickenRoad
            step={step}
            lanes={20}
            multFor={(n) => calcChickenMultiplier(diff, n, houseEdge)}
            lost={Boolean(finished && finished.multiplier === 0)}
            cashed={Boolean(finished && finished.multiplier > 0)}
          />
          <div className="text-xs text-slate-500">Lane {step}/20</div>
          {live && (
            <button type="button" disabled={busy} onClick={() => void act({})} className={`${chip(false)} px-8`}>
              Cross next lane · {calcChickenMultiplier(diff, step + 1, houseEdge).toFixed(2)}x
            </button>
          )}
        </div>
      );
    }
    if (kitId === 'dragon-tower') {
      const diff = String(state?.difficulty ?? difficulty);
      const cols = TOWER_COLS[diff] ?? 3;
      const picks: number[] = state?.picks ?? [];
      const traps = finished?.reveal?.traps as number[][] | undefined;
      const lost = Boolean(finished && finished.multiplier === 0);
      return (
        <TowerBoard
          rows={TOWER_ROWS}
          cols={cols}
          picks={picks}
          traps={traps}
          live={live}
          busy={busy}
          lastCol={lastTile}
          lost={lost}
          cashed={Boolean(finished && !lost)}
          onPick={(c) => {
            setLastTile(c);
            void act({ column: c });
          }}
        />
      );
    }
    // snakes
    const rolls = (state?.rolls ?? []) as { d1: number; d2: number; tile: number; hit: boolean }[];
    return (
      <SnakesBoard
        rolls={rolls}
        hazards={Number(state?.hazards ?? 1)}
        maxRolls={Number(state?.maxRolls ?? 20)}
        live={live}
        busy={busy}
        lost={Boolean(finished && finished.multiplier === 0)}
        onRoll={() => void act({})}
      />
    );
  })();

  const stake = session?.betAmount ?? numericBet;
  const curMult = finished ? finished.multiplier : mult;
  const profitNow = live && session ? session.betAmount * mult - session.betAmount : finished ? finished.payout - numericBet : 0;
  const stepNow = Number(state?.step ?? 0);
  const diffNow = String(state?.difficulty ?? difficulty);
  const nextMult: number | null = !live
    ? null
    : kitId === 'mines'
      ? calcMinesMultiplier(Number(state?.minesCount ?? mines), stepNow + 1, houseEdge)
      : kitId === 'dragon-tower'
        ? calcDragonTowerMultiplier(diffNow as any, stepNow + 1, houseEdge)
        : kitId === 'chicken'
          ? calcChickenMultiplier(diffNow as 'easy' | 'medium' | 'hard', stepNow + 1, houseEdge)
          : null;
  const tone = finished ? (finished.multiplier > 0 ? 'text-emerald-500' : 'text-rose-500') : 'text-slate-900 dark:text-white';

  return (
    <div className="space-y-3" data-testid={`originals-${kitId}`}>
      <div className="relative bg-white dark:bg-night-900 border border-slate-200 dark:border-[var(--hd-line)] rounded-2xl p-3 sm:p-4 space-y-3">
        <WinFx show={!!winFx} trigger={winFx?.k} multiplier={winFx?.m ?? 1} />
        <div className="flex items-center justify-between gap-3 px-1">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">{spec.name}</h2>
          <span className="shrink-0 font-mono text-[11px] text-emerald-600 dark:text-emerald-400">RTP {(100 - houseEdge).toFixed(2)}%</span>
        </div>

        <div aria-live="polite">{(live || finished || kitId !== 'hilo') && board}</div>
        <PayoutToast result={finished ? { won: finished.won, multiplier: finished.multiplier, payout: finished.payout } : null} />
        {note && (live || finished) && <p className="text-center text-[11px] text-slate-600 dark:text-slate-300 -mt-1">{note}</p>}

        {live ? (
          <button
            ref={actionBtnRef}
            type="button"
            data-auto-bet-play="true"
            disabled={!canCash || busy}
            onClick={() => void cashOut()}
            className={bigBtn}
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            {canCash ? `Cash out ${formatCryptoAmount(session!.betAmount * mult, 'USDT')}` : 'Make a move to unlock cash out'}
          </button>
        ) : (
          <button
            ref={actionBtnRef}
            type="button"
            data-auto-bet-play="true"
            disabled={busy || numericBet <= 0 || Boolean(otherGame)}
            onClick={() => void start()}
            className={bigBtn}
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            {user ? (finished ? 'Bet again' : 'Bet') : 'Sign in to play'}
          </button>
        )}

        {(kitId === 'mines' || kitId === 'dragon-tower') && (
          <button
            type="button"
            data-testid="pick-random"
            disabled={!live || busy || autoTarget !== null}
            onClick={autoPickOne}
            className="w-full min-h-[52px] rounded-xl border-2 border-amber-400/70 bg-amber-500/15 text-amber-700 dark:text-amber-200 text-base font-black inline-flex items-center justify-center gap-2 disabled:opacity-40 active:scale-[0.99] transition"
          >
            <span aria-hidden="true">🎲</span> Pick a random tile
          </button>
        )}

        {/* Reserved height: the panels below must not jump when a round starts or ends (taps would land on the wrong control). */}
        <div className="min-h-[7.25rem]">
        {(live || finished) && (
          <div className="rounded-xl bg-slate-50 dark:bg-night-950 border border-slate-200 dark:border-white/[0.06] divide-y divide-slate-200 dark:divide-white/[0.06]">
            <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
              <div>
                <div className="text-[11px] text-slate-500">{finished ? (finished.multiplier > 0 ? 'Profit' : 'Result') : 'Current profit'}</div>
                <div className={`font-mono font-bold text-base ${tone}`}>
                  {profitNow >= 0 ? '' : '-'}
                  {formatCryptoAmount(Math.abs(profitNow), 'USDT')} <span className="text-[10px] font-semibold text-slate-500">USDT</span>
                </div>
              </div>
              <div className={`font-mono text-lg font-bold ${finished ? tone : 'text-slate-500'}`}>{curMult.toFixed(2)}x</div>
            </div>
            {nextMult != null && (
              <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                <div>
                  <div className="text-[11px] text-slate-500">Profit on next {kitId === 'mines' ? 'tile' : 'step'}</div>
                  <div className="font-mono font-bold text-base text-slate-900 dark:text-white">
                    {formatCryptoAmount(stake * nextMult - stake, 'USDT')} <span className="text-[10px] font-semibold text-slate-500">USDT</span>
                  </div>
                </div>
                <div className="font-mono text-lg font-bold text-emerald-500">{nextMult.toFixed(2)}x</div>
              </div>
            )}
          </div>
        )}
        </div>

        {(
          <div className="space-y-3">
            {otherGame && (
              <p className="text-xs text-amber-600 dark:text-amber-400">
                You have an unfinished {otherGame} round. Finish it before starting another.
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <BetControls
                user={user}
                rates={rates}
                walletType={walletType}
                setWalletType={setWalletType}
                betAmount={betAmount}
                setBetAmount={setBetAmount}
                disabled={busy || live || settleLock}
                layout="horizontal"
              />
              <div className="space-y-2.5">
                {kitId === 'mines' && (
                  <div>
                    <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                      <span>Mines</span>
                      <span className="font-mono">{mines}</span>
                    </div>
                    <input type="range" min={1} max={24} value={mines} disabled={busy || live} onChange={(e) => setMines(Number(e.target.value))} className="w-full accent-amber-500" />
                  </div>
                )}
                {(kitId === 'chicken' || kitId === 'dragon-tower' || kitId === 'snakes') && (
                  <div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                      {kitId === 'chicken' ? 'Traffic risk' : kitId === 'snakes' ? 'Board risk' : 'Difficulty'}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(spec.controls.find((c) => c.key === 'difficulty')?.options ?? []).map((o) => (
                        <button key={o} type="button" disabled={busy || live} onClick={() => setDifficulty(o)} className={chip(difficulty === o)}>
                          {o}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {kitId === 'hilo' && <p className="text-[11px] text-slate-500">Call higher or lower; ties win. Skipping a card is free.</p>}
              </div>
            </div>
          </div>
        )}
        {live && (kitId === 'mines' || kitId === 'dragon-tower') && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-3 space-y-2" data-testid="auto-pick">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-300">Auto run</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <label className="flex items-center gap-1.5">
                Auto run until
                <input
                  type="number"
                  min={1}
                  max={kitId === 'mines' ? Math.max(1, 25 - Number(state?.minesCount ?? mines)) : TOWER_ROWS}
                  value={autoSteps}
                  disabled={autoTarget !== null}
                  onChange={(e) => setAutoSteps(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                  className="w-14 rounded-md border border-slate-300 dark:border-[var(--hd-line)] bg-white dark:bg-night-950 px-2 py-1 text-center font-mono"
                />
                safe {kitId === 'mines' ? 'tiles' : 'floors'}
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={autoCash} disabled={autoTarget !== null} onChange={(e) => setAutoCash(e.target.checked)} className="accent-amber-500" />
                then cash out
              </label>
              {autoTarget === null ? (
                <button type="button" disabled={busy} onClick={() => setAutoTarget(autoSteps)} className={`${chip(true)} ml-auto`}>
                  ▶ Start auto
                </button>
              ) : (
                <button type="button" onClick={() => setAutoTarget(null)} className={`${chip(false)} ml-auto border-rose-400 text-rose-500`}>
                  ■ Stop
                </button>
              )}
            </div>
          </div>
        )}
        {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
      </div>
      <FloatingBetDock anchorRef={actionBtnRef}>
        {live ? (
          <button
            type="button"
            disabled={!canCash || busy}
            onClick={() => void cashOut()}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-stone-950 text-sm font-black shadow-[0_8px_24px_rgba(0,0,0,0.45)] disabled:opacity-60 inline-flex items-center justify-center gap-2"
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            {canCash ? `Cash out ${formatCryptoAmount(session!.betAmount * mult, 'USDT')} USDT` : 'Pick a tile to continue'}
          </button>
        ) : (
          <button
            type="button"
            disabled={busy || numericBet <= 0 || Boolean(otherGame)}
            onClick={() => void start()}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-stone-950 text-sm font-black shadow-[0_8px_24px_rgba(0,0,0,0.45)] disabled:opacity-60 inline-flex items-center justify-center gap-2"
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            {user ? `Bet ${numericBet || ''}` : 'Sign in to play'}
          </button>
        )}
      </FloatingBetDock>
    </div>
  );
}

/** Stepwise Originals; Snakes & Ladders has its own cabinet. */
export function OriginalsStepwiseGame(props: Props) {
  if (props.kitId === 'snakes-ladders') {
    return (
      <StudioSnakesGame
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
  return <OriginalsStepwiseInner {...props} />;
}
