import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronsRight } from 'lucide-react';
import { VIDEO_POKER_PAYTABLE } from '../../shared/payouts.ts';
import { apiRequest, ClientBet, ClientGameSession, ClientWallet, formatMoney, formatMultiplier } from '../../lib/api.ts';
import { oxAudio } from '../../lib/audio.ts';
import { BetAmountInput, GameCommonProps, GameFrame, NetGainBox, OxPrimaryButton, useSessionStats } from './GameFrame.tsx';

interface PlayCard { rank: number; suit: 'S' | 'H' | 'D' | 'C'; label: string }
const SUIT_CHAR: Record<string, string> = { S: '♠', H: '♥', D: '♦', C: '♣' };

const OxCardBack: React.FC<{ small?: boolean }> = ({ small }) => (
  <div
    className={`${
      small ? 'w-11 h-16' : 'w-16 h-24 sm:w-20 sm:h-28'
    } rounded-xl bg-[#151820] border-2 border-[#cbd5e1]/80 shadow-xl p-1 flex items-center justify-center shrink-0`}
  >
    <div className="w-full h-full rounded-lg bg-[#1d222e] border border-[#323b4d] flex items-center justify-center relative overflow-hidden">
      <div className="w-5 h-5 rotate-45 bg-[#101319] border border-[#3f4a5f]" />
    </div>
  </div>
);

const PlayingCard: React.FC<{
  card?: PlayCard;
  hidden?: boolean;
  held?: boolean;
  overlap?: boolean;
  compact?: boolean;
  onClick?: () => void;
}> = ({ card, hidden, held, overlap, compact, onClick }) => {
  if (hidden || !card) {
    return (
      <div className={overlap ? '-ml-7' : ''}>
        <OxCardBack />
      </div>
    );
  }
  const isRed = card.suit === 'H' || card.suit === 'D';
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={`relative ${
        compact ? 'w-14 h-20 sm:w-16 sm:h-24 p-1.5' : 'w-16 h-24 sm:w-20 sm:h-28 p-2'
      } ${overlap ? '-ml-5' : ''} rounded-xl bg-white border-2 shadow-xl flex flex-col justify-between transition-all animate-card-deal shrink-0 ${
        onClick ? 'cursor-pointer hover:-translate-y-1' : 'cursor-default'
      } ${held ? 'border-[#f7c948] -translate-y-1.5 ring-2 ring-[#f7c948]/50' : 'border-slate-200'}`}
    >
      {held && (
        <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-[#f7c948] text-[#0c0e11] text-[9px] font-extrabold uppercase">
          Hold
        </span>
      )}
      <div className="flex flex-col items-start leading-none">
        <span className={`font-display font-extrabold ${compact ? 'text-sm' : 'text-base sm:text-lg'} ${isRed ? 'text-[#e11d48]' : 'text-[#0f172a]'}`}>
          {card.label}
        </span>
        <span className={`text-xs ${isRed ? 'text-[#e11d48]' : 'text-[#0f172a]'}`}>{SUIT_CHAR[card.suit]}</span>
      </div>
      <span className={`text-xl self-end leading-none ${isRed ? 'text-[#e11d48]' : 'text-[#0f172a]'}`}>
        {SUIT_CHAR[card.suit]}
      </span>
    </button>
  );
};

