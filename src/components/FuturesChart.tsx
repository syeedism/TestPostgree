import React, { useEffect, useRef, useState } from 'react';
import { CandlestickChart, LineChart } from 'lucide-react';
import {
  formatPrice,
  formatSignedUsd,
  calcUnrealizedPnl,
  type Candle,
  type FuturesPosition,
  type FuturesTimeframe,
} from '../utils/futuresMath';

interface FuturesChartProps {
  candles: Candle[];
  markPrice: number;
  prevPrice: number;
  priceDecimals: number;
  timeframe: FuturesTimeframe;
  onChangeTimeframe: (tf: FuturesTimeframe) => void;
  positions: FuturesPosition[];
  previewLiqPrice?: number | null;
  previewSide?: 'long' | 'short';
}

const TIMEFRAMES: FuturesTimeframe[] = ['15s', '1m', '5m', '15m', '1h'];

function formatCandleTime(ms: number, tf: FuturesTimeframe): string {
  const d = new Date(ms);
  if (tf === '15s') {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  }
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function FuturesChart({
  candles,
  markPrice,
  prevPrice,
  priceDecimals,
  timeframe,
  onChangeTimeframe,
  positions,
  previewLiqPrice,
  previewSide = 'long',
}: FuturesChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [chartType, setChartType] = useState<'candles' | 'line'>('candles');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 800, h: 360 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ w: Math.floor(rect.width), h: Math.floor(rect.height) });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || candles.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(size.w * dpr);
    canvas.height = Math.floor(size.h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const w = size.w;
    const h = size.h;
    const padLeft = 10;
    const padRight = w < 480 ? 74 : 88;
    const padTop = 20;
    const padBottom = 26;
    const plotW = Math.max(40, w - padLeft - padRight);
    const plotH = Math.max(60, h - padTop - padBottom);
    const volH = Math.floor(plotH * 0.18);
    const pricePlotH = plotH - volH - 8;

    ctx.clearRect(0, 0, w, h);

    // Subtle holographic radial wash behind chart
    const bgGrad = ctx.createRadialGradient(w * 0.35, h * 0.25, 10, w * 0.5, h * 0.5, Math.max(w, h) * 0.8);
    bgGrad.addColorStop(0, 'rgba(244, 180, 26, 0.045)');
    bgGrad.addColorStop(0.55, 'rgba(14, 13, 11, 0.0)');
    bgGrad.addColorStop(1, 'rgba(211, 47, 47, 0.04)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Determine price bounds including visible candles + active mark price + nearby position lines
    let minP = Infinity;
    let maxP = -Infinity;
    let maxVol = 0;

    for (const c of candles) {
      if (c.low < minP) minP = c.low;
      if (c.high > maxP) maxP = c.high;
      if (c.volume > maxVol) maxVol = c.volume;
    }
    if (markPrice > 0) {
      minP = Math.min(minP, markPrice);
      maxP = Math.max(maxP, markPrice);
    }

    const rawSpan = Math.max(maxP - minP, markPrice * 0.0012 || 0.01);
    for (const pos of positions) {
      if (Math.abs(pos.entryPrice - markPrice) <= rawSpan * 3.5) {
        minP = Math.min(minP, pos.entryPrice);
        maxP = Math.max(maxP, pos.entryPrice);
      }
      if (Math.abs(pos.liquidationPrice - markPrice) <= rawSpan * 2.5) {
        minP = Math.min(minP, pos.liquidationPrice);
        maxP = Math.max(maxP, pos.liquidationPrice);
      }
      if (pos.takeProfit && Math.abs(pos.takeProfit - markPrice) <= rawSpan * 2.5) {
        minP = Math.min(minP, pos.takeProfit);
        maxP = Math.max(maxP, pos.takeProfit);
      }
      if (pos.stopLoss && Math.abs(pos.stopLoss - markPrice) <= rawSpan * 2.5) {
        minP = Math.min(minP, pos.stopLoss);
        maxP = Math.max(maxP, pos.stopLoss);
      }
    }
    if (previewLiqPrice && Math.abs(previewLiqPrice - markPrice) <= rawSpan * 2.2) {
      minP = Math.min(minP, previewLiqPrice);
      maxP = Math.max(maxP, previewLiqPrice);
    }

    const finalSpan = Math.max(maxP - minP, markPrice * 0.0008 || 0.01);
    const padPrice = finalSpan * 0.1;
    const pMin = minP - padPrice;
    const pMax = maxP + padPrice;
    const pRange = Math.max(pMax - pMin, 0.000001);

    const priceToY = (p: number) => padTop + (1 - (p - pMin) / pRange) * pricePlotH;
    const idxToX = (i: number) => {
      const slot = plotW / Math.max(candles.length, 1);
      return padLeft + slot * (i + 0.5);
    };

    // Horizontal grid lines & right price axis labels
    const gridSteps = 5;
    ctx.lineWidth = 1;
    ctx.font = '500 10px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    for (let i = 0; i <= gridSteps; i++) {
      const ratio = i / gridSteps;
      const y = padTop + ratio * pricePlotH;
      const pVal = pMax - ratio * pRange;

      ctx.strokeStyle = 'rgba(245, 241, 232, 0.055)';
      ctx.beginPath();
      ctx.moveTo(padLeft, Math.round(y) + 0.5);
      ctx.lineTo(padLeft + plotW, Math.round(y) + 0.5);
      ctx.stroke();

      ctx.fillStyle = 'rgba(184, 175, 160, 0.72)';
      ctx.fillText(formatPrice(pVal, priceDecimals), padLeft + plotW + 8, y);
    }

    // Vertical time ticks
    const tickCount = w < 520 ? 4 : 6;
    const tickStep = Math.max(1, Math.floor(candles.length / tickCount));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let i = 0; i < candles.length; i += tickStep) {
      const x = idxToX(i);
      ctx.strokeStyle = 'rgba(245, 241, 232, 0.035)';
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + 0.5, padTop);
      ctx.lineTo(Math.round(x) + 0.5, padTop + plotH);
      ctx.stroke();

      ctx.fillStyle = 'rgba(139, 130, 115, 0.85)';
      ctx.fillText(formatCandleTime(candles[i].time, timeframe), x, padTop + plotH + 8);
    }

    // Right price axis separator
    ctx.strokeStyle = 'rgba(244, 180, 26, 0.14)';
    ctx.beginPath();
    ctx.moveTo(padLeft + plotW + 0.5, 0);
    ctx.lineTo(padLeft + plotW + 0.5, h);
    ctx.stroke();

    const slotW = plotW / Math.max(candles.length, 1);
    const bodyW = Math.max(2, Math.min(12, slotW * 0.64));
    const volBaseY = padTop + plotH;

    // Volume histogram
    if (maxVol > 0) {
      for (let i = 0; i < candles.length; i++) {
        const c = candles[i];
        const bull = c.close >= c.open;
        const barH = Math.max(2, (c.volume / maxVol) * volH);
        const x = idxToX(i) - bodyW / 2;
        ctx.fillStyle = bull ? 'rgba(52, 211, 153, 0.18)' : 'rgba(229, 57, 53, 0.2)';
        ctx.fillRect(x, volBaseY - barH, bodyW, barH);
      }
    }

    // Draw candles OR line chart
    if (chartType === 'candles') {
      for (let i = 0; i < candles.length; i++) {
        const c = candles[i];
        const bull = c.close >= c.open;
        const x = idxToX(i);
        const highY = priceToY(c.high);
        const lowY = priceToY(c.low);
        const openY = priceToY(c.open);
        const closeY = priceToY(c.close);

        const color = bull ? '#34D399' : '#E53935';
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(Math.round(x) + 0.5, highY);
        ctx.lineTo(Math.round(x) + 0.5, lowY);
        ctx.stroke();

        const top = Math.min(openY, closeY);
        const bh = Math.max(1.8, Math.abs(closeY - openY));
        ctx.fillStyle = bull ? '#34D399' : '#E53935';
        ctx.fillRect(x - bodyW / 2, top, bodyW, bh);
      }
    } else {
      const grad = ctx.createLinearGradient(0, padTop, 0, padTop + pricePlotH);
      grad.addColorStop(0, 'rgba(244, 180, 26, 0.28)');
      grad.addColorStop(1, 'rgba(244, 180, 26, 0.0)');

      ctx.beginPath();
      for (let i = 0; i < candles.length; i++) {
        const x = idxToX(i);
        const y = priceToY(candles[i].close);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = '#F4B41A';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.lineTo(idxToX(candles.length - 1), padTop + pricePlotH);
      ctx.lineTo(idxToX(0), padTop + pricePlotH);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
    }

    // Helper for horizontal overlay lines + pill badges
    const drawOverlayLine = (
      price: number,
      stroke: string,
      badgeBg: string,
      badgeText: string,
      leftLabel: string,
      dash: number[] = [5, 4]
    ) => {
      const y = priceToY(price);
      if (y < padTop - 6 || y > padTop + pricePlotH + 6) return;

      ctx.save();
      ctx.setLineDash(dash);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(padLeft + plotW, y);
      ctx.stroke();
      ctx.restore();

      // Left tag
      if (leftLabel) {
        ctx.font = '600 10px "JetBrains Mono", ui-monospace, monospace';
        const tw = ctx.measureText(leftLabel).width;
        const bx = padLeft + 6;
        const by = y - 9;
        ctx.fillStyle = badgeBg;
        ctx.beginPath();
        ctx.roundRect(bx, by, tw + 12, 18, 4);
        ctx.fill();
        ctx.fillStyle = badgeText;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(leftLabel, bx + 6, y);
      }

      // Right axis tag
      const rx = padLeft + plotW + 3;
      const rw = padRight - 6;
      ctx.fillStyle = badgeBg;
      ctx.beginPath();
      ctx.roundRect(rx, y - 9, rw, 18, 4);
      ctx.fill();
      ctx.fillStyle = badgeText;
      ctx.font = '600 10px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(formatPrice(price, priceDecimals), rx + rw / 2, y);
    };

    // Preview estimated liquidation line while configuring order
    if (positions.length === 0 && previewLiqPrice && previewLiqPrice > 0) {
      drawOverlayLine(
        previewLiqPrice,
        previewSide === 'long' ? 'rgba(229, 57, 53, 0.55)' : 'rgba(242, 100, 25, 0.55)',
        'rgba(127, 29, 29, 0.85)',
        '#FCA5A5',
        `EST. LIQ (${previewSide.toUpperCase()})`,
        [3, 4]
      );
    }

    // Active position Entry, Liq, TP, SL overlays
    for (const pos of positions) {
      const livePnl = calcUnrealizedPnl(pos.side, pos.entryPrice, markPrice, pos.size);
      const isLong = pos.side === 'long';
      drawOverlayLine(
        pos.entryPrice,
        isLong ? 'rgba(52, 211, 153, 0.85)' : 'rgba(229, 57, 53, 0.85)',
        isLong ? 'rgba(6, 78, 59, 0.92)' : 'rgba(127, 29, 29, 0.92)',
        '#FFFFFF',
        `${isLong ? 'LONG' : 'SHORT'} ${pos.leverage}x · ${formatSignedUsd(livePnl)}`,
        [6, 4]
      );
      drawOverlayLine(
        pos.liquidationPrice,
        'rgba(242, 100, 25, 0.9)',
        'rgba(124, 45, 18, 0.92)',
        '#FED7AA',
        `LIQ ${pos.leverage}x`,
        [2, 3]
      );
      if (pos.takeProfit) {
        drawOverlayLine(
          pos.takeProfit,
          'rgba(124, 179, 66, 0.85)',
          'rgba(54, 83, 20, 0.92)',
          '#ECFCCB',
          'TP',
          [4, 4]
        );
      }
      if (pos.stopLoss) {
        drawOverlayLine(
          pos.stopLoss,
          'rgba(211, 47, 47, 0.85)',
          'rgba(127, 29, 29, 0.92)',
          '#FECACA',
          'SL',
          [4, 4]
        );
      }
    }

    // Live Mark Price dashed line + pulsing beacon + right axis pill
    const tickUp = markPrice >= prevPrice;
    const liveColor = tickUp ? '#34D399' : '#E53935';
    const liveY = priceToY(markPrice);
    if (liveY >= padTop - 4 && liveY <= padTop + pricePlotH + 4) {
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = liveColor;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(padLeft, liveY);
      ctx.lineTo(padLeft + plotW, liveY);
      ctx.stroke();
      ctx.restore();

      const lastX = idxToX(candles.length - 1);
      ctx.fillStyle = tickUp ? 'rgba(52, 211, 153, 0.25)' : 'rgba(229, 57, 53, 0.25)';
      ctx.beginPath();
      ctx.arc(lastX, liveY, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = liveColor;
      ctx.beginPath();
      ctx.arc(lastX, liveY, 3, 0, Math.PI * 2);
      ctx.fill();

      const rx = padLeft + plotW + 3;
      const rw = padRight - 6;
      ctx.fillStyle = liveColor;
      ctx.beginPath();
      ctx.roundRect(rx, liveY - 10, rw, 20, 4);
      ctx.fill();
      ctx.fillStyle = '#0E0D0B';
      ctx.font = '700 10px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(formatPrice(markPrice, priceDecimals), rx + rw / 2, liveY);
    }

    // Interactive crosshair
    if (hoverIdx !== null && hoverPos && hoverIdx >= 0 && hoverIdx < candles.length) {
      const cx = idxToX(hoverIdx);
      const cy = Math.min(Math.max(hoverPos.y, padTop), padTop + plotH);

      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = 'rgba(244, 180, 26, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, padTop);
      ctx.lineTo(cx, padTop + plotH);
      ctx.moveTo(padLeft, cy);
      ctx.lineTo(padLeft + plotW, cy);
      ctx.stroke();
      ctx.restore();
    }
  }, [candles, chartType, hoverIdx, hoverPos, markPrice, positions, prevPrice, previewLiqPrice, previewSide, priceDecimals, size, timeframe]);

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const padLeft = 10;
    const padRight = size.w < 480 ? 74 : 88;
    const plotW = Math.max(40, size.w - padLeft - padRight);
    const rel = (x - padLeft) / plotW;
    if (rel < 0 || rel > 1 || candles.length === 0) {
      setHoverIdx(null);
      setHoverPos(null);
      return;
    }
    const idx = Math.min(candles.length - 1, Math.max(0, Math.floor(rel * candles.length)));
    setHoverIdx(idx);
    setHoverPos({ x, y });
  };

  const activeCandle = hoverIdx !== null && candles[hoverIdx] ? candles[hoverIdx] : candles[candles.length - 1];
  const isBullCandle = activeCandle ? activeCandle.close >= activeCandle.open : true;

  return (
    <div className="flex flex-col">
      {/* Chart Toolbar */}
      <div
        className="px-3.5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2"
        style={{ borderColor: 'var(--hd-border)' }}
      >
        <div className="flex items-center gap-1">
          {TIMEFRAMES.map((tf) => {
            const active = timeframe === tf;
            return (
              <button
                key={tf}
                type="button"
                onClick={() => onChangeTimeframe(tf)}
                className="px-2.5 py-1 rounded-md font-mono text-[11px] font-semibold transition-colors"
                style={{
                  backgroundColor: active ? 'var(--hd-amber-soft)' : 'transparent',
                  color: active ? 'var(--hd-amber)' : 'var(--hd-text-muted)',
                }}
              >
                {tf}
              </button>
            );
          })}
        </div>

        {/* Live OHLC readout */}
        {activeCandle && (
          <div className="hidden md:flex items-center gap-3 font-mono text-[11px]" style={{ color: 'var(--hd-text-muted)' }}>
            <span>
              O <strong style={{ color: isBullCandle ? '#34D399' : '#E53935' }}>{formatPrice(activeCandle.open, priceDecimals)}</strong>
            </span>
            <span>
              H <strong style={{ color: isBullCandle ? '#34D399' : '#E53935' }}>{formatPrice(activeCandle.high, priceDecimals)}</strong>
            </span>
            <span>
              L <strong style={{ color: isBullCandle ? '#34D399' : '#E53935' }}>{formatPrice(activeCandle.low, priceDecimals)}</strong>
            </span>
            <span>
              C <strong style={{ color: isBullCandle ? '#34D399' : '#E53935' }}>{formatPrice(activeCandle.close, priceDecimals)}</strong>
            </span>
          </div>
        )}

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setChartType('candles')}
            aria-label="Candlestick chart"
            className="p-1.5 rounded-md transition-colors"
            style={{
              backgroundColor: chartType === 'candles' ? 'var(--hd-amber-soft)' : 'transparent',
              color: chartType === 'candles' ? 'var(--hd-amber)' : 'var(--hd-text-muted)',
            }}
          >
            <CandlestickChart className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setChartType('line')}
            aria-label="Line chart"
            className="p-1.5 rounded-md transition-colors"
            style={{
              backgroundColor: chartType === 'line' ? 'var(--hd-amber-soft)' : 'transparent',
              color: chartType === 'line' ? 'var(--hd-amber)' : 'var(--hd-text-muted)',
            }}
          >
            <LineChart className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Responsive Canvas Viewport */}
      <div
        ref={containerRef}
        className="relative w-full h-[300px] sm:h-[360px] lg:h-[400px] select-none"
      >
        <canvas
          ref={canvasRef}
          onPointerMove={handlePointerMove}
          onPointerLeave={() => {
            setHoverIdx(null);
            setHoverPos(null);
          }}
          className="w-full h-full block cursor-crosshair touch-none"
        />

        {/* Compact mobile OHLC hover tooltip */}
        {hoverIdx !== null && activeCandle && (
          <div
            className="md:hidden absolute top-2 left-2 px-2.5 py-1.5 rounded-lg border font-mono text-[10px] pointer-events-none flex items-center gap-2"
            style={{
              backgroundColor: 'rgba(14, 13, 11, 0.9)',
              borderColor: 'var(--hd-border-strong)',
              color: 'var(--hd-text-secondary)',
            }}
          >
            <span>O {formatPrice(activeCandle.open, priceDecimals)}</span>
            <span>H {formatPrice(activeCandle.high, priceDecimals)}</span>
            <span>L {formatPrice(activeCandle.low, priceDecimals)}</span>
            <span style={{ color: isBullCandle ? '#34D399' : '#E53935' }}>
              C {formatPrice(activeCandle.close, priceDecimals)}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
