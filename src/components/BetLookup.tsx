import { useEffect, useState } from 'react';
import { CheckCircle2, Link2, Search, ShieldAlert, XCircle } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatBetUsd, formatMultiplier, gameDisplayName, shortBetId } from '../lib/betDisplay';
import { verifyBetInBrowser } from '../lib/fairness';
import type { GameType, LegacyGameType } from '../types';

/** What GET /api/bets/lookup returns for one bet. */
export interface LookedUpBet {
  id: string;
  game: string;
  placedBy: string;
  hiddenPlayer: boolean;
  currency: string;
  betAmount: number;
  betUsd: number;
  multiplier: number;
  payoutAmount: number;
  payoutUsd: number;
  won: boolean;
  summary: string;
  placedAt: number;
  serverSeedHash: string;
  serverSeedRevealed: string | null;
  clientSeed: string;
  nonce: number;
  gameData: { houseEdge?: number; minesCount?: number };
}

/** Opens the bet lookup from anywhere (a bet id in live bets or chat). */
export function openBetLookup(betId: string) {
  window.dispatchEvent(new CustomEvent('hourdrop:lookup-bet', { detail: betId }));
}

type Check = { hashMatches: boolean; computedOutcome: string } | null;

export function BetLookup({
  initialId,
  onOpenInVerifier,
}: {
  initialId?: string | null;
  onOpenInVerifier: (bet: LookedUpBet) => void;
}) {
  const [input, setInput] = useState(initialId || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [bet, setBet] = useState<LookedUpBet | null>(null);
  const [check, setCheck] = useState<Check>(null);
  const [copied, setCopied] = useState(false);

  const lookUp = async (raw: string) => {
    const id = raw.trim();
    if (!id) return;
    setLoading(true);
    setError('');
    setBet(null);
    setCheck(null);
    try {
      const res = await apiRequest<{ bet: LookedUpBet }>(`/api/bets/lookup?id=${encodeURIComponent(id)}`);
      setBet(res.bet);
      if (res.bet.serverSeedRevealed) {
        const result = await verifyBetInBrowser({
          game: res.bet.game as GameType | LegacyGameType,
          serverSeed: res.bet.serverSeedRevealed,
          serverSeedHash: res.bet.serverSeedHash,
          clientSeed: res.bet.clientSeed,
          nonce: res.bet.nonce,
          minesCount: res.bet.gameData.minesCount,
          houseEdge: res.bet.gameData.houseEdge,
        }).catch(() => null);
        setCheck(result ? { hashMatches: result.hashMatches, computedOutcome: result.computedOutcome } : null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not look up that bet.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialId) {
      setInput(initialId);
      void lookUp(initialId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialId]);

  const copyLink = async () => {
    if (!bet) return;
    const url = `${window.location.origin}/?bet=${encodeURIComponent(bet.id)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard can be blocked; the id is still on screen.
    }
  };

  const row = (label: string, value: string, mono = true) => (
    <div>
      <div className="text-[10px] uppercase tracking-wide text-stone-500 dark:text-stone-400">{label}</div>
      <div className={`${mono ? 'font-mono' : ''} text-[11px] text-stone-800 dark:text-stone-100 break-all`}>{value}</div>
    </div>
  );

  return (
    <div className="space-y-3 bg-stone-50 dark:bg-night-950 border border-stone-200 dark:border-[var(--hd-line)] rounded-xl p-4" data-testid="bet-lookup">
      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Bet ID lookup</h3>
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void lookUp(input);
        }}
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Paste a bet ID, like #1A2B3C4D"
          aria-label="Bet ID"
          className="w-full bg-white dark:bg-night-900 border border-stone-300 dark:border-[var(--hd-line)] rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="px-3 py-2 rounded-lg bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40 cursor-pointer"
        >
          <Search className="w-3.5 h-3.5" />
          {loading ? 'Looking…' : 'Look up'}
        </button>
      </form>

      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

      {bet && (
        <div
          className={`rounded-lg border p-3 space-y-3 ${
            bet.won ? 'border-emerald-500/35 bg-emerald-500/[0.06]' : 'border-stone-200 dark:border-white/10 bg-white dark:bg-night-900'
          }`}
          data-testid="bet-lookup-result"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-bold text-stone-900 dark:text-white truncate">{gameDisplayName(bet.game)}</div>
              <div className="text-[11px] text-stone-500 dark:text-stone-400">
                <span className="font-mono" title={bet.id}>{shortBetId(bet.id)}</span> · Placed by{' '}
                <span className="font-semibold text-stone-800 dark:text-stone-200">{bet.placedBy}</span> ·{' '}
                {new Date(bet.placedAt).toLocaleString()}
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="font-mono font-bold tabular-nums text-stone-900 dark:text-white">{formatMultiplier(bet.multiplier)}</div>
              <div className={`text-xs font-bold ${bet.won ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                {bet.won ? `Won ${formatBetUsd(bet.payoutUsd)}` : 'Lost'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {row('Bet', `${formatBetUsd(bet.betUsd)} (${bet.betAmount} ${bet.currency})`, false)}
            {row('Payout', `${formatBetUsd(bet.payoutUsd)} (${bet.payoutAmount} ${bet.currency})`, false)}
          </div>
          {bet.summary && row('Result', bet.summary, false)}

          <div className="pt-2 border-t border-stone-200 dark:border-white/[0.08] space-y-2">
            <div className="text-[11px] font-semibold text-stone-700 dark:text-stone-200">Fairness proof</div>
            {row('Server seed hash (committed before the bet)', bet.serverSeedHash)}
            {row('Server seed', bet.serverSeedRevealed || 'Not revealed yet')}
            <div className="grid grid-cols-2 gap-2">
              {row('Client seed', bet.clientSeed)}
              {row('Nonce', String(bet.nonce))}
            </div>
            {!bet.serverSeedRevealed && (
              <p className="flex items-start gap-1.5 text-[11px] text-yellow-700 dark:text-yellow-400">
                <ShieldAlert className="w-3.5 h-3.5 mt-px shrink-0" />
                This seed is still in use. The server seed shows here once the player rotates their seed, and then anyone can check this bet.
              </p>
            )}
            {check && (
              <div className={`flex items-start gap-1.5 text-[11px] ${check.hashMatches ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                {check.hashMatches ? <CheckCircle2 className="w-3.5 h-3.5 mt-px shrink-0" /> : <XCircle className="w-3.5 h-3.5 mt-px shrink-0" />}
                <span>
                  {check.hashMatches
                    ? 'Checked in your browser: the revealed server seed matches the hash committed before the bet.'
                    : 'The revealed server seed does not match the committed hash.'}
                  <span className="block font-mono text-stone-600 dark:text-stone-300 break-all mt-0.5">{check.computedOutcome}</span>
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onOpenInVerifier(bet)}
              className="px-3 py-1.5 rounded-lg bg-stone-200 hover:bg-stone-300 dark:bg-night-850 dark:hover:bg-night-800 border border-stone-300 dark:border-[var(--hd-line)] text-xs font-medium text-stone-800 dark:text-white cursor-pointer"
            >
              Open in verifier
            </button>
            <button
              type="button"
              onClick={() => void copyLink()}
              className="px-3 py-1.5 rounded-lg bg-stone-200 hover:bg-stone-300 dark:bg-night-850 dark:hover:bg-night-800 border border-stone-300 dark:border-[var(--hd-line)] text-xs font-medium text-stone-800 dark:text-white flex items-center gap-1.5 cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" />
              {copied ? 'Link copied' : 'Copy link'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
