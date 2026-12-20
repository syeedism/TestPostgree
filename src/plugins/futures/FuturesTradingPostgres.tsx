import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Flame,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useLiveCryptoFeed } from '../../hooks/useLiveCryptoFeed';
import {
  calcBustDistancePercent,
  calcLiquidationPrice,
  calcNotional,
  calcOpenFee,
  calcPositionSize,
  calcRoePercent,
  calcUnrealizedPnl,
  clampLeverage,
  formatCompactNumber,
  formatPrice,
  formatSignedUsd,
  FUTURES_MARKETS,
  type FuturesPosition,
  type FuturesSide,
  type FuturesTimeframe,
} from '../../utils/futuresMath';
import { FuturesChart } from '../../components/FuturesChart';

const LEVERAGE_PRESETS = [5, 10, 25, 50, 100, 250, 500, 1000];

export interface FuturesLimits {
  enabled: boolean;
  maxLeverage: number;
  minMarginUsd: number;
  maxMarginUsd: number;
  feeRate: number;
}

interface FuturesApiPosition extends FuturesPosition {
  status: 'open' | 'closed';
  exitPrice?: number;
  reason?: 'manual' | 'tp' | 'sl' | 'liquidated';
  realizedPnl?: number;
  roePercent?: number;
  payout?: number;
  closedAt?: number;
}

interface FuturesApiState {
  limits: FuturesLimits;
  balance: number;
  prices: Record<string, number>;
  openPositions: FuturesApiPosition[];
  history: FuturesApiPosition[];
  unrealizedPnl: number;
}

export interface FuturesTradingProps {
  /** Bump to reload state after wallet changes elsewhere (websocket `wallet:updated`). */
  refreshTick?: number;
  /** Called after any open/close so the app can refresh the signed-in user's wallet. */
  onWalletChanged?: () => void;
}

/**
 * Live crypto futures. Everything that moves money is server-authoritative:
 * margin comes from the Main Wallet, prices are fetched by the server, and the
 * server liquidates / fills TP+SL itself. The chart prices here are display-only.
 */
