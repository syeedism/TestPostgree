import React, { useEffect, useState } from 'react';
import { Bomb, Diamond, Flame } from 'lucide-react';
import {
  CHICKEN_MULTIPLIERS,
  RiskLevel,
  SNAKES_BOARD_MULTIPLIERS,
  TOWER_CONFIG,
  TowerDifficulty,
  getMinesMultiplier,
} from '../../shared/payouts.ts';
import { apiRequest, ClientBet, ClientGameSession, ClientWallet, formatMoney, formatMultiplier } from '../../lib/api.ts';
import { oxAudio } from '../../lib/audio.ts';
import {
  BetAmountInput,
  GameCommonProps,
  GameFrame,
  NetGainBox,
  OxPrimaryButton,
  RiskSelector,
  useSessionStats,
} from './GameFrame.tsx';

function useSessionGame(props: GameCommonProps) {
  const [betAmount, setBetAmount] = useState('1.00');
  const [session, setSession] = useState<ClientGameSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<{ id: string; label: string; win: boolean }[]>([]);
  const { stats, push } = useSessionStats();
  const balance = props.wallet?.balances[props.currency] ?? 0;

  useEffect(() => {
    if (!props.signedIn) return;
    apiRequest<{ session: ClientGameSession | null }>(`/games/session/${props.meta.slug}`)
      .then((res) => {
        if (res.session) setSession(res.session);
      })
      .catch(() => {});
  }, [props.signedIn, props.meta.slug]);

  const start = async (params: Record<string, unknown> = {}) => {
    if (!props.signedIn) { props.onRequireAuth(); return null; }
    const amt = parseFloat(betAmount);
    if (!Number.isFinite(amt) || amt <= 0) { setError('Enter a valid bet amount.'); return null; }
    setBusy(true);
    setError(null);
    if (!props.instantMode) oxAudio.bet();
    try {
      const res = await apiRequest<{ session: ClientGameSession; wallet: ClientWallet; bet?: ClientBet }>('/games/session/start', {
        method: 'POST',
        body: JSON.stringify({ game: props.meta.slug, currency: props.currency, amount: amt, params }),
      });
      setSession(res.session);
      props.onWalletUpdated(res.wallet);
      if (res.bet) {
        props.onBetSettled(res.bet, res.wallet);
        push(res.bet);
        setHistory((h) => [{ id: res.bet!.id, label: formatMultiplier(res.bet!.multiplier), win: res.bet!.win }, ...h.slice(0, 12)]);
      }
      return res.session;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start game.');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const act = async (action: string, payload: Record<string, unknown> = {}) => {
    if (!session || session.status !== 'active') return null;
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{ session: ClientGameSession; wallet: ClientWallet; bet?: ClientBet }>('/games/session/action', {
        method: 'POST',
        body: JSON.stringify({ game: props.meta.slug, action, payload }),
      });
      setSession(res.session);
      props.onWalletUpdated(res.wallet);
      if (res.bet) {
        props.onBetSettled(res.bet, res.wallet);
        push(res.bet);
        setHistory((h) => [{ id: res.bet!.id, label: formatMultiplier(res.bet!.multiplier), win: res.bet!.win }, ...h.slice(0, 12)]);
        if (!props.instantMode) {
          if (res.bet.win) oxAudio.win(res.bet.multiplier);
          else oxAudio.boom();
        }
      } else if (!props.instantMode) {
        oxAudio.gem(Math.max(1, Math.round(res.session.multiplier)));
      }
      return res.session;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Move failed.');
      return null;
    } finally {
      setBusy(false);
    }
  };

  return { betAmount, setBetAmount, session, setSession, busy, error, setError, history, stats, balance, start, act };
}

