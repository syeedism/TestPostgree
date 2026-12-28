import React, { useState } from 'react';
import { SLOT_THEMES } from '../../shared/payouts.ts';
import { apiRequest, ClientBet, ClientWallet, formatMoney, formatMultiplier } from '../../lib/api.ts';
import { oxAudio } from '../../lib/audio.ts';
import {
  AutoBetPanel,
  BetAmountInput,
  GameCommonProps,
  GameFrame,
  ManualAutoToggle,
  OxPrimaryButton,
  useAutoBet,
  useSessionStats,
} from './GameFrame.tsx';

function renderSlotGlyph(slug: string, id: string) {
  const map: Record<string, Record<string, string>> = {
    'tome-of-life': { tome: '📖', owl: '🦉', potion: '🧪', feather: '🪶', leaf: '🌿', rune: 'ᛟ' },
    'scarab-spin': { scarab: '🪲', pharaoh: '👑', ankh: '☥', eye: '👁️', vase: '🏺', stone: '◈' },
    'blue-samurai': { samurai: '⛩️', mask: '👹', katana: '⚔️', fan: '🪭', sakura: '🌸', coin: '🪙' },
  };
  return map[slug]?.[id] ?? '◆';
}

export const SlotGame: React.FC<GameCommonProps> = (props) => {
  const slug = props.meta.slug as 'tome-of-life' | 'scarab-spin' | 'blue-samurai';
  const theme = SLOT_THEMES[slug] ?? SLOT_THEMES['tome-of-life'];
  const symMap = Object.fromEntries(theme.symbols.map((s) => [s.id, s]));

  const initialGrid = Array.from({ length: 5 }, (_, r) =>
    Array.from({ length: 3 }, (_, row) => theme.symbols[(r + row) % theme.symbols.length].id)
  );

  const [betAmount, setBetAmount] = useState('1.00');
  const [grid, setGrid] = useState<string[][]>(initialGrid);
  const [spinning, setSpinning] = useState(false);
  const [winLines, setWinLines] = useState<{ line: number; symbol: string; count: number; payout: number }[]>([]);
  const [lastWin, setLastWin] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<{ id: string; label: string; win: boolean }[]>([]);
  const { stats, push } = useSessionStats();
  const balance = props.wallet?.balances[props.currency] ?? 0;

  const spinOnce = async (overrideAmt?: number): Promise<ClientBet | null> => {
    if (!props.signedIn) { props.onRequireAuth(); return null; }
    const amt = overrideAmt ?? parseFloat(betAmount);
    if (!Number.isFinite(amt) || amt <= 0) { setError('Enter a valid bet amount.'); return null; }
    setSpinning(true);
    setError(null);
    setWinLines([]);
    if (!props.instantMode) oxAudio.bet();
    try {
      const res = await apiRequest<{ bet: ClientBet; wallet: ClientWallet }>('/games/bet', {
        method: 'POST',
        body: JSON.stringify({ game: slug, currency: props.currency, amount: amt, params: {} }),
      });
      if (props.instantMode) {
        setGrid((res.bet.result.grid as string[][]) ?? initialGrid);
        setWinLines((res.bet.result.winningLines as typeof winLines) ?? []);
        setLastWin(res.bet.payout);
        props.onBetSettled(res.bet, res.wallet);
        push(res.bet);
        setHistory((h) => [{ id: res.bet.id, label: formatMultiplier(res.bet.multiplier), win: res.bet.win }, ...h.slice(0, 12)]);
        setSpinning(false);
        return res.bet;
      }
      return await new Promise<ClientBet>((resolve) => {
        setTimeout(() => {
          setGrid((res.bet.result.grid as string[][]) ?? initialGrid);
          setWinLines((res.bet.result.winningLines as typeof winLines) ?? []);
          setLastWin(res.bet.payout);
          props.onBetSettled(res.bet, res.wallet);
          push(res.bet);
          setHistory((h) => [{ id: res.bet.id, label: formatMultiplier(res.bet.multiplier), win: res.bet.win }, ...h.slice(0, 12)]);
          if (res.bet.payout > 0) oxAudio.win(res.bet.multiplier);
          else oxAudio.loss();
          setSpinning(false);
          resolve(res.bet);
        }, 420);
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Spin failed.');
      setSpinning(false);
      return null;
    }
  };

  const auto = useAutoBet({
    betAmount,
    setBetAmount,
    currency: props.currency,
    turbo: props.instantMode,
    signedIn: props.signedIn,
    onRequireAuth: props.onRequireAuth,
    runOnce: spinOnce,
  });

  return (
    <GameFrame
      meta={props.meta} error={error} history={history} instantMode={props.instantMode} onToggleInstant={props.onToggleInstant} onOpenFairness={() => props.onOpenFairness()} onBack={props.onBack} onOpenMount={props.onOpenMount} stats={stats} currency={props.currency}
      controls={
        <>
          <OxPrimaryButton onClick={auto.mode === 'auto' ? auto.start : () => void spinOnce()} disabled={auto.mode === 'manual' && spinning} tone={auto.running ? 'danger' : 'gold'}>
            {auto.mode === 'auto' ? (auto.running ? `Stop Autoplay (${auto.played})` : 'Start Autoplay') : spinning ? 'Spinning…' : 'Bet'}
          </OxPrimaryButton>
          <BetAmountInput value={betAmount} onChange={setBetAmount} balance={balance} currency={props.currency} disabled={auto.running} />
          <ManualAutoToggle mode={auto.mode} onChange={auto.setMode} disabled={auto.running} />
          {auto.mode === 'auto' && <AutoBetPanel config={auto.config} onChange={auto.setConfig} played={auto.played} running={auto.running} turbo={props.instantMode} onToggleTurbo={props.onToggleInstant} />}
        </>
      }
      stage={
        <div className="w-full max-w-xl space-y-3">
          <div className="p-2.5 sm:p-3.5 rounded-2xl border-2 bg-[#0e1118] grid grid-cols-5 gap-1.5 sm:gap-2.5 shadow-2xl" style={{ borderColor: `${theme.accent}55` }}>
            {grid.map((reel, ri) => (
              <div key={ri} className={`flex flex-col gap-1.5 sm:gap-2 ${spinning ? 'animate-reel-spin' : ''}`}>
                {reel.map((symId, rowIdx) => {
                  const s = symMap[symId] ?? theme.symbols[0];
                  return (
                    <div key={rowIdx} className="aspect-square rounded-xl border bg-[#161a24] flex flex-col items-center justify-center gap-0.5" style={{ borderColor: s.isWild ? '#f7c948' : `${s.color}40` }}>
                      <span className="text-2xl sm:text-3xl">{renderSlotGlyph(slug, symId)}</span>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="text-center min-h-[22px]">
            {winLines.length > 0 ? (
              <span className="font-display font-extrabold text-base text-[#10d473]">
                {winLines.length} line{winLines.length > 1 ? 's' : ''} · +{formatMoney(lastWin, props.currency)}
              </span>
            ) : null}
          </div>
        </div>
      }
    />
  );
};
