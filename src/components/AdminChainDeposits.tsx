import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';

interface Sweep {
  at: number;
  chain: 'SOL' | 'TRC20';
  coin: string;
  address: string;
  amount: number;
  txHash?: string;
  error?: string;
}

interface ChainsStatus {
  enabled: boolean;
  active: boolean;
  problems: string[];
  solSweep: boolean;
  tronSweep: boolean;
  solMother: string | null;
  tronMother: string | null;
  addresses: { SOL: number; TRC20: number };
  watchingNow: number;
  awaitingSweep: number;
  lastRunAt: number;
  lastError: string | null;
  lastErrorAt?: number;
  credited: number;
  recentSweeps: Sweep[];
  hasSolRpc?: boolean;
  hasTronKey?: boolean;
  hasSolGasKey?: boolean;
}

interface BnbStatus {
  watched: number;
  watchingNow: number;
  lastRunAt: number;
  lastError: string | null;
  credited: number;
}

const when = (ms: number) => (ms ? new Date(ms).toLocaleString() : 'never');
const short = (a: string) => (a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-6)}` : a);

/**
 * Status of the personal Solana and Tron deposit addresses. Switches and keys live in Render only;
 * this card shows what the server sees and lets the admin run a scan or a sweep now.
 */
export function AdminChainDeposits() {
  const [s, setS] = useState<ChainsStatus | null>(null);
  const [bnb, setBnb] = useState<BnbStatus | null>(null);
  const [busy, setBusy] = useState<'' | 'scan' | 'sweep'>('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(() => {
    apiRequest<{ chains?: ChainsStatus; bnb?: BnbStatus; active?: boolean }>('/api/admin/hd-wallet/status')
      .then((r) => {
        setS(r.chains ?? null);
        setBnb(r.active && r.bnb ? r.bnb : null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load.'));
  }, []);
  useEffect(load, [load]);

  const run = async (kind: 'scan' | 'sweep') => {
    if (kind === 'sweep' && !window.confirm('Move the Solana/Tron deposit balances to your mother wallets now?')) return;
    setBusy(kind);
    setError('');
    setNote('');
    try {
      if (kind === 'scan') {
        const r = await apiRequest<{ result: { checked: number; credited: number }; status: ChainsStatus; bnb?: BnbStatus }>('/api/admin/hd-chains/scan', { method: 'POST' });
        setS(r.status);
        if (r.bnb) setBnb(r.bnb);
        setNote(`Checked ${r.result.checked} address(es), credited ${r.result.credited} deposit(s).`);
      } else {
        const r = await apiRequest<{ moved: number; status: ChainsStatus }>('/api/admin/hd-chains/sweep', { method: 'POST' });
        setS(r.status);
        setNote(`${r.moved} sweep(s) sent.`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That did not work.');
    } finally {
      setBusy('');
    }
  };

  const state = !s ? 'Loading…' : s.active ? 'ON' : s.enabled ? 'Switched on, but not running (see below)' : 'OFF';

  return (
    <div className="bg-white dark:bg-night-900 border border-slate-200 dark:border-slate-800/80 rounded-xl p-4 space-y-2 text-xs" data-testid="admin-chain-deposits">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Personal deposit addresses (Solana &amp; Tron)</h2>
          <p className="text-slate-600 dark:text-slate-400">{state}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" disabled={!(s?.active || bnb) || Boolean(busy)} onClick={() => void run('scan')} className="px-3 py-2 rounded-lg font-bold cursor-pointer disabled:opacity-50 bg-slate-200 text-slate-900 dark:bg-slate-800 dark:text-white">
            {busy === 'scan' ? 'Checking…' : 'Check deposits now'}
          </button>
          {s?.active && (s.solSweep || s.tronSweep) && (
            <button type="button" disabled={Boolean(busy)} onClick={() => void run('sweep')} className="px-3 py-2 rounded-lg font-bold cursor-pointer disabled:opacity-50 bg-amber-500 text-slate-950">
              {busy === 'sweep' ? 'Sweeping…' : 'Sweep now'}
            </button>
          )}
        </div>
      </div>
      {s && !s.enabled && <p className="text-slate-500">Add HD_CHAINS_ENABLED=1 in Render, then redeploy, to give every player their own SOL and TRX address.</p>}
      {s?.problems.map((p) => (
        <p key={p} className="text-amber-700 dark:text-amber-300">{p}</p>
      ))}
      {s?.active && (
        <>
          <p className="text-slate-600 dark:text-slate-400">
            Addresses given out: Solana {s.addresses.SOL}, Tron {s.addresses.TRC20} · being watched now {s.watchingNow} · credited since restart {s.credited} · last check {when(s.lastRunAt)}
          </p>
          <p className="text-slate-600 dark:text-slate-400">
            Sweeping: Solana {s.solSweep ? `ON to ${short(s.solMother || '')}` : 'OFF'} · Tron {s.tronSweep ? `ON to ${short(s.tronMother || '')}` : 'OFF'}
            {s.awaitingSweep ? ` · ${s.awaitingSweep} address(es) holding funds to sweep` : ''}
          </p>
          <p className="text-slate-500">
            Solana RPC: {s.hasSolRpc ? 'your own' : 'free public (can be slow or rate-limited)'} · Tron API key: {s.hasTronKey ? 'set' : 'not set (free limits)'}
            {s.solSweep ? ` · Solana gas wallet: ${s.hasSolGasKey ? 'set' : 'missing'}` : ''}
          </p>
        </>
      )}
      {bnb && (
        <p className="text-slate-600 dark:text-slate-400">
          BNB on BNB Chain: {bnb.watched} address(es) watched for BNB, {bnb.watchingNow} now · credited since restart {bnb.credited} · last check {when(bnb.lastRunAt)}
          {bnb.lastError ? <span className="block text-rose-600 dark:text-rose-400">{bnb.lastError}</span> : null}
        </p>
      )}
      {s?.recentSweeps.length ? (
        <ul className="space-y-0.5 text-slate-500">
          {s.recentSweeps.slice(0, 5).map((r) => (
            <li key={`${r.at}-${r.address}-${r.coin}`} className={r.error ? 'text-rose-600 dark:text-rose-400' : ''}>
              {when(r.at)} · {Number(r.amount.toFixed(6))} {r.coin} from {short(r.address)} {r.error ? `failed: ${r.error}` : 'sent'}
            </li>
          ))}
        </ul>
      ) : null}
      {note && <p className="text-emerald-700 dark:text-emerald-300">{note}</p>}
      {(error || s?.lastError) && (
        <p className="text-rose-600 dark:text-rose-400 break-words">
          {error || `Last problem${s?.lastErrorAt ? ` (${when(s.lastErrorAt)})` : ''}: ${s?.lastError}`}
        </p>
      )}
    </div>
  );
}