/* ============ MINES ============ */
export const MinesGame: React.FC<GameCommonProps> = (props) => {
  const s = useSessionGame(props);
  const [minesCount, setMinesCount] = useState(3);
  const active = s.session?.status === 'active';
  const revealed = (s.session?.publicState.revealed as number[]) ?? [];
  const mines = (s.session?.publicState.mines as number[]) ?? [];
  const hitMine = s.session?.publicState.hitMine as number | null | undefined;
  const mineSet = new Set(mines);
  const revSet = new Set(revealed);

  const pickRandom = () => {
    if (!active || s.busy) return;
    const avail = Array.from({ length: 25 }, (_, i) => i).filter((i) => !revSet.has(i));
    if (avail.length === 0) return;
    void s.act('reveal', { tile: avail[Math.floor(Math.random() * avail.length)] });
  };

  return (
    <GameFrame
      meta={props.meta} error={s.error} history={s.history} hideHistoryBar instantMode={props.instantMode} onToggleInstant={props.onToggleInstant} onOpenFairness={() => props.onOpenFairness()} onBack={props.onBack} onOpenMount={props.onOpenMount} stats={s.stats} currency={props.currency}
      controls={
        <>
          {active ? (
            <OxPrimaryButton onClick={() => void s.act('cashout')} disabled={s.busy || revealed.length === 0} tone="green">
              Cashout {formatMoney((s.session?.betAmount ?? 0) * (s.session?.multiplier ?? 1), props.currency)}
            </OxPrimaryButton>
          ) : (
            <OxPrimaryButton onClick={() => void s.start({ mines: minesCount })} disabled={s.busy}>Bet</OxPrimaryButton>
          )}
          <BetAmountInput value={s.betAmount} onChange={s.setBetAmount} balance={s.balance} currency={props.currency} disabled={active} />
          <div className="space-y-1">
            <label htmlFor="mines-count" className="text-[11px] sm:text-xs text-[#9aa3b2] font-medium flex justify-between">
              <span>Mines</span>
              <span className="font-mono-num text-white">{minesCount} / 24</span>
            </label>
            <select id="mines-count" value={minesCount} disabled={active} onChange={(e) => setMinesCount(Number(e.target.value))} className="w-full px-3 h-9 rounded-xl bg-[#0f1116] border border-[#242a35] text-xs sm:text-sm text-white outline-none disabled:opacity-50">
              {Array.from({ length: 24 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m}>{m} mines</option>
              ))}
            </select>
          </div>
          {active && (
            <div className="grid grid-cols-2 gap-1.5">
              <button type="button" onClick={pickRandom} disabled={s.busy} className="h-9 rounded-xl bg-[#272d3a] hover:bg-[#323a4a] text-xs font-semibold text-white cursor-pointer">
                Random Pick
              </button>
              <div className="h-9 px-2.5 rounded-xl bg-[#0f1116] border border-[#242a35] flex items-center justify-between text-[11px]">
                <span className="text-[#8b95a7]">Next</span>
                <span className="font-mono-num font-bold text-[#10d473]">{getMinesMultiplier(minesCount, revealed.length + 1).toFixed(2)}×</span>
              </div>
            </div>
          )}
        </>
      }
      stage={
        <div className="w-full max-w-[330px] sm:max-w-[380px]">
          <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
            {Array.from({ length: 25 }, (_, idx) => {
              const isRev = revSet.has(idx);
              const isMine = mineSet.has(idx);
              const exploded = hitMine === idx;
              const showGem = (isRev && !isMine) || (!active && s.session && !isMine);
              const showMine = !active && isMine;
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={!active || isRev || s.busy}
                  onClick={() => void s.act('reveal', { tile: idx })}
                  aria-label={`Mine tile ${idx + 1}`}
                  className={`aspect-square rounded-xl border-b-[3px] flex items-center justify-center transition-all cursor-pointer disabled:cursor-default ${
                    exploded
                      ? 'bg-[#3b151c] border-[#f04856] animate-shake'
                      : isRev && !isMine
                        ? 'bg-[#0c261c] border-[#10d473]/70 animate-gem-pop'
                        : showMine
                          ? 'bg-[#2a1519] border-[#7f1d1d]'
                          : showGem
                            ? 'bg-[#121a20] border-[#1e293b] opacity-55'
                            : 'bg-[#252b38] hover:bg-[#2f3747] border-[#141821]'
                  }`}
                >
                  {showMine ? (
                    <Bomb className="w-5 h-5 sm:w-6 sm:h-6 text-[#f04856]" />
                  ) : showGem ? (
                    <Diamond className={`w-5 h-5 sm:w-6 sm:h-6 ${isRev ? 'text-[#10d473] fill-[#10d473]/30 drop-shadow-[0_0_8px_#10d473]' : 'text-[#10d473]/50'}`} />
                  ) : null}
                </button>
              );
            })}
          </div>
          {s.session && !active && (
            <div className="mt-2.5 text-center font-display font-bold text-sm">
              {s.session.status === 'lost' ? (
                <span className="text-[#f04856]">Hit a mine</span>
              ) : (
                <span className="text-[#10d473]">Cashed out {formatMultiplier(s.session.multiplier)} (+{formatMoney(s.session.payout, props.currency)})</span>
              )}
            </div>
          )}
        </div>
      }
    />
  );
};

