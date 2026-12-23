import type { ReactNode } from 'react';
import type { ClientUser } from '../types';

/** Poker-only shell for the poker address: main wallet (deposit / withdraw) and sign out around the lobby. */
export function PokerSite({ user, onSignIn, onLogout, onCashier, modals, children }: {
  user: ClientUser | null;
  onSignIn: () => void;
  onLogout: () => void;
  onCashier: (tab: 'deposit' | 'withdraw') => void;
  modals: ReactNode;
  children: ReactNode;
}) {
  const button = 'rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer';
  return (
    <div className="min-h-screen bg-stone-100 text-stone-900 dark:bg-[#0e0d10] dark:text-white">
      <div className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-amber-500/20 bg-[#121014] px-3 py-2 text-white">
        <span className="flex items-center gap-2 text-sm font-extrabold">
          <img src="/icon.svg" alt="" className="h-7 w-7" />POKER
        </span>
        {user ? (
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-xs text-stone-300">{user.username}</span>
            <button type="button" onClick={onLogout} className={`${button} border border-white/20`}>Log out</button>
          </div>
        ) : (
          <button type="button" onClick={onSignIn} className={`${button} bg-amber-500 text-slate-950`}>Log in</button>
        )}
      </div>
      <main className="mx-auto max-w-5xl p-3 sm:p-5">
        {user ? (
          <>
            <section
              aria-label="Main wallet"
              className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/25 bg-white px-4 py-3 dark:bg-[#17151a]"
            >
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-stone-500">Main wallet</p>
                <p className="font-mono text-xl font-extrabold tabular-nums">
                  ${(user.balances.USDT || 0).toFixed(2)} <span className="text-xs text-stone-500">USDT</span>
                </p>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => onCashier('deposit')} className={`${button} bg-amber-500 px-4 py-2 text-slate-950`}>
                  Deposit
                </button>
                <button type="button" onClick={() => onCashier('withdraw')} className={`${button} border border-amber-500/50 px-4 py-2`}>
                  Withdraw
                </button>
              </div>
            </section>
            {children}
          </>
        ) : (
          <div className="py-20 text-center">
            <h1 className="text-2xl font-extrabold">HourDrop Poker</h1>
            <p className="mt-2 text-sm text-stone-500">Log in with your HourDrop username and password.</p>
            <button type="button" onClick={onSignIn} className={`${button} mt-5 bg-amber-500 px-8 py-3 text-sm text-slate-950`}>
              Log in
            </button>
          </div>
        )}
      </main>
      {modals}
    </div>
  );
}
