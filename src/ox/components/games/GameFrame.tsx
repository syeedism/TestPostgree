import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Heart,
  Infinity as InfinityIcon,
  ShieldCheck,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { CURRENCY_MAP, CurrencyCode, OriginalGameMeta } from '../../shared/catalog.ts';
import { ClientBet, ClientWallet, formatMoney, formatMultiplier } from '../../lib/api.ts';
import { isAudioMuted, setAudioMuted } from '../../lib/audio.ts';

export const OxLogo: React.FC = () => (
  <span className="inline-flex items-center gap-1.5 select-none">
    <span className="w-6 h-6 rounded-md bg-[#8be000] flex items-center justify-center shrink-0">
      <svg width="15" height="12" viewBox="0 0 28 22" fill="none" aria-hidden="true">
        <path d="M4 3.5C1.5 5.5 0.5 9.2 1.8 13.5C3.1 17.8 6.8 20.5 11.4 20.5C15.8 20.5 18.8 17.6 19.6 13.1C20.4 8.6 18.6 4.4 15.2 2.4L12.6 11.2L8.4 3.2C6.8 2.6 5.2 2.7 4 3.5Z" fill="#0d0f12" />
      </svg>
    </span>
    <span className="font-display font-extrabold tracking-tight text-sm text-white">OX</span>
  </span>
);

export interface GameCommonProps {
  meta: OriginalGameMeta;
  signedIn: boolean;
  wallet: ClientWallet | null;
  currency: CurrencyCode;
  instantMode: boolean;
  onRequireAuth: () => void;
  onBetSettled: (bet: ClientBet, wallet: ClientWallet) => void;
  onWalletUpdated: (wallet: ClientWallet) => void;
  onOpenFairness: (bet?: ClientBet) => void;
  onBack: () => void;
  onOpenMount: () => void;
  onToggleInstant: () => void;
}

export interface AutoBetConfig {
  numGames: number; // 0 = infinite until stopped
  advanced: boolean;
  onWinMode: 'reset' | 'increase';
  onWinPct: number;
  onLossMode: 'reset' | 'increase';
  onLossPct: number;
  stopProfit: number;
  stopLoss: number;
}

export const DEFAULT_AUTO_CONFIG: AutoBetConfig = {
  numGames: 0,
  advanced: false,
  onWinMode: 'reset',
  onWinPct: 0,
  onLossMode: 'reset',
  onLossPct: 0,
  stopProfit: 0,
  stopLoss: 0,
};

export function useAutoBet(options: {
  betAmount: string;
  setBetAmount: (val: string) => void;
  currency: CurrencyCode;
  turbo: boolean;
  signedIn: boolean;
  onRequireAuth: () => void;
  runOnce: (overrideAmount?: number) => Promise<ClientBet | null>;
}) {
  const [mode, setMode] = useState<'manual' | 'auto'>('manual');
  const [config, setConfig] = useState<AutoBetConfig>(DEFAULT_AUTO_CONFIG);
  const [running, setRunning] = useState(false);
  const [played, setPlayed] = useState(0);

  const runningRef = useRef(false);
  const runOnceRef = useRef(options.runOnce);
  const cfgRef = useRef(config);
  const turboRef = useRef(options.turbo);
  const currencyRef = useRef(options.currency);

  runOnceRef.current = options.runOnce;
  cfgRef.current = config;
  turboRef.current = options.turbo;
  currencyRef.current = options.currency;

  const stop = () => {
    runningRef.current = false;
    setRunning(false);
  };

  useEffect(() => {
    return () => {
      runningRef.current = false;
    };
  }, []);

  const fmtAmt = (n: number) => {
    const c = currencyRef.current;
    const dec = c === 'BTC' || c === 'ETH' || c === 'SOL' || c === 'LTC' ? 4 : 2;
    return Math.max(0.01, n).toFixed(dec);
  };

  const start = async () => {
    if (!options.signedIn) {
      options.onRequireAuth();
      return;
    }
    if (runningRef.current) {
      stop();
      return;
    }
    const baseAmt = Math.max(0.01, parseFloat(options.betAmount) || 1);
    let currentAmt = baseAmt;
    let sessionProfit = 0;
    let count = 0;

    runningRef.current = true;
    setRunning(true);
    setPlayed(0);

    while (runningRef.current) {
      const cfg = cfgRef.current;
      if (cfg.numGames > 0 && count >= cfg.numGames) break;

      const bet = await runOnceRef.current(currentAmt);
      if (!bet || !runningRef.current) break;

      count += 1;
      sessionProfit += bet.profit;
      setPlayed(count);

      if (cfg.advanced) {
        if (cfg.stopProfit > 0 && sessionProfit >= cfg.stopProfit) break;
        if (cfg.stopLoss > 0 && -sessionProfit >= cfg.stopLoss) break;
        if (bet.win) {
          currentAmt =
            cfg.onWinMode === 'increase' && cfg.onWinPct > 0
              ? currentAmt * (1 + cfg.onWinPct / 100)
              : baseAmt;
        } else {
          currentAmt =
            cfg.onLossMode === 'increase' && cfg.onLossPct > 0
              ? currentAmt * (1 + cfg.onLossPct / 100)
              : baseAmt;
        }
        options.setBetAmount(fmtAmt(currentAmt));
      }

      const delay = turboRef.current ? 55 : 320;
      await new Promise((r) => setTimeout(r, delay));
    }

    runningRef.current = false;
    setRunning(false);
  };

  return { mode, setMode, config, setConfig, running, played, start, stop };
}