/* ============ TOWER ============ */
export const TowerGame: React.FC<GameCommonProps> = (props) => {
  const s = useSessionGame(props);
  const [difficulty, setDifficulty] = useState<TowerDifficulty>('medium');
  const active = s.session?.status === 'active';
  const activeDiff = (s.session?.publicState.difficulty as TowerDifficulty) ?? difficulty;
  const cfg = TOWER_CONFIG[activeDiff];
  const currentRow = Number(s.session?.publicState.currentRow ?? 0);
  const pickedCols = (s.session?.publicState.pickedCols as number[]) ?? [];
  const revealedRows = (s.session?.publicState.rows as number[][]) ?? [];
  const failedAt = s.session?.publicState.failedAt as { row: number; col: number } | null | undefined;

  return (
    <GameFrame
      meta={props.meta} error={s.error} history={s.history} hideHistoryBar instantMode={props.instantMode} onToggleInstant={props.onToggleInstant} onOpenFairness={() => props.onOpenFairness()} onBack={props.onBack} onOpenMount={props.onOpenMount} stats={s.stats} currency={props.currency}
      controls={
        <>
          {active ? (
            <OxPrimaryButton onClick={() => void s.act('cashout')} disabled={s.busy || currentRow === 0} tone="green">
              Cashout {formatMoney((s.session?.betAmount ?? 0) * (s.session?.multiplier ?? 1), props.currency)}
            </OxPrimaryButton>
          ) : (
            <OxPrimaryButton onClick={() => void s.start({ difficulty })} disabled={s.busy}>Bet</OxPrimaryButton>
          )}
          <BetAmountInput value={s.betAmount} onChange={s.setBetAmount} balance={s.balance} currency={props.currency} disabled={active} />
          <div className="space-y-1">
            <label htmlFor="tower-diff" className="text-[11px] sm:text-xs text-[#9aa3b2] font-medium block">Difficulty</label>
            <select id="tower-diff" value={difficulty} disabled={active} onChange={(e) => setDifficulty(e.target.value as TowerDifficulty)} className="w-full px-3 h-9 rounded-xl bg-[#0f1116] border border-[#242a35] text-xs sm:text-sm text-white capitalize outline-none">
              {(['easy', 'medium', 'hard', 'expert', 'master'] as const).map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
        </>
      }
      stage={
        <div className="w-full max-w-md flex flex-col-reverse gap-1.5">
          {Array.from({ length: cfg.rows }, (_, rowIdx) => {
            const isCurrent = active && rowIdx === currentRow;
            const picked = pickedCols[rowIdx];
            const mines = revealedRows[rowIdx] ?? [];
            return (
              <div key={rowIdx} className="flex items-center gap-1.5">
                <span className={`w-12 text-right font-mono-num text-[10px] font-bold ${isCurrent ? 'text-[#f7c948]' : 'text-[#64748b]'}`}>{cfg.multipliers[rowIdx]}×</span>
                <div className="flex-1 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cfg.cols}, 1fr)` }}>
                  {Array.from({ length: cfg.cols }, (_, colIdx) => {
                    const isPicked = picked === colIdx;
                    const isMine = mines.includes(colIdx);
                    const isFail = failedAt?.row === rowIdx && failedAt?.col === colIdx;
                    return (
                      <button
                        key={colIdx}
                        type="button"
                        disabled={!isCurrent || s.busy}
                        onClick={() => void s.act('pick', { col: colIdx })}
                        className={`h-7 sm:h-8 rounded-lg border text-[11px] font-bold flex items-center justify-center cursor-pointer disabled:cursor-default ${
                          isFail ? 'bg-[#f04856]/30 border-[#f04856] text-[#fecdd3]' : isPicked && !isMine ? 'bg-[#10d473]/25 border-[#10d473] text-[#10d473]' : isCurrent ? 'bg-[#252c3b] border-[#f7c948]/60 text-white' : isMine ? 'bg-[#2a1519] border-[#7f1d1d] text-[#f04856]' : 'bg-[#181c24] border-[#232833] text-[#64748b]'
                        }`}
                      >
                        {isFail || isMine ? <Flame className="w-3.5 h-3.5" /> : isPicked ? '✓' : ''}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      }
    />
  );
};

/* ============ CHICKEN (EXACT ox.mox.bet ROAD + CHICKEN + TAXI + CYAN PILL) ============ */
const CartoonChicken: React.FC<{ hop?: boolean }> = ({ hop }) => (
  <svg viewBox="0 0 64 64" className={`w-12 h-12 sm:w-14 sm:h-14 drop-shadow-lg ${hop ? 'animate-hop' : ''}`} aria-hidden="true">
    <path d="M26 14c0-4 6-5 7-1 2-3 7-1 6 3 2 0 4 3 1 5H24c-2-2-1-6 2-7z" fill="#ef4444" />
    <ellipse cx="32" cy="36" rx="16" ry="15" fill="#f8fafc" />
    <circle cx="29" cy="24" r="9" fill="#f8fafc" />
    <polygon points="37,23 46,26 37,29" fill="#f59e0b" />
    <circle cx="33" cy="22" r="2.2" fill="#0f172a" />
    <ellipse cx="26" cy="38" rx="7" ry="5" fill="#e2e8f0" />
    <path d="M27 50v5m10-5v5" stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" />
  </svg>
);

const YellowTaxi: React.FC = () => (
  <svg viewBox="0 0 60 80" className="w-11 h-14 sm:w-12 sm:h-16 drop-shadow-lg" aria-hidden="true">
    <rect x="8" y="6" width="44" height="66" rx="12" fill="#facc15" />
    <rect x="13" y="18" width="34" height="16" rx="4" fill="#38bdf8" />
    <rect x="15" y="44" width="30" height="12" rx="3" fill="#0f172a" opacity="0.65" />
    <rect x="20" y="29" width="20" height="10" rx="2" fill="#fef08a" />
    <rect x="11" y="66" width="12" height="5" rx="2" fill="#fef9c3" />
    <rect x="37" y="66" width="12" height="5" rx="2" fill="#fef9c3" />
  </svg>
);

export const ChickenGame: React.FC<GameCommonProps> = (props) => {
  const s = useSessionGame(props);
  const [risk, setRisk] = useState<RiskLevel>('low');
  const active = s.session?.status === 'active';
  const activeRisk = (s.session?.publicState.risk as RiskLevel) ?? risk;
  const step = Number(s.session?.publicState.step ?? 0);
  const crashed = Boolean(s.session?.publicState.crashed);
  const mults = CHICKEN_MULTIPLIERS[activeRisk];

  const startIdx = Math.max(0, step - 1);
  const visibleLanes = mults.slice(startIdx, startIdx + 5).map((m, off) => ({ m, idx: startIdx + off }));

  return (
    <GameFrame
      meta={props.meta} error={s.error} history={s.history} hideHistoryBar instantMode={props.instantMode} onToggleInstant={props.onToggleInstant} onOpenFairness={() => props.onOpenFairness()} onBack={props.onBack} onOpenMount={props.onOpenMount} stats={s.stats} currency={props.currency}
      controls={
        <>
          {active ? (
            <OxPrimaryButton onClick={() => void s.act('cashout')} disabled={s.busy || step === 0} tone="gold">
              Cashout
            </OxPrimaryButton>
          ) : (
            <OxPrimaryButton onClick={() => void s.start({ risk })} disabled={s.busy}>Bet</OxPrimaryButton>
          )}
          <BetAmountInput value={s.betAmount} onChange={s.setBetAmount} balance={s.balance} currency={props.currency} disabled={active} />
          <button
            type="button"
            disabled={!active || s.busy}
            onClick={() => void s.act('cross')}
            className="w-full h-9 rounded-xl bg-[#272d3a] hover:bg-[#323a4a] text-xs font-bold text-white cursor-pointer disabled:opacity-45"
          >
            Go
          </button>
          <RiskSelector value={risk} onChange={setRisk} disabled={active} />
          <NetGainBox
            label={`Total Net Gain (${(s.session?.multiplier ?? 1).toFixed(2)}×)`}
            amount={(s.session?.betAmount ?? 0) * Math.max(0, (s.session?.multiplier ?? 1) - 1)}
            currency={props.currency}
          />
        </>
      }
      stage={
        <div className="w-full max-w-md py-2">
          <div className="grid grid-cols-5 relative">
            {visibleLanes.map(({ m, idx }) => {
              const cleared = idx < step && !(crashed && idx === step - 1);
              const crashHere = crashed && idx === step - 1;
              const isChickenHere = (active && idx === step) || (!active && !crashed && idx === 0);
              const isCurrentBadge = active && idx === step;
              return (
                <div key={idx} className="relative flex flex-col items-center justify-end h-52 sm:h-60 border-r border-dashed border-[#2b3242] last:border-r-0 px-1">
                  <div className="flex-1 flex flex-col items-center justify-end gap-1 pb-2">
                    {crashHere ? (
                      <>
                        <YellowTaxi />
                        <span className="text-xl -mt-3">💥</span>
                      </>
                    ) : isChickenHere ? (
                      <>
                        {idx > 0 && <YellowTaxi />}
                        <div className="relative flex flex-col items-center justify-end mt-1">
                          <div className="relative z-10 -mb-3">
                            <CartoonChicken hop={active} />
                          </div>
                          <div className="w-12 h-5 rounded-full bg-[#1e293b] border-2 border-[#38bdf8] shadow-[0_0_12px_rgba(56,189,248,0.45)] flex items-center justify-center">
                            <div className="w-7 h-1.5 rounded-full bg-[#38bdf8]/45" />
                          </div>
                        </div>
                      </>
                    ) : cleared ? (
                      <div className="flex flex-col items-center gap-2 pb-2">
                        <div className="w-10 h-3 rounded bg-[#38bdf8] border border-white/60" />
                        <div className="w-10 h-6 rounded-full bg-[#1e2636] border border-[#334155] flex items-center justify-center text-[10px] font-bold text-[#64748b]">
                          R
                        </div>
                      </div>
                    ) : (
                      <div className="pb-3">
                        <div className="w-11 h-7 rounded-full bg-[#242a36] border-2 border-[#394152] flex items-center justify-center text-[#64748b] text-xs">
                          ★
                        </div>
                      </div>
                    )}
                  </div>
                  <div
                    className={`w-full py-1.5 rounded-lg text-center font-mono-num font-bold text-[11px] ${
                      crashHere
                        ? 'bg-[#f04856] text-white'
                        : isCurrentBadge
                          ? 'bg-[#38bdf8] text-[#052334] shadow-[0_0_12px_rgba(56,189,248,0.5)]'
                          : 'bg-[#1f2430] text-[#cbd5e1]'
                    }`}
                  >
                    {m.toFixed(2)}×
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      }
    />
  );
};

/* ============ MOLES ============ */
export const MolesGame: React.FC<GameCommonProps> = (props) => {
  const s = useSessionGame(props);
  const [traps, setTraps] = useState(3);
  const active = s.session?.status === 'active';
  const whacked = new Set((s.session?.publicState.whacked as number[]) ?? []);
  const trapSet = new Set((s.session?.publicState.traps as number[]) ?? []);
  const hitTrap = s.session?.publicState.hitTrap as number | null | undefined;

  return (
    <GameFrame
      meta={props.meta} error={s.error} history={s.history} hideHistoryBar instantMode={props.instantMode} onToggleInstant={props.onToggleInstant} onOpenFairness={() => props.onOpenFairness()} onBack={props.onBack} onOpenMount={props.onOpenMount} stats={s.stats} currency={props.currency}
      controls={
        <>
          {active ? (
            <OxPrimaryButton onClick={() => void s.act('cashout')} disabled={s.busy || whacked.size === 0} tone="green">
              Cashout {formatMoney((s.session?.betAmount ?? 0) * (s.session?.multiplier ?? 1), props.currency)}
            </OxPrimaryButton>
          ) : (
            <OxPrimaryButton onClick={() => void s.start({ traps })} disabled={s.busy}>Bet</OxPrimaryButton>
          )}
          <BetAmountInput value={s.betAmount} onChange={s.setBetAmount} balance={s.balance} currency={props.currency} disabled={active} />
          <div className="space-y-1">
            <label htmlFor="moles-traps" className="text-[11px] sm:text-xs text-[#9aa3b2] font-medium block">Traps ({traps}/7)</label>
            <select id="moles-traps" value={traps} disabled={active} onChange={(e) => setTraps(Number(e.target.value))} className="w-full px-3 h-9 rounded-xl bg-[#0f1116] border border-[#242a35] text-xs sm:text-sm text-white outline-none">
              {[1, 2, 3, 4, 5, 6, 7].map((t) => <option key={t} value={t}>{t} traps</option>)}
            </select>
          </div>
        </>
      }
      stage={
        <div className="grid grid-cols-3 gap-3 w-full max-w-[290px]">
          {Array.from({ length: 9 }, (_, idx) => {
            const isWhacked = whacked.has(idx);
            const isTrap = !active && trapSet.has(idx);
            const boom = hitTrap === idx;
            return (
              <button
                key={idx}
                type="button"
                disabled={!active || isWhacked || s.busy}
                onClick={() => void s.act('whack', { tile: idx })}
                className={`aspect-square rounded-full border-4 flex items-center justify-center text-3xl transition-all cursor-pointer disabled:cursor-default ${
                  boom ? 'bg-[#f04856]/30 border-[#f04856] animate-shake' : isWhacked && !isTrap ? 'bg-[#0c261c] border-[#10d473]' : isTrap ? 'bg-[#2a1519] border-[#7f1d1d]' : 'bg-[#0f2922] border-[#1f4d3f] hover:border-[#f7c948]'
                }`}
              >
                {boom || isTrap ? '💣' : isWhacked ? '🏆' : '🐹'}
              </button>
            );
          })}
        </div>
      }
    />
  );
};

/* ============ PUMP ============ */
export const PumpGame: React.FC<GameCommonProps> = (props) => {
  const s = useSessionGame(props);
  const [risk, setRisk] = useState<RiskLevel>('medium');
  const active = s.session?.status === 'active';
  const pumps = Number(s.session?.publicState.pumps ?? 0);
  const popped = Boolean(s.session?.publicState.popped);
  const scale = popped ? 0 : Math.min(1.85, 0.9 + pumps * 0.12);

  return (
    <GameFrame
      meta={props.meta} error={s.error} history={s.history} hideHistoryBar instantMode={props.instantMode} onToggleInstant={props.onToggleInstant} onOpenFairness={() => props.onOpenFairness()} onBack={props.onBack} onOpenMount={props.onOpenMount} stats={s.stats} currency={props.currency}
      controls={
        <>
          {active ? (
            <OxPrimaryButton onClick={() => void s.act('cashout')} disabled={s.busy || pumps === 0} tone="green">
              Cashout {formatMoney((s.session?.betAmount ?? 0) * (s.session?.multiplier ?? 1), props.currency)}
            </OxPrimaryButton>
          ) : (
            <OxPrimaryButton onClick={() => void s.start({ risk })} disabled={s.busy}>Bet</OxPrimaryButton>
          )}
          <BetAmountInput value={s.betAmount} onChange={s.setBetAmount} balance={s.balance} currency={props.currency} disabled={active} />
          {active && (
            <button type="button" onClick={() => void s.act('pump')} disabled={s.busy} className="w-full h-9 rounded-xl bg-[#f43f5e] hover:bg-[#fb7185] text-white font-bold text-xs cursor-pointer">
              Pump Balloon
            </button>
          )}
          <RiskSelector value={risk} onChange={setRisk} disabled={active} />
        </>
      }
      stage={
        <div className="flex flex-col items-center justify-center gap-4 h-56 sm:h-64">
          {popped ? (
            <div className="text-center animate-shake">
              <div className="text-6xl">💥</div>
              <div className="font-display font-extrabold text-xl text-[#f04856] mt-1">POPPED!</div>
            </div>
          ) : (
            <div className="w-24 h-28 rounded-full bg-gradient-to-br from-[#fb7185] via-[#e11d48] to-[#881337] flex items-center justify-center shadow-[0_0_40px_rgba(244,63,94,0.4)] transition-transform duration-200" style={{ transform: `scale(${scale})` }}>
              <span className="font-display font-extrabold font-mono-num text-base text-white">{(s.session?.multiplier ?? 1).toFixed(2)}×</span>
            </div>
          )}
        </div>
      }
    />
  );
};

/* ============ FLIP (EXACT ox.mox.bet BRONZE OX COIN + HISTORY DOTS) ============ */
export const FlipGame: React.FC<GameCommonProps> = (props) => {
  const s = useSessionGame(props);
  const active = s.session?.status === 'active';
  const hist = (s.session?.publicState.history as { pick: string; outcome: string; win: boolean }[]) ?? [];
  const last = hist[hist.length - 1];
  const [flipping, setFlipping] = useState(false);

  const flip = async (side: 'heads' | 'tails') => {
    setFlipping(true);
    await s.act('flip', { side });
    setTimeout(() => setFlipping(false), props.instantMode ? 40 : 420);
  };

  return (
    <GameFrame
      meta={props.meta} error={s.error} history={s.history} hideHistoryBar instantMode={props.instantMode} onToggleInstant={props.onToggleInstant} onOpenFairness={() => props.onOpenFairness()} onBack={props.onBack} onOpenMount={props.onOpenMount} stats={s.stats} currency={props.currency}
      controls={
        <>
          {active ? (
            <OxPrimaryButton onClick={() => void s.act('cashout')} disabled={s.busy || hist.length === 0} tone="gold">
              Cashout
            </OxPrimaryButton>
          ) : (
            <OxPrimaryButton onClick={() => void s.start({})} disabled={s.busy}>Bet</OxPrimaryButton>
          )}
          <BetAmountInput value={s.betAmount} onChange={s.setBetAmount} balance={s.balance} currency={props.currency} disabled={active} />
          <button
            type="button"
            disabled={!active || s.busy}
            onClick={() => void flip(Math.random() < 0.5 ? 'heads' : 'tails')}
            className="w-full h-9 rounded-xl bg-[#272d3a] hover:bg-[#323a4a] text-xs font-semibold text-white cursor-pointer disabled:opacity-45"
          >
            Random Pick
          </button>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={!active || s.busy}
              onClick={() => void flip('heads')}
              className="h-9 rounded-xl bg-[#272d3a] hover:bg-[#323a4a] text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
            >
              Heads <span className="w-3.5 h-3.5 rounded-full bg-[#e07a5f] border border-[#8be000] inline-block" />
            </button>
            <button
              type="button"
              disabled={!active || s.busy}
              onClick={() => void flip('tails')}
              className="h-9 rounded-xl bg-[#272d3a] hover:bg-[#323a4a] text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
            >
              Tails <span className="w-3.5 h-3.5 rounded-full bg-[#38bdf8] border border-white/60 inline-block" />
            </button>
          </div>
          <NetGainBox
            label={`Total Net Gain (${(s.session?.multiplier ?? 1).toFixed(2)}×)`}
            amount={(s.session?.betAmount ?? 0) * Math.max(0, (s.session?.multiplier ?? 1) - 1)}
            currency={props.currency}
          />
        </>
      }
      stage={
        <div className="w-full max-w-sm flex flex-col items-center gap-4">
          {/* Embossed bronze Ox coin matching screenshot */}
          <div
            className={`relative w-36 h-36 sm:w-44 sm:h-44 rounded-full p-2.5 shadow-2xl flex items-center justify-center ${
              last?.outcome === 'tails'
                ? 'bg-gradient-to-b from-[#67e8f9] via-[#0284c7] to-[#0c4a6e]'
                : 'bg-gradient-to-b from-[#f0a285] via-[#d97757] to-[#9a3f28]'
            } ${flipping ? 'animate-coin-flip' : ''}`}
          >
            <div className="w-full h-full rounded-full border-2 border-dashed border-black/25 flex items-center justify-center">
              <div className="w-[82%] h-[82%] rounded-full border border-white/25 flex items-center justify-center">
                {last?.outcome === 'tails' ? (
                  <div className="w-14 h-14 rotate-45 rounded-lg border-4 border-white/90" />
                ) : (
                  <svg viewBox="0 0 28 22" className="w-16 h-14" aria-hidden="true">
                    <path d="M4 3.5C1.5 5.5 0.5 9.2 1.8 13.5C3.1 17.8 6.8 20.5 11.4 20.5C15.8 20.5 18.8 17.6 19.6 13.1C20.4 8.6 18.6 4.4 15.2 2.4L12.6 11.2L8.4 3.2C6.8 2.6 5.2 2.7 4 3.5Z" fill="#8be000" />
                    <path d="M18.5 1.8C22 2.5 25.4 5.8 26.2 10.6C27 15.4 24.4 19.6 19.8 20.4C22.4 17.8 23.2 13.6 22 9.4C21 5.9 19.8 3.6 18.5 1.8Z" fill="#8be000" opacity="0.55" />
                  </svg>
                )}
              </div>
            </div>
          </div>

          {/* History strip matching screenshot */}
          <div className="w-full space-y-1">
            <span className="text-[11px] text-[#9aa3b2] font-medium block">History</span>
            <div className="flex items-center gap-1.5 px-2.5 h-9 rounded-xl bg-[#181c24] border border-[#242a35] overflow-x-auto no-scrollbar">
              {hist.map((h, i) => (
                <span
                  key={i}
                  className={`w-4 h-4 rounded-full shrink-0 border ${
                    h.outcome === 'tails' ? 'bg-[#38bdf8] border-white/60' : 'bg-[#e07a5f] border-[#8be000]'
                  }`}
                />
              ))}
              {Array.from({ length: Math.max(0, 14 - hist.length) }, (_, i) => (
                <span key={`e-${i}`} className="w-1.5 h-1.5 rounded-full bg-[#2b3240] shrink-0" />
              ))}
            </div>
          </div>
        </div>
      }
    />
  );
};

/* ============ ROCK PAPER SCISSORS (EXACT ox.mox.bet 5-LANE MATCH) ============ */
const RpsHandSvg: React.FC<{ move: string; tint?: string }> = ({ move, tint = '#86efac' }) => {
  if (move === 'rock') {
    return (
      <svg viewBox="0 0 48 48" className="w-8 h-8" aria-hidden="true">
        <rect x="13" y="18" width="22" height="19" rx="7" fill={tint} />
        <rect x="14" y="13" width="5" height="9" rx="2.5" fill={tint} />
        <rect x="20" y="12" width="5" height="9" rx="2.5" fill={tint} />
        <rect x="26" y="13" width="5" height="9" rx="2.5" fill={tint} />
        <rect x="31" y="16" width="4" height="8" rx="2" fill={tint} />
      </svg>
    );
  }
  if (move === 'paper') {
    return (
      <svg viewBox="0 0 48 48" className="w-8 h-8" aria-hidden="true">
        <rect x="14" y="20" width="20" height="17" rx="6" fill={tint} />
        <rect x="14" y="9" width="4.2" height="16" rx="2.1" fill={tint} />
        <rect x="19.5" y="7" width="4.2" height="18" rx="2.1" fill={tint} />
        <rect x="25" y="8" width="4.2" height="17" rx="2.1" fill={tint} />
        <rect x="30.5" y="12" width="4" height="13" rx="2" fill={tint} />
        <rect x="8.5" y="22" width="4.5" height="11" rx="2.2" transform="rotate(-25 11 27)" fill={tint} />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 48 48" className="w-8 h-8" aria-hidden="true">
      <rect x="15" y="22" width="18" height="15" rx="6" fill={tint} />
      <rect x="17" y="8" width="4.5" height="19" rx="2.2" transform="rotate(-14 19 17)" fill={tint} />
      <rect x="25" y="8" width="4.5" height="19" rx="2.2" transform="rotate(14 27 17)" fill={tint} />
      <rect x="27" y="21" width="6" height="8" rx="3" fill={tint} opacity="0.85" />
    </svg>
  );
};

export const RpsGame: React.FC<GameCommonProps> = (props) => {
  const s = useSessionGame(props);
  const active = s.session?.status === 'active';
  const hist = (s.session?.publicState.history as { pick: string; house: string; outcome: string }[]) ?? [];
  const mult = s.session?.multiplier ?? 1;
  const stake = active ? (s.session?.betAmount ?? 0) : (parseFloat(s.betAmount) || 0);

  const randomThrow = () => {
    const moves: ('rock' | 'paper' | 'scissors')[] = ['rock', 'paper', 'scissors'];
    void s.act('throw', { move: moves[Math.floor(Math.random() * 3)] });
  };

  const totalWins = hist.filter((x) => x.outcome === 'win').length;
  const laneStart = Math.max(0, hist.length - 2);
  const lanes = Array.from({ length: 5 }, (_, i) => {
    const idx = laneStart + i;
    const h = hist[idx];
    const winsAtLane = h
      ? Math.max(1, hist.slice(0, idx + 1).filter((x) => x.outcome === 'win').length)
      : totalWins + (idx - hist.length + 1);
    const laneMult = Math.max(1.96, Math.floor(Math.pow(2, winsAtLane) * 0.98 * 100) / 100);
    return { idx, h, isCurrent: active && idx === hist.length, laneMult };
  });

  return (
    <GameFrame
      meta={props.meta} error={s.error} history={s.history} hideHistoryBar instantMode={props.instantMode} onToggleInstant={props.onToggleInstant} onOpenFairness={() => props.onOpenFairness()} onBack={props.onBack} onOpenMount={props.onOpenMount} stats={s.stats} currency={props.currency}
      controls={
        <>
          {active ? (
            <OxPrimaryButton onClick={() => void s.act('cashout')} disabled={s.busy || mult <= 1} tone="gold">
              Cashout
            </OxPrimaryButton>
          ) : (
            <OxPrimaryButton onClick={() => void s.start({})} disabled={s.busy}>Bet</OxPrimaryButton>
          )}
          <BetAmountInput value={s.betAmount} onChange={s.setBetAmount} balance={s.balance} currency={props.currency} disabled={active} />
          <button
            type="button"
            disabled={!active || s.busy}
            onClick={randomThrow}
            className="w-full h-9 rounded-xl bg-[#272d3a] hover:bg-[#323a4a] text-xs font-semibold text-white cursor-pointer disabled:opacity-45"
          >
            Random Pick
          </button>
          <div className="grid grid-cols-3 gap-1.5">
            {([
              { id: 'rock', label: 'Rock', emoji: '✊' },
              { id: 'paper', label: 'Paper', emoji: '✋' },
              { id: 'scissors', label: 'Scissors', emoji: '✌️' },
            ] as const).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => void s.act('throw', { move: m.id })}
                disabled={!active || s.busy}
                className="h-10 rounded-xl bg-[#272d3a] hover:bg-[#323a4a] text-white font-semibold text-[11px] cursor-pointer disabled:opacity-45 flex items-center justify-center gap-1"
              >
                <span>{m.label}</span>
                <span>{m.emoji}</span>
              </button>
            ))}
          </div>
          <NetGainBox label={`Total Net Gain (${mult.toFixed(2)}×)`} amount={stake * Math.max(0, mult - 1)} currency={props.currency} />
        </>
      }
      stage={
        <div className="w-full max-w-md py-1">
          <div className="grid grid-cols-5 gap-2">
            {lanes.map(({ idx, h, isCurrent, laneMult }) => (
              <div key={idx} className="flex flex-col items-center gap-2">
                {/* Top: House card */}
                <div
                  className={`w-full aspect-square rounded-xl border-2 flex items-center justify-center ${
                    h
                      ? 'bg-[#2a3f57] border-[#3d5c7d]'
                      : 'bg-[#171b24] border-[#cbd5e1]/45'
                  }`}
                >
                  {h ? (
                    <RpsHandSvg move={h.house} tint={h.outcome === 'tie' ? '#86efac' : '#7dd3fc'} />
                  ) : (
                    <div className="w-5 h-5 rotate-45 bg-[#101319] border border-[#3f4a5f]" />
                  )}
                </div>

                {/* Middle: Multiplier pill */}
                <span
                  className={`w-full py-0.5 rounded-md text-center font-mono-num font-bold text-[10px] ${
                    h?.outcome === 'win'
                      ? 'bg-[#34d399] text-[#052e16]'
                      : h?.outcome === 'tie'
                        ? 'bg-[#cbd5e1] text-[#0f172a]'
                        : h?.outcome === 'loss'
                          ? 'bg-[#f04856] text-white'
                          : isCurrent
                            ? 'bg-[#67e8f9] text-[#083344]'
                            : 'bg-[#252b38] text-[#9aa3b2]'
                  }`}
                >
                  {laneMult.toFixed(2)}×
                </span>

                {/* Bottom: Player card */}
                <div
                  className={`w-full aspect-square rounded-xl border-2 flex items-center justify-center font-mono-num font-bold text-lg ${
                    h?.outcome === 'win'
                      ? 'bg-[#182936] border-[#34d399]'
                      : h?.outcome === 'tie'
                        ? 'bg-[#182936] border-[#60a5fa]'
                        : h?.outcome === 'loss'
                          ? 'bg-[#2a1519] border-[#f04856]'
                          : isCurrent
                            ? 'bg-[#1a1f29] border-[#f2744a] text-[#cbd5e1]'
                            : 'bg-[#181c24] border-[#262d3b] text-[#64748b]'
                  }`}
                >
                  {h ? <RpsHandSvg move={h.pick} tint="#86efac" /> : '?'}
                </div>
              </div>
            ))}
          </div>
        </div>
      }
    />
  );
};

/* ============ SNAKES (EXACT ox.mox.bet 4x4 HOLLOW PERIMETER + WHITE DICE + COBRAS) ============ */
const DiceFace: React.FC<{ val: number }> = ({ val }) => {
  const pips: Record<number, [number, number][]> = {
    1: [[50, 50]],
    2: [[28, 28], [72, 72]],
    3: [[28, 28], [50, 50], [72, 72]],
    4: [[28, 28], [72, 28], [28, 72], [72, 72]],
    5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
    6: [[28, 25], [72, 25], [28, 50], [72, 50], [28, 75], [72, 75]],
  };
  const dots = pips[val] ?? pips[1];
  return (
    <svg viewBox="0 0 100 100" className="w-11 h-11 sm:w-12 sm:h-12 drop-shadow-md" aria-hidden="true">
      <rect x="4" y="4" width="92" height="92" rx="18" fill="#e2e8f0" stroke="#cbd5e1" strokeWidth="4" />
      {dots.map(([cx, cy], i) => (
        <circle key={i} cx={cx} cy={cy} r="8.5" fill="#1e293b" />
      ))}
    </svg>
  );
};

const CobraSvg: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-7 h-7 sm:w-8 sm:h-8" aria-hidden="true">
    <path d="M24 8C14 8 8 15 11 23C13 28 19 31 20 39H28C29 31 35 28 37 23C40 15 34 8 24 8Z" fill="#eb5757" />
    <path d="M18 18L22 20L18 22Z" fill="#fff5f5" />
    <path d="M30 18L26 20L30 22Z" fill="#fff5f5" />
    <path d="M24 31V37M22 35L24 37L26 35" stroke="#181c24" strokeWidth="2" strokeLinecap="round" fill="none" />
  </svg>
);

export const SnakesGame: React.FC<GameCommonProps> = (props) => {
  const s = useSessionGame(props);
  const [risk, setRisk] = useState<RiskLevel>('medium');
  const active = s.session?.status === 'active';
  const pos = Number(s.session?.publicState.position ?? 0);
  const rollIdx = Number(s.session?.publicState.rollIndex ?? 0);
  const snakeTiles = new Set((s.session?.publicState.snakeTiles as number[]) ?? []);
  const lastDice = s.session?.publicState.lastDice as [number, number] | null | undefined;
  const bitten = Boolean(s.session?.publicState.bitten);
  const mult = s.session?.multiplier ?? 1;
  const stake = active ? (s.session?.betAmount ?? 0) : (parseFloat(s.betAmount) || 0);

  // Clockwise 4x4 perimeter mapping -> board index (0..11)
  const gridCells: (number | 'center')[] = [
    0, 1, 2, 3,
    11, 'center', 'center', 4,
    10, 'center', 'center', 5,
    9, 8, 7, 6,
  ];

  // Fallback visual snake layout before round starts
  const previewSnakes = new Set([5, 6, 7]);
  const activeSnakes = s.session ? snakeTiles : previewSnakes;

  return (
    <GameFrame
      meta={props.meta} error={s.error} history={s.history} hideHistoryBar instantMode={props.instantMode} onToggleInstant={props.onToggleInstant} onOpenFairness={() => props.onOpenFairness()} onBack={props.onBack} onOpenMount={props.onOpenMount} stats={s.stats} currency={props.currency}
      controls={
        <>
          <BetAmountInput value={s.betAmount} onChange={s.setBetAmount} balance={s.balance} currency={props.currency} disabled={active} />
          <RiskSelector value={risk} onChange={setRisk} disabled={active} />
          {active ? (
            <OxPrimaryButton onClick={() => void s.act('cashout')} disabled={s.busy || mult <= 1} tone="gold">
              Cashout
            </OxPrimaryButton>
          ) : (
            <OxPrimaryButton onClick={() => void s.start({ risk })} disabled={s.busy}>Bet</OxPrimaryButton>
          )}
          <button
            type="button"
            onClick={() => void s.act('roll')}
            disabled={!active || s.busy}
            className="w-full h-9 rounded-xl bg-[#272d3a] hover:bg-[#323a4a] text-white font-bold text-xs cursor-pointer disabled:opacity-45"
          >
            Roll
          </button>
          <NetGainBox label={`Total Net Gain (${mult.toFixed(2)}×)`} amount={stake * Math.max(0, mult - 1)} currency={props.currency} />
        </>
      }
      stage={
        <div className="w-full max-w-[300px] sm:max-w-[330px] flex flex-col items-center gap-3">
          {/* 4x4 hollow perimeter board */}
          <div className="relative w-full grid grid-cols-4 gap-2">
            {/* Central 2x2 dice & multiplier readout */}
            <div className="col-start-2 col-span-2 row-start-2 row-span-2 flex flex-col items-center justify-center gap-2 z-10 pointer-events-none">
              <div className="flex items-center gap-2">
                <DiceFace val={lastDice?.[0] ?? 2} />
                <DiceFace val={lastDice?.[1] ?? 3} />
              </div>
              <span className={`px-5 py-1 rounded-lg bg-[#1d222c] border border-[#2c3342] font-mono-num font-bold text-sm ${bitten ? 'text-[#f04856]' : 'text-[#34d399]'}`}>
                {mult.toFixed(2)}×
              </span>
            </div>

            {gridCells.map((cell, gIdx) => {
              if (cell === 'center') return null;
              const isStart = cell === 0;
              const isHere = Boolean(s.session) && cell === pos;
              const isSnake = !isStart && activeSnakes.has(cell) && !(isHere && !bitten);
              const tileMult = SNAKES_BOARD_MULTIPLIERS[cell];
              return (
                <div
                  key={gIdx}
                  className={`relative aspect-square rounded-xl flex items-center justify-center font-mono-num text-[11px] sm:text-xs font-bold transition-all ${
                    isHere && bitten
                      ? 'bg-[#3b151c] border-2 border-[#f04856] text-white animate-shake'
                      : isHere
                        ? 'bg-[#3f8ea8] border-2 border-[#7dd3fc] text-white shadow-[0_0_14px_rgba(56,189,248,0.45)]'
                        : isStart
                          ? 'bg-[#282e3b] border border-[#343c4d] text-[#9aa3b2]'
                          : isSnake
                            ? 'bg-[#232936] border border-[#303746]'
                            : 'bg-[#2d4f5c] border border-[#3b6a7a] text-[#e2e8f0]'
                  }`}
                >
                  {isHere && !bitten && (
                    <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#38bdf8] text-[#052334] text-[9px] flex items-center justify-center shadow">
                      ★
                    </span>
                  )}
                  {isStart ? (
                    <svg viewBox="0 0 24 24" className="w-5 h-5 fill-[#9aa3b2]" aria-hidden="true">
                      <polygon points="7,4 20,12 7,20" />
                    </svg>
                  ) : isSnake ? (
                    <CobraSvg />
                  ) : (
                    <span>{tileMult.toFixed(2)}×</span>
                  )}
                </div>
              );
            })}
          </div>

          {/* 5-dot progress indicator matching screenshot */}
          <div className="flex items-center gap-2 pt-1">
            {[0, 1, 2, 3, 4].map((d) => (
              <span
                key={d}
                className={`w-2.5 h-2.5 rounded-full ${
                  d < rollIdx ? 'bg-[#34d399]' : d === rollIdx && active ? 'bg-[#34d399]/70' : 'bg-[#2b3240]'
                }`}
              />
            ))}
          </div>
        </div>
      }
    />
  );
};

/* ============ DRILL ============ */
export const DrillGame: React.FC<GameCommonProps> = (props) => {
  const s = useSessionGame(props);
  const [stepTarget, setStepTarget] = useState('1.50');
  const active = s.session?.status === 'active';
  const depth = Number(s.session?.publicState.depth ?? 1);
  const overheated = Boolean(s.session?.publicState.overheated);

  const drillDeeper = () => {
    const next = Math.max(depth + 0.15, parseFloat(stepTarget) || depth + 0.5);
    void s.act('drill', { target: next });
    setStepTarget((next + 0.5).toFixed(2));
  };

  return (
    <GameFrame
      meta={props.meta} error={s.error} history={s.history} hideHistoryBar instantMode={props.instantMode} onToggleInstant={props.onToggleInstant} onOpenFairness={() => props.onOpenFairness()} onBack={props.onBack} onOpenMount={props.onOpenMount} stats={s.stats} currency={props.currency}
      controls={
        <>
          {active ? (
            <OxPrimaryButton onClick={() => void s.act('cashout')} disabled={s.busy || (s.session?.multiplier ?? 1) <= 1} tone="green">
              Cashout {formatMoney((s.session?.betAmount ?? 0) * (s.session?.multiplier ?? 1), props.currency)}
            </OxPrimaryButton>
          ) : (
            <OxPrimaryButton onClick={() => { setStepTarget('1.50'); void s.start({}); }} disabled={s.busy}>Bet</OxPrimaryButton>
          )}
          <BetAmountInput value={s.betAmount} onChange={s.setBetAmount} balance={s.balance} currency={props.currency} disabled={active} />
          {active && (
            <button type="button" onClick={drillDeeper} disabled={s.busy} className="w-full h-9 rounded-xl bg-[#f2744a] text-white font-bold text-xs cursor-pointer">
              Drill Deeper ({stepTarget}×)
            </button>
          )}
        </>
      }
      stage={
        <div className="w-full max-w-sm h-48 sm:h-52 rounded-2xl border border-[#2b221a] flex flex-col justify-between p-4" style={{ background: 'linear-gradient(180deg, #1e293b 0%, #451a03 45%, #7c2d12 78%, #dc2626 100%)' }}>
          <div className="text-xs font-mono-num text-white/80">Depth: {Math.round(depth * 100)}m</div>
          <div className={`text-center text-4xl ${overheated ? 'animate-shake' : ''}`}>{overheated ? '💥' : '⛏️'}</div>
          <div className="text-center font-display font-extrabold font-mono-num text-3xl text-[#fef08a]">{depth.toFixed(2)}×</div>
        </div>
      }
    />
  );
};
