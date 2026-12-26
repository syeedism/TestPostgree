import { isSocialNotification } from '../lib/social';
import { isVipReloadNotification } from '../lib/vipReload';
import { useEffect } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, CheckCircle2, Megaphone, X, XCircle } from 'lucide-react';
import type { TxNotification } from '../types';

interface Props {
  items: TxNotification[];
  onDismiss: (id: string) => void;
  /** Friend request notifications open the chat instead of the wallet. */
  onOpenChat?: () => void;
  onOpenVip?: () => void;
  onGoToWallet: () => void;
}

/** Pop-up shown when a deposit is credited or a withdrawal is approved (or rejected). */
export function TxPopup({ items, onDismiss, onGoToWallet, onOpenChat, onOpenVip }: Props) {
  const current = items[0];

  useEffect(() => {
    if (!current) return;
    const t = window.setTimeout(() => onDismiss(current.id), 14_000);
    return () => window.clearTimeout(t);
  }, [current, onDismiss]);

  if (!current) return null;
  const ok = current.status === 'approved';
  const isDeposit = current.type === 'deposit';
  const isAdminMsg = current.type === 'admin';
  const title = isAdminMsg
    ? current.title || 'Message from HourDrop'
    : isDeposit
    ? ok
      ? 'Deposit credited'
      : 'Deposit rejected'
    : ok
      ? 'Withdrawal approved'
      : 'Withdrawal rejected';
  const Icon = isAdminMsg ? Megaphone : ok ? CheckCircle2 : XCircle;

  return (
    <div className="pointer-events-none fixed inset-0 z-[120] flex items-end justify-center p-4 sm:items-center">
      <div
        role="alertdialog"
        aria-live="assertive"
        aria-label={title}
        className="txp-in pointer-events-auto relative w-full max-w-sm overflow-hidden rounded-2xl border border-amber-500/30 bg-night-900 p-5 text-mist-50 shadow-[0_24px_60px_-18px_rgba(0,0,0,.7)]"
      >
        <div className="holo-layer" aria-hidden="true" />
        <button
          type="button"
          onClick={() => onDismiss(current.id)}
          aria-label="Close"
          className="absolute right-3 top-3 rounded-lg p-1.5 text-mist-400 hover:bg-white/5 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
        <div className="flex items-center gap-3">
          <div
            className={`flex h-12 w-12 items-center justify-center rounded-full ${
              ok ? 'txp-ring bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-400'
            }`}
          >
            <Icon className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-base font-extrabold">{title}</div>
            <div className="flex items-center gap-1.5 text-[11px] font-mono text-mist-400">
              {isAdminMsg ? null : isDeposit ? (
                <ArrowDownToLine className="h-3 w-3" />
              ) : (
                <ArrowUpFromLine className="h-3 w-3" />
              )}
              {isAdminMsg ? 'HourDrop team' : current.network || 'USDT'}
            </div>
          </div>
        </div>
        {(!isAdminMsg || current.amount > 0) && (
          <div
            className={`mt-4 text-center font-mono text-3xl font-extrabold ${
              ok ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {isDeposit || isAdminMsg ? '+' : '−'}${Math.abs(current.amount).toFixed(2)}
            <span className="ml-1.5 text-sm font-bold text-mist-400">USDT</span>
          </div>
        )}
        <p className="mt-2 text-center text-xs leading-relaxed text-mist-200">
          {current.message}
          {!ok && current.adminNote ? ` Note: ${current.adminNote}` : ''}
        </p>
        {current.txHash ? (
          <p className="mt-2 truncate text-center font-mono text-[10px] text-mist-400">TX {current.txHash}</p>
        ) : null}
        <div className="mt-4 flex gap-2">
          {isSocialNotification(current.id) && onOpenChat && (
          <button
            type="button"
            onClick={() => {
              onDismiss(current.id);
              onOpenChat();
            }}
            className="flex-1 rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 px-4 py-2.5 text-sm font-extrabold text-white hover:brightness-105"
            data-testid="popup-open-chat"
          >
            Open chat
          </button>
          )}
          {isVipReloadNotification(current.id) && onOpenVip && (
          <button
            type="button"
            onClick={() => {
              onDismiss(current.id);
              onOpenVip();
            }}
            className="flex-1 rounded-xl bg-gradient-to-b from-amber-300 to-amber-500 px-4 py-2.5 text-sm font-extrabold text-stone-950 hover:brightness-105"
            data-testid="popup-open-vip"
          >
            Open VIP
          </button>
          )}
          {!isSocialNotification(current.id) && (!isAdminMsg || current.amount > 0) && (
          <button
            type="button"
            onClick={() => {
              onDismiss(current.id);
              onGoToWallet();
            }}
            className="flex-1 rounded-xl bg-gradient-to-b from-amber-300 to-amber-500 px-4 py-2.5 text-sm font-extrabold text-stone-950 hover:brightness-105"
          >
            View wallet
          </button>
          )}
          <button
            type="button"
            onClick={() => onDismiss(current.id)}
            className="rounded-xl border border-white/10 px-4 py-2.5 text-sm font-semibold text-mist-200 hover:bg-white/5"
          >
            OK
          </button>
        </div>
        {items.length > 1 ? (
          <div className="mt-2 text-center text-[10px] font-mono text-mist-400">+{items.length - 1} more</div>
        ) : null}
      </div>
    </div>
  );
}