/* ============ BLACKJACK (EXACT ox.mox.bet MATCH) ============ */
export const BlackjackGame: React.FC<GameCommonProps> = (props) => {
  const [betAmount, setBetAmount] = useState('1.00');
  const [session, setSession] = useState<ClientGameSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<{ id: string; label: string; win: boolean }[]>([]);
  const { stats, push } = useSessionStats();
  const balance = props.wallet?.balances[props.currency] ?? 0;

  useEffect(() => {
    if (!props.signedIn) return;
    apiRequest<{ session: ClientGameSession | null }>('/games/session/blackjack')
      .then((res) => { if (res.session) setSession(res.session); })
      .catch(() => {});
  }, [props.signedIn]);

  const call = async (url: string, body: Record<string, unknown>) => {
    if (!props.signedIn) { props.onRequireAuth(); return; }
    setBusy(true);
    setError(null);
    if (!props.instantMode) oxAudio.card();
    try {
      const res = await apiRequest<{ session: ClientGameSession; wallet: ClientWallet; bet?: ClientBet }>(url, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setSession(res.session);
      props.onWalletUpdated(res.wallet);
      if (res.bet) {
        props.onBetSettled(res.bet, res.wallet);
        push(res.bet);
        setHistory((h) => [{ id: res.bet!.id, label: String(res.session.publicState.outcome || formatMultiplier(res.bet!.multiplier)).toUpperCase(), win: res.bet!.win }, ...h.slice(0, 10)]);
        if (!props.instantMode) {
          if (res.bet.win) oxAudio.win(res.bet.multiplier);
          else oxAudio.loss();
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  const active = session?.status === 'active';
  const playerHand = (session?.publicState.playerHand as PlayCard[]) ?? [];
  const dealerVisible = (session?.publicState.dealerVisible as PlayCard[]) ?? [];
  const dealerRevealed = Boolean(session?.publicState.dealerRevealed);
  const pEval = session?.publicState.playerEval as { value: number } | undefined;
  const dEval = session?.publicState.dealerEval as { value: number } | undefined;
  const outcome = session?.publicState.outcome as string | undefined;

  return (
    <GameFrame
      meta={props.meta} error={error} history={history} hideHistoryBar instantMode={props.instantMode} onToggleInstant={props.onToggleInstant} onOpenFairness={() => props.onOpenFairness()} onBack={props.onBack} onOpenMount={props.onOpenMount} stats={stats} currency={props.currency}
      controls={
        <>
          <OxPrimaryButton
            onClick={() => void call('/games/session/start', { game: 'blackjack', currency: props.currency, amount: parseFloat(betAmount) || 1, params: {} })}
            disabled={busy || active}
          >
            {active ? 'Round Active' : 'Bet'}
          </OxPrimaryButton>

          <BetAmountInput value={betAmount} onChange={setBetAmount} balance={balance} currency={props.currency} disabled={active} />

          {/* Exact 2x2 action grid from screenshot */}
          <div className="grid grid-cols-2 gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => void call('/games/session/action', { game: 'blackjack', action: 'hit' })}
              disabled={!active || busy}
              className="h-10 rounded-xl bg-[#2a303c] hover:bg-[#353d4c] text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              Hit <span className="text-[#f7c948]">↓</span>
            </button>
            <button
              type="button"
              onClick={() => void call('/games/session/action', { game: 'blackjack', action: 'stand' })}
              disabled={!active || busy}
              className="h-10 rounded-xl bg-[#2a303c] hover:bg-[#353d4c] text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              Stand <span className="text-[#c084fc]">✋</span>
            </button>
            <button
              type="button"
              disabled
              className="h-10 rounded-xl bg-[#232833] text-[#7b8496] font-semibold text-xs flex items-center justify-center gap-1.5 cursor-not-allowed opacity-60"
            >
              Split
            </button>
            <button
              type="button"
              onClick={() => void call('/games/session/action', { game: 'blackjack', action: 'double' })}
              disabled={!active || busy || playerHand.length !== 2}
              className="h-10 rounded-xl bg-[#2a303c] hover:bg-[#353d4c] text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              Double <span className="text-[#9aa3b2] font-mono-num">×2</span>
            </button>
          </div>
        </>
      }
      stage={
        <div className="relative w-full max-w-md flex flex-col items-center justify-between gap-4 py-1 min-h-[240px]">
          {/* Shoe top-right matching screenshot */}
          <div className="absolute top-0 right-1 rotate-12 opacity-90 pointer-events-none">
            <OxCardBack small />
          </div>

          {/* Dealer hand */}
          <div className="flex flex-col items-center">
            {dealerVisible.length > 0 && (
              <span className="mb-1.5 px-3 py-0.5 rounded-full bg-[#242a36] text-[11px] font-mono-num font-bold text-white">
                {dealerRevealed && dEval ? dEval.value : dealerVisible[0].rank >= 10 ? 10 : dealerVisible[0].rank === 1 ? 11 : dealerVisible[0].rank}
              </span>
            )}
            <div className="flex items-center justify-center min-h-[96px]">
              {dealerVisible.length > 0 ? (
                <>
                  {dealerVisible.map((c, i) => <PlayingCard key={i} card={c} overlap={i > 0} />)}
                  {!dealerRevealed && <PlayingCard hidden overlap />}
                </>
              ) : (
                <PlayingCard hidden />
              )}
            </div>
          </div>

          {/* Center ribbon matching screenshot */}
          <div className="flex flex-col items-center gap-1 select-none">
            <div className="px-4 py-1 rounded bg-[#232833] text-[10px] font-bold tracking-wider text-[#cbd5e1] uppercase">
              {outcome && !active ? `${outcome.replace('_', ' ')} · ${formatMultiplier(session?.multiplier ?? 0)}` : 'BLACKJACK PAYS 3 TO 2'}
            </div>
            <span className="text-[9px] font-semibold tracking-wider text-[#647084] uppercase">
              {outcome && !active ? (session?.status === 'lost' ? 'Try again' : `Won ${formatMoney(session?.payout ?? 0, props.currency)}`) : 'INSURANCE PAYS 2 TO 1'}
            </span>
          </div>

          {/* Player hand */}
          <div className="flex flex-col items-center">
            {pEval && playerHand.length > 0 && (
              <span className="mb-1.5 px-3 py-0.5 rounded-full bg-[#242a36] text-[11px] font-mono-num font-bold text-white">
                {pEval.value}
              </span>
            )}
            <div className="flex items-center justify-center min-h-[96px]">
              {playerHand.length > 0 ? (
                playerHand.map((c, i) => <PlayingCard key={i} card={c} overlap={i > 0} />)
              ) : (
                <PlayingCard hidden />
              )}
            </div>
          </div>
        </div>
      }
    />
  );
};

/* ============ HILO (EXACT ox.mox.bet ARROW BUTTONS + PROBABILITY + TRAIL) ============ */
export const HiLoGame: React.FC<GameCommonProps> = (props) => {
  const [betAmount, setBetAmount] = useState('1.00');
  const [session, setSession] = useState<ClientGameSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<{ id: string; label: string; win: boolean }[]>([]);
  const { stats, push } = useSessionStats();
  const balance = props.wallet?.balances[props.currency] ?? 0;

  useEffect(() => {
    if (!props.signedIn) return;
    apiRequest<{ session: ClientGameSession | null }>('/games/session/hilo')
      .then((res) => { if (res.session) setSession(res.session); })
      .catch(() => {});
  }, [props.signedIn]);

  const call = async (url: string, body: Record<string, unknown>) => {
    if (!props.signedIn) { props.onRequireAuth(); return; }
    setBusy(true);
    setError(null);
    if (!props.instantMode) oxAudio.card();
    try {
      const res = await apiRequest<{ session: ClientGameSession; wallet: ClientWallet; bet?: ClientBet }>(url, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setSession(res.session);
      props.onWalletUpdated(res.wallet);
      if (res.bet) {
        props.onBetSettled(res.bet, res.wallet);
        push(res.bet);
        setHistory((h) => [{ id: res.bet!.id, label: formatMultiplier(res.bet!.multiplier), win: res.bet!.win }, ...h.slice(0, 12)]);
        if (!props.instantMode) {
          if (res.bet.win) oxAudio.win(res.bet.multiplier);
          else oxAudio.loss();
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  const active = session?.status === 'active';
  const currentCard = session?.publicState.currentCard as PlayCard | undefined;
  const cardHistory = (session?.publicState.history as PlayCard[]) ?? [];
  const stake = active ? (session?.betAmount ?? 0) : (parseFloat(betAmount) || 0);
  const mult = session?.multiplier ?? 1;

  // Compute exact probabilities matching server engine formula
  const rank = currentCard?.rank ?? 7;
  const hiWays = Math.max(1, Math.min(13, 14 - rank + 1)); // rank..14
  const loWays = Math.max(1, Math.min(13, rank - 1));
  const hiProb = (hiWays / 13) * 100;
  const loProb = (loWays / 13) * 100;
  const hiMult = Math.max(1.01, (0.99 / Math.max(1 / 13, hiWays / 13)));
  const loMult = Math.max(1.01, (0.99 / Math.max(1 / 13, loWays / 13)));

  return (
    <GameFrame
      meta={props.meta} error={error} history={history} hideHistoryBar instantMode={props.instantMode} onToggleInstant={props.onToggleInstant} onOpenFairness={() => props.onOpenFairness()} onBack={props.onBack} onOpenMount={props.onOpenMount} stats={stats} currency={props.currency}
      controls={
        <>
          {active ? (
            <OxPrimaryButton onClick={() => void call('/games/session/action', { game: 'hilo', action: 'cashout' })} disabled={busy || mult <= 1} tone="gold">
              Cashout
            </OxPrimaryButton>
          ) : (
            <OxPrimaryButton onClick={() => void call('/games/session/start', { game: 'hilo', currency: props.currency, amount: parseFloat(betAmount) || 1, params: {} })} disabled={busy}>
              Bet
            </OxPrimaryButton>
          )}
          <BetAmountInput value={betAmount} onChange={setBetAmount} balance={balance} currency={props.currency} disabled={active} />
          <NetGainBox
            label={`Total Net Gain (${mult.toFixed(2)}×)`}
            amount={stake * Math.max(0, mult - 1)}
            currency={props.currency}
          />
        </>
      }
      stage={
        <div className="w-full max-w-md flex flex-col gap-3">
          {/* Top hero row: K arrow | Stacked Card + Skip | Higher/Lower arrow buttons | A arrow */}
          <div className="flex items-center justify-between gap-2 sm:gap-4 px-1">
            {/* Left K ↑ indicator */}
            <div className="flex flex-col items-center gap-1 text-[#9aa3b2] select-none shrink-0">
              <span className="font-display font-bold text-sm">K</span>
              <ArrowUp className="w-4 h-4" />
              <div className="w-[1.5px] h-14 bg-[#394152]" />
            </div>

            {/* Stacked card with overlapping Skip >> button */}
            <div className="relative shrink-0">
              <div className="absolute inset-0 translate-y-2 rounded-xl bg-[#d1fae5]/25 border border-[#34d399]/60" />
              <div className="absolute inset-0 translate-y-1 rounded-xl bg-white/80 border border-slate-300" />
              <div className="relative">
                {currentCard ? (
                  <div className="w-[88px] sm:w-[104px] h-[132px] sm:h-[152px] rounded-xl bg-white border-2 border-[#34d399] shadow-[0_0_20px_rgba(52,211,153,0.2)] p-2.5 flex flex-col justify-between animate-card-deal">
                    <div className="flex flex-col items-start leading-none">
                      <span className={`font-display font-extrabold text-3xl sm:text-4xl ${currentCard.suit === 'H' || currentCard.suit === 'D' ? 'text-[#e11d48]' : 'text-[#0f172a]'}`}>
                        {currentCard.label}
                      </span>
                    </div>
                    <span className={`text-4xl sm:text-5xl self-end leading-none ${currentCard.suit === 'H' || currentCard.suit === 'D' ? 'text-[#e11d48]' : 'text-[#0f172a]'}`}>
                      {SUIT_CHAR[currentCard.suit]}
                    </span>
                  </div>
                ) : (
                  <div className="w-[88px] sm:w-[104px] h-[132px] sm:h-[152px] rounded-xl bg-[#151820] border-2 border-[#cbd5e1]/80 shadow-xl p-1.5 flex items-center justify-center">
                    <div className="w-full h-full rounded-lg bg-[#1d222e] border border-[#323b4d] flex items-center justify-center">
                      <div className="w-7 h-7 rotate-45 bg-[#101319] border border-[#3f4a5f]" />
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  disabled={!active || busy}
                  onClick={() => void call('/games/session/action', { game: 'hilo', action: 'skip' })}
                  className="absolute -top-2 -right-2.5 w-8 h-8 rounded-lg bg-[#272d3a] hover:bg-[#323a4a] disabled:bg-[#1f2430] disabled:text-[#64748b] disabled:cursor-not-allowed border border-[#3f485c] text-white flex items-center justify-center shadow-lg cursor-pointer"
                  aria-label="Skip card"
                >
                  <ChevronsRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Pentagon arrow buttons: Higher or Same / Lower or Same */}
            <div className="flex flex-col gap-2 w-[104px] sm:w-[116px] shrink-0">
              <button
                type="button"
                disabled={!active || busy}
                onClick={() => void call('/games/session/action', { game: 'hilo', action: 'guess', payload: { direction: 'higher' } })}
                className="relative h-[72px] bg-[#f2744a] hover:bg-[#f58560] text-[#111318] font-bold flex flex-col items-center justify-end pb-2 px-1 cursor-pointer disabled:opacity-45 transition-transform active:scale-95"
                style={{ clipPath: 'polygon(50% 0%, 100% 28%, 100% 100%, 0% 100%, 0% 28%)' }}
              >
                <span className="text-[10px] leading-[1.15] text-center font-extrabold whitespace-nowrap">Higher or{' '}<br />Same</span>
                <span className="text-[11px] font-mono-num font-extrabold leading-tight mt-0.5">{hiProb.toFixed(2)}%</span>
              </button>
              <button
                type="button"
                disabled={!active || busy}
                onClick={() => void call('/games/session/action', { game: 'hilo', action: 'guess', payload: { direction: 'lower' } })}
                className="relative h-[72px] bg-[#f7c948] hover:bg-[#ffd45e] text-[#111318] font-bold flex flex-col items-center justify-start pt-2 px-1 cursor-pointer disabled:opacity-45 transition-transform active:scale-95"
                style={{ clipPath: 'polygon(0% 0%, 100% 0%, 100% 72%, 50% 100%, 0% 72%)' }}
              >
                <span className="text-[10px] leading-[1.15] text-center font-extrabold whitespace-nowrap">Lower or{' '}<br />Same</span>
                <span className="text-[11px] font-mono-num font-extrabold leading-tight mt-0.5">{loProb.toFixed(2)}%</span>
              </button>
            </div>

            {/* Right A ↓ indicator */}
            <div className="flex flex-col items-center gap-1 text-[#9aa3b2] select-none shrink-0">
              <div className="w-[1.5px] h-14 bg-[#394152]" />
              <ArrowDown className="w-4 h-4" />
              <span className="font-display font-bold text-sm">A</span>
            </div>
          </div>

          {/* 2-col Net Gain Higher / Lower readout matching Ox screenshot */}
          <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-[#181c24] border border-[#232936]">
            <div className="space-y-1">
              <span className="text-[10px] sm:text-[11px] text-[#9aa3b2] block truncate">Net Gain Higher ({hiMult.toFixed(2)}×)</span>
              <div className="h-8 px-2.5 rounded-lg bg-[#0f1116] border border-[#242a35] flex items-center justify-between font-mono-num text-xs font-bold text-white">
                <span>${(stake * (hiMult - 1)).toFixed(2)}</span>
                <span className="w-3.5 h-3.5 rounded-full bg-[#10b981] shrink-0" />
              </div>
            </div>
            <div className="space-y-1">
              <span className="text-[10px] sm:text-[11px] text-[#9aa3b2] block truncate">Net Gain Lower ({loMult.toFixed(2)}×)</span>
              <div className="h-8 px-2.5 rounded-lg bg-[#0f1116] border border-[#242a35] flex items-center justify-between font-mono-num text-xs font-bold text-white">
                <span>${(stake * (loMult - 1)).toFixed(2)}</span>
                <span className="w-3.5 h-3.5 rounded-full bg-[#10b981] shrink-0" />
              </div>
            </div>
          </div>

          {/* Bottom mini card trail strip matching Ox screenshot */}
          <div className="p-2 rounded-xl bg-[#151820] border border-[#232936] flex items-center gap-2 overflow-x-auto no-scrollbar min-h-[82px]">
            {cardHistory.length > 0 ? (
              (() => {
                const slice = cardHistory.slice(-6);
                const startOffset = Math.max(0, cardHistory.length - 6);
                const lostRound = session?.status === 'lost' || Boolean(session?.publicState.busted);
                return slice.map((c, i) => {
                  const globalIdx = startOffset + i;
                  const isStart = globalIdx === 0;
                  const isLast = i === slice.length - 1;
                  const isBust = lostRound && isLast && !isStart;
                  return (
                    <React.Fragment key={globalIdx}>
                      {i > 0 && (
                        <span className={`w-5 h-5 rounded flex items-center justify-center text-[10px] font-extrabold shrink-0 ${isBust ? 'bg-[#f04856] text-white' : 'bg-white text-[#10b981]'}`}>
                          {c.rank >= (slice[i - 1]?.rank ?? 0) ? '↑' : '↓'}
                        </span>
                      )}
                      <div className="flex flex-col items-center gap-1 shrink-0">
                        <div className={`w-9 h-12 rounded-md bg-white border p-1 flex flex-col justify-between leading-none ${isBust ? 'border-[#f04856]' : 'border-slate-200'}`}>
                          <span className={`font-display font-extrabold text-[11px] ${c.suit === 'H' || c.suit === 'D' ? 'text-[#e11d48]' : 'text-[#0f172a]'}`}>{c.label}</span>
                          <span className={`text-[10px] self-end ${c.suit === 'H' || c.suit === 'D' ? 'text-[#e11d48]' : 'text-[#0f172a]'}`}>{SUIT_CHAR[c.suit]}</span>
                        </div>
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-mono-num font-bold whitespace-nowrap ${
                          isStart
                            ? 'bg-[#252b38] text-[#cbd5e1]'
                            : isBust
                              ? 'bg-[#f04856] text-white'
                              : mult > 1 && isLast
                                ? 'bg-[#34d399] text-[#052e16]'
                                : 'bg-[#252b38] text-[#cbd5e1]'
                        }`}>
                          {isStart ? 'Start Card' : isBust ? 'Bust' : `${mult > 0 ? mult.toFixed(2) : '1.00'}×`}
                        </span>
                      </div>
                    </React.Fragment>
                  );
                });
              })()
            ) : (
              <span className="text-[11px] text-[#64748b] mx-auto">Press Bet to deal start card</span>
            )}
          </div>
        </div>
      }
    />
  );
};

/* ============ VIDEO POKER ============ */
export const VideoPokerGame: React.FC<GameCommonProps> = (props) => {
  const [betAmount, setBetAmount] = useState('1.00');
  const [session, setSession] = useState<ClientGameSession | null>(null);
  const [held, setHeld] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<{ id: string; label: string; win: boolean }[]>([]);
  const { stats, push } = useSessionStats();
  const balance = props.wallet?.balances[props.currency] ?? 0;

  const active = session?.status === 'active';
  const hand = (session?.publicState.hand as PlayCard[]) ?? [];
  const evalInfo = session?.publicState.evaluation as { hand: string; label: string; multiplier: number } | undefined;

  const start = async () => {
    if (!props.signedIn) { props.onRequireAuth(); return; }
    setBusy(true); setError(null); setHeld([]);
    if (!props.instantMode) oxAudio.card();
    try {
      const res = await apiRequest<{ session: ClientGameSession; wallet: ClientWallet }>('/games/session/start', {
        method: 'POST',
        body: JSON.stringify({ game: 'video-poker', currency: props.currency, amount: parseFloat(betAmount) || 1, params: {} }),
      });
      setSession(res.session);
      props.onWalletUpdated(res.wallet);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Deal failed.');
    } finally {
      setBusy(false);
    }
  };

  const draw = async () => {
    setBusy(true); setError(null);
    if (!props.instantMode) oxAudio.card();
    try {
      const res = await apiRequest<{ session: ClientGameSession; wallet: ClientWallet; bet?: ClientBet }>('/games/session/action', {
        method: 'POST',
        body: JSON.stringify({ game: 'video-poker', action: 'draw', payload: { held } }),
      });
      setSession(res.session); setHeld([]);
      props.onWalletUpdated(res.wallet);
      if (res.bet) {
        props.onBetSettled(res.bet, res.wallet); push(res.bet);
        setHistory((h) => [{ id: res.bet!.id, label: formatMultiplier(res.bet!.multiplier), win: res.bet!.win }, ...h.slice(0, 12)]);
        if (!props.instantMode) { if (res.bet.win) oxAudio.win(res.bet.multiplier); else oxAudio.loss(); }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Draw failed.');
    } finally {
      setBusy(false);
    }
  };

  const toggleHold = (idx: number) => {
    if (!active) return;
    setHeld((prev) => (prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx]));
  };

  return (
    <GameFrame
      meta={props.meta} error={error} history={history} instantMode={props.instantMode} onToggleInstant={props.onToggleInstant} onOpenFairness={() => props.onOpenFairness()} onBack={props.onBack} onOpenMount={props.onOpenMount} stats={stats} currency={props.currency}
      controls={
        <>
          {active ? (
            <OxPrimaryButton onClick={() => void draw()} disabled={busy} tone="green">Draw New Cards</OxPrimaryButton>
          ) : (
            <OxPrimaryButton onClick={() => void start()} disabled={busy}>Bet</OxPrimaryButton>
          )}
          <BetAmountInput value={betAmount} onChange={setBetAmount} balance={balance} currency={props.currency} disabled={active} />
        </>
      }
      stage={
        <div className="w-full max-w-xl flex flex-col items-center gap-4">
          <div className="w-full grid grid-cols-3 gap-1 text-[10px]">
            {Object.entries(VIDEO_POKER_PAYTABLE).filter(([k]) => k !== 'none').map(([k, v]) => (
              <div key={k} className={`px-2 py-1 rounded-md flex justify-between border ${evalInfo?.hand === k ? 'bg-[#f7c948] text-[#0c0e11] border-[#fef08a] font-bold' : 'bg-[#181c24] text-[#cbd5e1] border-[#252c38]'}`}>
                <span className="truncate">{v.label}</span>
                <span className="font-mono-num">{v.multiplier}×</span>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap justify-center gap-1.5 sm:gap-2.5">
            {[0, 1, 2, 3, 4].map((idx) => (
              <PlayingCard key={idx} card={hand[idx]} hidden={!hand[idx]} held={held.includes(idx)} compact onClick={active ? () => toggleHold(idx) : undefined} />
            ))}
          </div>
          {evalInfo && (
            <div className={`font-display font-bold text-base ${evalInfo.multiplier > 0 ? 'text-[#10d473]' : 'text-[#8b95a7]'}`}>
              {evalInfo.label} {evalInfo.multiplier > 0 ? `· ${evalInfo.multiplier}×` : ''}
            </div>
          )}
        </div>
      }
    />
  );
};
