import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import { resolveRainBotSettings, type RainBotKind } from '../lib/rainBots';
import type { RainConfig } from '../types';

interface Props {
  kind: RainBotKind;
  config: RainConfig | null;
  onSaved: (cfg: RainConfig) => void;
}

const input =
  'w-full bg-slate-50 dark:bg-[#11100E] border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-white';

export function AdminRainBotCard({ kind, config, onSaved }: Props) {
  const s = resolveRainBotSettings(config ?? undefined, kind);
  const [minCount, setMinCount] = useState(String(s.minCount));
  const [maxCount, setMaxCount] = useState(String(s.maxCount));
  const [shareMin, setShareMin] = useState(String(s.shareMinUsd));
  const [shareMax, setShareMax] = useState(String(s.shareMaxUsd));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const n = resolveRainBotSettings(config ?? undefined, kind);
    setMinCount(String(n.minCount));
    setMaxCount(String(n.maxCount));
    setShareMin(String(n.shareMinUsd));
    setShareMax(String(n.shareMaxUsd));
  }, [config, kind]);

  const prefix = kind === 'balance' ? 'botBalanceRain' : 'botWagerRain';

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await apiRequest<{ rainConfig: RainConfig }>('/api/admin/config', {
        method: 'POST',
        body: JSON.stringify({
          [`${prefix}MinCount`]: Math.max(0, Math.round(Number(minCount) || 0)),
          [`${prefix}MaxCount`]: Math.max(0, Math.round(Number(maxCount) || 0)),
          [`${prefix}ShareMinUsd`]: Math.max(0, Number(shareMin) || 0),
          [`${prefix}ShareMaxUsd`]: Math.max(0, Number(shareMax) || 0),
        }),
      });
      onSaved(res.rainConfig);
      setMsg({ ok: true, text: 'Bot settings saved. They apply to the next round and to payouts of the current one.' });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Could not save.' });
    } finally {
      setBusy(false);
    }
  };

  const label = kind === 'balance' ? 'Balance Rain' : 'Wager Rain';

  return (
    <form
      onSubmit={save}
      className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 bg-white dark:bg-[#1A1815]"
    >
      <div>
        <h4 className="text-sm font-semibold text-slate-900 dark:text-white">{label} · Bot joiners</h4>
        <p className="text-[11px] text-slate-600 dark:text-slate-400">
          How many bots join each {label} round and what each bot is paid individually (a random amount between min and
          max; set both equal for a fixed amount). Set the counts to 0 for no bots.
        </p>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
        <label className="text-[11px] text-slate-600 dark:text-slate-400">
          Min bots
          <input type="number" min="0" max="200" step="1" value={minCount} onChange={(e) => setMinCount(e.target.value)} className={`${input} mt-1`} />
        </label>
        <label className="text-[11px] text-slate-600 dark:text-slate-400">
          Max bots
          <input type="number" min="0" max="200" step="1" value={maxCount} onChange={(e) => setMaxCount(e.target.value)} className={`${input} mt-1`} />
        </label>
        <label className="text-[11px] text-slate-600 dark:text-slate-400">
          Share per bot, min (USDT)
          <input type="number" min="0" step="0.01" value={shareMin} onChange={(e) => setShareMin(e.target.value)} className={`${input} mt-1`} />
        </label>
        <label className="text-[11px] text-slate-600 dark:text-slate-400">
          Share per bot, max (USDT)
          <input type="number" min="0" step="0.01" value={shareMax} onChange={(e) => setShareMax(e.target.value)} className={`${input} mt-1`} />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="h-[36px] px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs cursor-pointer disabled:opacity-50"
        >
          Save bots
        </button>
      </div>
      {msg && <p className={`text-xs ${msg.ok ? 'text-emerald-600' : 'text-red-600'}`}>{msg.text}</p>}
    </form>
  );
}
