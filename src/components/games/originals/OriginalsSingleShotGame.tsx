import { useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { apiRequest } from '../../../lib/api';
import { soundFX } from '../../../lib/sound';
import { ORIGINALS_CATALOG, type GameControlField } from '../../../data/originalsCatalog';
import type { BetRecord, ClientUser, RainConfig, WalletType } from '../../../types';
import { formatCryptoAmount } from '../../CryptoIcon';
import { BetControls } from '../BetControls';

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
const inputCls =
  'w-full rounded-lg border border-slate-300 dark:border-amber-500/[0.14] bg-slate-50 dark:bg-[#111113] px-2.5 py-2 text-xs font-mono text-slate-900 dark:text-slate-100';
const chip = (active: boolean) =>
  `px-3 py-2 rounded-lg border text-xs font-bold capitalize transition-colors cursor-pointer disabled:opacity-50 ${
    active
      ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-stone-950 border-amber-400/60'
      : 'bg-slate-50 dark:bg-[#111113] border-slate-300 dark:border-amber-500/[0.14] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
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

/** HourDrop Originals — generic play screen for single-shot Originals Kit games, settled by the server. */
export function OriginalsSingleShotGame({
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
  const [values, setValues] = useState<Record<string, string | number>>(() =>
    Object.fromEntries((spec?.controls ?? []).map((c) => [c.key, c.defaultValue as string | number]))
  );
  const [picks, setPicks] = useState<number[]>([3, 9, 14, 22, 31]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<PlayResult | null>(null);
  const [history, setHistory] = useState<Round[]>([]);

  if (!spec) return <div className="p-4 text-sm text-slate-500">Unknown game.</div>;

  const numericBet = Number(betAmount) || 0;
  const isKeno = kitId === 'keno';
  const controls = spec.controls.filter((c) => !(isKeno && c.key === 'picks'));

  const setValue = (key: string, v: string | number) => setValues((p) => ({ ...p, [key]: v }));
  const togglePick = (n: number) =>
    setPicks((p) => (p.includes(n) ? p.filter((x) => x !== n) : p.length >= KENO_PICK_LIMIT ? p : [...p, n].sort((a, b) => a - b)));

  const play = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setError('');
    setLoading(true);
    try {
      soundFX.click();
      const res = await apiRequest<PlayResult>(`/api/games/originals/${kitId}/play`, {
        method: 'POST',
        body: JSON.stringify({ walletType, betAmount: numericBet, params: buildParams(kitId, values, picks) }),
      });
      onUserUpdate(res.user);
      onBetCompleted(res.bet);
      setResult(res);
      setHistory((h) => [{ id: Date.now(), multiplier: res.multiplier, won: res.won }, ...h].slice(0, 12));
      if (res.won) soundFX.win?.();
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

  const rtp = (100 - houseEdge).toFixed(2);
  const shownMult = result ? fmtX(result.multiplier) : '—';

  return (
    <div className="space-y-3" data-testid={`originals-${kitId}`}>
      <div className="bg-white dark:bg-[#18171A] border border-slate-200 dark:border-amber-500/[0.14] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">{spec.name}</h2>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 max-w-xl">{spec.description}</p>
          </div>
          <span className="shrink-0 font-mono text-[11px] text-emerald-600 dark:text-emerald-400">RTP {rtp}%</span>
        </div>

        <div className="min-h-[150px] flex flex-col items-center justify-center gap-3 rounded-xl bg-slate-50 dark:bg-[#111113] border border-slate-200 dark:border-white/[0.06] p-4">
          {result ? (
            <>
              <div
                className={`text-4xl font-black font-mono ${result.won ? 'text-emerald-500' : result.multiplier > 0 ? 'text-amber-500' : 'text-rose-500'}`}
                aria-live="polite"
              >
                {shownMult}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 text-center">{result.summary}</div>
              <div className="text-xs font-mono text-slate-500">
                {result.payout > 0 ? `Payout ${formatCryptoAmount(result.payout, 'USDT')} USDT` : 'No payout'}
              </div>
              <ResultVisual kitId={kitId} data={result.data} />
            </>
          ) : (
            <div className="text-xs text-slate-500">Place a bet to play. Every round is provably fair.</div>
          )}
        </div>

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
      </div>

      <div className="bg-white dark:bg-[#18171A] border border-slate-200 dark:border-amber-500/[0.14] rounded-2xl p-3.5 sm:p-4 space-y-3.5">
        {isKeno && (
          <div>
            <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-400 mb-1.5">
              <span>Pick 1–{KENO_PICK_LIMIT} numbers</span>
              <span className="font-mono">{picks.length}/{KENO_PICK_LIMIT}</span>
            </div>
            <div className="grid grid-cols-10 gap-1 max-w-md">
              {Array.from({ length: 40 }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  type="button"
                  disabled={loading}
                  aria-pressed={picks.includes(n)}
                  onClick={() => togglePick(n)}
                  className={`rounded-md border py-1.5 text-[11px] font-mono cursor-pointer ${
                    picks.includes(n)
                      ? 'bg-amber-500 text-stone-950 border-amber-400 font-bold'
                      : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:border-amber-400/60'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_210px] gap-3.5 items-end">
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
          <button
            type="button"
            data-auto-bet-play="true"
            onClick={() => void play()}
            disabled={loading || numericBet <= 0 || (isKeno && picks.length === 0)}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-stone-950 text-sm font-black cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-2"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            {user ? 'Bet' : 'Sign in to play'}
          </button>
        </div>
        {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
      </div>
    </div>
  );
}
