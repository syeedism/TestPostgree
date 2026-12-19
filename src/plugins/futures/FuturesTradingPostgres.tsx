import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Database,
  Flame,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { useLiveCryptoFeed } from '../../hooks/useLiveCryptoFeed';
import {
  calcBustDistancePercent,
  calcLiquidationPrice,
  calcNotional,
  calcOpenFee,
  calcPositionSize,
  calcRoePercent,
  calcSettlement,
  calcUnrealizedPnl,
  checkTpSl,
  clampLeverage,
  formatCompactNumber,
  formatPrice,
  formatSignedUsd,
  FUTURES_MARKETS,
  FUTURES_MAX_LEVERAGE,
  shouldLiquidate,
  type FuturesPosition,
  type FuturesSide,
  type FuturesTimeframe,
  type FuturesTradeRecord,
} from '../../utils/futuresMath';
import { FuturesChart } from '../../components/FuturesChart';

const LOCAL_STORAGE_KEY = 'hd_pg_futures_state_v1';
const LEVERAGE_PRESETS = [10, 50, 100, 250, 500, 1000];

export interface FuturesTradingPostgresProps {
  /** Base path where `createFuturesRouter` is mounted (default: `/api/futures`). */
  apiBaseUrl?: string;
  /** Starting demo balance used when the Postgres API is not yet mounted. */
  initialBalance?: number;
  /** Optional auth headers (e.g. Bearer token) sent to your TestPostgree backend. */
  getAuthHeaders?: () => Record<string, string>;
  /** Optional callback fired whenever a trade settles. */
  onTradeSettled?: (trade: FuturesTradeRecord) => void;
}

interface StoredState {
  balance: number;
  positions: FuturesPosition[];
  history: FuturesTradeRecord[];
  nonce: number;
}

function loadLocalState(fallbackBalance: number): StoredState {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return { balance: fallbackBalance, positions: [], history: [], nonce: 1 };
    const parsed = JSON.parse(raw) as Partial<StoredState>;
    return {
      balance: typeof parsed.balance === 'number' && parsed.balance >= 0 ? parsed.balance : fallbackBalance,
      positions: Array.isArray(parsed.positions) ? parsed.positions.slice(0, 30) : [],
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, 40) : [],
      nonce: typeof parsed.nonce === 'number' && parsed.nonce > 0 ? parsed.nonce : 1,
    };
  } catch {
    return { balance: fallbackBalance, positions: [], history: [], nonce: 1 };
  }
}

/**
 * Zero-Firebase standalone Live Crypto Futures module (max 1000x, 15s/1m/5m/15m/1h candles).
 * Automatically syncs with your PostgreSQL backend (`/api/futures/*`) when available and
 * falls back cleanly to localStorage so you can plug and play right away in TestPostgree.
 */
