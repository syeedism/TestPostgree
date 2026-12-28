import { useEffect, useId, useRef, useState } from 'react';
import { ArrowLeftRight, Check, ChevronDown, CloudRain, Gift, LayoutGrid, Vault, Wallet } from 'lucide-react';
import type { ClientUser, WalletType } from '../types';
import { CoinIcon } from './CoinIcon';

interface TopWalletBarProps {
  user: ClientUser;
  selectedWallet: WalletType;
  onSelectWallet: (wallet: WalletType) => void;
  onOpenWallet: (tab?: 'deposit' | 'withdraw') => void;
  onGoToWallet?: () => void;
  compact?: boolean;
}

/** Main shows the coin of the latest deposit (USDT, SOL or TRX); Rain a rain cloud; Bonus a gift. */
function WalletIcon({ wallet, coin, size }: { wallet: WalletType; coin: string; size: number }) {
  if (wallet === 'main') return <CoinIcon coin={coin} size={size} />;
  const Icon = wallet === 'rain' ? CloudRain : Gift;
  return (
    <span
      aria-hidden="true"
      data-testid={`wallet-icon-${wallet}`}
      className={`inline-flex shrink-0 items-center justify-center rounded-[0.7rem] ${
        wallet === 'rain' ? 'bg-gradient-to-br from-sky-300 to-sky-500 text-slate-950' : 'bg-gradient-to-br from-rose-300 to-rose-500 text-white'
      }`}
      style={{ width: size, height: size }}
    >
      <Icon style={{ width: size * 0.55, height: size * 0.55 }} strokeWidth={2.5} />
    </span>
  );
}

