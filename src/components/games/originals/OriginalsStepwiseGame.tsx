import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { apiRequest } from '../../../lib/api';
import { soundFX } from '../../../lib/sound';
import { ORIGINALS_CATALOG } from '../../../data/originalsCatalog';
import type { BetRecord, ClientUser, RainConfig, WalletType } from '../../../types';
import { calcChickenMultiplier, calcHiloMultiplier } from '../../../utils/extendedGameEngines';
import { formatCryptoAmount } from '../../CryptoIcon';
import { BetControls } from '../BetControls';
import { CasinoBombSvg, ChickenSpriteSvg, FacetedGemSvg, PlayingCardView } from './kit/PlayingCardView';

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
      : 'bg-slate-50 dark:bg-[#111113] border-slate-300 dark:border-amber-500/[0.14] text-slate-600 dark:text-slate-400'
  }`;
const bigBtn =
  'w-full py-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-stone-950 text-sm font-black cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-2';

/** HourDrop Originals — stepwise games (Mines, Hilo, Chicken, Dragon Tower, Snakes), run by the server. */
export function OriginalsStepwiseGame({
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
  const setWalletType = onWalletTypeChange ?? setInternalWalletType;

  const [betAmount, setBetAmount] = useState('10.0000');
  const [mines, setMines] = useState(3);
  const [difficulty, setDifficulty] = useState(kitId === 'chicken' ? 'medium' : kitId === 'snakes' ? 'medium' : 'medium');
  const [session, setSession] = useState<Session | null>(null);
  const [finished, setFinished] = useState<Finished | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Resume a round that is already in progress (page reload, other device, server restart).
  useEffect(() => {
    const active = user?.activeOriginals;
    if (active && active.kitId === kitId) setSession(active);
    else if (!active) setSession(null);
  }, [user?.activeOriginals, kitId]);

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
      if (res.won) soundFX.win?.();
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

  const state = (session?.state ?? finished?.state ?? null) as Record<string, any> | null;
  const live = Boolean(session);
  const mult = Number(state?.multiplier ?? 1);
  const canCash = live && Number(state?.step ?? 0) >= 1;

  /* ---------- boards ---------- */
  const board = (() => {
    if (kitId === 'mines') {
      const revealed: number[] = state?.revealed ?? [];
      const reveal = finished?.reveal?.mines as number[] | undefined;
      return (
        <div className={`grid grid-cols-5 gap-1.5 max-w-xs mx-auto ${finished && !finished.won && finished.multiplier === 0 ? 'hd-shake' : ''}`}>
          {Array.from({ length: 25 }, (_, i) => {
            const isMine = reveal?.includes(i);
            const isSafe = revealed.includes(i) && !isMine;
            return (
              <button
                key={i}
                type="button"
                disabled={!live || busy || revealed.includes(i)}
                aria-label={`Tile ${i + 1}`}
                onClick={() => void act({ tile: i })}
                className={`aspect-square rounded-lg border text-sm font-bold cursor-pointer disabled:cursor-default flex items-center justify-center ${isMine || isSafe ? 'hd-tile-flip' : ''} ${
                  isMine
                    ? 'bg-rose-500/30 border-rose-400 text-rose-500'
                    : isSafe
                      ? 'bg-emerald-500/25 border-emerald-400 text-emerald-500'
                      : 'bg-slate-100 dark:bg-[#111113] border-slate-300 dark:border-white/10 hover:border-amber-400/60'
                }`}
              >
                {isMine ? <CasinoBombSvg className="w-6 h-6" /> : isSafe ? <FacetedGemSvg className="w-6 h-6" /> : null}
              </button>
            );
          })}
        </div>
      );
    }
    if (kitId === 'hilo') {
      const card = state?.card as { label: string; rank: number } | undefined;
      const history = (state?.history ?? []) as { label: string }[];
      return (
        <div className="space-y-3 text-center">
          <div className="flex justify-center">
            {card ? (
              <PlayingCardView
                key={`${state?.cardIndex}-${card.label}`}
                card={card as never}
                size="lg"
                className={finished && !finished.won && finished.multiplier === 0 ? 'hd-card-deal hd-shake' : 'hd-card-deal'}
              />
            ) : null}
          </div>
          {live && card && (
            <div className="flex justify-center gap-2 flex-wrap">
              {(['higher', 'lower'] as const).map((c) => (
                <button key={c} type="button" disabled={busy} onClick={() => void act({ choice: c })} className={chip(false)}>
                  {c} · {calcHiloMultiplier(card.rank, c, houseEdge).toFixed(2)}x
                </button>
              ))}
              <button type="button" disabled={busy} onClick={() => void act({ choice: 'skip' })} className={chip(false)}>
                skip card
              </button>
            </div>
          )}
          <div className="flex gap-1 justify-center flex-wrap text-[11px] font-mono text-slate-500">
            {history.slice(-10).map((h, i) => (
              <PlayingCardView key={i} card={h as never} size="sm" />
            ))}
          </div>
        </div>
      );
    }
    if (kitId === 'chicken') {
      const step = Number(state?.step ?? 0);
      const diff = (state?.difficulty ?? difficulty) as 'easy' | 'medium' | 'hard';
      return (
        <div className="space-y-3 text-center">
          <div className="flex gap-0.5 justify-center flex-wrap" aria-label="Lanes">
            {Array.from({ length: 20 }, (_, i) => (
              <span key={i} className={`w-3.5 h-6 rounded-sm ${i < step ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-white/10'}`} />
            ))}
          </div>
          <div className="flex justify-center">
            <ChickenSpriteSvg key={step} className="w-12 h-12 hd-hop-lane" hit={Boolean(finished && finished.multiplier === 0)} />
          </div>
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
      return (
        <div className="space-y-1 max-w-sm mx-auto">
          {Array.from({ length: TOWER_ROWS }, (_, k) => TOWER_ROWS - 1 - k).map((row) => (
            <div key={row} className="grid gap-1" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
              {Array.from({ length: cols }, (_, c) => {
                const isPick = picks[row] === c;
                const isTrap = traps?.[row]?.includes(c);
                const active = live && row === picks.length;
                return (
                  <button
                    key={c}
                    type="button"
                    disabled={!active || busy}
                    aria-label={`Row ${row + 1} column ${c + 1}`}
                    onClick={() => void act({ column: c })}
                    className={`py-1.5 rounded-md border text-xs font-bold cursor-pointer disabled:cursor-default ${
                      isPick && isTrap
                        ? 'bg-rose-500/40 border-rose-400 text-rose-500'
                        : isPick
                          ? 'bg-emerald-500/30 border-emerald-400 text-emerald-500'
                          : isTrap
                            ? 'border-rose-400/40 text-rose-400/70'
                            : active
                              ? 'border-amber-400/60 bg-amber-500/10'
                              : 'border-slate-200 dark:border-white/10 text-slate-400'
                    }`}
                  >
                    {isPick && isTrap ? '✕' : isPick ? '◆' : isTrap ? '✕' : ''}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      );
    }
    // snakes
    const rolls = (state?.rolls ?? []) as { d1: number; d2: number; tile: number; hit: boolean }[];
    return (
      <div className="space-y-3 text-center">
        {live && (
          <button type="button" disabled={busy} onClick={() => void act({})} className={`${chip(false)} px-8`}>
            Roll the dice
          </button>
        )}
        <div className="flex gap-1.5 justify-center flex-wrap">
          {rolls.slice(-10).map((r, i) => (
            <span
              key={i}
              className={`px-2 py-1 rounded-md border text-[11px] font-mono ${
                r.hit ? 'border-rose-400 text-rose-500' : 'border-emerald-400/60 text-emerald-500'
              }`}
            >
              {r.d1}+{r.d2} → tile {r.tile + 1}
            </span>
          ))}
        </div>
        <div className="text-[11px] text-slate-500">{String(state?.hazards ?? '')} snake tile(s) of 12 · {rolls.length}/20 rolls</div>
      </div>
    );
  })();

  return (
    <div className="space-y-3" data-testid={`originals-${kitId}`}>
      <div className="bg-white dark:bg-[#18171A] border border-slate-200 dark:border-amber-500/[0.14] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">{spec.name}</h2>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 max-w-xl">{spec.description}</p>
          </div>
          <span className="shrink-0 font-mono text-[11px] text-emerald-600 dark:text-emerald-400">RTP {(100 - houseEdge).toFixed(2)}%</span>
        </div>

        <div className="rounded-xl bg-slate-50 dark:bg-[#111113] border border-slate-200 dark:border-white/[0.06] p-4 space-y-3">
          <div className="text-center" aria-live="polite">
            {live || finished ? (
              <>
                <div className={`text-3xl font-black font-mono ${finished ? (finished.won ? 'text-emerald-500' : finished.multiplier > 0 ? 'text-amber-500' : 'text-rose-500') : 'text-amber-500'}`}>
                  {(finished ? finished.multiplier : mult).toFixed(2)}x
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300">{note}</div>
                {live && session && (
                  <div className="text-[11px] font-mono text-slate-500">
                    Cash out value {formatCryptoAmount(session.betAmount * mult, 'USDT')} USDT
                  </div>
                )}
                {finished && (
                  <div className="text-[11px] font-mono text-slate-500">
                    {finished.payout > 0 ? `Payout ${formatCryptoAmount(finished.payout, 'USDT')} USDT` : 'No payout'}
                  </div>
                )}
              </>
            ) : (
              <div className="text-xs text-slate-500">Place a bet to start a round. Every round is provably fair.</div>
            )}
          </div>
          {(live || finished || kitId !== 'hilo') && board}
        </div>
      </div>

      <div className="bg-white dark:bg-[#18171A] border border-slate-200 dark:border-amber-500/[0.14] rounded-2xl p-3.5 sm:p-4 space-y-3.5">
        {live ? (
          <button
            type="button"
            data-auto-bet-play="true"
            disabled={!canCash || busy}
            onClick={() => void cashOut()}
            className={bigBtn}
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            {canCash ? `Cash out ${formatCryptoAmount(session!.betAmount * mult, 'USDT')} USDT` : 'Make a move to unlock cash out'}
          </button>
        ) : (
          <>
            {otherGame && (
              <p className="text-xs text-amber-600 dark:text-amber-400">
                You have an unfinished {otherGame} round. Finish it before starting another.
              </p>
            )}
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
              <div className="space-y-2.5">
                {kitId === 'mines' && (
                  <div>
                    <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                      <span>Mines</span>
                      <span className="font-mono">{mines}</span>
                    </div>
                    <input type="range" min={1} max={24} value={mines} disabled={busy} onChange={(e) => setMines(Number(e.target.value))} className="w-full accent-amber-500" />
                  </div>
                )}
                {(kitId === 'chicken' || kitId === 'dragon-tower' || kitId === 'snakes') && (
                  <div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                      {kitId === 'chicken' ? 'Traffic risk' : kitId === 'snakes' ? 'Board risk' : 'Difficulty'}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(spec.controls.find((c) => c.key === 'difficulty')?.options ?? []).map((o) => (
                        <button key={o} type="button" disabled={busy} onClick={() => setDifficulty(o)} className={chip(difficulty === o)}>
                          {o}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {kitId === 'hilo' && <p className="text-[11px] text-slate-500">Call higher or lower; ties win. Skipping a card is free.</p>}
              </div>
              <button
                type="button"
                data-auto-bet-play="true"
                disabled={busy || numericBet <= 0 || Boolean(otherGame)}
                onClick={() => void start()}
                className={bigBtn}
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                {user ? 'Bet' : 'Sign in to play'}
              </button>
            </div>
          </>
        )}
        {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
      </div>
    </div>
  );
}
