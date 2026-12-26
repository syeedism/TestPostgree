import { useCallback, useEffect, useState } from 'react';
import { LineChart, RefreshCw, XCircle } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { SiteSettings } from '../types';
import { formatUsd } from './CryptoIcon';

interface AdminPosition {
  id: string;
  userId: string;
  username: string;
  email: string;
  status: 'open' | 'closed';
  marketId: string;
  pairLabel: string;
  side: 'long' | 'short';
  margin: number;
  leverage: number;
  notional: number;
  entryPrice: number;
  liquidationPrice: number;
  markPrice: number | null;
  unrealizedPnl: number | null;
  exitPrice?: number;
  realizedPnl?: number;
  reason?: string;
  openedAt: number;
  closedAt?: number;
}

interface Overview {
  limits: {
    enabled: boolean;
    maxLeverage: number;
    maxMarginUsd: number;
    feeRate: number;
    disabledMarkets: string[];
  };
  markets: { id: string; pairLabel: string; maxLeverage: number; price: number | null; enabled: boolean; openCount: number }[];
  totals: { openCount: number; openMargin: number; openNotional: number; unrealizedPnl: number };
  openPositions: AdminPosition[];
  recentClosed: AdminPosition[];
  wallets: {
    userId: string;
    username: string;
    balance: number;
    openCount: number;
    openMargin: number;
    openNotional: number;
    unrealizedPnl: number;
    realizedPnl: number;
    trades: number;
  }[];
}

interface Props {
  /** Called with the server's saved site settings after a futures change. */
  onSettingsSaved: (settings: SiteSettings) => void;
}

const pnlClass = (n: number | null | undefined) =>
  (n ?? 0) >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400';
const money = (n: number | null | undefined) => `${(n ?? 0) >= 0 ? '+' : '-'}${formatUsd(Math.abs(n ?? 0))}`;