export const OxPrimaryButton: React.FC<{
  onClick: () => void;
  disabled?: boolean;
  tone?: 'gold' | 'green' | 'danger' | 'neutral';
  children: React.ReactNode;
}> = ({ onClick, disabled, tone = 'gold', children }) => {
  const cls =
    tone === 'green'
      ? 'bg-[#10d473] hover:bg-[#1ee883] text-[#052e16]'
      : tone === 'danger'
        ? 'bg-[#f04856] hover:bg-[#ff5c69] text-white'
        : tone === 'neutral'
          ? 'bg-[#2a303c] hover:bg-[#343b49] text-white'
          : 'bg-[#f7c948] hover:bg-[#ffd45e] text-[#0c0e11]';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`w-full py-2.5 sm:py-3 rounded-xl font-bold text-sm transition-all active:scale-[0.99] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-sm ${cls}`}
    >
      {children}
    </button>
  );
};

export const BetAmountInput: React.FC<{
  value: string;
  onChange: (val: string) => void;
  balance: number;
  currency: CurrencyCode;
  disabled?: boolean;
  label?: string;
}> = ({ value, onChange, balance, currency, disabled, label = 'Amount' }) => {
  const num = parseFloat(value) || 0;
  const meta = CURRENCY_MAP[currency] ?? CURRENCY_MAP.USD;
  const setSafe = (n: number) => {
    const clamped = Math.max(0.01, Math.min(Math.max(balance, 100000), n));
    onChange(currency === 'BTC' || currency === 'ETH' ? clamped.toFixed(4) : clamped.toFixed(2));
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px] sm:text-xs">
        <label htmlFor="ox-bet-amount" className="text-[#9aa3b2] font-medium">
          {label}
        </label>
        <span className="font-mono-num text-[#717b8e]">
          {formatMoney(balance, currency)}
        </span>
      </div>
      <div className="flex items-center bg-[#0f1116] border border-[#242a35] rounded-xl overflow-hidden focus-within:border-[#3b4456] transition-colors h-10">
        <span className="pl-2.5 pr-1 text-xs text-[#647084] select-none font-semibold">
          {meta.symbol || ''}
        </span>
        <input
          id="ox-bet-amount"
          type="number"
          min="0.01"
          step="any"
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="flex-1 min-w-0 bg-transparent px-1 py-1.5 text-sm font-mono-num text-white outline-none disabled:opacity-50"
          placeholder="0.00"
        />
        <span
          className="w-4 h-4 rounded-full shrink-0 mr-1.5 flex items-center justify-center text-[9px] font-bold text-[#0c0e11]"
          style={{ backgroundColor: meta.color }}
          title={currency}
        >
          {currency[0]}
        </span>
        <div className="flex items-stretch h-full border-l border-[#242a35] bg-[#1a1f28] shrink-0">
          <button
            type="button"
            disabled={disabled}
            onClick={() => setSafe((num || 1) / 2)}
            className="px-2.5 text-xs font-bold text-[#d1d5db] hover:bg-[#252c38] hover:text-white disabled:opacity-40 cursor-pointer border-r border-[#242a35]"
          >
            ½
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => setSafe((num || 1) * 2)}
            className="px-2.5 text-xs font-bold text-[#d1d5db] hover:bg-[#252c38] hover:text-white disabled:opacity-40 cursor-pointer"
          >
            2×
          </button>
        </div>
      </div>
    </div>
  );
};

