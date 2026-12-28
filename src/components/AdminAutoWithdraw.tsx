import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';

interface Status {
  enabled: boolean;
  hasKey: boolean;
  address: string | null;
  usdt: number | null;
  usdc?: number | null;
  bnb: number | null;
  maxUsd: number;
  userDailyUsd: number;
  totalDailyUsd: number;
  minAccountDays: number;
  lastProblem: string | null;
}

/** On/off switch for automatic BEP20 withdrawals. Limits are set on the server only. */
export function AdminAutoWithdraw() {
  const [s, setS] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest<Status>('/api/admin/auto-withdraw')
      .then(setS)
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load.'));
  }, []);

  const toggle = async () => {
    if (!s) return;
    if (!s.enabled && !window.confirm(`Turn on auto withdrawal? Requests up to ${s.maxUsd} USDT will be sent without your approval.`)) return;
    setBusy(true);
    setError('');
    try {
      setS(await apiRequest<Status>('/api/admin/auto-withdraw', { method: 'POST', body: JSON.stringify({ enabled: !s.enabled }) }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not change the switch.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white dark:bg-night-900 border border-slate-200 dark:border-slate-800/80 rounded-xl p-4 space-y-2 text-xs">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Auto withdrawal (BEP20)</h2>
          <p className="text-slate-600 dark:text-slate-400">{!s ? 'Loading…' : s.enabled ? 'ON' : 'OFF'}</p>
        </div>
        <button
          type="button"
          disabled={!s || busy || (!s.enabled && !s.hasKey)}
          onClick={() => void toggle()}
          className={`px-4 py-2 rounded-lg font-bold cursor-pointer disabled:opacity-50 ${s?.enabled ? 'bg-rose-500 text-white' : 'bg-emerald-500 text-slate-950'}`}
        >
          {s?.enabled ? 'Turn off' : 'Turn on'}
        </button>
      </div>
      {s && !s.hasKey && <p className="text-amber-700 dark:text-amber-300">Add AUTO_WD_PRIVATE_KEY in Render to use this.</p>}
      {s?.address && (
        <p className="text-slate-600 dark:text-slate-400 break-all">
          Payout wallet {s.address}: {s.usdt?.toFixed(2) ?? '?'} USDT, {s.usdc?.toFixed(2) ?? '?'} USDC, {s.bnb?.toFixed(4) ?? '?'} BNB. Pays USDT, USDC and BNB withdrawals on BNB Chain.
        </p>
      )}
      {s && (
        <p className="text-slate-500">
          Up to {s.maxUsd} USDT per request, {s.userDailyUsd} per player a day, {s.totalDailyUsd} for the site a day. Account at least {s.minAccountDays} days old and has deposited. Everything else waits for you.
        </p>
      )}
      {(error || s?.lastProblem) && <p className="text-rose-600 dark:text-rose-400 break-words">{error || s?.lastProblem}</p>}
    </div>
  );
}
