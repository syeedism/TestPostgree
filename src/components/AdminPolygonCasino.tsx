import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Loader2, RefreshCw, XCircle } from 'lucide-react';
import { apiRequest } from '../lib/api';

interface Round {
  roundId: string;
  userId: string;
  username: string;
  game: string;
  stakeUsdt: number;
  stakePol: number;
  payoutUsdt: number;
  payoutPol: number;
  status: 'open' | 'closed' | 'cancelled';
  updatedAt: number;
}

interface Overview {
  configured: boolean;
  keySet: boolean;
  secretSet: boolean;
  apiUrl: string;
  callbackUrl: string;
  polPrice: number | null;
  casinoLive: boolean;
  sportsLive: boolean;
  openRounds: number;
  rounds: Round[];
}

const Row = ({ label, ok, text }: { label: string; ok: boolean; text: string }) => (
  <div className="flex items-center justify-between gap-3 py-1.5 text-xs">
    <span className="text-slate-500 dark:text-slate-400">{label}</span>
    <span className={`inline-flex items-center gap-1 font-semibold ${ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
      {ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
      {text}
    </span>
  </div>
);

/** Admin > Platform > Polygon Casinos: is it connected, and what has the provider's wallet done. */
export function AdminPolygonCasino() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  const [ping, setPing] = useState<{ ok: boolean; walletUrl?: string; error?: string } | null>(null);
  const [pinging, setPinging] = useState(false);

  const load = useCallback(() => {
    setError('');
    apiRequest<Overview>('/api/polygon/admin/overview')
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load.'));
  }, []);
  useEffect(load, [load]);

  const runPing = async () => {
    setPinging(true);
    try {
      setPing(await apiRequest('/api/polygon/admin/ping', { method: 'POST' }));
    } catch (e) {
      setPing({ ok: false, error: e instanceof Error ? e.message : 'No answer.' });
    } finally {
      setPinging(false);
    }
  };

  if (error) return <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-700 dark:text-rose-300">{error}</div>;
  if (!data) return <Loader2 className="mx-auto my-8 h-6 w-6 animate-spin text-amber-500" />;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800/80 dark:bg-night-900">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Polygon Casinos</h3>
          <button type="button" onClick={load} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-night-800">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
        <Row label="API key (POLYGON_CASINO_API_KEY)" ok={data.keySet} text={data.keySet ? 'Set' : 'Not set'} />
        <Row label="API secret (POLYGON_CASINO_API_SECRET)" ok={data.secretSet} text={data.secretSet ? 'Set' : 'Not set'} />
        <Row label="POL price" ok={Boolean(data.polPrice)} text={data.polPrice ? `$${data.polPrice.toFixed(4)}` : 'Unavailable'} />
        <Row label="Casino" ok={data.casinoLive} text={data.casinoLive ? 'Live' : 'Paused'} />
        <Row label="Sportsbook" ok={data.sportsLive} text={data.sportsLive ? 'Live' : 'Paused'} />
        <div className="mt-3 rounded-lg bg-slate-50 p-3 text-[11px] text-slate-600 dark:bg-night-950 dark:text-slate-300">
          <div className="font-semibold">Wallet callback URL (set it in the provider's partner panel)</div>
          <code className="mt-1 block break-all font-mono text-amber-700 dark:text-amber-300">{data.callbackUrl}</code>
          <div className="mt-2">Pause or switch on Polygon Casino and Polygon Sportsbook in Site &amp; CMS &gt; Limits &amp; games (Game Availability).</div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void runPing()}
            disabled={!data.configured || pinging}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-black disabled:opacity-50"
          >
            {pinging ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            Check connection
          </button>
          {ping ? (
            <span className={`text-xs ${ping.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
              {ping.ok ? `Connected. Provider's wallet URL: ${ping.walletUrl || 'not shown'}` : ping.error}
            </span>
          ) : null}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800/80 dark:bg-night-900">
        <h3 className="mb-2 text-sm font-bold text-slate-900 dark:text-white">Recent rounds ({data.openRounds} open)</h3>
        {data.rounds.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px]">
              <thead className="text-slate-500">
                <tr>
                  <th className="py-1 pr-2">Player</th>
                  <th className="py-1 pr-2">Game</th>
                  <th className="py-1 pr-2">Stake</th>
                  <th className="py-1 pr-2">Paid</th>
                  <th className="py-1">Status</th>
                </tr>
              </thead>
              <tbody className="text-slate-800 dark:text-slate-200">
                {data.rounds.map((r) => (
                  <tr key={r.roundId} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-1 pr-2">{r.username}</td>
                    <td className="py-1 pr-2">{r.game}</td>
                    <td className="py-1 pr-2">${r.stakeUsdt.toFixed(2)} <span className="text-slate-400">({r.stakePol} POL)</span></td>
                    <td className="py-1 pr-2">${r.payoutUsdt.toFixed(2)}</td>
                    <td className="py-1">{r.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-xs text-slate-500">No rounds yet.</div>
        )}
      </div>
    </div>
  );
}