export function FuturesTradingPostgres({ refreshTick = 0, onWalletChanged }: FuturesTradingProps) {
  const [state, setState] = useState<FuturesApiState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [marketId, setMarketId] = useState<string>('btc');
  const [timeframe, setTimeframe] = useState<FuturesTimeframe>('15s');
  const [side, setSide] = useState<FuturesSide>('long');
  const [marginInput, setMarginInput] = useState<string>('25');
  const [leverage, setLeverage] = useState<number>(10);
  const [tpInput, setTpInput] = useState<string>('');
  const [slInput, setSlInput] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'positions' | 'history'>('positions');
  const [notice, setNotice] = useState<{ text: string; tone: 'win' | 'loss' | 'warn' } | null>(null);

  const activeMarket = useMemo(
    () => FUTURES_MARKETS.find((m) => m.id === marketId) || FUTURES_MARKETS[0],
    [marketId]
  );

  const { tickers, activeTicker, candles, source } = useLiveCryptoFeed(activeMarket, timeframe);

  const positions = state?.openPositions ?? [];
  const history = state?.history ?? [];
  const balance = state?.balance ?? 0;
  const limits: FuturesLimits = state?.limits ?? {
    enabled: false,
    maxLeverage: 100,
    minMarginUsd: 0.5,
    maxMarginUsd: 1000,
    feeRate: 0.0002,
  };

  const loadState = useCallback(async () => {
    try {
      const data = await apiRequest<FuturesApiState>('/api/futures/state');
      setState(data);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load futures.');
    }
  }, []);

  useEffect(() => {
    void loadState();
  }, [loadState, refreshTick]);

  // Positions can be liquidated / TP-SL filled by the server at any time: poll state.
  useEffect(() => {
    const t = window.setInterval(() => void loadState(), positions.length > 0 ? 3000 : 15000);
    return () => window.clearInterval(t);
  }, [loadState, positions.length]);

  // Surface server-side settlements (liquidation / TP / SL) that happened between polls.
  const [seenClosed, setSeenClosed] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (!state) return;
    const ids = new Set(state.history.map((h) => h.id));
    if (seenClosed === null) {
      setSeenClosed(ids);
      return;
    }
    const fresh = state.history.filter((h) => !seenClosed.has(h.id));
    if (fresh.length > 0) {
      const h = fresh[0];
      if (h.reason && h.reason !== 'manual') {
        const label = h.reason === 'liquidated' ? 'Liquidated' : h.reason === 'tp' ? 'Take profit hit' : 'Stop loss hit';
        setNotice({
          text: `${label}: ${h.base} ${h.leverage}x · ${formatSignedUsd(h.realizedPnl ?? 0)}`,
          tone: (h.realizedPnl ?? 0) >= 0 ? 'win' : 'loss',
        });
      }
      setSeenClosed(new Set([...seenClosed, ...ids]));
      onWalletChanged?.();
    }
  }, [state, seenClosed, onWalletChanged]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(t);
  }, [notice]);

  const showNotice = useCallback((text: string, tone: 'win' | 'loss' | 'warn') => {
    setNotice({ text, tone });
  }, []);

  useEffect(() => {
    if (leverage > limits.maxLeverage) setLeverage(limits.maxLeverage);
  }, [leverage, limits.maxLeverage]);

  const closePosition = useCallback(
    async (pos: FuturesApiPosition) => {
      if (busy) return;
      setBusy(true);
      try {
        const data = await apiRequest<{ position: FuturesApiPosition; state: FuturesApiState }>(
          `/api/futures/close/${encodeURIComponent(pos.id)}`,
          { method: 'POST', body: JSON.stringify({}) }
        );
        setState(data.state);
        setSeenClosed((prev) => new Set([...(prev ?? []), data.position.id]));
        onWalletChanged?.();
        const pnl = data.position.realizedPnl ?? 0;
        showNotice(
          `${data.position.reason === 'liquidated' ? 'Liquidated' : 'Closed'} ${pos.base} ${pos.leverage}x · ${formatSignedUsd(pnl)}`,
          pnl >= 0 ? 'win' : 'loss'
        );
      } catch (err) {
        showNotice(err instanceof Error ? err.message : 'Could not close position', 'warn');
        void loadState();
      } finally {
        setBusy(false);
      }
    },
    [busy, loadState, onWalletChanged, showNotice]
  );

  const parsedMargin = Math.max(0, Number(marginInput) || 0);
  const effectiveLev = clampLeverage(leverage, limits.maxLeverage);
  const entryPrice = activeTicker.price;
  const estNotional = calcNotional(parsedMargin, effectiveLev);
  const estSize = calcPositionSize(parsedMargin, effectiveLev, entryPrice);
  const estOpenFee = calcOpenFee(parsedMargin, effectiveLev, limits.feeRate);
  const estLiqPrice = calcLiquidationPrice(side, entryPrice, effectiveLev);
  const estLiqDistance = calcBustDistancePercent(side, entryPrice, estLiqPrice);
  void estSize;

  const totalUnrealizedPnl = useMemo(
    () =>
      positions.reduce((acc, pos) => {
        const mark = tickers[pos.marketId]?.price ?? state?.prices[pos.marketId] ?? pos.entryPrice;
        return acc + calcUnrealizedPnl(pos.side, pos.entryPrice, mark, pos.size);
      }, 0),
    [positions, tickers, state?.prices]
  );

  const activeMarketPositions = useMemo(
    () => positions.filter((p) => p.marketId === activeMarket.id),
    [activeMarket.id, positions]
  );

  const handleOpenPosition = async () => {
    if (busy) return;
    if (parsedMargin < limits.minMarginUsd) {
      showNotice(`Minimum margin is $${limits.minMarginUsd.toFixed(2)}.`, 'warn');
      return;
    }
    if (parsedMargin > limits.maxMarginUsd) {
      showNotice(`Maximum margin per position is $${limits.maxMarginUsd.toFixed(2)}.`, 'warn');
      return;
    }
    if (parsedMargin + estOpenFee > balance + 1e-9) {
      showNotice(`Insufficient Main Wallet balance ($${balance.toFixed(2)}).`, 'warn');
      return;
    }
    setBusy(true);
    try {
      const data = await apiRequest<{ position: FuturesApiPosition; state: FuturesApiState }>(
        '/api/futures/open',
        {
          method: 'POST',
          body: JSON.stringify({
            marketId: activeMarket.id,
            side,
            margin: parsedMargin,
            leverage: effectiveLev,
            takeProfit: tpInput.trim() ? Number(tpInput) : null,
            stopLoss: slInput.trim() ? Number(slInput) : null,
          }),
        }
      );
      setState(data.state);
      setTpInput('');
      setSlInput('');
      setActiveTab('positions');
      onWalletChanged?.();
      showNotice(`Opened ${side.toUpperCase()} ${activeMarket.base} ${effectiveLev}x at $${formatPrice(data.position.entryPrice, activeMarket.priceDecimals)}`, 'win');
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Failed to open position', 'warn');
    } finally {
      setBusy(false);
    }
  };

  if (!state && !loadError) {
    return <div className="px-6 py-16 text-center text-sm text-[#A39A8C]">Loading futures…</div>;
  }
  if (!state && loadError) {
    return (
      <div className="px-6 py-16 text-center text-sm text-[#FCA5A5]">
        {loadError}
        <div className="mt-3">
          <button type="button" onClick={() => void loadState()} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#E5A93C] text-[#0D0C0A]">
            Retry
          </button>
        </div>
      </div>
    );
  }

  const tickUp = activeTicker.price >= activeTicker.prevPrice;
  const extremeLev = effectiveLev >= 250;

  return (
    <div className="space-y-4 text-[#F4F0E8]">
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
                borderColor: selected ? '#E5A93C' : '#302C26',
                backgroundColor: selected ? 'rgba(244,180,26,0.12)' : 'rgba(21,20,18,0.85)',
              }}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="font-bold text-xs">{m.pairLabel}</span>
                <span className="font-mono text-[10px] font-semibold" style={{ color: up ? '#2EC486' : '#E55B4D' }}>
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

      {!limits.enabled && (
        <div className="px-4 py-2.5 rounded-xl border border-[#E5A93C]/40 bg-[#E5A93C]/10 text-xs font-medium text-[#E5A93C]">
          Futures trading is currently paused by Admin. You can still close open positions.
        </div>
      )}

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
                : '#E5A93C',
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
            <div className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-4" style={{ borderColor: '#302C26' }}>
              <div className="flex items-center gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-bold text-lg">{activeMarket.pairLabel}</h2>
                    <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-[#c84300]/25 text-[#FF9B62]">
                      Up to {limits.maxLeverage}x
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-[#A39A8C]">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: source === 'binance-live' ? '#2EC486' : '#E5A93C' }} />
                      {source === 'binance-live' ? 'Live Market' : source === 'coinbase-spot' ? 'Spot Sync' : 'Live Sim'}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Wallet className="w-3 h-3" />
                      Main Wallet
                    </span>
                  </div>
                </div>
                <div>
                  <p className="font-mono font-bold text-xl" style={{ color: tickUp ? '#2EC486' : '#E55B4D' }}>
                    ${formatPrice(activeTicker.price, activeMarket.priceDecimals)}
                  </p>
                  <p className="font-mono text-[11px]" style={{ color: activeTicker.change24h >= 0 ? '#2EC486' : '#E55B4D' }}>
                    {activeTicker.change24h >= 0 ? '+' : ''}
                    {activeTicker.change24h.toFixed(2)}%
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-5 text-xs">
                <div>
                  <p className="text-[10px] text-[#A39A8C]">24h High</p>
                  <p className="font-mono font-semibold">${formatPrice(activeTicker.high24h, activeMarket.priceDecimals)}</p>
                </div>
                <div>
                  <p className="text-[10px] text-[#A39A8C]">24h Low</p>
                  <p className="font-mono font-semibold">${formatPrice(activeTicker.low24h, activeMarket.priceDecimals)}</p>
                </div>
                <div className="hidden sm:block">
                  <p className="text-[10px] text-[#A39A8C]">24h Vol</p>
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
          <div className="rounded-2xl border overflow-hidden" style={{ backgroundColor: '#151412', borderColor: '#302C26' }}>
            <div className="px-4 py-3 border-b flex items-center justify-between gap-3" style={{ borderColor: '#302C26' }}>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('positions')}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold"
                  style={{
                    backgroundColor: activeTab === 'positions' ? 'rgba(244,180,26,0.14)' : 'transparent',
                    color: activeTab === 'positions' ? '#E5A93C' : '#b8afa0',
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
                    color: activeTab === 'history' ? '#E5A93C' : '#b8afa0',
                  }}
                >
                  Trade History ({history.length})
                </button>
              </div>
              {positions.length > 0 && (
                <span className="font-mono text-xs font-semibold" style={{ color: totalUnrealizedPnl >= 0 ? '#2EC486' : '#E55B4D' }}>
                  uPnL {formatSignedUsd(totalUnrealizedPnl)}
                </span>
              )}
            </div>

            {activeTab === 'positions' ? (
              positions.length === 0 ? (
                <div className="px-6 py-8 text-center text-xs text-[#A39A8C]">
                  No open positions yet. Pick Long or Short — margin is taken from your Main Wallet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs whitespace-nowrap">
                    <thead>
                      <tr className="text-left border-b border-[#302C26] text-[#A39A8C]">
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
                        const mark = tickers[pos.marketId]?.price ?? state?.prices[pos.marketId] ?? pos.entryPrice;
                        const pnl = calcUnrealizedPnl(pos.side, pos.entryPrice, mark, pos.size);
                        const roe = calcRoePercent(pnl, pos.margin);
                        const isLong = pos.side === 'long';
                        return (
                          <tr key={pos.id} className="border-b border-white/5 last:border-b-0">
                            <td className="py-3 px-4 font-semibold">
                              <span className="inline-flex items-center gap-1.5">
                                {isLong ? <ArrowUpRight className="w-3.5 h-3.5 text-[#2EC486]" /> : <ArrowDownRight className="w-3.5 h-3.5 text-[#E55B4D]" />}
                                {pos.pairLabel} ({pos.leverage}x)
                              </span>
                            </td>
                            <td className="py-3 px-3 font-mono">${pos.notional.toLocaleString('en-US', { maximumFractionDigits: 0 })}</td>
                            <td className="py-3 px-3 font-mono">${formatPrice(pos.entryPrice, m.priceDecimals)}</td>
                            <td className="py-3 px-3 font-mono text-[#FF9B62]">${formatPrice(pos.liquidationPrice, m.priceDecimals)}</td>
                            <td className="py-3 px-3 font-mono font-semibold" style={{ color: pnl >= 0 ? '#2EC486' : '#E55B4D' }}>
                              {formatSignedUsd(pnl)} ({roe >= 0 ? '+' : ''}{roe.toFixed(1)}%)
                            </td>
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => void closePosition(pos)}
                                disabled={busy}
                                className="px-3 py-1 rounded-lg text-xs font-semibold bg-[#E5A93C] text-[#0D0C0A] disabled:opacity-50"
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
              <div className="px-6 py-8 text-center text-xs text-[#A39A8C]">
                Closed and liquidated trades will appear here.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs whitespace-nowrap">
                  <thead>
                    <tr className="text-left border-b border-[#302C26] text-[#A39A8C]">
                      <th className="py-2.5 px-4">Trade</th>
                      <th className="py-2.5 px-3">Entry → Exit</th>
                      <th className="py-2.5 px-3">Realized PnL</th>
                      <th className="py-2.5 px-4 text-right">Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((tr) => {
                      const m = FUTURES_MARKETS.find((x) => x.id === tr.marketId) || activeMarket;
                      const won = (tr.realizedPnl ?? 0) >= 0;
                      return (
                        <tr key={tr.id} className="border-b border-white/5 last:border-b-0">
                          <td className="py-3 px-4 font-semibold">{tr.pairLabel} · {tr.side.toUpperCase()} {tr.leverage}x</td>
                          <td className="py-3 px-3 font-mono text-[#b8afa0]">
                            ${formatPrice(tr.entryPrice, m.priceDecimals)} → ${formatPrice(tr.exitPrice ?? tr.entryPrice, m.priceDecimals)}
                          </td>
                          <td className="py-3 px-3 font-mono font-semibold" style={{ color: won ? '#2EC486' : '#E55B4D' }}>
                            {formatSignedUsd(tr.realizedPnl ?? 0)} ({(tr.roePercent ?? 0) >= 0 ? '+' : ''}{(tr.roePercent ?? 0).toFixed(1)}%)
                          </td>
                          <td className="py-3 px-4 text-right font-mono uppercase text-[10px] text-[#A39A8C]">{tr.reason}</td>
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
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0D0C0A]">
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
                backgroundColor: side === 'short' ? '#E55B4D' : 'transparent',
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
              <span className="font-mono text-[11px] text-[#A39A8C]">
                Avail: <strong className="text-[#E5A93C]">${balance.toFixed(2)}</strong>
              </span>
            </div>
            <input
              type="number"
              min={limits.minMarginUsd}
              max={limits.maxMarginUsd}
              step="any"
              value={marginInput}
              onChange={(e) => setMarginInput(e.target.value)}
              className="w-full rounded-xl border border-[#3d362c] bg-[#0D0C0A] px-3 py-2 font-mono text-sm font-semibold outline-none"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#b8afa0]">Leverage</span>
              <span className="inline-flex items-center gap-1 font-mono text-base font-bold" style={{ color: extremeLev ? '#F26419' : '#E5A93C' }}>
                {extremeLev && <Flame className="w-3.5 h-3.5" />}
                {effectiveLev}x
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={limits.maxLeverage}
              step={1}
              value={effectiveLev}
              onChange={(e) => setLeverage(Number(e.target.value))}
              className="w-full accent-[#E5A93C]"
            />
            <div className="flex flex-wrap gap-1">
              {LEVERAGE_PRESETS.filter((p) => p <= limits.maxLeverage).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setLeverage(preset)}
                  className="px-2 py-1 rounded-md border font-mono text-[10px] font-semibold"
                  style={{
                    borderColor: effectiveLev === preset ? '#E5A93C' : '#302C26',
                    backgroundColor: effectiveLev === preset ? 'rgba(244,180,26,0.14)' : '#1c1a17',
                    color: effectiveLev === preset ? '#E5A93C' : '#A39A8C',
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
              className="w-full rounded-lg border border-[#302C26] bg-[#0D0C0A] px-2.5 py-1.5 font-mono text-xs outline-none"
            />
            <input
              type="number"
              step="any"
              placeholder="SL Price"
              value={slInput}
              onChange={(e) => setSlInput(e.target.value)}
              className="w-full rounded-lg border border-[#302C26] bg-[#0D0C0A] px-2.5 py-1.5 font-mono text-xs outline-none"
            />
          </div>

          <button
            type="button"
            disabled={busy || !limits.enabled}
            onClick={() => void handleOpenPosition()}
            className="w-full py-3 rounded-xl font-bold text-sm disabled:opacity-50"
            style={{
              background: side === 'long' ? '#10B981' : '#E55B4D',
              color: side === 'long' ? '#041C13' : '#FFFFFF',
            }}
          >
            Open {side === 'long' ? 'Long' : 'Short'} {activeMarket.base} · {effectiveLev}x
          </button>

          <div className="rounded-xl border border-[#302C26] bg-[#0D0C0A]/70 p-3 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-[#A39A8C]">Position Size</span>
              <span className="font-mono font-semibold">${estNotional.toLocaleString('en-US', { maximumFractionDigits: 2 })}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#A39A8C]">Est. Liq.</span>
              <span className="font-mono font-semibold text-[#FF9B62]">${formatPrice(estLiqPrice, activeMarket.priceDecimals)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#A39A8C]">Liq. Distance</span>
              <span className="font-mono">{estLiqDistance.toFixed(effectiveLev >= 200 ? 3 : 2)}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#A39A8C]">Open Fee ({(limits.feeRate * 100).toFixed(3)}%)</span>
              <span className="font-mono">${estOpenFee.toFixed(2)}</span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