export const NetGainBox: React.FC<{
  label?: string;
  amount: number;
  currency: CurrencyCode;
}> = ({ label = 'Net Gain on Win', amount, currency }) => {
  const meta = CURRENCY_MAP[currency] ?? CURRENCY_MAP.USD;
  return (
    <div className="space-y-1">
      <span className="text-[11px] sm:text-xs text-[#9aa3b2] font-medium block">{label}</span>
      <div className="flex items-center justify-between px-2.5 h-9 rounded-xl bg-[#0f1116] border border-[#242a35]">
        <span className="font-mono-num text-xs sm:text-sm font-semibold text-white">
          {formatMoney(Math.max(0, amount), currency)}
        </span>
        <span
          className="w-4 h-4 rounded-full shrink-0 flex items-center justify-center text-[9px] font-bold text-[#0c0e11]"
          style={{ backgroundColor: meta.color }}
        >
          {currency[0]}
        </span>
      </div>
    </div>
  );
};

export const ManualAutoToggle: React.FC<{
  mode: 'manual' | 'auto';
  onChange: (m: 'manual' | 'auto') => void;
  disabled?: boolean;
}> = ({ mode, onChange, disabled }) => (
  <div className="grid grid-cols-2 p-1 bg-[#11141a] border border-[#222834] rounded-full mt-0.5">
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange('manual')}
      className={`py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 ${
        mode === 'manual' ? 'bg-[#2a303c] text-white shadow-sm' : 'text-[#8b95a7] hover:text-white'
      }`}
    >
      Manual
    </button>
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange('auto')}
      className={`py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 ${
        mode === 'auto' ? 'bg-[#2a303c] text-white shadow-sm' : 'text-[#8b95a7] hover:text-white'
      }`}
    >
      Auto
    </button>
  </div>
);