function formatWalletUsd(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  if (safe > 0 && safe < 0.01) {
    return `$${safe.toFixed(4)}`;
  }
  return `$${safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function TopWalletBar({
  user,
  selectedWallet,
  onSelectWallet,
  onOpenWallet,
  onGoToWallet,
  compact = false,
}: TopWalletBarProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const panelId = useId();

  const mainBal = user.balances.USDT || 0;
  const rainBal = user.rainBalanceUsdt || 0;
  const bonusBal = user.bonusBalanceUsdt || 0;

  const rainLeft = Math.max(0, user.rainWagerRemainingUsd || 0);
  const rainTarget = Math.max(user.rainWagerTargetUsd || 0, rainLeft);
  const rainPct =
    rainTarget > 0
      ? Math.min(100, (Math.max(0, rainTarget - rainLeft) / rainTarget) * 100)
      : 100;

  const bonusLeft = Math.max(0, user.bonusWagerRemainingUsd || 0);
  const bonusTarget = Math.max(user.bonusWagerTargetUsd || 0, bonusLeft);
  const bonusPct =
    bonusTarget > 0
      ? Math.min(100, (Math.max(0, bonusTarget - bonusLeft) / bonusTarget) * 100)
      : 100;

  const wallets: {
    id: WalletType;
    label: string;
    balance: number;
    progressPct: number;
    statusHint: string;
    activeClass: string;
    iconActiveClass: string;
    balActiveClass: string;
    barClass: string;
    depositBtnClass: string;
  }[] = [
    {
      id: 'main',
      label: 'Main',
      balance: mainBal,
      progressPct: 100,
      statusHint: '0x Wager',
      activeClass:
        'bg-amber-500/15 dark:bg-amber-500/20 border-amber-500/65 text-amber-900 dark:text-amber-200 shadow-xs',
      iconActiveClass: 'text-amber-600 dark:text-amber-400',
      balActiveClass: 'text-amber-800 dark:text-amber-300',
      barClass: 'bg-amber-400',
      depositBtnClass:
        'bg-gradient-to-b from-amber-300 to-amber-500 text-stone-950',
    },
    {
      id: 'rain',
      label: 'Rain',
      balance: rainBal,
      progressPct: rainPct,
      statusHint: rainLeft > 0.005 ? `${rainPct.toFixed(0)}% Wager` : 'Unlocked',
      activeClass:
        'bg-sky-500/15 dark:bg-sky-500/20 border-sky-500/65 text-sky-900 dark:text-sky-200 shadow-xs',
      iconActiveClass: 'text-sky-600 dark:text-sky-400',
      balActiveClass: 'text-sky-800 dark:text-sky-300',
      barClass: 'bg-sky-400',
      depositBtnClass:
        'bg-gradient-to-r from-sky-400 via-cyan-400 to-blue-600 text-slate-950',
    },
    {
      id: 'bonus',
      label: 'Bonus',
      balance: bonusBal,
      progressPct: bonusPct,
      statusHint: bonusLeft > 0.005 ? `${bonusPct.toFixed(0)}% Wager` : 'Unlocked',
      activeClass:
        'bg-rose-500/15 dark:bg-rose-500/20 border-rose-500/65 text-rose-900 dark:text-rose-200 shadow-xs',
      iconActiveClass: 'text-rose-600 dark:text-rose-400',
      balActiveClass: 'text-rose-800 dark:text-rose-300',
      barClass: 'bg-rose-400',
      depositBtnClass:
        'bg-gradient-to-r from-rose-500 via-red-500 to-orange-500 text-white',
    },
  ];

  const activeWalletObj = wallets.find((w) => w.id === selectedWallet) || wallets[0];

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (
        containerRef.current &&
        event.target instanceof Node &&
        !containerRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const openVault = () => {
    setOpen(false);
    try {
      sessionStorage.setItem('hd-open-vault', '1');
    } catch {
      /* ignore */
    }
    onGoToWallet?.();
    window.dispatchEvent(new CustomEvent('hourdrop:open-vault'));
  };

  const openCashier = () => {
    setOpen(false);
    onOpenWallet();
  };

  return (
    <div
      ref={containerRef}
      className={`relative flex min-w-0 items-center ${compact ? 'w-full' : ''}`}
    >
      {/* Pill: active wallet balance + chevron + gold "+" deposit button */}
      <div
        className={`flex min-h-11 min-w-0 items-center gap-1 rounded-[1rem] border border-white/[0.08] bg-stone-900/95 p-1 pl-1.5 shadow-md shadow-black/20 transition-colors hover:border-[var(--wallet-accent-strong)]/60 dark:bg-night-900/95 ${
          compact ? 'w-full' : 'shrink-0'
        }`}
      >
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls={panelId}
          title={`${activeWalletObj.label} Wallet (${activeWalletObj.statusHint}) — tap to see all wallets`}
          className="group flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-full py-0.5 pr-1 text-left"
        >
          <WalletIcon wallet={activeWalletObj.id} coin={user.lastDepositCoin || 'USDT'} size={32} />
          <span className="min-w-0 flex-1 leading-none">
            <span
              className={`block truncate font-mono font-black tabular-nums text-white ${
                compact ? 'text-lg' : 'text-[17px]'
              }`}
            >
              {formatWalletUsd(activeWalletObj.balance)}
            </span>
            <span
              className={`mt-0.5 block truncate font-mono text-[9.5px] font-semibold uppercase tracking-wide ${activeWalletObj.iconActiveClass}`}
            >
              {activeWalletObj.label}
            </span>
          </span>
          <ChevronDown
            className={`h-5 w-5 shrink-0 text-stone-400 transition-transform duration-300 ease-out group-hover:text-white motion-reduce:transition-none ${
              open ? 'rotate-180 text-white' : ''
            }`}
            strokeWidth={3}
            aria-hidden="true"
          />
        </button>

        <button
          type="button"
          onClick={openCashier}
          title={activeWalletObj.id === 'main' ? 'Cashier: deposit or withdraw' : `${activeWalletObj.label} wallet: wager progress`}
          aria-label={`Open cashier for the ${activeWalletObj.label} wallet`}
          data-wallet={activeWalletObj.id}
          data-testid="header-cashier-button"
          className="hd-wallet-btn"
        >
          <Wallet className="h-5 w-5" strokeWidth={2.6} aria-hidden="true" />
        </button>
      </div>

      {/* Animated collapsible wallet list (stays mounted so it can collapse smoothly) */}
      <div
        id={panelId}
        inert={!open}
        aria-hidden={!open}
        role="group"
        aria-label="Your wallets"
        className={`absolute top-full z-50 mt-2 grid transition-[grid-template-rows,opacity,transform,visibility] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
          compact ? 'left-0 right-0' : 'right-0 w-[22rem]'
        } ${
          open
            ? 'visible grid-rows-[1fr] translate-y-0 opacity-100'
            : 'invisible grid-rows-[0fr] -translate-y-2 opacity-0'
        }`}
      >
        <div className="min-h-0 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl shadow-black/30 dark:border-white/[0.1] dark:bg-night-900">
          <ul className="divide-y divide-stone-100 dark:divide-white/[0.06]">
            {wallets.map((w, index) => {
              const isActive = selectedWallet === w.id;
              return (
                <li
                  key={w.id}
                  className={`transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none ${
                    open ? 'translate-y-0 opacity-100' : '-translate-y-2 opacity-0'
                  }`}
                  style={{ transitionDelay: open ? `${80 + index * 60}ms` : '0ms' }}
                >
                  <button
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => {
                      onSelectWallet(w.id);
                      setOpen(false);
                    }}
                    title={`Play with ${w.label} Wallet`}
                    className={`flex w-full cursor-pointer items-center gap-3.5 px-4 py-3.5 text-left transition-colors ${
                      isActive
                        ? 'bg-amber-50 dark:bg-amber-500/[0.1]'
                        : 'hover:bg-stone-50 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <WalletIcon wallet={w.id} coin={user.lastDepositCoin || 'USDT'} size={34} />
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className="block truncate font-mono text-xl font-black tabular-nums text-stone-900 dark:text-white">
                        {formatWalletUsd(w.balance)}
                      </span>
                      <span className="mt-0.5 flex items-center gap-1.5 truncate font-mono text-[12px] text-stone-500 dark:text-stone-400">
                        <span className="truncate">
                          {w.balance.toLocaleString('en-US', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}{' '}
                          USDT
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={`truncate font-semibold ${w.iconActiveClass}`}>
                          {w.label}
                        </span>
                      </span>
                      {w.id !== 'main' && (
                        <span className="mt-1.5 flex items-center gap-2">
                          <span className="block h-1 flex-1 overflow-hidden rounded-full bg-stone-200/80 dark:bg-white/[0.08]">
                            <span
                              className={`block h-full rounded-full transition-all duration-500 ${w.barClass}`}
                              style={{ width: `${w.progressPct}%` }}
                            />
                          </span>
                          <span className="shrink-0 font-mono text-[10px] text-stone-400">
                            {w.statusHint}
                          </span>
                        </span>
                      )}
                    </span>
                    {isActive && (
                      <Check className={`h-5 w-5 shrink-0 ${w.iconActiveClass}`} strokeWidth={3} aria-hidden="true" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>

          <div
            className={`border-t border-stone-100 p-2.5 transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none dark:border-white/[0.06] ${
              open ? 'translate-y-0 opacity-100' : '-translate-y-2 opacity-0'
            }`}
            style={{ transitionDelay: open ? `${80 + wallets.length * 60}ms` : '0ms' }}
          >
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={openCashier}
                className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-gradient-to-b from-amber-300 to-amber-500 px-2 py-2.5 text-xs font-bold text-stone-950 transition-all hover:brightness-105"
              >
                <ArrowLeftRight className="h-4 w-4" />
                Cashier
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onGoToWallet?.();
                }}
                className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-stone-100 px-2 py-2.5 text-xs font-bold text-stone-700 transition-colors hover:bg-stone-200 dark:border-white/[0.1] dark:bg-night-850 dark:text-stone-200 dark:hover:bg-night-800"
              >
                <LayoutGrid className="h-4 w-4 text-amber-500" />
                Wallet
              </button>
              <button
                type="button"
                onClick={openVault}
                className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/10 px-2 py-2.5 text-xs font-bold text-amber-700 transition-colors hover:bg-amber-500/20 dark:text-amber-300"
              >
                <Vault className="h-4 w-4" />
                Vault
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
