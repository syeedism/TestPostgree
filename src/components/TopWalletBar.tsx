import { useEffect, useId, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, Check, ChevronDown, Copy, Vault, Wallet } from 'lucide-react';
import QRCode from 'qrcode';
import type { ClientUser, WalletType } from '../types';
import { SmartBalanceIcon } from './SmartBalanceIcon';

interface TopWalletBarProps {
  user: ClientUser;
  selectedWallet: WalletType;
  onSelectWallet: (wallet: WalletType) => void;
  onOpenWallet: (tab?: 'deposit' | 'withdraw') => void;
  onGoToWallet?: () => void;
  compact?: boolean;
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
  const [quick, setQuick] = useState<'deposit' | 'withdraw' | null>(null);
  const [net, setNet] = useState<'ERC20' | 'BEP20'>('BEP20');
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState(false);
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
        'bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 text-stone-950',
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

  const addrs = (user.depositAddresses || {}) as unknown as Record<string, string | undefined>;
  const quickAddr = addrs[net] || addrs.ERC20 || addrs.BEP20 || '';
  useEffect(() => {
    if (!open) setQuick(null);
  }, [open]);
  useEffect(() => {
    if (quick !== 'deposit' || !quickAddr) return;
    let live = true;
    QRCode.toDataURL(quickAddr, { margin: 1, width: 160 }).then((u) => live && setQr(u)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [quick, quickAddr]);
  const copyAddr = () => {
    if (!quickAddr) return;
    void navigator.clipboard?.writeText(quickAddr).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };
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

  const openCashier = (tab: 'deposit' | 'withdraw') => {
    setOpen(false);
    onOpenWallet(tab);
  };

  return (
    <div
      ref={containerRef}
      className={`relative flex min-w-0 items-center ${compact ? 'w-full' : ''}`}
    >
      {/* Pill: active wallet balance + chevron + gold "+" deposit button */}
      <div
        className={`flex min-h-11 min-w-0 items-center gap-1 rounded-full border border-white/[0.08] bg-stone-900/95 p-1 pl-1.5 shadow-md shadow-black/20 transition-colors hover:border-[var(--wallet-accent-strong)]/60 dark:bg-[#1c1a17]/95 ${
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
          <SmartBalanceIcon
            walletType={activeWalletObj.id}
            balance={activeWalletObj.balance}
            progressPct={activeWalletObj.progressPct}
            size="md"
            active
          />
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
          onClick={() => {
            setOpen(false);
            if (onGoToWallet) onGoToWallet();
            else onOpenWallet();
          }}
          title="Open Wallet"
          aria-label="Open Wallet"
          className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-gradient-to-br from-yellow-300 via-amber-400 to-amber-500 text-stone-950 shadow-[0_0_14px_-2px_rgba(245,184,28,0.65)] transition-all duration-200 hover:scale-105 hover:brightness-110 active:scale-95 motion-reduce:transition-none"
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
        <div className="min-h-0 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl shadow-black/30 dark:border-white/[0.1] dark:bg-[#1A1815]">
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
                    <SmartBalanceIcon
                      walletType={w.id}
                      balance={w.balance}
                      progressPct={w.progressPct}
                      size="md"
                      active={isActive}
                    />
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
                aria-expanded={quick === 'deposit'}
                onClick={() => setQuick((q) => (q === 'deposit' ? null : 'deposit'))}
                className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 px-2 py-2.5 text-xs font-bold text-stone-950 transition-all hover:brightness-105 ${quick === 'deposit' ? 'ring-2 ring-amber-300' : ''}`}
              >
                <ArrowDownToLine className="h-4 w-4" />
                Deposit
              </button>
              <button
                type="button"
                aria-expanded={quick === 'withdraw'}
                onClick={() => setQuick((q) => (q === 'withdraw' ? null : 'withdraw'))}
                className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-stone-100 px-2 py-2.5 text-xs font-bold text-stone-700 transition-colors hover:bg-stone-200 dark:border-white/[0.1] dark:bg-[#23201C] dark:text-stone-200 dark:hover:bg-[#2C2823] ${quick === 'withdraw' ? 'ring-2 ring-rose-400/70' : ''}`}
              >
                <ArrowUpFromLine className="h-4 w-4 text-rose-500" />
                Withdraw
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

            {/* Hidden bar that slides out from under the buttons */}
            <div
              className={`grid transition-[grid-template-rows,opacity,margin] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
                quick ? 'mt-2.5 grid-rows-[1fr] opacity-100' : 'mt-0 grid-rows-[0fr] opacity-0'
              }`}
            >
              <div className="min-h-0 overflow-hidden">
                {quick === 'deposit' && (
                  <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 dark:border-white/[0.08] dark:bg-black/25">
                    <div className="mb-2 flex gap-1.5">
                      {(['BEP20', 'ERC20'] as const).map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setNet(n)}
                          className={`cursor-pointer rounded-full px-2.5 py-1 text-[10.5px] font-bold ${net === n ? 'bg-amber-400 text-stone-950' : 'bg-stone-200 text-stone-600 dark:bg-white/[0.08] dark:text-stone-300'}`}
                        >
                          USDT {n}
                        </button>
                      ))}
                    </div>
                    {quickAddr ? (
                      <div className="flex items-center gap-3">
                        {qr && <img src={qr} alt="Deposit address QR code" className="h-20 w-20 shrink-0 rounded-lg bg-white p-1" />}
                        <div className="min-w-0 flex-1">
                          <p className="break-all font-mono text-[10.5px] leading-snug text-stone-700 dark:text-stone-200">{quickAddr}</p>
                          <button
                            type="button"
                            onClick={copyAddr}
                            className="mt-1.5 inline-flex cursor-pointer items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-stone-950"
                          >
                            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                            {copied ? 'Copied' : 'Copy address'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button type="button" onClick={() => openCashier('deposit')} className="w-full cursor-pointer rounded-lg bg-amber-400 px-3 py-2 text-xs font-bold text-stone-950">
                        Open deposit
                      </button>
                    )}
                    <p className="mt-2 text-[10px] text-stone-500 dark:text-stone-400">Send only USDT on the selected network.</p>
                  </div>
                )}
                {quick === 'withdraw' && (
                  <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 dark:border-white/[0.08] dark:bg-black/25">
                    <p className="text-[11px] text-stone-600 dark:text-stone-300">
                      Available to withdraw: <span className="font-mono font-bold">{formatWalletUsd(mainBal)}</span> (Main wallet)
                    </p>
                    <button type="button" onClick={() => openCashier('withdraw')} className="mt-2 w-full cursor-pointer rounded-lg bg-rose-500 px-3 py-2 text-xs font-bold text-white">
                      Continue to withdraw
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