export function AdminFuturesPanel({ onSettingsSaved }: Props) {
  const [data, setData] = useState<Overview | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [leverage, setLeverage] = useState('');
  const [maxMargin, setMaxMargin] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<Overview>('/api/admin/futures');
      setData(res);
      setLeverage((v) => v || String(res.limits.maxLeverage));
      setMaxMargin((v) => v || String(res.limits.maxMarginUsd));
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Failed to load futures.' });
    }
  }, []);

  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 5000);
    return () => window.clearInterval(t);
  }, [load]);

  const saveSettings = async (patch: Partial<SiteSettings>, okText: string) => {
    setBusy('settings');
    setMsg(null);
    try {
      const res = await apiRequest<{ siteSettings: SiteSettings }>('/api/admin/site-settings', {
        method: 'POST',
        body: JSON.stringify(patch),
      });
      onSettingsSaved(res.siteSettings);
      setMsg({ ok: true, text: okText });
      await load();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Failed to save.' });
    } finally {
      setBusy(null);
    }
  };

  const toggleMarket = (id: string, enabled: boolean) => {
    if (!data) return;
    const disabled = new Set(data.limits.disabledMarkets);
    if (enabled) disabled.delete(id);
    else disabled.add(id);
    void saveSettings({ futuresDisabledMarkets: [...disabled] }, `${id.toUpperCase()} ${enabled ? 'enabled' : 'disabled'}.`);
  };

  const forceClose = async (p: AdminPosition) => {
    if (!window.confirm(`Force-close ${p.username}'s ${p.side.toUpperCase()} ${p.pairLabel} ${p.leverage}x at the live price?`)) return;
    setBusy(p.id);
    setMsg(null);
    try {
      await apiRequest(`/api/admin/futures/${p.id}/close`, { method: 'POST' });
      setMsg({ ok: true, text: `Closed ${p.username}'s ${p.pairLabel} position.` });
      await load();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Failed to close position.' });
    } finally {
      setBusy(null);
    }
  };

  const card = 'bg-white dark:bg-night-900 border border-slate-200 dark:border-slate-800/80 rounded-xl p-4 sm:p-5';
  const th = 'px-2 py-1.5 text-left text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold whitespace-nowrap';
  const td = 'px-2 py-1.5 text-xs font-mono whitespace-nowrap text-slate-800 dark:text-slate-200';

  if (!data) {
    return <div className={card}>{msg ? <span className="text-xs text-rose-500">{msg.text}</span> : 'Loading futures…'}</div>;
  }

  return (
    <div className="space-y-4" data-testid="admin-futures-panel">
      <div className={`${card} space-y-4`}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <LineChart className="w-4 h-4 text-emerald-500" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Futures Trading</h2>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                Players trade from their Main Wallet. Prices are server-side; liquidation, TP and SL run on the server.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            aria-label="Refresh"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={data.limits.enabled}
            disabled={busy === 'settings'}
            onChange={(e) =>
              void saveSettings({ futuresEnabled: e.target.checked }, `Futures trading ${e.target.checked ? 'enabled' : 'disabled'}.`)
            }
          />
          Futures trading enabled (the sidebar entry is hidden from players while off)
        </label>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
          {[
            ['Open positions', String(data.totals.openCount), ''],
            ['Open margin', formatUsd(data.totals.openMargin), ''],
            ['Open notional', formatUsd(data.totals.openNotional), ''],
            ['Unrealized PnL (players)', money(data.totals.unrealizedPnl), pnlClass(data.totals.unrealizedPnl)],
          ].map(([label, value, cls]) => (
            <div key={label} className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-night-950 px-2 py-2">
              <div className="text-[10px] text-slate-500 dark:text-slate-400">{label}</div>
              <div className={`text-sm font-mono font-semibold ${cls || 'text-slate-900 dark:text-white'}`}>{value}</div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl">
          <div>
            <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">Max leverage (x, up to 1000)</label>
            <input
              type="number"
              min={1}
              max={1000}
              value={leverage}
              onChange={(e) => setLeverage(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-night-950 px-2.5 py-1.5 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">Max margin / position (USDT)</label>
            <input
              type="number"
              min={1}
              value={maxMargin}
              onChange={(e) => setMaxMargin(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-night-950 px-2.5 py-1.5 text-xs font-mono"
            />
          </div>
        </div>
        <button
          type="button"
          disabled={busy === 'settings'}
          onClick={() =>
            void saveSettings(
              {
                futuresMaxLeverage: Math.min(1000, Math.max(1, Number(leverage) || 1)),
                futuresMaxMarginUsd: Math.max(1, Number(maxMargin) || 1),
              },
              'Futures limits saved.'
            )
          }
          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
        >
          Save limits
        </button>

        {msg && <p className={`text-xs ${msg.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>{msg.text}</p>}
      </div>

      <div className={card}>
        <h3 className="text-xs font-semibold text-slate-900 dark:text-white mb-2">Markets</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {data.markets.map((m) => (
            <label
              key={m.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-night-950 px-3 py-2 cursor-pointer"
            >
              <span>
                <span className="block text-xs font-semibold text-slate-900 dark:text-white">{m.pairLabel}</span>
                <span className="block text-[10px] font-mono text-slate-500 dark:text-slate-400">
                  {m.price ? `$${m.price.toLocaleString()}` : 'no price'} · {m.openCount} open
                </span>
              </span>
              <input
                type="checkbox"
                checked={m.enabled}
                disabled={busy === 'settings'}
                onChange={(e) => toggleMarket(m.id, e.target.checked)}
                aria-label={`${m.pairLabel} enabled`}
              />
            </label>
          ))}
        </div>
        <p className="mt-2 text-[10px] text-slate-500 dark:text-slate-400">
          Turning a market off blocks new positions only; open ones keep running and can still be closed.
        </p>
      </div>

      <div className={`${card} overflow-x-auto`}>
        <h3 className="text-xs font-semibold text-slate-900 dark:text-white mb-2">Open positions ({data.openPositions.length})</h3>
        {data.openPositions.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">No open positions.</p>
        ) : (
          <table className="min-w-full">
            <thead>
              <tr>
                {['Player', 'Market', 'Side', 'Lev', 'Margin', 'Entry', 'Mark', 'Liq', 'PnL', ''].map((h) => (
                  <th key={h} className={th}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.openPositions.map((p) => (
                <tr key={p.id} className="border-t border-slate-100 dark:border-white/[0.06]">
                  <td className={td}>{p.username}</td>
                  <td className={td}>{p.pairLabel}</td>
                  <td className={`${td} ${p.side === 'long' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>{p.side}</td>
                  <td className={td}>{p.leverage}x</td>
                  <td className={td}>{formatUsd(p.margin)}</td>
                  <td className={td}>{p.entryPrice.toLocaleString()}</td>
                  <td className={td}>{p.markPrice?.toLocaleString() ?? '—'}</td>
                  <td className={td}>{p.liquidationPrice.toLocaleString()}</td>
                  <td className={`${td} ${pnlClass(p.unrealizedPnl)}`}>{p.unrealizedPnl === null ? '—' : money(p.unrealizedPnl)}</td>
                  <td className={td}>
                    <button
                      type="button"
                      disabled={busy === p.id}
                      onClick={() => void forceClose(p)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-rose-300 dark:border-rose-500/40 text-rose-600 dark:text-rose-400 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="w-3 h-3" /> Force close
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className={`${card} overflow-x-auto`}>
        <h3 className="text-xs font-semibold text-slate-900 dark:text-white mb-2">Futures wallets (Main Wallet activity)</h3>
        {data.wallets.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">No futures activity yet.</p>
        ) : (
          <table className="min-w-full">
            <thead>
              <tr>
                {['Player', 'Main balance', 'Open', 'Open margin', 'Notional', 'Unrealized', 'Realized', 'Trades'].map((h) => (
                  <th key={h} className={th}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.wallets.slice(0, 100).map((w) => (
                <tr key={w.userId} className="border-t border-slate-100 dark:border-white/[0.06]">
                  <td className={td}>{w.username}</td>
                  <td className={td}>{formatUsd(w.balance)}</td>
                  <td className={td}>{w.openCount}</td>
                  <td className={td}>{formatUsd(w.openMargin)}</td>
                  <td className={td}>{formatUsd(w.openNotional)}</td>
                  <td className={`${td} ${pnlClass(w.unrealizedPnl)}`}>{money(w.unrealizedPnl)}</td>
                  <td className={`${td} ${pnlClass(w.realizedPnl)}`}>{money(w.realizedPnl)}</td>
                  <td className={td}>{w.trades}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className={`${card} overflow-x-auto`}>
        <h3 className="text-xs font-semibold text-slate-900 dark:text-white mb-2">Recent closed trades</h3>
        {data.recentClosed.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">No closed trades yet.</p>
        ) : (
          <table className="min-w-full">
            <thead>
              <tr>
                {['Player', 'Market', 'Side', 'Lev', 'Entry', 'Exit', 'PnL', 'Reason'].map((h) => (
                  <th key={h} className={th}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.recentClosed.map((p) => (
                <tr key={p.id} className="border-t border-slate-100 dark:border-white/[0.06]">
                  <td className={td}>{p.username}</td>
                  <td className={td}>{p.pairLabel}</td>
                  <td className={td}>{p.side}</td>
                  <td className={td}>{p.leverage}x</td>
                  <td className={td}>{p.entryPrice.toLocaleString()}</td>
                  <td className={td}>{p.exitPrice?.toLocaleString() ?? '—'}</td>
                  <td className={`${td} ${pnlClass(p.realizedPnl)}`}>{money(p.realizedPnl)}</td>
                  <td className={td}>{p.reason ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
