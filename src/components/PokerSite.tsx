import type { ReactNode } from 'react';
import type { ClientUser } from '../types';

/** Poker-only shell for the poker address: balance, deposit and sign out around the lobby. */
export function PokerSite({ user, onSignIn, onLogout, onCashier, modals, children }: {
  user: ClientUser | null;
  onSignIn: () => void;
  onLogout: () => void;
  onCashier: () => void;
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
            <button type="button" onClick={onCashier} className={`${button} bg-amber-500 text-slate-950`}>
              Deposit / Withdraw
            </button>
            <button type="button" onClick={onLogout} className={`${button} border border-white/20`}>Log out</button>
          </div>
        ) : (
          <button type="button" onClick={onSignIn} className={`${button} bg-amber-500 text-slate-950`}>Log in</button>
        )}
      </div>
      <main className="mx-auto max-w-5xl p-3 sm:p-5">
        {user ? children : (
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
