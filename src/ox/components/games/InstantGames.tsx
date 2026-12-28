import React, { useRef, useState } from 'react';
import { RefreshCw, RotateCcw, Undo2, X } from 'lucide-react';
import {
  CASES_TIERS,
  DARTS_RINGS,
  DIAMONDS_PAYTABLE,
  ROULETTE_WHEEL_ORDER,
  RiskLevel,
  getBarsMultiplier,
  getDiceMultiplier,
  getRouletteColor,
  getWheelMultipliers,
} from '../../shared/payouts.ts';
import { apiRequest, ClientBet, ClientWallet, formatMoney, formatMultiplier } from '../../lib/api.ts';
import { oxAudio } from '../../lib/audio.ts';
import {
  AutoBetPanel,
  BetAmountInput,
  GameCommonProps,
  GameFrame,
  ManualAutoToggle,
  NetGainBox,
  OxPrimaryButton,
  RiskSelector,
  useAutoBet,
  useSessionStats,
} from './GameFrame.tsx';

function useInstantBet(props: GameCommonProps) {
  const [betAmount, setBetAmount] = useState('1.00');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<{ id: string; label: string; win: boolean }[]>([]);
  const { stats, push } = useSessionStats();
  const balance = props.wallet?.balances[props.currency] ?? 0;

  const place = async (
    params: Record<string, unknown>,
    labelFn?: (bet: ClientBet) => string,
    overrideAmount?: number
  ) => {
    if (!props.signedIn) {
      props.onRequireAuth();
      return null;
    }
    const amt = overrideAmount ?? parseFloat(betAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Enter a valid bet amount.');
      return null;
    }
    setError(null);
    setBusy(true);
    if (!props.instantMode) oxAudio.bet();
    try {
      const res = await apiRequest<{ bet: ClientBet; wallet: ClientWallet }>('/games/bet', {
        method: 'POST',
        body: JSON.stringify({ game: props.meta.slug, currency: props.currency, amount: amt, params }),
      });
      props.onBetSettled(res.bet, res.wallet);
      push(res.bet);
      setHistory((prev) => [
        { id: res.bet.id, label: labelFn ? labelFn(res.bet) : formatMultiplier(res.bet.multiplier), win: res.bet.win },
        ...prev.slice(0, 14),
      ]);
      if (!props.instantMode) {
        if (res.bet.win) oxAudio.win(res.bet.multiplier);
        else oxAudio.loss();
      }
      return res.bet;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bet failed.');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const clearHistory = () => setHistory([]);

  return { betAmount, setBetAmount, busy, error, setError, history, clearHistory, stats, balance, place };
}

/* ============ DICE & PRIMEDICE (EXACT ox.mox.bet MATCH) ============ */
export const DiceGame: React.FC<GameCommonProps> = (props) => {
  const b = useInstantBet(props);
  const [target, setTarget] = useState(50.5);
  const [direction, setDirection] = useState<'over' | 'under'>('over');
  const [lastRoll, setLastRoll] = useState<{ val: number; win: boolean } | null>(null);

  const winChance = direction === 'over' ? 100 - target : target;
  const multiplier = getDiceMultiplier(winChance, props.meta.houseEdge / 100);

  const rollOnce = async (overrideAmt?: number) => {
    const bet = await b.place({ target, direction }, (bt) => Number(bt.result.rolled).toFixed(2), overrideAmt);
    if (bet) setLastRoll({ val: Number(bet.result.rolled), win: bet.win });
    return bet;
  };

  const auto = useAutoBet({
    betAmount: b.betAmount,
    setBetAmount: b.setBetAmount,
    currency: props.currency,
    turbo: props.instantMode,
    signedIn: props.signedIn,
    onRequireAuth: props.onRequireAuth,
    runOnce: rollOnce,
  });

  const setFromMultiplier = (raw: string) => {
    const m = parseFloat(raw);
    if (!Number.isFinite(m) || m < 1.01) return;
    const edgeFactor = 1 - props.meta.houseEdge / 100;
    const ch = Math.max(2, Math.min(98, (edgeFactor * 100) / m));
    setTarget(direction === 'over' ? Number((100 - ch).toFixed(2)) : Number(ch.toFixed(2)));
  };

  const setFromChance = (raw: string) => {
    const ch = parseFloat(raw);
    if (!Number.isFinite(ch)) return;
    const clamped = Math.max(2, Math.min(98, ch));
    setTarget(direction === 'over' ? Number((100 - clamped).toFixed(2)) : Number(clamped.toFixed(2)));
  };

  return (
    <GameFrame
      meta={props.meta}
      error={b.error}
      history={b.history}
      instantMode={props.instantMode}
      onToggleInstant={props.onToggleInstant}
      onOpenFairness={() => props.onOpenFairness()}
      onBack={props.onBack}
      onOpenMount={props.onOpenMount}
      stats={b.stats}
      currency={props.currency}
      controls={
        <>
          <OxPrimaryButton
            onClick={auto.mode === 'auto' ? auto.start : () => void rollOnce()}
            disabled={auto.mode === 'manual' && b.busy}
            tone={auto.running ? 'danger' : 'gold'}
          >
            {auto.mode === 'auto'
              ? auto.running
                ? `Stop Autoplay (${auto.played})`
                : 'Start Autoplay'
              : b.busy
                ? 'Rolling…'
                : 'Bet'}
          </OxPrimaryButton>

          <BetAmountInput
            value={b.betAmount}
            onChange={b.setBetAmount}
            balance={b.balance}
            currency={props.currency}
            disabled={auto.running}
          />

          <ManualAutoToggle mode={auto.mode} onChange={auto.setMode} disabled={auto.running} />

          {auto.mode === 'auto' && (
            <AutoBetPanel
              config={auto.config}
              onChange={auto.setConfig}
              played={auto.played}
              running={auto.running}
              turbo={props.instantMode}
              onToggleTurbo={props.onToggleInstant}
            />
          )}
        </>
      }
      stage={
        <div className="w-full max-w-xl flex flex-col gap-5 sm:gap-7">
          {/* Slider track in thick dark pill casing */}
          <div className="pt-8 pb-2 px-1">
            <div className="flex justify-between text-xs font-mono-num font-bold text-white mb-2 px-3">
              <span>0</span><span>25</span><span>50</span><span>75</span><span>100</span>
            </div>
            <div className="relative p-3 sm:p-3.5 rounded-full bg-[#1f242f] border border-[#2a3140] shadow-inner">
              {lastRoll && (
                <div
                  className="absolute -top-11 -translate-x-1/2 px-2 py-0.5 rounded-md font-mono-num font-extrabold text-[11px] shadow-lg transition-all duration-200 animate-pop-in z-20"
                  style={{
                    left: `${Math.max(7, Math.min(93, lastRoll.val))}%`,
                    backgroundColor: lastRoll.win ? '#10d473' : '#262c38',
                    color: lastRoll.win ? '#052e16' : '#f04856',
                  }}
                >
                  {lastRoll.val.toFixed(2)}
                  <span
                    className="absolute left-1/2 -bottom-1 -translate-x-1/2 w-2 h-2 rotate-45"
                    style={{ backgroundColor: lastRoll.win ? '#10d473' : '#262c38' }}
                  />
                </div>
              )}
              <div className="relative h-2.5 rounded-full overflow-hidden bg-[#101319]">
                <div
                  className="absolute inset-y-0 left-0 transition-all duration-75"
                  style={{
                    width: `${target}%`,
                    backgroundColor: direction === 'under' ? '#10d473' : '#ef476f',
                  }}
                />
                <div
                  className="absolute inset-y-0 right-0 transition-all duration-75"
                  style={{
                    width: `${100 - target}%`,
                    backgroundColor: direction === 'over' ? '#10d473' : '#ef476f',
                  }}
                />
              </div>
              <input
                type="range"
                min="2"
                max="98"
                step="0.5"
                value={target}
                disabled={auto.running}
                onChange={(e) => setTarget(parseFloat(e.target.value))}
                aria-label="Dice target slider"
                className="ox-slider absolute left-3 right-3 top-1/2 -translate-y-1/2 w-[calc(100%-24px)]"
              />
            </div>
          </div>

          {/* Exact 3-column readout matching screenshot */}
          <div className="grid grid-cols-3 gap-2 p-2.5 sm:p-3 rounded-xl bg-[#181c24] border border-[#232936]">
            <div className="space-y-1">
              <span className="text-[11px] text-[#9aa3b2] block">Winnings</span>
              <div className="flex items-center bg-[#0f1116] border border-[#242a35] rounded-lg px-2 h-9">
                <input
                  type="number"
                  step="0.01"
                  value={multiplier.toFixed(4)}
                  onChange={(e) => setFromMultiplier(e.target.value)}
                  className="w-full min-w-0 bg-transparent font-mono-num text-xs font-bold text-white outline-none"
                />
                <span className="text-[#7b8496] text-xs ml-1">×</span>
              </div>
            </div>
            <div className="space-y-1">
              <span className="text-[11px] text-[#9aa3b2] block">
                {direction === 'over' ? 'Roll Over' : 'Roll Under'}
              </span>
              <button
                type="button"
                onClick={() => setDirection((d) => (d === 'over' ? 'under' : 'over'))}
                className="w-full flex items-center justify-between px-2 h-9 rounded-lg bg-[#0f1116] border border-[#242a35] hover:border-[#f2744a] font-mono-num text-xs font-bold text-white cursor-pointer"
              >
                <span>{target.toFixed(2)}</span>
                <RefreshCw className="w-3.5 h-3.5 text-white shrink-0" />
              </button>
            </div>
            <div className="space-y-1">
              <span className="text-[11px] text-[#9aa3b2] block">Win Chance</span>
              <div className="flex items-center bg-[#0f1116] border border-[#242a35] rounded-lg px-2 h-9">
                <input
                  type="number"
                  step="0.1"
                  value={winChance.toFixed(4)}
                  onChange={(e) => setFromChance(e.target.value)}
                  className="w-full min-w-0 bg-transparent font-mono-num text-xs font-bold text-white outline-none"
                />
                <span className="text-[#7b8496] text-xs ml-1">%</span>
              </div>
            </div>
          </div>
        </div>
      }
    />
  );
};

/* ============ LIMBO (EXACT ox.mox.bet MATCH) ============ */
export const LimboGame: React.FC<GameCommonProps> = (props) => {
  const b = useInstantBet(props);
  const [target, setTarget] = useState('2.00');
  const [display, setDisplay] = useState<{ val: number; win: boolean } | null>(null);
  const [rollingVal, setRollingVal] = useState<number | null>(null);
  const targetNum = Math.max(1.01, parseFloat(target) || 2);
  const chance = Math.min(98, 99 / targetNum);
  const rafRef = useRef<number | null>(null);

  const playOnce = async (overrideAmt?: number) => {
    const bet = await b.place(
      { target: targetNum },
      (bt) => `${Number(bt.result.rolled).toFixed(2)}×`,
      overrideAmt
    );
    if (!bet) return null;
    const finalVal = Number(bet.result.rolled);
    if (props.instantMode) {
      setRollingVal(null);
      setDisplay({ val: finalVal, win: bet.win });
    } else {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      const start = performance.now();
      const dur = 240;
      const animate = (now: number) => {
        const p = Math.min(1, (now - start) / dur);
        const eased = 1 - Math.pow(1 - p, 3);
        const cur = 1 + (finalVal - 1) * eased;
        setRollingVal(cur);
        if (p < 1) {
          rafRef.current = requestAnimationFrame(animate);
        } else {
          setRollingVal(null);
          setDisplay({ val: finalVal, win: bet.win });
        }
      };
      rafRef.current = requestAnimationFrame(animate);
    }
    return bet;
  };

  const auto = useAutoBet({
    betAmount: b.betAmount,
    setBetAmount: b.setBetAmount,
    currency: props.currency,
    turbo: props.instantMode,
    signedIn: props.signedIn,
    onRequireAuth: props.onRequireAuth,
    runOnce: playOnce,
  });

  const shown = rollingVal ?? display?.val ?? 1;

  return (
    <GameFrame
      meta={props.meta}
      error={b.error}
      history={b.history}
      hideHistoryBar
      instantMode={props.instantMode}
      onToggleInstant={props.onToggleInstant}
      onOpenFairness={() => props.onOpenFairness()}
      onBack={props.onBack}
      onOpenMount={props.onOpenMount}
      stats={b.stats}
      currency={props.currency}
      controls={
        <>
          <OxPrimaryButton
            onClick={auto.mode === 'auto' ? auto.start : () => void playOnce()}
            disabled={auto.mode === 'manual' && b.busy}
            tone={auto.running ? 'danger' : 'gold'}
          >
            {auto.mode === 'auto'
              ? auto.running
                ? `Stop Autoplay (${auto.played})`
                : 'Start Autoplay'
              : b.busy
                ? 'Rolling…'
                : 'Bet'}
          </OxPrimaryButton>

          <BetAmountInput
            value={b.betAmount}
            onChange={b.setBetAmount}
            balance={b.balance}
            currency={props.currency}
            disabled={auto.running}
          />

          <NetGainBox
            amount={(parseFloat(b.betAmount) || 0) * (targetNum - 1)}
            currency={props.currency}
          />

          <ManualAutoToggle mode={auto.mode} onChange={auto.setMode} disabled={auto.running} />

          {auto.mode === 'auto' && (
            <AutoBetPanel
              config={auto.config}
              onChange={auto.setConfig}
              played={auto.played}
              running={auto.running}
              turbo={props.instantMode}
              onToggleTurbo={props.onToggleInstant}
            />
          )}
        </>
      }
      stage={
        <div className="w-full max-w-md flex flex-col items-center gap-5 sm:gap-8">
          {/* Top-right history pills + reset */}
          <div className="w-full flex items-center justify-end gap-1.5 min-h-[26px]">
            {b.history.slice(0, 6).map((item) => (
              <span
                key={item.id}
                className={`px-2 py-0.5 rounded-lg text-[11px] font-mono-num font-bold whitespace-nowrap shrink-0 animate-pop-in ${
                  item.win ? 'bg-[#10d473] text-[#052e16]' : 'bg-[#202632] text-[#cbd5e1]'
                }`}
              >
                {item.label}
              </span>
            ))}
            {b.history.length > 0 && (
              <button
                type="button"
                onClick={b.clearHistory}
                className="p-1 rounded-lg bg-[#202632] text-[#9aa3b2] hover:text-white cursor-pointer"
                aria-label="Clear history"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div
            className={`font-display font-extrabold font-mono-num text-6xl sm:text-7xl tracking-tight transition-colors select-none ${
              rollingVal !== null
                ? 'text-white'
                : !display
                  ? 'text-white'
                  : display.win
                    ? 'text-[#10d473] animate-pop-in'
                    : 'text-[#f04856]'
            }`}
          >
            {shown.toFixed(2)}×
          </div>

          {/* Exact 2-col card */}
          <div className="w-full grid grid-cols-2 gap-2.5 p-3 rounded-xl bg-[#181c24] border border-[#232936]">
            <div className="space-y-1">
              <label htmlFor="limbo-target" className="text-[11px] text-[#9aa3b2] block">Target Multiplier</label>
              <div className="flex items-center bg-[#0f1116] border border-[#242a35] rounded-lg px-2.5 h-9">
                <input
                  id="limbo-target"
                  type="number"
                  step="0.01"
                  min="1.01"
                  disabled={auto.running}
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  className="w-full min-w-0 bg-transparent font-mono-num text-xs sm:text-sm font-bold text-white outline-none"
                />
                <X className="w-3.5 h-3.5 text-[#7b8496] shrink-0" />
              </div>
            </div>
            <div className="space-y-1">
              <span className="text-[11px] text-[#9aa3b2] block">Win Chance</span>
              <div className="flex items-center justify-between px-2.5 h-9 rounded-lg bg-[#0f1116] border border-[#242a35] font-mono-num text-xs sm:text-sm font-bold text-white">
                <span>{chance.toFixed(6)}</span>
                <span className="text-[#7b8496] text-xs">%</span>
              </div>
            </div>
          </div>
        </div>
      }
    />
  );
};

/* ============ WHEEL (EXACT ox.mox.bet HOLLOW COLOR RING) ============ */
export const WheelGame: React.FC<GameCommonProps> = (props) => {
  const b = useInstantBet(props);
  const [risk, setRisk] = useState<RiskLevel>('medium');
  const [segments, setSegments] = useState(30);
  const [rotation, setRotation] = useState(0);
  const [lastMult, setLastMult] = useState<number | null>(null);
  const [lastPayout, setLastPayout] = useState<number>(0);

  const mults = getWheelMultipliers(segments, risk);
  const segColor = (m: number) =>
    m === 0
      ? '#4b5563'
      : m >= 4
        ? '#f28b66'
        : m >= 3
          ? '#a78bfa'
          : m >= 2
            ? '#52b9e8'
            : m >= 1.7
              ? '#e2e8f0'
              : '#34d399';

  const spinOnce = async (overrideAmt?: number) => {
    const bet = await b.place({ risk, segments }, undefined, overrideAmt);
    if (bet) {
      const idx = Number(bet.result.index ?? 0);
      const degPerSeg = 360 / segments;
      const targetAngle = 360 - (idx + 0.5) * degPerSeg;
      setRotation((prev) => prev + 360 * (props.instantMode ? 1 : 4) + ((targetAngle - (prev % 360) + 360) % 360));
      const apply = () => {
        setLastMult(bet.multiplier);
        setLastPayout(bet.payout);
      };
      if (props.instantMode) apply();
      else setTimeout(apply, 950);
    }
    return bet;
  };

  const auto = useAutoBet({
    betAmount: b.betAmount,
    setBetAmount: b.setBetAmount,
    currency: props.currency,
    turbo: props.instantMode,
    signedIn: props.signedIn,
    onRequireAuth: props.onRequireAuth,
    runOnce: spinOnce,
  });

  const uniqueMults = Array.from(new Set(mults)).sort((a, b2) => a - b2);

  return (
    <GameFrame
      meta={props.meta}
      error={b.error}
      history={b.history}
      hideHistoryBar
      instantMode={props.instantMode}
      onToggleInstant={props.onToggleInstant}
      onOpenFairness={() => props.onOpenFairness()}
      onBack={props.onBack}
      onOpenMount={props.onOpenMount}
      stats={b.stats}
      currency={props.currency}
      controls={
        <>
          <OxPrimaryButton
            onClick={auto.mode === 'auto' ? auto.start : () => void spinOnce()}
            disabled={auto.mode === 'manual' && b.busy}
            tone={auto.running ? 'danger' : 'gold'}
          >
            {auto.mode === 'auto' ? (auto.running ? `Stop (${auto.played})` : 'Start Autoplay') : b.busy ? 'Spinning…' : 'Bet'}
          </OxPrimaryButton>
          <BetAmountInput value={b.betAmount} onChange={b.setBetAmount} balance={b.balance} currency={props.currency} disabled={auto.running} />
          <RiskSelector value={risk} onChange={setRisk} disabled={auto.running} />
          <div className="space-y-1">
            <label htmlFor="wheel-seg" className="text-[11px] sm:text-xs text-[#9aa3b2] font-medium block">Segments</label>
            <select
              id="wheel-seg"
              disabled={auto.running}
              value={segments}
              onChange={(e) => setSegments(Number(e.target.value))}
              className="w-full px-3 h-9 rounded-xl bg-[#0f1116] border border-[#242a35] text-xs sm:text-sm text-white outline-none"
            >
              {[10, 20, 30, 40, 50].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </div>
          <ManualAutoToggle mode={auto.mode} onChange={auto.setMode} disabled={auto.running} />
          {auto.mode === 'auto' && (
            <AutoBetPanel config={auto.config} onChange={auto.setConfig} played={auto.played} running={auto.running} turbo={props.instantMode} onToggleTurbo={props.onToggleInstant} />
          )}
        </>
      }
      stage={
        <div className="flex flex-col items-center gap-3 w-full max-w-md">
          {/* Top-right history pills */}
          <div className="w-full flex items-center justify-end gap-1.5 min-h-[24px]">
            {b.history.slice(0, 5).map((item) => (
              <span
                key={item.id}
                className={`px-2 py-0.5 rounded-full text-[10px] font-mono-num font-bold whitespace-nowrap ${
                  item.win ? 'bg-[#34d399] text-[#052e16]' : 'bg-[#252b38] text-[#cbd5e1]'
                }`}
              >
                {item.label}
              </span>
            ))}
          </div>

          {/* Hollow segmented ring wheel matching screenshot */}
          <div className="relative w-56 h-56 sm:w-64 sm:h-64">
            {/* Coral teardrop pointer */}
            <svg viewBox="0 0 28 34" className="absolute -top-2 left-1/2 -translate-x-1/2 w-6 h-7 z-20 drop-shadow-md" aria-hidden="true">
              <path d="M14 33C14 33 3 19.5 3 12C3 5.925 7.925 1 14 1C20.075 1 25 5.925 25 12C25 19.5 14 33 14 33Z" fill="#f28b66" stroke="#181c24" strokeWidth="1.8" />
              <circle cx="14" cy="12" r="3.5" fill="#181c24" opacity="0.45" />
            </svg>
            <svg
              viewBox="0 0 220 220"
              className="w-full h-full"
              style={{
                transform: `rotate(${rotation}deg)`,
                transition: props.instantMode ? 'none' : 'transform 1.1s cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            >
              {/* Outer dark bezel */}
              <circle cx="110" cy="110" r="106" fill="#1f242f" stroke="#2c3342" strokeWidth="2" />
              {mults.map((m, i) => {
                const start = (i / segments) * Math.PI * 2 - Math.PI / 2;
                const end = ((i + 1) / segments) * Math.PI * 2 - Math.PI / 2;
                const x1 = 110 + 100 * Math.cos(start);
                const y1 = 110 + 100 * Math.sin(start);
                const x2 = 110 + 100 * Math.cos(end);
                const y2 = 110 + 100 * Math.sin(end);
                const ix2 = 110 + 82 * Math.cos(end);
                const iy2 = 110 + 82 * Math.sin(end);
                const ix1 = 110 + 82 * Math.cos(start);
                const iy1 = 110 + 82 * Math.sin(start);
                return (
                  <path
                    key={i}
                    d={`M ${x1} ${y1} A 100 100 0 0 1 ${x2} ${y2} L ${ix2} ${iy2} A 82 82 0 0 0 ${ix1} ${iy1} Z`}
                    fill={segColor(m)}
                    stroke="#11141c"
                    strokeWidth="2.2"
                  />
                );
              })}
              {/* Inner recessed track */}
              <circle cx="110" cy="110" r="81" fill="#161922" stroke="#2b3242" strokeWidth="2" />
            </svg>
            {/* Center payout hub */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-[#1a1e27] border border-[#2a3140] shadow-inner flex flex-col items-center justify-center gap-0.5">
                <span className={`font-display font-extrabold font-mono-num text-xl sm:text-2xl ${lastMult !== null && lastMult > 0 ? 'text-[#34d399]' : 'text-white'}`}>
                  {lastMult !== null ? `${lastMult.toFixed(2)}×` : '1.00×'}
                </span>
                <span className="text-[11px] font-mono-num text-[#9aa3b2] flex items-center gap-1">
                  ${lastPayout.toFixed(2)}
                  <span className="w-3 h-3 rounded-full bg-[#10b981] inline-block" />
                </span>
              </div>
            </div>
          </div>

          {/* Bottom-border multiplier strip matching screenshot */}
          <div className="w-full flex flex-wrap sm:flex-nowrap justify-center gap-1.5">
            {uniqueMults.map((m) => {
              const active = lastMult !== null && Math.abs(lastMult - m) < 0.001;
              const col = segColor(m);
              return (
                <div
                  key={m}
                  className={`flex-1 min-w-[52px] h-10 rounded-lg font-mono-num font-bold text-[11px] flex items-center justify-center transition-all border-b-[3px] ${
                    active ? (m === 0 ? 'text-white scale-[1.03] shadow-md' : 'text-[#052e16] scale-[1.03] shadow-md') : 'bg-[#1a1e27] text-[#e2e8f0] border-x border-t border-[#262d3b]'
                  }`}
                  style={
                    active
                      ? { backgroundColor: col, borderBottomColor: col }
                      : { borderBottomColor: col }
                  }
                >
                  {m.toFixed(2)}×
                </div>
              );
            })}
          </div>
        </div>
      }
    />
  );
};

/* ============ DARTS (EXACT ox.mox.bet TARGET + FEATHERED DART + 6 PILLS) ============ */
export const DartsGame: React.FC<GameCommonProps> = (props) => {
  const b = useInstantBet(props);
  const [risk, setRisk] = useState<RiskLevel>('medium');
  const [darts, setDarts] = useState<{ id: string; x: number; y: number; ringName: string; mult: number }[]>([]);

  const throwOnce = async (overrideAmt?: number) => {
    const bet = await b.place({ risk }, undefined, overrideAmt);
    if (bet) {
      const r = Math.min(0.86, Number(bet.result.radius ?? 0.5)) * 96;
      const a = Number(bet.result.angle ?? 0);
      const next = { id: bet.id, x: 130 + r * Math.cos(a), y: 130 + r * Math.sin(a), ringName: String(bet.result.ringName || ''), mult: bet.multiplier };
      setDarts((prev) => [next, ...prev.slice(0, 2)]);
    }
    return bet;
  };

  const auto = useAutoBet({ betAmount: b.betAmount, setBetAmount: b.setBetAmount, currency: props.currency, turbo: props.instantMode, signedIn: props.signedIn, onRequireAuth: props.onRequireAuth, runOnce: throwOnce });

  const pillPalette = [
    { bg: '#202530', border: '#64748b', text: '#f8fafc' },
    { bg: '#202530', border: '#334155', text: '#cbd5e1' },
    { bg: '#52b9e8', border: '#52b9e8', text: '#082f49' },
    { bg: '#f28b66', border: '#f28b66', text: '#431407' },
    { bg: '#a78bfa', border: '#a78bfa', text: '#2e1065' },
    { bg: '#34d399', border: '#34d399', text: '#052e16' },
  ];

  // Ordered from lowest multiplier (outer) to highest (bullseye) matching Ox screenshot
  const orderedRings = [...DARTS_RINGS].reverse();
  const ringColors = ['#52b9e8', '#f28b66', '#a78bfa', '#52b9e8', '#334155', '#52b9e8', '#f28b66', '#52b9e8', '#334155', '#a78bfa', '#52b9e8', '#f28b66', '#52b9e8', '#334155', '#a78bfa', '#52b9e8', '#f28b66', '#52b9e8', '#334155', '#a78bfa'];

  return (
    <GameFrame
      meta={props.meta} error={b.error} history={b.history} hideHistoryBar instantMode={props.instantMode} onToggleInstant={props.onToggleInstant} onOpenFairness={() => props.onOpenFairness()} onBack={props.onBack} onOpenMount={props.onOpenMount} stats={b.stats} currency={props.currency}
      controls={
        <>
          <OxPrimaryButton onClick={auto.mode === 'auto' ? auto.start : () => void throwOnce()} disabled={auto.mode === 'manual' && b.busy} tone={auto.running ? 'danger' : 'gold'}>
            {auto.mode === 'auto' ? (auto.running ? `Stop (${auto.played})` : 'Start Autoplay') : b.busy ? 'Throwing…' : 'Bet'}
          </OxPrimaryButton>
          <BetAmountInput value={b.betAmount} onChange={b.setBetAmount} balance={b.balance} currency={props.currency} disabled={auto.running} />
          <RiskSelector value={risk} onChange={setRisk} disabled={auto.running} />
          <ManualAutoToggle mode={auto.mode} onChange={auto.setMode} disabled={auto.running} />
          {auto.mode === 'auto' && <AutoBetPanel config={auto.config} onChange={auto.setConfig} played={auto.played} running={auto.running} turbo={props.instantMode} onToggleTurbo={props.onToggleInstant} />}
        </>
      }
      stage={
        <div className="flex flex-col items-center gap-3 w-full max-w-md">
          {/* Top-right history pills */}
          <div className="w-full flex items-center justify-end gap-1.5 min-h-[24px]">
            {b.history.slice(0, 4).map((item) => (
              <span key={item.id} className={`px-2 py-0.5 rounded-lg text-[10px] font-mono-num font-bold ${item.win ? 'bg-[#34d399] text-[#052e16]' : 'bg-[#252b38] text-[#cbd5e1]'}`}>
                {item.label}
              </span>
            ))}
          </div>

          {/* Exact Ox Dartboard SVG */}
          <svg viewBox="0 0 260 260" className="w-52 h-52 sm:w-64 sm:h-64 drop-shadow-2xl">
            <circle cx="130" cy="130" r="122" fill="#181c24" stroke="#2c3342" strokeWidth="3" />
            <circle cx="130" cy="130" r="108" fill="#1e232e" stroke="#334155" strokeWidth="1.5" />
            {/* Radial inward tick arrows */}
            {Array.from({ length: 16 }, (_, i) => {
              const ang = (i / 16) * Math.PI * 2;
              const x1 = 130 + 118 * Math.cos(ang);
              const y1 = 130 + 118 * Math.sin(ang);
              const x2 = 130 + 110 * Math.cos(ang);
              const y2 = 130 + 110 * Math.sin(ang);
              return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#64748b" strokeWidth="1.5" strokeLinecap="round" />;
            })}
            {/* Segmented scoring ring */}
            {ringColors.map((col, i) => {
              const s = (i / 20) * Math.PI * 2 - Math.PI / 2;
              const e = ((i + 1) / 20) * Math.PI * 2 - Math.PI / 2;
              const ox1 = 130 + 96 * Math.cos(s);
              const oy1 = 130 + 96 * Math.sin(s);
              const ox2 = 130 + 96 * Math.cos(e);
              const oy2 = 130 + 96 * Math.sin(e);
              const ix2 = 130 + 80 * Math.cos(e);
              const iy2 = 130 + 80 * Math.sin(e);
              const ix1 = 130 + 80 * Math.cos(s);
              const iy1 = 130 + 80 * Math.sin(s);
              return <path key={i} d={`M ${ox1} ${oy1} A 96 96 0 0 1 ${ox2} ${oy2} L ${ix2} ${iy2} A 80 80 0 0 0 ${ix1} ${iy1} Z`} fill={col} stroke="#11141c" strokeWidth="1.5" />;
            })}
            {/* Inner matte rings */}
            <circle cx="130" cy="130" r="78" fill="#252b38" stroke="#3b4354" strokeWidth="1.5" />
            <circle cx="130" cy="130" r="54" fill="#1d222c" stroke="#334155" strokeWidth="1.5" />
            <circle cx="130" cy="130" r="30" fill="#242a36" stroke="#3b4354" strokeWidth="1" />
            {/* Glowing emerald bullseye */}
            <circle cx="130" cy="130" r="13" fill="#34d399" stroke="#10b981" strokeWidth="2.5" />
            {/* Thrown feathered darts */}
            {darts.map((d, idx) => (
              <g key={d.id} className="animate-pop-in" opacity={idx === 0 ? 1 : 0.72}>
                <line x1={d.x} y1={d.y} x2={d.x + 14} y2={d.y - 26} stroke="#e2e8f0" strokeWidth="2.5" strokeLinecap="round" />
                <polygon points={`${d.x + 11},${d.y - 21} ${d.x + 20},${d.y - 28} ${d.x + 16},${d.y - 34} ${d.x + 9},${d.y - 26}`} fill="#f2744a" />
                <polygon points={`${d.x + 10},${d.y - 20} ${d.x + 6},${d.y - 30} ${d.x + 12},${d.y - 34} ${d.x + 14},${d.y - 26}`} fill="#dc4a2a" />
                <circle cx={d.x} cy={d.y} r="3.5" fill="#11141c" stroke="#f2744a" strokeWidth="1.8" />
              </g>
            ))}
          </svg>

          {/* Exact 6 colored pills matching Ox screenshot */}
          <div className="w-full grid grid-cols-6 gap-1.5">
            {orderedRings.map((ring, idx) => {
              const pal = pillPalette[idx];
              const m = ring.multipliers[risk];
              const active = darts[0]?.ringName === ring.name;
              return (
                <div
                  key={ring.name}
                  className={`h-9 rounded-lg font-mono-num font-bold text-[11px] flex items-center justify-center border-2 transition-transform ${active ? 'scale-105 ring-2 ring-white' : ''}`}
                  style={{
                    backgroundColor: pal.bg,
                    borderColor: active ? '#ffffff' : pal.border,
                    color: pal.text,
                  }}
                >
                  {m}×
                </div>
              );
            })}
          </div>
        </div>
      }
    />
  );
};

/* ============ DIAMONDS ============ */
export const DiamondsGame: React.FC<GameCommonProps> = (props) => {
  const b = useInstantBet(props);
  const [gems, setGems] = useState<string[]>(['green', 'purple', 'yellow', 'red', 'cyan']);
  const [handLabel, setHandLabel] = useState<string>('Drop 5 gems');
  const gemColor: Record<string, string> = { green: '#10d473', purple: '#a855f7', yellow: '#f7c948', red: '#f04856', cyan: '#22d3ee', pink: '#ec4899', blue: '#3b82f6' };

  const playOnce = async (overrideAmt?: number) => {
    const bet = await b.place({}, undefined, overrideAmt);
    if (bet) {
      setGems((bet.result.gems as string[]) ?? []);
      setHandLabel(`${bet.result.label} (${formatMultiplier(bet.multiplier)})`);
    }
    return bet;
  };
  const auto = useAutoBet({ betAmount: b.betAmount, setBetAmount: b.setBetAmount, currency: props.currency, turbo: props.instantMode, signedIn: props.signedIn, onRequireAuth: props.onRequireAuth, runOnce: playOnce });

  return (
    <GameFrame
      meta={props.meta} error={b.error} history={b.history} instantMode={props.instantMode} onToggleInstant={props.onToggleInstant} onOpenFairness={() => props.onOpenFairness()} onBack={props.onBack} onOpenMount={props.onOpenMount} stats={b.stats} currency={props.currency}
      controls={
        <>
          <OxPrimaryButton onClick={auto.mode === 'auto' ? auto.start : () => void playOnce()} disabled={auto.mode === 'manual' && b.busy} tone={auto.running ? 'danger' : 'gold'}>
            {auto.mode === 'auto' ? (auto.running ? `Stop (${auto.played})` : 'Start Autoplay') : b.busy ? 'Dropping…' : 'Bet'}
          </OxPrimaryButton>
          <BetAmountInput value={b.betAmount} onChange={b.setBetAmount} balance={b.balance} currency={props.currency} disabled={auto.running} />
          <ManualAutoToggle mode={auto.mode} onChange={auto.setMode} disabled={auto.running} />
          {auto.mode === 'auto' && <AutoBetPanel config={auto.config} onChange={auto.setConfig} played={auto.played} running={auto.running} turbo={props.instantMode} onToggleTurbo={props.onToggleInstant} />}
        </>
      }
      stage={
        <div className="flex flex-col items-center gap-4 w-full max-w-md">
          <div className="font-display font-bold text-base sm:text-lg text-white">{handLabel}</div>
          <div className="grid grid-cols-5 gap-2 sm:gap-3 w-full">
            {gems.map((g, i) => (
              <div key={`${i}-${g}`} className="aspect-square rounded-xl bg-[#181c24] border border-[#262d3b] flex items-center justify-center animate-gem-pop" style={{ boxShadow: `0 0 18px ${gemColor[g]}33` }}>
                <svg viewBox="0 0 64 64" className="w-10 h-10 sm:w-12 sm:h-12">
                  <polygon points="32,6 54,24 32,58 10,24" fill={gemColor[g]} />
                  <polygon points="32,6 42,24 32,58 22,24" fill="rgba(255,255,255,0.28)" />
                  <polygon points="10,24 54,24 32,16" fill="rgba(255,255,255,0.38)" />
                </svg>
              </div>
            ))}
          </div>
          <div className="w-full grid grid-cols-3 gap-1.5 text-[10px]">
            {Object.values(DIAMONDS_PAYTABLE).slice(0, 6).map((row) => (
              <div key={row.label} className="flex justify-between px-2 py-1 rounded-lg bg-[#181c24] text-[#cbd5e1]">
                <span className="truncate">{row.label}</span>
                <span className="font-mono-num font-bold" style={{ color: row.color }}>{row.multiplier}×</span>
              </div>
            ))}
          </div>
        </div>
      }
    />
  );
};

/* ============ CASES (EXACT ox.mox.bet 3 BRIEFCASES + SHIELD BADGE) ============ */
const BriefcaseSvg: React.FC<{ open?: boolean; color?: string; multLabel?: string }> = ({ open, color = '#52b9e8', multLabel }) => (
  <svg viewBox="0 0 110 116" className={`${open ? 'w-28 h-28 sm:w-32 sm:h-32' : 'w-20 h-20 sm:w-24 sm:h-24 opacity-85'} transition-all duration-300`} aria-hidden="true">
    {/* Handle */}
    <path d="M40 42V32C40 28 43 26 47 26H63C67 26 70 28 70 32V42" fill="none" stroke="#64748b" strokeWidth="5" strokeLinecap="round" />
    {/* Lid opened */}
    {open && (
      <path d="M16 48L24 22H86L94 48Z" fill="#2c3342" stroke="#475569" strokeWidth="2.5" />
    )}
    {/* Body */}
    <rect x="12" y="48" width="86" height="58" rx="9" fill="#323947" stroke="#475569" strokeWidth="2.5" />
    <rect x="12" y="48" width="86" height="24" rx="8" fill="#475569" opacity="0.55" />
    {/* Latches */}
    <rect x="28" y="64" width="9" height="12" rx="2" fill="#cbd5e1" />
    <rect x="73" y="64" width="9" height="12" rx="2" fill="#cbd5e1" />
    {/* Emblem / Opened prize badge */}
    {open ? (
      <>
        <g className="animate-pop-in">
          <polygon points="55,6 75,16 80,38 66,56 44,56 30,38 35,16" fill={color} stroke="#0f172a" strokeWidth="3" />
          <polygon points="55,14 68,21 71,36 62,48 48,48 39,36 42,21" fill="#181c24" opacity="0.7" />
          <path d="M55 21L58 29H66L60 34L62 42L55 37L48 42L50 34L44 29H52Z" fill={color} />
        </g>
        <rect x="28" y="80" width="54" height="20" rx="5" fill="#151820" stroke="#64748b" strokeWidth="1.5" />
        <text x="55" y="94" textAnchor="middle" fill="#ffffff" fontSize="12" fontWeight="800" fontFamily="monospace">{multLabel}</text>
      </>
    ) : (
      <path d="M55 78L57.5 84H64L59 88L61 94L55 90L49 94L51 88L46 84H52.5Z" fill="#94a3b8" />
    )}
  </svg>
);

export const CasesGame: React.FC<GameCommonProps> = (props) => {
  const b = useInstantBet(props);
  const [risk, setRisk] = useState<RiskLevel>('medium');
  const [wonItem, setWonItem] = useState<{ label: string; rarity: string; mult: number; color: string } | null>(null);
  const tier = CASES_TIERS[risk];

  const openOnce = async (overrideAmt?: number) => {
    const bet = await b.place({ risk }, undefined, overrideAmt);
    if (bet && bet.result.item) setWonItem(bet.result.item as { label: string; rarity: string; mult: number; color: string });
    return bet;
  };
  const auto = useAutoBet({ betAmount: b.betAmount, setBetAmount: b.setBetAmount, currency: props.currency, turbo: props.instantMode, signedIn: props.signedIn, onRequireAuth: props.onRequireAuth, runOnce: openOnce });

  const swatchColors = ['#64748b', '#52b9e8', '#38bdf8', '#f28b66', '#34d399', '#a78bfa', '#f7c948'];

  return (
    <GameFrame
      meta={props.meta} error={b.error} history={b.history} hideHistoryBar instantMode={props.instantMode} onToggleInstant={props.onToggleInstant} onOpenFairness={() => props.onOpenFairness()} onBack={props.onBack} onOpenMount={props.onOpenMount} stats={b.stats} currency={props.currency}
      controls={
        <>
          <OxPrimaryButton onClick={auto.mode === 'auto' ? auto.start : () => void openOnce()} disabled={auto.mode === 'manual' && b.busy} tone={auto.running ? 'danger' : 'gold'}>
            {auto.mode === 'auto' ? (auto.running ? `Stop (${auto.played})` : 'Start Autoplay') : b.busy ? 'Opening…' : 'Bet'}
          </OxPrimaryButton>
          <BetAmountInput value={b.betAmount} onChange={b.setBetAmount} balance={b.balance} currency={props.currency} disabled={auto.running} />
          <RiskSelector value={risk} onChange={setRisk} disabled={auto.running} />
          <ManualAutoToggle mode={auto.mode} onChange={auto.setMode} disabled={auto.running} />
          {auto.mode === 'auto' && <AutoBetPanel config={auto.config} onChange={auto.setConfig} played={auto.played} running={auto.running} turbo={props.instantMode} onToggleTurbo={props.onToggleInstant} />}
        </>
      }
      stage={
        <div className="flex flex-col items-center gap-3 w-full max-w-md">
          {/* Top-right landed pill */}
          <div className="w-full flex items-center justify-end gap-1.5 min-h-[26px]">
            {b.history.slice(0, 4).map((item) => (
              <span key={item.id} className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono-num font-bold ${item.win ? 'bg-[#34d399] text-[#052e16]' : 'bg-[#67e8f9] text-[#083344]'}`}>
                {item.label}
              </span>
            ))}
          </div>

          {/* 3 briefcases row */}
          <div className="w-full flex items-end justify-center gap-2 sm:gap-4 pt-2 pb-1">
            <BriefcaseSvg />
            <BriefcaseSvg open={Boolean(wonItem)} color={wonItem?.color ?? '#52b9e8'} multLabel={wonItem ? `${wonItem.mult}×` : ''} />
            <BriefcaseSvg />
          </div>

          {/* Yellow upward pointer */}
          <div className="w-0 h-0 border-l-[6px] border-r-[6px] border-b-[9px] border-l-transparent border-r-transparent border-b-[#f7c948]" />

          {/* Rarity color swatch strip matching Ox screenshot */}
          <div className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-[#181c24] border border-[#2a3140]">
            {swatchColors.map((c, idx) => (
              <span
                key={idx}
                className="w-5 h-5 rounded-md transition-transform"
                style={{
                  backgroundColor: c,
                  outline: wonItem && wonItem.color.toLowerCase() === c.toLowerCase() ? '2px solid #ffffff' : 'none',
                }}
                title={tier.items[idx]?.label ?? ''}
              />
            ))}
          </div>
          {wonItem && (
            <div className="text-xs font-medium text-[#9aa3b2]">
              {wonItem.label} · <span className="font-mono-num font-bold" style={{ color: wonItem.color }}>{wonItem.mult}×</span>
            </div>
          )}
        </div>
      }
    />
  );
};

/* ============ TAROT (EXACT ox.mox.bet 3 ILLUSTRATED ARCANA + CAPSULE) ============ */
const TarotCardArt: React.FC<{ variant: 'cups' | 'oracle' | 'queen' }> = ({ variant }) => {
  if (variant === 'oracle') {
    return (
      <svg viewBox="0 0 80 100" className="w-full h-24 sm:h-28" aria-hidden="true">
        <circle cx="40" cy="40" r="16" fill="#fef3c7" opacity="0.22" />
        <path d="M24 80Q40 50 56 80" fill="#fde68a" opacity="0.85" />
        <circle cx="40" cy="44" r="11" fill="#f8fafc" />
        <path d="M29 44Q40 24 51 44" fill="#d97c68" />
        <circle cx="40" cy="22" r="4" fill="#f8fafc" />
        <path d="M18 68L29 56M62 68L51 56" stroke="#f8fafc" strokeWidth="3.5" strokeLinecap="round" />
      </svg>
    );
  }
  if (variant === 'queen') {
    return (
      <svg viewBox="0 0 80 100" className="w-full h-20 sm:h-24" aria-hidden="true">
        <path d="M26 24L32 14L40 20L48 14L54 24Z" fill="#f8fafc" />
        <circle cx="40" cy="36" r="10" fill="#f8fafc" />
        <path d="M24 80Q40 46 56 80Z" fill="#e07a5f" />
        <path d="M20 70L34 56M60 70L46 56" stroke="#f8fafc" strokeWidth="3.5" strokeLinecap="round" />
        <rect x="38" y="48" width="4" height="24" rx="2" fill="#cbd5e1" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 80 100" className="w-full h-20 sm:h-24" aria-hidden="true">
      <rect x="33" y="18" width="14" height="24" rx="3" fill="#f2a07b" transform="rotate(-18 40 30)" />
      <rect x="20" y="54" width="11" height="18" rx="2" fill="#94a3b8" />
      <rect x="34.5" y="54" width="11" height="18" rx="2" fill="#cbd5e1" />
      <rect x="49" y="54" width="11" height="18" rx="2" fill="#94a3b8" />
      <line x1="16" y1="74" x2="64" y2="74" stroke="#64748b" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
};

export const TarotGame: React.FC<GameCommonProps> = (props) => {
  const b = useInstantBet(props);
  const [risk, setRisk] = useState<RiskLevel>('medium');
  const [cards, setCards] = useState<{ name: string; numeral: string; mult: number; color: string }[]>([]);
  const [lastMult, setLastMult] = useState<number | null>(null);

  const drawOnce = async (overrideAmt?: number) => {
    const bet = await b.place({ risk }, undefined, overrideAmt);
    if (bet) {
      setCards((bet.result.cards as typeof cards) ?? []);
      setLastMult(bet.multiplier);
    }
    return bet;
  };
  const auto = useAutoBet({ betAmount: b.betAmount, setBetAmount: b.setBetAmount, currency: props.currency, turbo: props.instantMode, signedIn: props.signedIn, onRequireAuth: props.onRequireAuth, runOnce: drawOnce });

  const variants: ('cups' | 'oracle' | 'queen')[] = ['cups', 'oracle', 'queen'];

  return (
    <GameFrame
      meta={props.meta} error={b.error} history={b.history} hideHistoryBar instantMode={props.instantMode} onToggleInstant={props.onToggleInstant} onOpenFairness={() => props.onOpenFairness()} onBack={props.onBack} onOpenMount={props.onOpenMount} stats={b.stats} currency={props.currency}
      controls={
        <>
          <OxPrimaryButton onClick={auto.mode === 'auto' ? auto.start : () => void drawOnce()} disabled={auto.mode === 'manual' && b.busy} tone={auto.running ? 'danger' : 'gold'}>
            {auto.mode === 'auto' ? (auto.running ? `Stop (${auto.played})` : 'Start Autoplay') : b.busy ? 'Drawing…' : 'Bet'}
          </OxPrimaryButton>
          <BetAmountInput value={b.betAmount} onChange={b.setBetAmount} balance={b.balance} currency={props.currency} disabled={auto.running} />
          <RiskSelector value={risk} onChange={setRisk} disabled={auto.running} />
          <ManualAutoToggle mode={auto.mode} onChange={auto.setMode} disabled={auto.running} />
          {auto.mode === 'auto' && <AutoBetPanel config={auto.config} onChange={auto.setConfig} played={auto.played} running={auto.running} turbo={props.instantMode} onToggleTurbo={props.onToggleInstant} />}
        </>
      }
      stage={
        <div className="flex flex-col items-center gap-3 w-full max-w-md">
          {/* Top-right history pills */}
          <div className="w-full flex items-center justify-end gap-1.5 min-h-[24px]">
            {b.history.slice(0, 4).map((item) => (
              <span key={item.id} className={`px-2 py-0.5 rounded-full text-[10px] font-mono-num font-bold ${item.win ? 'bg-[#34d399] text-[#052e16]' : 'bg-[#252b38] text-[#cbd5e1]'}`}>
                {item.label}
              </span>
            ))}
          </div>

          {/* 3 ornate tarot cards inside sleek dark tray */}
          <div className="w-full p-2.5 sm:p-3 rounded-2xl bg-[#191d26] border border-[#2a3140] flex items-center justify-center gap-2">
            {[0, 1, 2].map((i) => {
              const c = cards[i];
              const isCenter = i === 1;
              return (
                <React.Fragment key={i}>
                  <div
                    className={`flex-1 rounded-xl p-1.5 sm:p-2 flex flex-col items-center justify-between border-2 animate-card-deal ${
                      isCenter
                        ? 'min-h-[168px] sm:min-h-[188px] bg-gradient-to-b from-[#d97c68] to-[#b85a47] border-[#f2a07b] shadow-[0_0_20px_rgba(217,124,104,0.28)]'
                        : 'min-h-[146px] sm:min-h-[164px] bg-gradient-to-b from-[#49657d] to-[#2e4052] border-[#64748b]/70'
                    }`}
                  >
                    <span className="px-2 py-0.5 rounded-full bg-black/25 text-[9px] font-bold text-white/90">
                      {c ? c.numeral : isCenter ? 'II' : i === 0 ? 'IV' : 'Queen'}
                    </span>
                    <TarotCardArt variant={variants[i]} />
                    <div className="w-full py-1 rounded-lg bg-[#181c24]/90 text-center font-mono-num font-bold text-[11px] text-white border border-white/10">
                      {c ? `${c.mult.toFixed(2)}×` : isCenter ? '3.00×' : '0.30×'}
                    </div>
                  </div>
                  {i < 2 && <span className="w-2.5 h-2.5 rounded-full bg-[#38bdf8] ring-2 ring-[#181c24] shrink-0" />}
                </React.Fragment>
              );
            })}
          </div>

          {/* Combined multiplier capsule matching screenshot */}
          <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-2xl bg-[#181c24] border border-[#2a3140]">
            <span className="w-5 h-5 rounded-full bg-gradient-to-br from-[#67e8f9] to-[#0284c7] shadow-[0_0_8px_#38bdf8]" />
            <span className={`px-4 py-1 rounded-lg bg-[#0f1116] font-mono-num font-extrabold text-sm ${lastMult !== null && lastMult >= 1 ? 'text-[#34d399]' : 'text-white'}`}>
              {lastMult !== null ? formatMultiplier(lastMult) : '1.00×'}
            </span>
            <span className="w-5 h-5 rounded-full bg-gradient-to-br from-[#67e8f9] to-[#0284c7] shadow-[0_0_8px_#38bdf8]" />
          </div>

          {/* Compact 3-square swatch bar */}
          <div className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-[#181c24] border border-[#262d3b]">
            <span className="w-4 h-4 rounded bg-[#7f9db5]" />
            <span className="w-4 h-4 rounded bg-[#f7c948]" />
            <span className="w-4 h-4 rounded bg-[#7f9db5]" />
          </div>
        </div>
      }
    />
  );
};

/* ============ PACKS ============ */
export const PacksGame: React.FC<GameCommonProps> = (props) => {
  const b = useInstantBet(props);
  const [cards, setCards] = useState<{ name: string; rarity: string; mult: number; color: string }[]>([]);
  const [totalMult, setTotalMult] = useState<number | null>(null);

  const openOnce = async (overrideAmt?: number) => {
    const bet = await b.place({}, undefined, overrideAmt);
    if (bet) { setCards((bet.result.cards as typeof cards) ?? []); setTotalMult(bet.multiplier); }
    return bet;
  };
  const auto = useAutoBet({ betAmount: b.betAmount, setBetAmount: b.setBetAmount, currency: props.currency, turbo: props.instantMode, signedIn: props.signedIn, onRequireAuth: props.onRequireAuth, runOnce: openOnce });

  return (
    <GameFrame
      meta={props.meta} error={b.error} history={b.history} instantMode={props.instantMode} onToggleInstant={props.onToggleInstant} onOpenFairness={() => props.onOpenFairness()} onBack={props.onBack} onOpenMount={props.onOpenMount} stats={b.stats} currency={props.currency}
      controls={
        <>
          <OxPrimaryButton onClick={auto.mode === 'auto' ? auto.start : () => void openOnce()} disabled={auto.mode === 'manual' && b.busy} tone={auto.running ? 'danger' : 'gold'}>
            {auto.mode === 'auto' ? (auto.running ? `Stop (${auto.played})` : 'Start Autoplay') : b.busy ? 'Opening…' : 'Bet'}
          </OxPrimaryButton>
          <BetAmountInput value={b.betAmount} onChange={b.setBetAmount} balance={b.balance} currency={props.currency} disabled={auto.running} />
          <ManualAutoToggle mode={auto.mode} onChange={auto.setMode} disabled={auto.running} />
          {auto.mode === 'auto' && <AutoBetPanel config={auto.config} onChange={auto.setConfig} played={auto.played} running={auto.running} turbo={props.instantMode} onToggleTurbo={props.onToggleInstant} />}
        </>
      }
      stage={
        <div className="flex flex-col items-center gap-4 w-full max-w-xl">
          <div className="grid grid-cols-5 gap-1.5 sm:gap-2.5 w-full">
            {[0, 1, 2, 3, 4].map((i) => {
              const c = cards[i];
              return (
                <div key={i} className="aspect-[3/4] rounded-lg border-2 p-2 flex flex-col items-center justify-between text-center bg-[#121622] animate-card-deal" style={{ borderColor: c ? c.color : '#263044' }}>
                  <span className="text-[9px] font-medium truncate w-full" style={{ color: c?.color ?? '#64748b' }}>{c?.rarity ?? 'Foil'}</span>
                  <span className="font-display font-bold text-[11px] sm:text-xs text-white leading-tight">{c?.name ?? 'Sealed'}</span>
                  <span className="font-mono-num font-bold text-xs" style={{ color: c?.color ?? '#94a3b8' }}>{c ? `${c.mult}×` : '?'}</span>
                </div>
              );
            })}
          </div>
          {totalMult !== null && (
            <div className={`font-display font-extrabold font-mono-num text-2xl ${totalMult >= 1 ? 'text-[#10d473]' : 'text-[#f04856]'}`}>
              {formatMultiplier(totalMult)}
            </div>
          )}
        </div>
      }
    />
  );
};

/* ============ BARS ============ */
export const BarsGame: React.FC<GameCommonProps> = (props) => {
  const b = useInstantBet(props);
  const [risk, setRisk] = useState<RiskLevel>('medium');
  const [picks, setPicks] = useState<number[]>([2, 7, 13]);
  const [lastResult, setLastResult] = useState<{ safe: Set<number>; hits: Set<number>; win: boolean } | null>(null);

  const toggle = (idx: number) => {
    setLastResult(null);
    setPicks((prev) => (prev.includes(idx) ? prev.filter((x) => x !== idx) : prev.length >= 6 ? prev : [...prev, idx]));
  };

  const playOnce = async (overrideAmt?: number) => {
    if (picks.length === 0) { b.setError('Select at least 1 bar.'); return null; }
    const bet = await b.place({ risk, picks }, undefined, overrideAmt);
    if (bet) {
      setLastResult({ safe: new Set((bet.result.safeTiles as number[]) ?? []), hits: new Set((bet.result.hitTiles as number[]) ?? []), win: bet.win });
    }
    return bet;
  };
  const auto = useAutoBet({ betAmount: b.betAmount, setBetAmount: b.setBetAmount, currency: props.currency, turbo: props.instantMode, signedIn: props.signedIn, onRequireAuth: props.onRequireAuth, runOnce: playOnce });

  return (
    <GameFrame
      meta={props.meta} error={b.error} history={b.history} instantMode={props.instantMode} onToggleInstant={props.onToggleInstant} onOpenFairness={() => props.onOpenFairness()} onBack={props.onBack} onOpenMount={props.onOpenMount} stats={b.stats} currency={props.currency}
      controls={
        <>
          <OxPrimaryButton onClick={auto.mode === 'auto' ? auto.start : () => void playOnce()} disabled={(auto.mode === 'manual' && b.busy) || picks.length === 0} tone={auto.running ? 'danger' : 'gold'}>
            {auto.mode === 'auto' ? (auto.running ? `Stop (${auto.played})` : 'Start Autoplay') : b.busy ? 'Checking…' : 'Bet'}
          </OxPrimaryButton>
          <BetAmountInput value={b.betAmount} onChange={b.setBetAmount} balance={b.balance} currency={props.currency} disabled={auto.running} />
          <div className="grid grid-cols-2 gap-2 items-end">
            <RiskSelector value={risk} onChange={setRisk} disabled={auto.running} />
            <div className="h-9 px-2.5 rounded-xl bg-[#0f1116] border border-[#242a35] flex items-center justify-between text-xs">
              <span className="text-[#8b95a7]">{picks.length}/6</span>
              <span className="font-mono-num font-bold text-[#f7c948]">~{getBarsMultiplier(picks.length, risk)}×</span>
            </div>
          </div>
          <ManualAutoToggle mode={auto.mode} onChange={auto.setMode} disabled={auto.running} />
          {auto.mode === 'auto' && <AutoBetPanel config={auto.config} onChange={auto.setConfig} played={auto.played} running={auto.running} turbo={props.instantMode} onToggleTurbo={props.onToggleInstant} />}
        </>
      }
      stage={
        <div className="grid grid-cols-6 gap-1.5 sm:gap-2 w-full max-w-md">
          {Array.from({ length: 30 }, (_, i) => {
            const selected = picks.includes(i);
            const revealedSafe = lastResult?.safe.has(i);
            const hitTrap = lastResult?.hits.has(i);
            return (
              <button
                key={i}
                type="button"
                onClick={() => toggle(i)}
                className={`aspect-square rounded-lg border font-mono-num text-[11px] font-bold transition-all cursor-pointer ${
                  hitTrap ? 'bg-[#f04856]/30 border-[#f04856] text-[#fecdd3]' : selected && revealedSafe ? 'bg-[#f7c948] border-[#fef08a] text-[#0c0e11] scale-105' : selected ? 'bg-[#f2744a] border-[#ffb092] text-white' : lastResult && revealedSafe ? 'bg-[#1a2230] border-[#263245] text-[#64748b]' : 'bg-[#222733] border-[#2d3444] text-[#9aa3b2]'
                }`}
              >
                {hitTrap ? '✕' : selected ? 'BAR' : i + 1}
              </button>
            );
          })}
        </div>
      }
    />
  );
};

/* ============ ROULETTE (EXACT ox.mox.bet MATCH) ============ */
const ROULETTE_CHIPS = [
  { val: 0.01, label: '0.01', color: '#f2744a' },
  { val: 0.1, label: '0.1', color: '#e66039' },
  { val: 1, label: '1', color: '#d9532f' },
  { val: 10, label: '10', color: '#dc2626' },
  { val: 100, label: '100', color: '#b91c1c' },
  { val: 1000, label: '1k', color: '#991b1b' },
];

export const RouletteGame: React.FC<GameCommonProps> = (props) => {
  const b = useInstantBet(props);
  const [chipVal, setChipVal] = useState(1);
  const [placed, setPlaced] = useState<{ key: string; type: string; value?: number; amount: number }[]>([
    { key: 'num-17', type: 'number', value: 17, amount: 1 },
  ]);
  const [rolled, setRolled] = useState<number | null>(null);
  const [spinDeg, setSpinDeg] = useState(0);

  const totalAmount = placed.reduce((sum, p) => sum + p.amount, 0);

  const addBet = (type: string, value?: number) => {
    const key = value !== undefined ? `num-${value}` : type;
    setPlaced((prev) => {
      const idx = prev.findIndex((p) => p.key === key);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], amount: Number((next[idx].amount + chipVal).toFixed(2)) };
        return next;
      }
      return [...prev, { key, type, value, amount: chipVal }];
    });
  };

  const chipOn = (key: string) => placed.find((p) => p.key === key)?.amount ?? 0;

  const spinOnce = async (overrideAmt?: number) => {
    const active = placed.length > 0 ? placed : [{ key: 'red', type: 'red', amount: 1 }];
    const stake = overrideAmt ?? Math.max(0.01, totalAmount || parseFloat(b.betAmount) || 1);
    const bets = active.map((p) => ({ type: p.type, value: p.value, weight: p.amount }));
    const bet = await b.place({ bets }, (bt) => String(bt.result.rolled), stake);
    if (bet) {
      const n = Number(bet.result.rolled);
      const idx = ROULETTE_WHEEL_ORDER.indexOf(n);
      const angle = (360 / 37) * idx;
      setSpinDeg((prev) => prev + 360 * (props.instantMode ? 1 : 4) + (360 - angle - (prev % 360)));
      setRolled(n);
    }
    return bet;
  };

  const auto = useAutoBet({
    betAmount: String(totalAmount || 1),
    setBetAmount: b.setBetAmount,
    currency: props.currency,
    turbo: props.instantMode,
    signedIn: props.signedIn,
    onRequireAuth: props.onRequireAuth,
    runOnce: spinOnce,
  });

  const rows: number[][] = [];
  for (let r = 0; r < 12; r++) rows.push([r * 3 + 1, r * 3 + 2, r * 3 + 3]);

  const numBadge = (amt: number) =>
    amt > 0 ? (
      <span className="absolute inset-0 m-auto w-5 h-5 rounded-full bg-[#f2744a] border-2 border-dashed border-white text-[8px] font-bold text-white flex items-center justify-center shadow pointer-events-none">
        {amt >= 1000 ? `${Math.round(amt / 1000)}k` : amt < 1 ? amt : Math.round(amt)}
      </span>
    ) : null;

  return (
    <GameFrame
      meta={props.meta} error={b.error} history={b.history} hideHistoryBar instantMode={props.instantMode} onToggleInstant={props.onToggleInstant} onOpenFairness={() => props.onOpenFairness()} onBack={props.onBack} onOpenMount={props.onOpenMount} stats={b.stats} currency={props.currency}
      controls={
        <>
          <OxPrimaryButton onClick={auto.mode === 'auto' ? auto.start : () => void spinOnce()} disabled={auto.mode === 'manual' && b.busy} tone={auto.running ? 'danger' : 'gold'}>
            {auto.mode === 'auto' ? (auto.running ? `Stop (${auto.played})` : 'Start Autoplay') : b.busy ? 'Spinning…' : 'Bet'}
          </OxPrimaryButton>

          <div className="space-y-1">
            <span className="text-[11px] text-[#9aa3b2] font-medium block">Chip Value</span>
            <div className="flex items-center gap-1.5 p-1.5 rounded-xl bg-[#0f1116] border border-[#242a35] overflow-x-auto no-scrollbar">
              {ROULETTE_CHIPS.map((c) => (
                <button
                  key={c.val}
                  type="button"
                  onClick={() => setChipVal(c.val)}
                  className={`w-9 h-9 rounded-full shrink-0 border-2 border-dashed font-mono-num text-[10px] font-bold text-white flex items-center justify-center cursor-pointer transition-transform ${
                    chipVal === c.val ? 'border-white scale-110 ring-2 ring-[#f7c948]' : 'border-white/50 opacity-85 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: c.color }}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <BetAmountInput
            label="Total Amount"
            value={(totalAmount || 0).toFixed(2)}
            onChange={(v) => {
              const nv = parseFloat(v) || 0;
              if (placed.length > 0 && nv > 0) {
                const ratio = totalAmount > 0 ? nv / totalAmount : 1;
                setPlaced((prev) => prev.map((p) => ({ ...p, amount: Number((p.amount * ratio).toFixed(2)) })));
              }
            }}
            balance={b.balance}
            currency={props.currency}
            disabled={auto.running}
          />

          <ManualAutoToggle mode={auto.mode} onChange={auto.setMode} disabled={auto.running} />
          {auto.mode === 'auto' && <AutoBetPanel config={auto.config} onChange={auto.setConfig} played={auto.played} running={auto.running} turbo={props.instantMode} onToggleTurbo={props.onToggleInstant} />}
        </>
      }
      stage={
        <div className="w-full flex flex-col gap-2">
          <div className="grid grid-cols-[100px_1fr] sm:grid-cols-[140px_1fr] gap-2.5 items-start">
            {/* Left wheel + winning number badge */}
            <div className="flex flex-col items-center gap-2.5 pt-1">
              <div className="relative w-24 h-24 sm:w-32 sm:h-32">
                <div className="absolute -top-1.5 left-1/2 -translate-x-1/2 z-10 w-0 h-0 border-l-[5px] border-r-[5px] border-t-[9px] border-l-transparent border-r-transparent border-t-[#f7c948]" />
                <div className="w-full h-full rounded-full p-[3px] bg-gradient-to-b from-[#64748b] via-[#334155] to-[#1e293b] shadow-xl">
                  <div
                    className="w-full h-full rounded-full border-2 border-[#0f172a] flex items-center justify-center relative"
                    style={{
                      background: 'conic-gradient(#10a863 0deg 9.7deg, #b91c2b 9.7deg 19.4deg, #11151d 19.4deg 29.1deg, #b91c2b 29.1deg 38.8deg, #11151d 38.8deg 48.5deg, #b91c2b 48.5deg 58.2deg, #11151d 58.2deg 68deg, #b91c2b 68deg 77.7deg, #11151d 77.7deg 87.4deg, #b91c2b 87.4deg 97.1deg, #11151d 97.1deg 106.8deg, #b91c2b 106.8deg 116.5deg, #11151d 116.5deg 126.2deg, #b91c2b 126.2deg 136deg, #11151d 136deg 145.7deg, #b91c2b 145.7deg 155.4deg, #11151d 155.4deg 165.1deg, #b91c2b 165.1deg 174.8deg, #11151d 174.8deg 184.5deg, #b91c2b 184.5deg 194.2deg, #11151d 194.2deg 204deg, #b91c2b 204deg 213.7deg, #11151d 213.7deg 223.4deg, #b91c2b 223.4deg 233.1deg, #11151d 233.1deg 242.8deg, #b91c2b 242.8deg 252.5deg, #11151d 252.5deg 262.2deg, #b91c2b 262.2deg 272deg, #11151d 272deg 281.7deg, #b91c2b 281.7deg 291.4deg, #11151d 291.4deg 301.1deg, #b91c2b 301.1deg 310.8deg, #11151d 310.8deg 320.5deg, #b91c2b 320.5deg 330.2deg, #11151d 330.2deg 340deg, #b91c2b 340deg 349.7deg, #11151d 349.7deg 360deg)',
                      transform: `rotate(${spinDeg}deg)`,
                      transition: props.instantMode ? 'none' : 'transform 1.1s cubic-bezier(0.16, 1, 0.3, 1)',
                    }}
                  >
                    <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-full bg-[#151922] border-[3px] border-[#475569] flex items-center justify-center relative shadow-inner">
                      <span className="absolute w-7 h-[2px] sm:w-9 bg-[#cbd5e1]/80 rotate-45 rounded-full" />
                      <span className="absolute w-7 h-[2px] sm:w-9 bg-[#cbd5e1]/80 -rotate-45 rounded-full" />
                      <span className="relative w-3 h-3 rounded-full bg-[#8be000] ring-2 ring-[#cbd5e1]" />
                    </div>
                  </div>
                </div>
              </div>
              <div className="w-14 h-12 rounded-xl bg-[#202530] border border-[#2c3342] flex items-center justify-center font-mono-num font-extrabold text-lg text-white">
                {rolled ?? '—'}
              </div>
              <div className="flex flex-wrap justify-center gap-1">
                {b.history.slice(0, 3).map((h) => (
                  <span key={h.id} className="w-7 h-7 rounded-full bg-[#242a36] text-[10px] font-mono-num font-bold text-white flex items-center justify-center">
                    {h.label}
                  </span>
                ))}
              </div>
            </div>

            {/* Right vertical betting board matching exact screenshot */}
            <div className="flex gap-1 text-[10px] font-bold">
              <div className="flex flex-col gap-1 w-8 shrink-0">
                {[
                  { key: 'low', label: '1-18' },
                  { key: 'even', label: 'Even' },
                  { key: 'red', label: '', bg: '#dc4f5d' },
                  { key: 'black', label: '', bg: '#2c3342' },
                  { key: 'odd', label: 'Odd' },
                  { key: 'high', label: '19-36' },
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => addBet(opt.key)}
                    style={opt.bg ? { backgroundColor: opt.bg } : undefined}
                    className={`relative flex-1 min-h-[34px] rounded bg-[#202530] border border-[#2d3544] text-white flex items-center justify-center cursor-pointer [writing-mode:vertical-rl] rotate-180`}
                  >
                    {opt.label}
                    {numBadge(chipOn(opt.key))}
                  </button>
                ))}
              </div>

              <div className="flex flex-col gap-1 w-7 shrink-0 mt-7">
                {[
                  { key: 'dozen1', label: '1-12' },
                  { key: 'dozen2', label: '13-24' },
                  { key: 'dozen3', label: '25-36' },
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => addBet(opt.key)}
                    className="relative flex-1 min-h-[68px] rounded bg-[#202530] border border-[#2d3544] text-white flex items-center justify-center cursor-pointer [writing-mode:vertical-rl] rotate-180"
                  >
                    {opt.label}
                    {numBadge(chipOn(opt.key))}
                  </button>
                ))}
              </div>

              <div className="flex-1 flex flex-col gap-0.5">
                <button
                  type="button"
                  onClick={() => addBet('number', 0)}
                  className="relative h-6 rounded bg-[#10a863] text-white font-mono-num font-bold text-xs cursor-pointer"
                >
                  0
                  {numBadge(chipOn('num-0'))}
                </button>
                {rows.map((r, ri) => (
                  <div key={ri} className="grid grid-cols-3 gap-0.5">
                    {r.map((n) => {
                      const col = getRouletteColor(n);
                      const isHit = rolled === n;
                      return (
                        <button
                          key={n}
                          type="button"
                          onClick={() => addBet('number', n)}
                          className={`relative h-[19px] sm:h-[22px] rounded font-mono-num text-[10px] font-bold text-white cursor-pointer ${
                            isHit ? 'ring-2 ring-[#10d473]' : ''
                          } ${col === 'red' ? 'bg-[#d44a58]' : 'bg-[#2a3140]'}`}
                        >
                          {n}
                          {numBadge(chipOn(`num-${n}`))}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-1 text-xs font-semibold text-[#cbd5e1]">
            <button type="button" onClick={() => setPlaced((p) => p.slice(0, -1))} className="inline-flex items-center gap-1 hover:text-white cursor-pointer">
              <Undo2 className="w-3.5 h-3.5" /> Undo
            </button>
            <button type="button" onClick={() => setPlaced([])} className="inline-flex items-center gap-1 hover:text-white cursor-pointer">
              Clear <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      }
    />
  );
};

/* ============ BACCARAT ============ */
interface BaccCard { rank: number; suit: 'S' | 'H' | 'D' | 'C'; label: string }
const SUIT_CHAR: Record<string, string> = { S: '♠', H: '♥', D: '♦', C: '♣' };

export const BaccaratGame: React.FC<GameCommonProps> = (props) => {
  const b = useInstantBet(props);
  const [choice, setChoice] = useState<'player' | 'banker' | 'tie'>('player');
  const [round, setRound] = useState<{ playerCards: BaccCard[]; bankerCards: BaccCard[]; playerTotal: number; bankerTotal: number; winner: string } | null>(null);

  const dealOnce = async (overrideAmt?: number) => {
    const bet = await b.place({ choice }, (bt) => `${String(bt.result.winner).toUpperCase()}`, overrideAmt);
    if (bet) setRound(bet.result as unknown as typeof round);
    return bet;
  };
  const auto = useAutoBet({ betAmount: b.betAmount, setBetAmount: b.setBetAmount, currency: props.currency, turbo: props.instantMode, signedIn: props.signedIn, onRequireAuth: props.onRequireAuth, runOnce: dealOnce });

  const renderCard = (c: BaccCard, i: number) => {
    const isRed = c.suit === 'H' || c.suit === 'D';
    return (
      <div key={i} className="w-12 h-[70px] sm:w-14 sm:h-20 rounded-lg bg-white text-[#0f172a] border border-slate-200 shadow-lg flex flex-col justify-between p-1.5 font-display font-bold animate-card-deal">
        <span className={`text-xs leading-none ${isRed ? 'text-red-600' : 'text-slate-900'}`}>{c.label}</span>
        <span className={`text-lg self-center ${isRed ? 'text-red-600' : 'text-slate-900'}`}>{SUIT_CHAR[c.suit]}</span>
        <span className={`text-xs leading-none self-end rotate-180 ${isRed ? 'text-red-600' : 'text-slate-900'}`}>{c.label}</span>
      </div>
    );
  };

  return (
    <GameFrame
      meta={props.meta} error={b.error} history={b.history} instantMode={props.instantMode} onToggleInstant={props.onToggleInstant} onOpenFairness={() => props.onOpenFairness()} onBack={props.onBack} onOpenMount={props.onOpenMount} stats={b.stats} currency={props.currency}
      controls={
        <>
          <OxPrimaryButton onClick={auto.mode === 'auto' ? auto.start : () => void dealOnce()} disabled={auto.mode === 'manual' && b.busy} tone={auto.running ? 'danger' : 'gold'}>
            {auto.mode === 'auto' ? (auto.running ? `Stop (${auto.played})` : 'Start Autoplay') : b.busy ? 'Dealing…' : 'Bet'}
          </OxPrimaryButton>
          <BetAmountInput value={b.betAmount} onChange={b.setBetAmount} balance={b.balance} currency={props.currency} disabled={auto.running} />
          <div className="grid grid-cols-3 gap-1.5">
            {([
              { id: 'player', label: 'Player', mult: '2.00×' },
              { id: 'tie', label: 'Tie', mult: '9.00×' },
              { id: 'banker', label: 'Banker', mult: '1.95×' },
            ] as const).map((opt) => (
              <button key={opt.id} type="button" onClick={() => setChoice(opt.id)} className={`py-2 px-1 rounded-xl border text-center cursor-pointer ${choice === opt.id ? 'bg-[#f7c948] text-[#0c0e11] border-[#fef08a]' : 'bg-[#232936] text-white border-[#2e3545]'}`}>
                <div className="text-[11px] font-bold">{opt.label}</div>
                <div className="text-[10px] font-mono-num opacity-80">{opt.mult}</div>
              </button>
            ))}
          </div>
          <ManualAutoToggle mode={auto.mode} onChange={auto.setMode} disabled={auto.running} />
          {auto.mode === 'auto' && <AutoBetPanel config={auto.config} onChange={auto.setConfig} played={auto.played} running={auto.running} turbo={props.instantMode} onToggleTurbo={props.onToggleInstant} />}
        </>
      }
      stage={
        <div className="w-full max-w-md grid grid-cols-2 gap-3 text-center">
          <div className="p-3 sm:p-4 rounded-xl bg-[#10261e]/80 border border-[#1f4d3b]">
            <div className="text-[11px] text-[#9aa3b2]">Player</div>
            <div className="font-display font-extrabold font-mono-num text-2xl text-white mb-2">{round ? round.playerTotal : '—'}</div>
            <div className="flex justify-center gap-1 min-h-[72px]">{round ? round.playerCards.map(renderCard) : null}</div>
          </div>
          <div className="p-3 sm:p-4 rounded-xl bg-[#271319]/80 border border-[#5a2232]">
            <div className="text-[11px] text-[#9aa3b2]">Banker</div>
            <div className="font-display font-extrabold font-mono-num text-2xl text-white mb-2">{round ? round.bankerTotal : '—'}</div>
            <div className="flex justify-center gap-1 min-h-[72px]">{round ? round.bankerCards.map(renderCard) : null}</div>
          </div>
          {round && (
            <div className="col-span-2 font-display font-bold text-base text-[#f7c948] uppercase">{round.winner === 'tie' ? 'Tie Hand' : `${round.winner} Wins`}</div>
          )}
        </div>
      }
    />
  );
};