export function FuturesTradingPostgres({
  apiBaseUrl = '/api/futures',
  initialBalance = 1000,
  getAuthHeaders,
  onTradeSettled,
}: FuturesTradingPostgresProps) {
  const localSeed = useMemo(() => loadLocalState(initialBalance), [initialBalance]);

  const [backendMode, setBackendMode] = useState<'checking' | 'postgres' | 'local'>('checking');
  const [balance, setBalance] = useState<number>(localSeed.balance);
  const [positions, setPositions] = useState<FuturesPosition[]>(localSeed.positions);
  const [history, setHistory] = useState<FuturesTradeRecord[]>(localSeed.history);
  const nonceRef = useRef<number>(localSeed.nonce);
  const closingIdsRef = useRef<Set<string>>(new Set());

  const [marketId, setMarketId] = useState<string>('btc');
  const [timeframe, setTimeframe] = useState<FuturesTimeframe>('15s');
  const [side, setSide] = useState<FuturesSide>('long');
  const [marginInput, setMarginInput] = useState<string>('25');
  const [leverage, setLeverage] = useState<number>(100);
  const [tpInput, setTpInput] = useState<string>('');
  const [slInput, setSlInput] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'positions' | 'history'>('positions');
  const [notice, setNotice] = useState<{ text: string; tone: 'win' | 'loss' | 'warn' } | null>(null);

  const activeMarket = useMemo(
    () => FUTURES_MARKETS.find((m) => m.id === marketId) || FUTURES_MARKETS[0],
    [marketId]
  );

  const { tickers, activeTicker, candles, source } = useLiveCryptoFeed(activeMarket, timeframe);

  // Probe TestPostgree backend once on mount
  useEffect(() => {
    let cancelled = false;
    async function syncFromPostgres() {
      try {
        const res = await fetch(`${apiBaseUrl}/state`, {
          headers: {
            Accept: 'application/json',
            ...(getAuthHeaders ? getAuthHeaders() : {}),
          },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as {
          balance: number;
          positions: FuturesPosition[];
          history: FuturesTradeRecord[];
        };
        if (cancelled) return;
        setBalance(Number(data.balance) || 0);
        setPositions(Array.isArray(data.positions) ? data.positions : []);
        setHistory(Array.isArray(data.history) ? data.history : []);
        setBackendMode('postgres');
      } catch {
        if (!cancelled) setBackendMode('local');
      }
    }
    syncFromPostgres();
    return () => {
      cancelled = true;
    };
  }, [apiBaseUrl, getAuthHeaders]);

  // Persist local fallback state whenever running without the Postgres API
  useEffect(() => {
    if (backendMode !== 'local') return;
    try {
      const payload: StoredState = {
        balance,
        positions: positions.slice(0, 30),
        history: history.slice(0, 40),
        nonce: nonceRef.current,
      };
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [backendMode, balance, history, positions]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(t);
  }, [notice]);

  const showNotice = useCallback((text: string, tone: 'win' | 'loss' | 'warn') => {
    setNotice({ text, tone });
  }, []);

  const settlePosition = useCallback(
    async (pos: FuturesPosition, exitPrice: number, reason: FuturesTradeRecord['reason']) => {
      if (closingIdsRef.current.has(pos.id)) return;
      closingIdsRef.current.add(pos.id);

      try {
        if (backendMode === 'postgres') {
          const res = await fetch(`${apiBaseUrl}/close/${encodeURIComponent(pos.id)}`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(getAuthHeaders ? getAuthHeaders() : {}),
            },
            body: JSON.stringify({ reason, clientPrice: exitPrice }),
          });
          if (!res.ok) {
            const errJson = (await res.json().catch(() => ({}))) as { error?: string };
            throw new Error(errJson.error || `HTTP ${res.status}`);
          }
          const data = (await res.json()) as { trade: FuturesTradeRecord; balance: number };
          setBalance(Number(data.balance));
          setPositions((prev) => prev.filter((p) => p.id !== pos.id));
          setHistory((prev) => [data.trade, ...prev].slice(0, 40));
          onTradeSettled?.(data.trade);
          showNotice(
            `${data.trade.reason === 'liquidated' ? 'Liquidated' : 'Closed'} ${data.trade.base} ${data.trade.leverage}x · ${formatSignedUsd(data.trade.realizedPnl)}`,
            data.trade.realizedPnl >= 0 ? 'win' : 'loss'
          );
        } else {
          const settled = calcSettlement(pos, exitPrice, reason);
          const trade: FuturesTradeRecord = {
            id: `fut-${Date.now()}-${pos.nonce}`,
            marketId: pos.marketId,
            pairLabel: pos.pairLabel,
            base: pos.base,
            side: pos.side,
            margin: pos.margin,
            leverage: pos.leverage,
            notional: pos.notional,
            size: pos.size,
            entryPrice: pos.entryPrice,
            exitPrice,
            realizedPnl: settled.realizedPnl,
            roePercent: settled.roePercent,
            payout: settled.payout,
            reason,
            closedAt: new Date().toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            }),
            nonce: pos.nonce,
          };
          setPositions((prev) => prev.filter((p) => p.id !== pos.id));
          setHistory((prev) => [trade, ...prev].slice(0, 40));
          if (settled.payout > 0) {
            setBalance((prev) => Math.round((prev + settled.payout) * 100) / 100);
          }
          onTradeSettled?.(trade);
          showNotice(
            `${reason === 'liquidated' ? 'Liquidated' : 'Closed'} ${pos.base} ${pos.leverage}x · ${formatSignedUsd(settled.realizedPnl)}`,
            settled.won ? 'win' : 'loss'
          );
        }
      } catch (err) {
        showNotice(err instanceof Error ? err.message : 'Could not close position', 'warn');
      } finally {
        closingIdsRef.current.delete(pos.id);
      }
    },
    [apiBaseUrl, backendMode, getAuthHeaders, onTradeSettled, showNotice]
  );

  // Automatic real-time liquidation and TP/SL check on every live price tick
  useEffect(() => {
    if (positions.length === 0) return;
    for (const pos of positions) {
      const livePrice = tickers[pos.marketId]?.price;
      if (!livePrice || livePrice <= 0) continue;
      if (shouldLiquidate(pos.side, livePrice, pos.liquidationPrice)) {
        void settlePosition(pos, pos.liquidationPrice, 'liquidated');
        continue;
      }
      const hit = checkTpSl(pos.side, livePrice, pos.takeProfit, pos.stopLoss);
      if (hit) {
        void settlePosition(pos, livePrice, hit);
      }
    }
  }, [positions, settlePosition, tickers]);

  const parsedMargin = Math.max(0, Number(marginInput) || 0);
  const effectiveLev = clampLeverage(leverage, FUTURES_MAX_LEVERAGE);
  const entryPrice = activeTicker.price;
  const estNotional = calcNotional(parsedMargin, effectiveLev);
  const estSize = calcPositionSize(parsedMargin, effectiveLev, entryPrice);
  const estOpenFee = calcOpenFee(parsedMargin, effectiveLev);
  const estLiqPrice = calcLiquidationPrice(side, entryPrice, effectiveLev);
  const estLiqDistance = calcBustDistancePercent(side, entryPrice, estLiqPrice);

  const totalUnrealizedPnl = useMemo(
    () =>
      positions.reduce((acc, pos) => {
        const mark = tickers[pos.marketId]?.price ?? pos.entryPrice;
        return acc + calcUnrealizedPnl(pos.side, pos.entryPrice, mark, pos.size);
      }, 0),
    [positions, tickers]
  );

  const activeMarketPositions = useMemo(
    () => positions.filter((p) => p.marketId === activeMarket.id),
    [activeMarket.id, positions]
  );

  const handleOpenPosition = async () => {
    if (parsedMargin < 0.5) {
      showNotice('Minimum margin is $0.50.', 'warn');
      return;
    }
    if (parsedMargin > balance) {
      showNotice(`Insufficient balance ($${balance.toFixed(2)}).`, 'warn');
      return;
    }
    const parsedTp = tpInput.trim() ? Number(tpInput) : null;
    const parsedSl = slInput.trim() ? Number(slInput) : null;

    if (backendMode === 'postgres') {
      try {
        const res = await fetch(`${apiBaseUrl}/open`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(getAuthHeaders ? getAuthHeaders() : {}),
          },
          body: JSON.stringify({
            marketId: activeMarket.id,
            side,
            margin: parsedMargin,
            leverage: effectiveLev,
            takeProfit: parsedTp,
            stopLoss: parsedSl,
            clientPrice: entryPrice,
          }),
        });
        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error || `HTTP ${res.status}`);
        }
        const data = (await res.json()) as { position: FuturesPosition; balance: number };
        setBalance(Number(data.balance));
        setPositions((prev) => [data.position, ...prev]);
        setTpInput('');
        setSlInput('');
        setActiveTab('positions');
        showNotice(`Opened ${side.toUpperCase()} ${activeMarket.base} ${effectiveLev}x`, 'win');
      } catch (err) {
        showNotice(err instanceof Error ? err.message : 'Failed to open position', 'warn');
      }
      return;
    }

    const nonce = nonceRef.current++;
    const position: FuturesPosition = {
      id: `pos-${Date.now()}-${nonce}`,
      marketId: activeMarket.id,
      pairLabel: activeMarket.pairLabel,
      base: activeMarket.base,
      side,
      margin: Math.round(parsedMargin * 100) / 100,
      leverage: effectiveLev,
      notional: estNotional,
      size: estSize,
      entryPrice,
      liquidationPrice: estLiqPrice,
      openFee: estOpenFee,
      takeProfit: parsedTp,
      stopLoss: parsedSl,
      openedAt: Date.now(),
      nonce,
    };
    setBalance((prev) => Math.max(0, Math.round((prev - position.margin) * 100) / 100));
    setPositions((prev) => [position, ...prev]);
    setTpInput('');
    setSlInput('');
    setActiveTab('positions');
    showNotice(`Opened ${side.toUpperCase()} ${activeMarket.base} ${effectiveLev}x`, 'win');
  };

  const tickUp = activeTicker.price >= activeTicker.prevPrice;
  const extremeLev = effectiveLev >= 250;

  return (
    <div className="space-y-4 text-[#f5f1e8]">
      {/* Pair Ribbon */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {FUTURES_MARKETS.map((m) => {
          const t = tickers[m.id];
          const selected = m.id === activeMarket.id;
          const up = (t?.change24h ?? 0) >= 0;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setMarketId(m.id)}
              className="px-3.5 py-2 rounded-xl border shrink-0 text-left transition-colors"
              style={{
                borderColor: selected ? '#f4b41a' : '#2a2620',
                backgroundColor: selected ? 'rgba(244,180,26,0.12)' : 'rgba(21,20,18,0.85)',
              }}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="font-bold text-xs">{m.pairLabel}</span>
                <span className="font-mono text-[10px] font-semibold" style={{ color: up ? '#34D399' : '#E53935' }}>
                  {up ? '+' : ''}
                  {(t?.change24h ?? 0).toFixed(2)}%
                </span>
              </div>
              <div className="font-mono text-xs font-semibold mt-0.5">
                ${formatPrice(t?.price ?? m.fallbackPrice, m.priceDecimals)}
              </div>
            </button>
          );
        })}
      </div>

      {notice && (
        <div
          className="px-4 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-3"
          style={{
            backgroundColor:
              notice.tone === 'win'
                ? 'rgba(52,211,153,0.12)'
                : notice.tone === 'loss'
                ? 'rgba(211,47,47,0.16)'
                : 'rgba(244,180,26,0.12)',
            borderColor:
              notice.tone === 'win'
                ? 'rgba(52,211,153,0.4)'
                : notice.tone === 'loss'
                ? 'rgba(229,57,53,0.45)'
                : 'rgba(244,180,26,0.4)',
            color:
              notice.tone === 'win'
                ? '#6EE7B7'
                : notice.tone === 'loss'
                ? '#FCA5A5'
                : '#f4b41a',
          }}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-4 items-start">
        <div className="space-y-4 min-w-0">
          {/* Chart Container */}
          <div className="rounded-2xl border overflow-hidden" style={{ backgroundColor: '#151412', borderColor: '#3d362c' }}>
            <div className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-4" style={{ borderColor: '#2a2620' }}>
              <div className="flex items-center gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-bold text-lg">{activeMarket.pairLabel}</h2>
                    <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-[#c84300]/25 text-[#FF9B62]">
                      Up to {FUTURES_MAX_LEVERAGE}x
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-[#8b8273]">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: source === 'binance-live' ? '#34D399' : '#f4b41a' }} />
                      {source === 'binance-live' ? 'Live Market' : source === 'coinbase-spot' ? 'Spot Sync' : 'Live Sim'}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Database className="w-3 h-3" />
                      {backendMode === 'postgres' ? 'PostgreSQL' : 'Local Mode'}
                    </span>
                  </div>
                </div>
                <div>
                  <p className="font-mono font-bold text-xl" style={{ color: tickUp ? '#34D399' : '#E53935' }}>
                    ${formatPrice(activeTicker.price, activeMarket.priceDecimals)}
                  </p>
                  <p className="font-mono text-[11px]" style={{ color: activeTicker.change24h >= 0 ? '#34D399' : '#E53935' }}>
                    {activeTicker.change24h >= 0 ? '+' : ''}
                    {activeTicker.change24h.toFixed(2)}%
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-5 text-xs">
                <div>
                  <p className="text-[10px] text-[#8b8273]">24h High</p>
                  <p className="font-mono font-semibold">${formatPrice(activeTicker.high24h, activeMarket.priceDecimals)}</p>
                </div>
                <div>
                  <p className="text-[10px] text-[#8b8273]">24h Low</p>
                  <p className="font-mono font-semibold">${formatPrice(activeTicker.low24h, activeMarket.priceDecimals)}</p>
                </div>
                <div className="hidden sm:block">
                  <p className="text-[10px] text-[#8b8273]">24h Vol</p>
                  <p className="font-mono font-semibold">${formatCompactNumber(activeTicker.volume24h)}</p>
                </div>
              </div>
            </div>

            <FuturesChart
              candles={candles}
              markPrice={activeTicker.price}
              prevPrice={activeTicker.prevPrice}
              priceDecimals={activeMarket.priceDecimals}
              timeframe={timeframe}
              onChangeTimeframe={setTimeframe}
              positions={activeMarketPositions}
              previewLiqPrice={parsedMargin > 0 ? estLiqPrice : null}
              previewSide={side}
            />
          </div>

          {/* Positions & Trade History */}
          <div className="rounded-2xl border overflow-hidden" style={{ backgroundColor: '#151412', borderColor: '#2a2620' }}>
            <div className="px-4 py-3 border-b flex items-center justify-between gap-3" style={{ borderColor: '#2a2620' }}>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('positions')}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold"
                  style={{
                    backgroundColor: activeTab === 'positions' ? 'rgba(244,180,26,0.14)' : 'transparent',
                    color: activeTab === 'positions' ? '#f4b41a' : '#b8afa0',
                  }}
                >
                  Open Positions ({positions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('history')}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold"
                  style={{
                    backgroundColor: activeTab === 'history' ? 'rgba(244,180,26,0.14)' : 'transparent',
                    color: activeTab === 'history' ? '#f4b41a' : '#b8afa0',
                  }}
                >
                  Trade History ({history.length})
                </button>
              </div>
              {positions.length > 0 && (
                <span className="font-mono text-xs font-semibold" style={{ color: totalUnrealizedPnl >= 0 ? '#34D399' : '#E53935' }}>
                  uPnL {formatSignedUsd(totalUnrealizedPnl)}
                </span>
              )}
            </div>

            {activeTab === 'positions' ? (
              positions.length === 0 ? (
                <div className="px-6 py-8 text-center text-xs text-[#8b8273]">
                  No open positions yet. Pick Long or Short with up to 1000x leverage.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs whitespace-nowrap">
                    <thead>
                      <tr className="text-left border-b border-[#2a2620] text-[#8b8273]">
                        <th className="py-2.5 px-4">Market</th>
                        <th className="py-2.5 px-3">Size</th>
                        <th className="py-2.5 px-3">Entry</th>
                        <th className="py-2.5 px-3">Liq.</th>
                        <th className="py-2.5 px-3">uPnL / ROE</th>
                        <th className="py-2.5 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {positions.map((pos) => {
                        const m = FUTURES_MARKETS.find((x) => x.id === pos.marketId) || activeMarket;
                        const mark = tickers[pos.marketId]?.price ?? pos.entryPrice;
                        const pnl = calcUnrealizedPnl(pos.side, pos.entryPrice, mark, pos.size);
                        const roe = calcRoePercent(pnl, pos.margin);
                        const isLong = pos.side === 'long';
                        return (
                          <tr key={pos.id} className="border-b border-white/5 last:border-b-0">
                            <td className="py-3 px-4 font-semibold">
                              <span className="inline-flex items-center gap-1.5">
                                {isLong ? <ArrowUpRight className="w-3.5 h-3.5 text-[#34D399]" /> : <ArrowDownRight className="w-3.5 h-3.5 text-[#E53935]" />}
                                {pos.pairLabel} ({pos.leverage}x)
                              </span>
                            </td>
                            <td className="py-3 px-3 font-mono">${pos.notional.toLocaleString('en-US', { maximumFractionDigits: 0 })}</td>
                            <td className="py-3 px-3 font-mono">${formatPrice(pos.entryPrice, m.priceDecimals)}</td>
                            <td className="py-3 px-3 font-mono text-[#FF9B62]">${formatPrice(pos.liquidationPrice, m.priceDecimals)}</td>
                            <td className="py-3 px-3 font-mono font-semibold" style={{ color: pnl >= 0 ? '#34D399' : '#E53935' }}>
                              {formatSignedUsd(pnl)} ({roe >= 0 ? '+' : ''}{roe.toFixed(1)}%)
                            </td>
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => void settlePosition(pos, mark, 'manual')}
                                className="px-3 py-1 rounded-lg text-xs font-semibold bg-[#f4b41a] text-[#0e0d0b]"
                              >
                                Close
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )
            ) : history.length === 0 ? (
              <div className="px-6 py-8 text-center text-xs text-[#8b8273]">
                Closed and liquidated trades will appear here.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs whitespace-nowrap">
                  <thead>
                    <tr className="text-left border-b border-[#2a2620] text-[#8b8273]">
                      <th className="py-2.5 px-4">Trade</th>
                      <th className="py-2.5 px-3">Entry → Exit</th>
                      <th className="py-2.5 px-3">Realized PnL</th>
                      <th className="py-2.5 px-4 text-right">Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((tr) => {
                      const m = FUTURES_MARKETS.find((x) => x.id === tr.marketId) || activeMarket;
                      const won = tr.realizedPnl >= 0;
                      return (
                        <tr key={tr.id} className="border-b border-white/5 last:border-b-0">
                          <td className="py-3 px-4 font-semibold">{tr.pairLabel} · {tr.side.toUpperCase()} {tr.leverage}x</td>
                          <td className="py-3 px-3 font-mono text-[#b8afa0]">
                            ${formatPrice(tr.entryPrice, m.priceDecimals)} → ${formatPrice(tr.exitPrice, m.priceDecimals)}
                          </td>
                          <td className="py-3 px-3 font-mono font-semibold" style={{ color: won ? '#34D399' : '#E53935' }}>
                            {formatSignedUsd(tr.realizedPnl)} ({tr.roePercent >= 0 ? '+' : ''}{tr.roePercent.toFixed(1)}%)
                          </td>
                          <td className="py-3 px-4 text-right font-mono uppercase text-[10px] text-[#8b8273]">{tr.reason}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Order Panel */}
        <aside className="rounded-2xl border p-4 space-y-4" style={{ backgroundColor: '#151412', borderColor: '#3d362c' }}>
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0e0d0b]">
            <button
              type="button"
              onClick={() => setSide('long')}
              className="py-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5"
              style={{
                backgroundColor: side === 'long' ? '#10B981' : 'transparent',
                color: side === 'long' ? '#062016' : '#b8afa0',
              }}
            >
              <TrendingUp className="w-4 h-4" />
              Long / Up
            </button>
            <button
              type="button"
              onClick={() => setSide('short')}
              className="py-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5"
              style={{
                backgroundColor: side === 'short' ? '#E53935' : 'transparent',
                color: side === 'short' ? '#FFFFFF' : '#b8afa0',
              }}
            >
              <TrendingDown className="w-4 h-4" />
              Short / Down
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-[#b8afa0]">Margin (USD)</span>
              <span className="font-mono text-[11px] text-[#8b8273]">
                Avail: <strong className="text-[#f4b41a]">${balance.toFixed(2)}</strong>
              </span>
            </div>
            <input
              type="number"
              min={0.5}
              step="any"
              value={marginInput}
              onChange={(e) => setMarginInput(e.target.value)}
              className="w-full rounded-xl border border-[#3d362c] bg-[#0e0d0b] px-3 py-2 font-mono text-sm font-semibold outline-none"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#b8afa0]">Leverage</span>
              <span className="inline-flex items-center gap-1 font-mono text-base font-bold" style={{ color: extremeLev ? '#F26419' : '#f4b41a' }}>
                {extremeLev && <Flame className="w-3.5 h-3.5" />}
                {effectiveLev}x
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={FUTURES_MAX_LEVERAGE}
              step={1}
              value={effectiveLev}
              onChange={(e) => setLeverage(Number(e.target.value))}
              className="w-full accent-[#f4b41a]"
            />
            <div className="grid grid-cols-6 gap-1">
              {LEVERAGE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setLeverage(preset)}
                  className="py-1 rounded-md border font-mono text-[10px] font-semibold"
                  style={{
                    borderColor: effectiveLev === preset ? '#f4b41a' : '#2a2620',
                    backgroundColor: effectiveLev === preset ? 'rgba(244,180,26,0.14)' : '#1c1a17',
                    color: effectiveLev === preset ? '#f4b41a' : '#8b8273',
                  }}
                >
                  {preset}x
                </button>
              ))}
            </div>
            {extremeLev && (
              <div className="px-2.5 py-2 rounded-lg border border-[#F26419]/40 bg-[#d32f2f]/10 flex items-start gap-2 text-[11px] text-[#FDBA74]">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#F26419]" />
                <span>Extreme leverage: {estLiqDistance.toFixed(3)}% move liquidates position.</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="number"
              step="any"
              placeholder="TP Price"
              value={tpInput}
              onChange={(e) => setTpInput(e.target.value)}
              className="w-full rounded-lg border border-[#2a2620] bg-[#0e0d0b] px-2.5 py-1.5 font-mono text-xs outline-none"
            />
            <input
              type="number"
              step="any"
              placeholder="SL Price"
              value={slInput}
              onChange={(e) => setSlInput(e.target.value)}
              className="w-full rounded-lg border border-[#2a2620] bg-[#0e0d0b] px-2.5 py-1.5 font-mono text-xs outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => void handleOpenPosition()}
            className="w-full py-3 rounded-xl font-bold text-sm"
            style={{
              background: side === 'long' ? '#10B981' : '#E53935',
              color: side === 'long' ? '#041C13' : '#FFFFFF',
            }}
          >
            Open {side === 'long' ? 'Long' : 'Short'} {activeMarket.base} · {effectiveLev}x
          </button>

          <div className="rounded-xl border border-[#2a2620] bg-[#0e0d0b]/70 p-3 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-[#8b8273]">Position Size</span>
              <span className="font-mono font-semibold">${estNotional.toLocaleString('en-US', { maximumFractionDigits: 2 })}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8b8273]">Est. Liq.</span>
              <span className="font-mono font-semibold text-[#FF9B62]">${formatPrice(estLiqPrice, activeMarket.priceDecimals)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8b8273]">Liq. Distance</span>
              <span className="font-mono">{estLiqDistance.toFixed(effectiveLev >= 200 ? 3 : 2)}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8b8273]">Est. Fee (0.02%)</span>
              <span className="font-mono">${estOpenFee.toFixed(2)}</span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
