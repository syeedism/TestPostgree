import React from 'react';
import { X, Zap } from 'lucide-react';
import { SlotDefinition, SpinHistoryEntry } from '../../../games/studio/types';
import { SlotSymbolArt } from './SlotSymbolArt';

interface PaytableModalProps {
  slot: SlotDefinition;
  bet: number;
  onClose: () => void;
}

export const PaytableModal: React.FC<PaytableModalProps> = ({ slot, bet, onClose }) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`${slot.title} paytable`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[86vh] overflow-y-auto rounded-2xl border border-white/15 bg-[#12141a] p-6 text-white space-y-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <div className="text-xs text-slate-400">
              {slot.gridLabel} · RTP {slot.rtp}
            </div>
            <h2 className="font-display text-3xl font-extrabold text-white mt-0.5">
              {slot.title} Paytable
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close paytable"
            className="h-9 w-9 rounded-lg border border-white/15 bg-white/5 flex items-center justify-center hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid sm:grid-cols-3 gap-4">
          {slot.features.map((f) => (
            <div key={f.title} className="rounded-xl bg-white/[0.04] border border-white/8 p-4 space-y-1.5">
              <h3 className="font-display text-lg font-bold" style={{ color: slot.accent }}>
                {f.title}
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">{f.detail}</p>
            </div>
          ))}
        </div>

        <div className="space-y-3">
          <h3 className="font-display text-xl font-bold text-white">
            Symbol Payouts (at ${bet.toFixed(2)} bet)
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {slot.symbols.map((sym) => (
              <div
                key={sym.id}
                className="rounded-xl bg-[#181b22] border border-white/8 p-3 flex flex-col items-center text-center gap-2"
              >
                <div className="w-12 h-12">
                  <SlotSymbolArt symbolId={sym.id} />
                </div>
                <div className="text-xs font-semibold text-white">{sym.label}</div>
                {sym.pays.some((p) => p > 0) ? (
                  <div className="w-full space-y-0.5 text-[11px] font-mono tabular-nums text-slate-300">
                    {sym.pays.length === 1 ? (
                      <div className="flex justify-between"><span>3× Line:</span><span>${(sym.pays[0] * bet).toFixed(2)}</span></div>
                    ) : sym.pays.length === 4 ? (
                      <>
                        <div className="flex justify-between"><span>Tier 1:</span><span>${(sym.pays[0] * bet).toFixed(2)}</span></div>
                        <div className="flex justify-between"><span>Tier 2:</span><span>${(sym.pays[1] * bet).toFixed(2)}</span></div>
                        <div className="flex justify-between"><span>Tier 3:</span><span>${(sym.pays[2] * bet).toFixed(2)}</span></div>
                        <div className="flex justify-between"><span>Top:</span><span>${(sym.pays[3] * bet).toFixed(2)}</span></div>
                      </>
                    ) : (
                      <>
                        <div className="flex justify-between"><span>3×:</span><span>${(sym.pays[0] * bet).toFixed(2)}</span></div>
                        <div className="flex justify-between"><span>4×:</span><span>${(sym.pays[1] * bet).toFixed(2)}</span></div>
                        <div className="flex justify-between"><span>5×:</span><span>${(sym.pays[2] * bet).toFixed(2)}</span></div>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-400">
                    {sym.tier === 'scatter' ? 'Triggers Bonus' : 'Wild Substitute'}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

interface BonusBuyModalProps {
  slot: SlotDefinition;
  bet: number;
  balance: number;
  onBuy: () => void;
  onClose: () => void;
}

export const BonusBuyModal: React.FC<BonusBuyModalProps> = ({
  slot,
  bet,
  balance,
  onBuy,
  onClose,
}) => {
  const cost = Math.round(bet * slot.bonusBuyMultiplier * 100) / 100;
  const affordable = balance >= cost;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Buy ${slot.bonusName} bonus`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-white/15 bg-[#12141a] p-6 text-white space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <div className="text-xs text-slate-400">Feature Buy · {slot.bonusBuyMultiplier}× Bet</div>
            <h2 className="font-display text-3xl font-extrabold mt-0.5" style={{ color: slot.accent }}>
              {slot.bonusName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bonus buy dialog"
            className="h-9 w-9 rounded-lg border border-white/15 bg-white/5 flex items-center justify-center hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-slate-300 leading-relaxed">
          {slot.patternTag === 'holdnwin'
            ? 'Lock 5 Cash Orbs instantly and launch the 3-respin Hold & Win vault with fixed Jackpots and Collector drills.'
            : `Start ${slot.bonusSpins} bonus spins immediately with boosted ${slot.mechanicName.toLowerCase()} action.`}
        </p>

        <div className="rounded-xl bg-black/40 border border-white/10 p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400">Buy Cost</div>
            <div className="font-mono text-2xl font-bold text-white tabular-nums">${cost.toFixed(2)}</div>
          </div>
          <div className="text-right">
            <div className="text-xs text-slate-400">Balance</div>
            <div className="font-mono text-base font-semibold text-slate-300 tabular-nums">${balance.toFixed(2)}</div>
          </div>
        </div>

        {!affordable && (
          <div className="text-xs text-rose-400">
            Insufficient balance. Lower your bet or refill credits in the lobby.
          </div>
        )}

        <div className="flex gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 h-11 rounded-xl border border-white/15 bg-white/5 text-sm font-semibold text-slate-200 hover:bg-white/10 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!affordable}
            onClick={onBuy}
            className="flex-1 h-11 rounded-xl font-display text-xl font-extrabold flex items-center justify-center gap-2 transition-transform active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            style={{ backgroundColor: slot.accent, color: slot.theme.accentText }}
          >
            <Zap className="w-4 h-4 fill-current" />
            <span>Buy Bonus</span>
          </button>
        </div>
      </div>
    </div>
  );
};

interface AutoplayModalProps {
  onStart: (count: number) => void;
  onClose: () => void;
}

export const AutoplayModal: React.FC<AutoplayModalProps> = ({ onStart, onClose }) => {
  const counts = [10, 25, 50, 100];
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Autoplay settings"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#12141a] p-6 text-white space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-extrabold">Autoplay Spins</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close autoplay dialog"
            className="h-8 w-8 rounded-lg border border-white/15 bg-white/5 flex items-center justify-center hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {counts.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => onStart(c)}
              className="h-12 rounded-xl border border-white/15 bg-[#1b1f29] hover:border-[#f2b824] hover:text-[#f2b824] font-mono text-lg font-bold tabular-nums transition-colors cursor-pointer"
            >
              {c} Spins
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

interface HistoryModalProps {
  history: SpinHistoryEntry[];
  onClose: () => void;
}

export const HistoryModal: React.FC<HistoryModalProps> = ({ history, onClose }) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Spin history"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[80vh] overflow-y-auto rounded-2xl border border-white/15 bg-[#12141a] p-6 text-white space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-extrabold">Spin History</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close history dialog"
            className="h-8 w-8 rounded-lg border border-white/15 bg-white/5 flex items-center justify-center hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {history.length === 0 ? (
          <div className="text-sm text-slate-400">No spins yet.</div>
        ) : (
          <div className="divide-y divide-white/8">
            {history.map((h) => (
              <div key={h.id} className="py-2.5 flex items-center justify-between text-xs">
                <div>
                  <div className="font-semibold text-white">{h.slotTitle}</div>
                  <div className="text-slate-400">
                    {h.isBonus ? 'Bonus' : 'Base'} · Bet ${h.bet.toFixed(2)}
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className={h.win > 0 ? 'text-[#f2b824] font-bold' : 'text-slate-500'}>
                    ${h.win.toFixed(2)}
                  </div>
                  <div className="text-slate-400">{h.multiplier.toFixed(1)}×</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