export const AutoBetPanel: React.FC<{
  config: AutoBetConfig;
  onChange: (next: AutoBetConfig) => void;
  played: number;
  running: boolean;
  turbo: boolean;
  onToggleTurbo: () => void;
}> = ({ config, onChange, played, running, turbo, onToggleTurbo }) => (
  <div className="space-y-2.5 pt-1 border-t border-[#232936]">
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-[#9aa3b2] font-medium">Number of Games</span>
        <span className="text-[#6c768a] font-mono-num">
          {running ? `Played ${played}` : '0 = until you stop'}
        </span>
      </div>
      <div className="flex items-center bg-[#0f1116] border border-[#242a35] rounded-xl h-9 px-2.5">
        <input
          type="number"
          min="0"
          step="1"
          disabled={running}
          value={config.numGames}
          onChange={(e) => onChange({ ...config, numGames: Math.max(0, parseInt(e.target.value, 10) || 0) })}
          className="flex-1 bg-transparent text-xs font-mono-num text-white outline-none disabled:opacity-50"
        />
        <InfinityIcon className="w-3.5 h-3.5 text-[#7b8496] shrink-0" />
      </div>
    </div>

    <div className="flex items-center justify-between gap-2">
      <button
        type="button"
        onClick={onToggleTurbo}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
          turbo
            ? 'bg-[#f2744a]/20 border-[#f2744a] text-[#ffad90]'
            : 'bg-[#12151c] border-[#252c38] text-[#8b95a7] hover:text-white'
        }`}
      >
        <Zap className="w-3 h-3" />
        Turbo {turbo ? 'ON' : 'OFF'}
      </button>

      <label className="inline-flex items-center gap-2 cursor-pointer select-none">
        <span className="text-[11px] text-[#9aa3b2] font-medium">Advanced</span>
        <button
          type="button"
          role="switch"
          aria-checked={config.advanced}
          disabled={running}
          onClick={() => onChange({ ...config, advanced: !config.advanced })}
          className={`w-9 h-5 rounded-full p-0.5 transition-colors cursor-pointer ${
            config.advanced ? 'bg-[#f2744a]' : 'bg-[#2a303c]'
          }`}
        >
          <span
            className={`block w-4 h-4 rounded-full bg-white shadow transition-transform ${
              config.advanced ? 'translate-x-4' : 'translate-x-0'
            }`}
          />
        </button>
      </label>
    </div>

    {config.advanced && (
      <div className="space-y-2 pt-0.5">
        <div className="space-y-1">
          <span className="text-[11px] text-[#9aa3b2]">On Win</span>
          <div className="grid grid-cols-[1fr_76px] gap-1.5">
            <div className="grid grid-cols-2 p-0.5 bg-[#0f1116] border border-[#242a35] rounded-lg">
              <button
                type="button"
                disabled={running}
                onClick={() => onChange({ ...config, onWinMode: 'reset' })}
                className={`py-1 rounded-md text-[10px] font-semibold cursor-pointer ${
                  config.onWinMode === 'reset' ? 'bg-[#2a303c] text-white' : 'text-[#8b95a7]'
                }`}
              >
                Reset
              </button>
              <button
                type="button"
                disabled={running}
                onClick={() => onChange({ ...config, onWinMode: 'increase' })}
                className={`py-1 rounded-md text-[10px] font-semibold cursor-pointer ${
                  config.onWinMode === 'increase' ? 'bg-[#2a303c] text-white' : 'text-[#8b95a7]'
                }`}
              >
                Inc %
              </button>
            </div>
            <div className="flex items-center bg-[#0f1116] border border-[#242a35] rounded-lg px-2 h-7">
              <input
                type="number"
                min="0"
                disabled={running}
                value={config.onWinPct}
                onChange={(e) => onChange({ ...config, onWinPct: Math.max(0, parseFloat(e.target.value) || 0) })}
                className="w-full bg-transparent text-[11px] font-mono-num text-white outline-none"
              />
              <span className="text-[10px] text-[#667085]">%</span>
            </div>
          </div>
        </div>

        <div className="space-y-1">
          <span className="text-[11px] text-[#9aa3b2]">On Loss</span>
          <div className="grid grid-cols-[1fr_76px] gap-1.5">
            <div className="grid grid-cols-2 p-0.5 bg-[#0f1116] border border-[#242a35] rounded-lg">
              <button
                type="button"
                disabled={running}
                onClick={() => onChange({ ...config, onLossMode: 'reset' })}
                className={`py-1 rounded-md text-[10px] font-semibold cursor-pointer ${
                  config.onLossMode === 'reset' ? 'bg-[#2a303c] text-white' : 'text-[#8b95a7]'
                }`}
              >
                Reset
              </button>
              <button
                type="button"
                disabled={running}
                onClick={() => onChange({ ...config, onLossMode: 'increase' })}
                className={`py-1 rounded-md text-[10px] font-semibold cursor-pointer ${
                  config.onLossMode === 'increase' ? 'bg-[#2a303c] text-white' : 'text-[#8b95a7]'
                }`}
              >
                Inc %
              </button>
            </div>
            <div className="flex items-center bg-[#0f1116] border border-[#242a35] rounded-lg px-2 h-7">
              <input
                type="number"
                min="0"
                disabled={running}
                value={config.onLossPct}
                onChange={(e) => onChange({ ...config, onLossPct: Math.max(0, parseFloat(e.target.value) || 0) })}
                className="w-full bg-transparent text-[11px] font-mono-num text-white outline-none"
              />
              <span className="text-[10px] text-[#667085]">%</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <div className="space-y-0.5">
            <span className="text-[10px] text-[#8b95a7]">Stop on Profit</span>
            <input
              type="number"
              min="0"
              disabled={running}
              value={config.stopProfit || ''}
              placeholder="0.00"
              onChange={(e) => onChange({ ...config, stopProfit: Math.max(0, parseFloat(e.target.value) || 0) })}
              className="w-full bg-[#0f1116] border border-[#242a35] rounded-lg px-2 h-7 text-[11px] font-mono-num text-white outline-none"
            />
          </div>
          <div className="space-y-0.5">
            <span className="text-[10px] text-[#8b95a7]">Stop on Loss</span>
            <input
              type="number"
              min="0"
              disabled={running}
              value={config.stopLoss || ''}
              placeholder="0.00"
              onChange={(e) => onChange({ ...config, stopLoss: Math.max(0, parseFloat(e.target.value) || 0) })}
              className="w-full bg-[#0f1116] border border-[#242a35] rounded-lg px-2 h-7 text-[11px] font-mono-num text-white outline-none"
            />
          </div>
        </div>
      </div>
    )}
  </div>
);

export const GameFrame: React.FC<{
  meta: OriginalGameMeta;
  controls: React.ReactNode;
  stage: React.ReactNode;
  history?: { id: string; label: string; win: boolean }[];
  hideHistoryBar?: boolean;
  error?: string | null;
  instantMode: boolean;
  onToggleInstant: () => void;
  onOpenFairness: () => void;
  onBack: () => void;
  onOpenMount: () => void;
  stats: { wagered: number; profit: number; wins: number; losses: number };
  currency: CurrencyCode;
}> = ({
  meta,
  controls,
  stage,
  history = [],
  hideHistoryBar = false,
  error,
  instantMode,
  onToggleInstant,
  onOpenFairness,
  onBack,
  stats,
  currency,
}) => {
  const [muted, setMuted] = useState(isAudioMuted());
  const [showStats, setShowStats] = useState(false);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    setAudioMuted(next);
  };

  return (
    <div className="space-y-2.5 max-w-[1160px] mx-auto">
      {/* Main Unified Ox Play Card: Mobile = Stage Top -> Bet Panel Below -> Toolbar; Desktop = Left Bet Panel | Right Stage */}
      <div className="rounded-2xl border border-[#1d222d] bg-[#101216] overflow-hidden shadow-2xl">
        <div className="grid grid-cols-1 lg:grid-cols-[296px_1fr]">
          {/* Bet Panel (Order 2 on mobile so game stage sits on TOP, Order 1 on desktop left) */}
          <div className="order-2 lg:order-1 p-3 sm:p-4 bg-[#191d26] border-t lg:border-t-0 lg:border-r border-[#232936] flex flex-col gap-2.5">
            {controls}
            {error && (
              <div
                role="alert"
                className="px-2.5 py-1.5 rounded-lg bg-[#f04856]/15 border border-[#f04856]/40 text-[11px] text-[#fecdd3]"
              >
                {error}
              </div>
            )}
          </div>

          {/* Live Game Stage (Order 1 on mobile right at top of screen, Order 2 on desktop right) */}
          <div className="order-1 lg:order-2 relative flex flex-col px-3 py-3 sm:p-5 min-h-[230px] sm:min-h-[300px] lg:min-h-[450px] bg-[#101216] overflow-hidden">
            {!hideHistoryBar && history.length > 0 && (
              <div className="flex items-center justify-end gap-1.5 mb-2 overflow-x-auto no-scrollbar">
                {history.slice(0, 8).map((item) => (
                  <span
                    key={item.id}
                    className={`px-2 py-0.5 rounded-full text-[11px] font-mono-num font-bold whitespace-nowrap shrink-0 animate-pop-in ${
                      item.win
                        ? 'bg-[#10d473] text-[#052e16]'
                        : 'bg-[#202632] text-[#cbd5e1]'
                    }`}
                  >
                    {item.label}
                  </span>
                ))}
              </div>
            )}

            <div className="flex-1 flex flex-col items-center justify-center relative w-full">
              {stage}
            </div>

            {showStats && (
              <div className="mt-2.5 p-2.5 rounded-xl bg-[#161a23] border border-[#252c38] grid grid-cols-4 gap-2 text-[11px]">
                <div>
                  <span className="text-[#7b8496] block">Wagered</span>
                  <span className="font-mono-num font-bold text-white truncate block">{formatMoney(stats.wagered, currency)}</span>
                </div>
                <div>
                  <span className="text-[#7b8496] block">Profit</span>
                  <span className={`font-mono-num font-bold truncate block ${stats.profit >= 0 ? 'text-[#10d473]' : 'text-[#f04856]'}`}>
                    {stats.profit >= 0 ? '+' : ''}{formatMoney(stats.profit, currency)}
                  </span>
                </div>
                <div>
                  <span className="text-[#7b8496] block">Wins</span>
                  <span className="font-mono-num font-bold text-[#10d473]">{stats.wins}</span>
                </div>
                <div>
                  <span className="text-[#7b8496] block">Losses</span>
                  <span className="font-mono-num font-bold text-[#f04856]">{stats.losses}</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Bottom Ox Toolbar — matches exact screenshot */}
        <div className="h-11 px-3 sm:px-4 bg-[#171a22] border-t border-[#222834] flex items-center justify-between gap-2">
          <div className="flex items-center gap-0.5 sm:gap-1">
            <button
              type="button"
              onClick={onToggleInstant}
              className={`p-1.5 sm:p-2 rounded-lg transition-colors cursor-pointer ${
                instantMode ? 'text-[#f2744a] bg-[#242a36]' : 'text-[#9aa3b2] hover:text-white hover:bg-[#242a36]'
              }`}
              aria-label="Toggle turbo mode"
              title={instantMode ? 'Turbo Mode ON' : 'Turbo Mode OFF'}
            >
              <Zap className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={toggleMute}
              className={`p-1.5 sm:p-2 rounded-lg transition-colors cursor-pointer ${
                muted ? 'text-[#f04856] bg-[#242a36]' : 'text-[#9aa3b2] hover:text-white hover:bg-[#242a36]'
              }`}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setShowStats((v) => !v)}
              className={`p-1.5 sm:p-2 rounded-lg transition-colors cursor-pointer ${
                showStats ? 'text-white bg-[#242a36]' : 'text-[#9aa3b2] hover:text-white hover:bg-[#242a36]'
              }`}
              aria-label="Toggle live session stats"
            >
              <BarChart3 className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={onBack}
            className="cursor-pointer focus:outline-none"
            aria-label="Originals"
          >
            <OxLogo />
          </button>

          <button
            type="button"
            onClick={onOpenFairness}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-lg bg-[#232936] hover:bg-[#2d3545] text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-white" />
            Fairness
          </button>
        </div>
      </div>

      {/* Compact Ox Originals Card directly below — matches screenshot */}
      <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#14171f] border border-[#1f2530]">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-3 text-left cursor-pointer group"
        >
          <span className="w-9 h-9 rounded-lg bg-[#8be000] flex items-center justify-center shrink-0">
            <svg width="20" height="16" viewBox="0 0 28 22" fill="none" aria-hidden="true">
              <path d="M4 3.5C1.5 5.5 0.5 9.2 1.8 13.5C3.1 17.8 6.8 20.5 11.4 20.5C15.8 20.5 18.8 17.6 19.6 13.1C20.4 8.6 18.6 4.4 15.2 2.4L12.6 11.2L8.4 3.2C6.8 2.6 5.2 2.7 4 3.5Z" fill="#0d0f12" />
            </svg>
          </span>
          <div>
            <p className="text-sm font-bold text-white leading-tight group-hover:text-[#f7c948] transition-colors">
              {meta.name} · Ox Originals
            </p>
            <p className="text-xs text-[#7b8496]">31 playable games · RTP {meta.rtp}%</p>
          </div>
        </button>
        <button
          type="button"
          onClick={onBack}
          className="p-2 rounded-lg bg-[#1c212c] hover:bg-[#252c3b] text-[#9aa3b2] hover:text-white cursor-pointer"
          aria-label="Back to Originals lobby"
        >
          <Heart className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

export function useSessionStats() {
  const [stats, setStats] = useState({ wagered: 0, profit: 0, wins: 0, losses: 0 });
  const push = (bet: ClientBet) => {
    setStats((s) => ({
      wagered: s.wagered + bet.amount,
      profit: s.profit + bet.profit,
      wins: s.wins + (bet.win ? 1 : 0),
      losses: s.losses + (bet.win ? 0 : 1),
    }));
  };
  return { stats, push };
}

export const RiskSelector: React.FC<{
  value: 'low' | 'medium' | 'high';
  onChange: (r: 'low' | 'medium' | 'high') => void;
  disabled?: boolean;
}> = ({ value, onChange, disabled }) => (
  <div className="space-y-1">
    <span className="text-[11px] sm:text-xs text-[#9aa3b2] font-medium block">Difficulty</span>
    <select
      disabled={disabled}
      value={value}
      onChange={(e) => onChange(e.target.value as 'low' | 'medium' | 'high')}
      className="w-full px-3 h-9 rounded-xl bg-[#0f1116] border border-[#242a35] text-xs sm:text-sm text-white outline-none focus:border-[#f7c948] cursor-pointer disabled:opacity-50"
    >
      <option value="low">Low</option>
      <option value="medium">Medium</option>
      <option value="high">High</option>
    </select>
  </div>
);

export const HistoryChipFormat = formatMultiplier;
