import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  ArrowUpFromLine,
  Check,
  ChevronDown,
  ClipboardPaste,
  Copy,
  Lock,
  Search,
  Unlock,
  Wallet,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import {
  CHAIN_LABELS,
  CHAIN_ORDER,
  CHAIN_SHORT,
  COIN_NAMES,
  COIN_ORDER,
  coinAllowedOnChain,
  isStablecoin,
  looksLikeAddress,
  normalizeChain,
  withdrawOptionsFrom,
  type ChainCode,
} from '../lib/chains';
import type { ClientUser, DepositCurrencyConfig, SiteSettings, TransactionRecord, WalletType } from '../types';
import { ChainIcon, CoinIcon } from './CoinIcon';
import { formatUsd } from './CryptoIcon';

const DEFAULT_FALLBACK_USDT_ADDRESS = '0x9b2ebB098CF9dD0Cf0C461Ed50145864D960550c';

export interface CashierSheetProps {
  open: boolean;
  onClose: () => void;
  user: ClientUser;
  siteSettings?: SiteSettings;
  depositCurrencies?: DepositCurrencyConfig[];
  initialTab?: 'deposit' | 'withdraw';
  initialCurrencyId?: string;
  onUserUpdate: (u: ClientUser) => void;
  onWalletUpdated?: () => void;
  /** The wallet picked in the header. Rain and Bonus show their wager progress instead of deposit/withdraw. */
  walletType?: WalletType;
  onSelectWallet?: (w: WalletType) => void;
  /** Opens the full wallet page (the earlier wallet screen). */
  onOpenWalletPage?: () => void;
  /** Show only the Main wallet (the poker site). */
  mainOnly?: boolean;
}

interface DepositChoice {
  cfg: DepositCurrencyConfig;
  coin: string;
  chain: ChainCode | null;
}

type Step = 'pick' | 'detail' | 'review';

function useCoinPrices(open: boolean) {
  const [prices, setPrices] = useState<Record<string, number>>({ USDT: 1 });
  useEffect(() => {
    if (!open) return;
    let alive = true;
    const load = () =>
      apiRequest<{ prices: Record<string, number> }>('/api/wallet/coin-prices')
        .then((r) => alive && setPrices({ USDT: 1, ...r.prices }))
        .catch(() => undefined);
    void load();
    const t = window.setInterval(load, 30_000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [open]);
  return prices;
}

function Dropdown<T extends string>({
  label,
  value,
  options,
  render,
  onChange,
  testId,
}: {
  label: string;
  value: T;
  options: T[];
  render: (v: T) => React.ReactNode;
  onChange: (v: T) => void;
  testId?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: PointerEvent) => {
      if (ref.current && e.target instanceof Node && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', h);
    return () => document.removeEventListener('pointerdown', h);
  }, [open]);
  return (
    <div ref={ref} className="relative min-w-0">
      <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-stone-500 dark:text-stone-400">{label}</div>
      <button
        type="button"
        data-testid={testId}
        onClick={() => options.length > 1 && setOpen((v) => !v)}
        aria-expanded={open}
        className="flex h-10 w-full items-center gap-2 rounded-xl border border-stone-200 bg-white px-2.5 text-left text-[13px] font-semibold text-stone-900 dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-white"
      >
        <span className="flex min-w-0 flex-1 items-center gap-2 truncate">{render(value)}</span>
        {options.length > 1 && (
          <ChevronDown className={`h-4 w-4 shrink-0 text-stone-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        )}
      </button>
      {open && (
        <div data-motion="drop" className="absolute left-0 right-0 top-full z-20 mt-1.5 overflow-hidden rounded-xl border border-stone-200 bg-white p-1 shadow-2xl dark:border-white/[0.1] dark:bg-night-850">
          {options.map((o) => (
            <button
              key={o}
              type="button"
              onClick={() => {
                onChange(o);
                setOpen(false);
              }}
              className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-semibold text-stone-800 hover:bg-stone-100 dark:text-stone-100 dark:hover:bg-white/[0.06] ${
                o === value ? 'bg-stone-100 dark:bg-white/[0.06]' : ''
              }`}
            >
              <span className="flex min-w-0 flex-1 items-center gap-2 truncate">{render(o)}</span>
              {o === value && <Check className="h-4 w-4 shrink-0 text-[var(--wallet-accent,#f5b81c)]" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const shortAddr = (a: string) => (a.length > 18 ? `${a.slice(0, 8)}…${a.slice(-6)}` : a);

export function CashierSheet({
  open,
  onClose,
  user,
  siteSettings,
  depositCurrencies = [],
  initialTab = 'deposit',
  initialCurrencyId,
  onUserUpdate,
  onWalletUpdated,
  walletType = 'main',
  onSelectWallet,
  onOpenWalletPage,
  mainOnly = false,
}: CashierSheetProps) {
  const [tab, setTab] = useState<'deposit' | 'withdraw'>(initialTab);
  const [step, setStep] = useState<Step>('pick');
  const [search, setSearch] = useState('');
  const [coin, setCoin] = useState('USDT');
  const [chain, setChain] = useState<ChainCode>('BEP20');
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef<number | null>(null);
  const prices = useCoinPrices(open);

  const [hdInfo, setHdInfo] = useState<{ address: string; autoCredit: boolean } | null>(null);
  // Coins on Solana and Tron that have personal auto-credit addresses, and those addresses once fetched.
  const [autoCoins, setAutoCoins] = useState<Array<{ coin: string; chain: ChainCode }>>([]);
  // Personal addresses fetched this session, by `${coin}:${chain}` (BNB on BEP20 asks the server to watch for BNB).
  const [chainAddr, setChainAddr] = useState<Record<string, string>>({});
  // Networks whose personal address could not be fetched this time the cashier was opened.
  const [chainAddrFailed, setChainAddrFailed] = useState<Record<string, boolean>>({});
  const [depositLimitNote, setDepositLimitNote] = useState<string | null>(null);
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState(false);
  const [depAmount, setDepAmount] = useState('');
  const [depTxHash, setDepTxHash] = useState('');
  const [depLoading, setDepLoading] = useState(false);
  const [depMsg, setDepMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [wdAddress, setWdAddress] = useState('');
  const [wdAmount, setWdAmount] = useState('');
  const [wdLoading, setWdLoading] = useState(false);
  const [wdMsg, setWdMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [moveLoading, setMoveLoading] = useState(false);
  const [moveMsg, setMoveMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const showWallet: WalletType = mainOnly ? 'main' : walletType;

  // ---- deposit choices (same rules as before) ----
  const fallbackCurrencies = useMemo<DepositCurrencyConfig[]>(
    () => [
      { id: 'depcur_usdt_bep20', symbol: 'USDT', name: 'Tether USD', network: 'BEP20', address: user?.depositAddresses?.BEP20 || DEFAULT_FALLBACK_USDT_ADDRESS, usdRate: 1, minDepositUsd: 1, enabled: true, isDefault: true, createdAt: 0, updatedAt: 0 },
      { id: 'depcur_usdt_erc20', symbol: 'USDT', name: 'Tether USD', network: 'ERC20', address: user?.depositAddresses?.ERC20 || DEFAULT_FALLBACK_USDT_ADDRESS, usdRate: 1, minDepositUsd: 1, enabled: true, isDefault: true, createdAt: 0, updatedAt: 0 },
    ],
    [user?.depositAddresses?.ERC20, user?.depositAddresses?.BEP20]
  );
  const baseCurrencies = depositCurrencies.length > 0 ? depositCurrencies : fallbackCurrencies;
  // A coin with a personal address shows even when the admin has not added it as a deposit currency.
  const allCurrencies = useMemo<DepositCurrencyConfig[]>(() => {
    const extra = autoCoins
      .filter((a) => !baseCurrencies.some((c) => c.enabled && c.symbol.toUpperCase() === a.coin && normalizeChain(c.network) === a.chain))
      .map((a) => ({
        id: `hd_${a.coin.toLowerCase()}_${a.chain.toLowerCase()}`,
        symbol: a.coin,
        name: COIN_NAMES[a.coin] || a.coin,
        network: a.chain,
        address: '',
        // No fixed rate: the cashier shows the market price only when it has one.
        usdRate: a.coin === 'USDT' || a.coin === 'USDC' ? 1 : 0,
        minDepositUsd: 1,
        enabled: true,
        createdAt: 0,
        updatedAt: 0,
      }));
    return extra.length ? [...baseCurrencies, ...extra] : baseCurrencies;
  }, [baseCurrencies, autoCoins]);
  const depositChoices = useMemo<DepositChoice[]>(
    () =>
      allCurrencies
        .filter(
          (c) =>
            c.enabled &&
            // With personal auto-credit addresses only BEP20 USDT goes to the personal address; hide ERC20 USDT so nobody sends on the wrong network.
            !(hdInfo?.autoCredit && c.symbol.toUpperCase() === 'USDT' && normalizeChain(c.network) === 'ERC20')
        )
        .map((cfg) => ({ cfg, coin: cfg.symbol.toUpperCase(), chain: normalizeChain(cfg.network) }))
        // Known chains only carry the coins the cashier supports there (no USDT on Tron, for example).
        .filter((d) => !d.chain || coinAllowedOnChain(d.coin, d.chain)),
    [allCurrencies, hdInfo?.autoCredit]
  );
  // Coins with personal addresses (BNB and USDC on BNB Chain, SOL, TRX) can also be withdrawn.
  const withdrawOptions = useMemo(() => withdrawOptionsFrom(allCurrencies), [allCurrencies]);

  const coinsForTab = useMemo(() => {
    const list = tab === 'deposit' ? depositChoices.map((d) => d.coin) : withdrawOptions.map((o) => o.coin);
    const uniq = Array.from(new Set(list));
    const order: string[] = COIN_ORDER;
    const rank = (c: string) => (order.includes(c) ? order.indexOf(c) : order.length);
    uniq.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
    const q = search.trim().toUpperCase();
    return q ? uniq.filter((c) => c.includes(q) || (COIN_NAMES[c] || '').toUpperCase().includes(q)) : uniq;
  }, [tab, depositChoices, withdrawOptions, search]);

  const chainsFor = useCallback(
    (c: string): ChainCode[] => {
      const set =
        tab === 'deposit'
          ? depositChoices.filter((d) => d.coin === c && d.chain).map((d) => d.chain as ChainCode)
          : withdrawOptions.filter((o) => o.coin === c).map((o) => o.chain);
      return CHAIN_ORDER.filter((ch) => set.includes(ch));
    },
    [tab, depositChoices, withdrawOptions]
  );

  // ---- open / close ----
  const requestClose = useCallback(() => {
    if (closing) return;
    setClosing(true);
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null;
      setClosing(false);
      onClose();
    }, 240);
  }, [closing, onClose]);

  useEffect(() => () => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
  }, []);

  useEffect(() => {
    if (!open) return;
    setClosing(false);
    setTab(initialTab);
    setSearch('');
    setDepMsg(null);
    setWdMsg(null);
    setMoveMsg(null);
    const pre = initialCurrencyId ? allCurrencies.find((c) => c.id === initialCurrencyId) : undefined;
    const preChain = pre ? normalizeChain(pre.network) : null;
    if (pre && preChain) {
      setCoin(pre.symbol.toUpperCase());
      setChain(preChain);
      setStep('detail');
    } else {
      setStep('pick');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialTab, initialCurrencyId]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestClose();
    };
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKey);
    };
  }, [open, requestClose]);

  useEffect(() => {
    if (!open || showWallet !== 'main') return;
    let cancelled = false;
    apiRequest<{ blocked: string | null }>('/api/limits/deposit-status')
      .then((r) => !cancelled && setDepositLimitNote(r.blocked))
      .catch(() => !cancelled && setDepositLimitNote(null));
    apiRequest<{ address: string; autoCredit: boolean; autoCoins?: Array<{ coin: string; chain: ChainCode }> }>('/api/wallet/deposit-address')
      .then((r) => {
        if (cancelled) return;
        setHdInfo({ address: r.address, autoCredit: Boolean(r.autoCredit) });
        setAutoCoins(Array.isArray(r.autoCoins) ? r.autoCoins : []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [open, showWallet]);

  // ---- active deposit choice ----
  const activeChoice =
    depositChoices.find((d) => d.coin === coin && d.chain === chain) || depositChoices.find((d) => d.coin === coin) || null;
  const isChainAuto = Boolean(
    activeChoice?.chain && autoCoins.some((a) => a.coin === activeChoice.coin && a.chain === activeChoice.chain)
  );
  const isAutoDeposit = Boolean(
    (hdInfo?.autoCredit && hdInfo.address && activeChoice && activeChoice.coin === 'USDT' && activeChoice.chain === 'BEP20') ||
      (isChainAuto && activeChoice?.chain && chainAddr[`${activeChoice.coin}:${activeChoice.chain}`])
  );
  const depositAddress = useMemo(() => {
    if (!activeChoice) return '';
    if (isChainAuto && activeChoice.chain) return chainAddr[`${activeChoice.coin}:${activeChoice.chain}`] || '';
    if (isAutoDeposit && hdInfo) return hdInfo.address;
    if (activeChoice.coin === 'USDT' && (activeChoice.chain === 'ERC20' || activeChoice.chain === 'BEP20')) {
      const own = user?.depositAddresses?.[activeChoice.chain];
      if (
        own &&
        own.length >= 10 &&
        own.toLowerCase() !== DEFAULT_FALLBACK_USDT_ADDRESS.toLowerCase() &&
        own.toLowerCase() !== '0xb4699ce31109b39dc5c90c1e14d85dbaaeeefe87'
      ) {
        return own;
      }
    }
    return activeChoice.cfg.address || '';
  }, [activeChoice, isAutoDeposit, isChainAuto, chainAddr, hdInfo, user?.depositAddresses]);

  // Fetch the player's personal Solana or Tron address when that network is picked.
  const choiceKey = activeChoice?.chain ? `${activeChoice.coin}:${activeChoice.chain}` : '';
  const needChain = isChainAuto && choiceKey && !chainAddr[choiceKey] && !chainAddrFailed[choiceKey] ? choiceKey : null;
  useEffect(() => {
    if (!open) setChainAddrFailed({});
  }, [open]);
  useEffect(() => {
    if (!open || !needChain) return;
    let live = true;
    const [needCoin, needNet] = needChain.split(':');
    apiRequest<{ address: string; autoCredit: boolean }>(
      `/api/wallet/deposit-address?chain=${encodeURIComponent(needNet)}&coin=${encodeURIComponent(needCoin)}`
    )
      .then((r) => {
        if (!live) return;
        if (r.autoCredit && r.address) setChainAddr((m) => ({ ...m, [needChain]: r.address }));
        else setChainAddrFailed((m) => ({ ...m, [needChain]: true }));
      })
      .catch(() => live && setChainAddrFailed((m) => ({ ...m, [needChain]: true })));
    return () => {
      live = false;
    };
  }, [open, needChain]);

  useEffect(() => {
    if (!open || tab !== 'deposit' || step !== 'detail' || !depositAddress) {
      setQr('');
      return;
    }
    let live = true;
    QRCode.toDataURL(depositAddress, { width: 260, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0B0E14', light: '#FFFFFF' } })
      .then((u) => live && setQr(u))
      .catch(() => live && setQr(''));
    return () => {
      live = false;
    };
  }, [open, tab, step, depositAddress]);

  if (!open) return null;

  const coinPrice = isStablecoin(coin) ? 1 : prices[coin] || (activeChoice?.cfg.usdRate ?? 0);
  const mainUsd = user.balances.USDT || 0;
  const withdrawable = Math.max(0, Math.floor((mainUsd - (user.loanOwedUsd || 0)) * 100) / 100);
  const minWd = siteSettings?.minWithdrawalUsd ?? 0;
  const wdAmountNum = Number(wdAmount);
  const wdNative = !isStablecoin(coin) && coinPrice > 0 && wdAmountNum > 0 ? wdAmountNum / coinPrice : 0;
  const withdrawalsPaused = siteSettings?.withdrawalsEnabled === false;

  const pickCoin = (c: string) => {
    const chains = chainsFor(c);
    setCoin(c);
    setChain(chains.includes(chain) ? chain : chains[0] || 'BEP20');
    setStep('detail');
    setDepMsg(null);
    setWdMsg(null);
  };

  const changeCoin = (c: string) => {
    const chains = chainsFor(c);
    setCoin(c);
    if (!chains.includes(chain)) setChain(chains[0] || 'BEP20');
  };

  const copy = (v: string) => {
    if (!v) return;
    void navigator.clipboard?.writeText(v).catch(() => undefined);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  const paste = async () => {
    try {
      const t = await navigator.clipboard?.readText();
      if (t) setWdAddress(t.trim());
    } catch {
      /* clipboard blocked */
    }
  };

  const submitDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChoice) return;
    setDepMsg(null);
    setDepLoading(true);
    const n = Number(depAmount);
    try {
      const res = await apiRequest<{ autoApproved?: boolean; user: ClientUser; transactions: TransactionRecord[] }>(
        '/api/wallet/deposit',
        {
          method: 'POST',
          body: JSON.stringify({
            depositCurrencyId: activeChoice.cfg.id,
            network: activeChoice.cfg.network,
            tokenAmount: n,
            txHash: depTxHash.trim() || undefined,
          }),
        }
      );
      onUserUpdate(res.user);
      setDepTxHash('');
      setDepMsg({
        ok: true,
        text: res.autoApproved
          ? 'Found on the blockchain and credited to your Main wallet.'
          : `Deposit of ${n} ${coin} on ${CHAIN_SHORT[chain]} is waiting for the blockchain. We check every 20 seconds and credit it automatically.`,
      });
      onWalletUpdated?.();
    } catch (err) {
      setDepMsg({ ok: false, text: err instanceof Error ? err.message : 'Deposit failed.' });
    } finally {
      setDepLoading(false);
    }
  };

  const reviewWithdrawal = (e: React.FormEvent) => {
    e.preventDefault();
    setWdMsg(null);
    if (!looksLikeAddress(chain, wdAddress)) {
      setWdMsg({ ok: false, text: `Enter a valid ${CHAIN_LABELS[chain]} address.` });
      return;
    }
    if (!(wdAmountNum > 0)) {
      setWdMsg({ ok: false, text: 'Enter an amount to withdraw.' });
      return;
    }
    if (wdAmountNum + 1e-9 < minWd) {
      setWdMsg({ ok: false, text: `Minimum withdrawal is ${formatUsd(minWd)}.` });
      return;
    }
    if (wdAmountNum > withdrawable + 1e-9) {
      setWdMsg({ ok: false, text: `You can withdraw up to ${formatUsd(withdrawable)}.` });
      return;
    }
    setStep('review');
  };

  const confirmWithdrawal = async () => {
    setWdMsg(null);
    setWdLoading(true);
    try {
      const res = await apiRequest<{ user: ClientUser; estimatedTime?: string }>('/api/wallet/withdraw', {
        method: 'POST',
        body: JSON.stringify({ coin, network: chain, amount: wdAmountNum, address: wdAddress.trim() }),
      });
      onUserUpdate(res.user);
      setWdAmount('');
      setStep('detail');
      setWdMsg({ ok: true, text: `Withdrawal requested. It is usually paid in ${res.estimatedTime || '5–20 mins'}.` });
      onWalletUpdated?.();
    } catch (err) {
      setWdMsg({ ok: false, text: err instanceof Error ? err.message : 'Withdrawal failed.' });
      setStep('detail');
    } finally {
      setWdLoading(false);
    }
  };

  const moveToMain = async (w: 'rain' | 'bonus') => {
    setMoveMsg(null);
    setMoveLoading(true);
    try {
      const res = await apiRequest<{ user: ClientUser }>(w === 'rain' ? '/api/wallet/transfer-rain' : '/api/wallet/transfer-bonus', {
        method: 'POST',
      });
      onUserUpdate(res.user);
      setMoveMsg({ ok: true, text: 'Moved to your Main wallet.' });
      onWalletUpdated?.();
    } catch (err) {
      setMoveMsg({ ok: false, text: err instanceof Error ? err.message : 'Could not move the funds.' });
    } finally {
      setMoveLoading(false);
    }
  };

  const coinLabel = (c: string) => (
    <>
      <CoinIcon coin={c} size={20} />
      <span>{c}</span>
    </>
  );
  const chainLabel = (ch: ChainCode) => (
    <>
      <ChainIcon chain={ch} size={18} />
      <span className="truncate">{CHAIN_SHORT[ch]}</span>
    </>
  );

  // ---- Rain / Bonus view ----
  const renderBonusWallet = (w: 'rain' | 'bonus') => {
    const bal = w === 'rain' ? user.rainBalanceUsdt || 0 : user.bonusBalanceUsdt || 0;
    const left = Math.max(0, w === 'rain' ? user.rainWagerRemainingUsd || 0 : user.bonusWagerRemainingUsd || 0);
    const target = Math.max(w === 'rain' ? user.rainWagerTargetUsd || 0 : user.bonusWagerTargetUsd || 0, left);
    const done = Math.max(0, target - left);
    const pct = target > 0 ? Math.min(100, (done / target) * 100) : bal > 0 ? 100 : 0;
    const unlocked = left <= 0.005 && bal > 0;
    const bar = w === 'rain' ? 'from-sky-400 to-cyan-300' : 'from-rose-500 to-orange-400';
    const accent = w === 'rain' ? 'text-sky-500 dark:text-sky-300' : 'text-rose-500 dark:text-rose-300';
    const cap = w === 'bonus' ? user.bonusTransferCapUsd : undefined;
    return (
      <div className="space-y-4" data-testid={`cashier-${w}-progress`}>
        <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4 dark:border-white/[0.07] dark:bg-white/[0.04]">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className={`text-[11px] font-bold uppercase tracking-[0.14em] ${accent}`}>{w === 'rain' ? 'Rain wallet' : 'Bonus wallet'}</div>
              <div className="mt-1 font-mono text-3xl font-black tabular-nums text-stone-900 dark:text-white">{formatUsd(bal)}</div>
            </div>
            <span className={`flex h-11 w-11 items-center justify-center rounded-2xl bg-white shadow-sm dark:bg-white/[0.06] ${accent}`}>
              {unlocked ? <Unlock className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
            </span>
          </div>
          <div className="mt-4">
            <div className="flex items-baseline justify-between text-[12px]">
              <span className="font-semibold text-stone-700 dark:text-stone-200">Wager progress</span>
              <span className="font-mono tabular-nums text-stone-500 dark:text-stone-400">{pct.toFixed(0)}%</span>
            </div>
            <div
              className="mt-1.5 h-3 overflow-hidden rounded-full bg-stone-200 dark:bg-white/[0.08]"
              role="progressbar"
              aria-label={`${w} wallet wager progress`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(pct)}
            >
              <div className={`h-full rounded-full bg-gradient-to-r ${bar} transition-all duration-500`} style={{ width: `${pct}%` }} />
            </div>
            <div className="mt-2 flex justify-between font-mono text-[11px] tabular-nums text-stone-500 dark:text-stone-400">
              <span>{formatUsd(done)} wagered</span>
              <span>{formatUsd(target)} needed</span>
            </div>
          </div>
          <p className="mt-3 text-[12px] text-stone-600 dark:text-stone-300">
            {bal <= 0
              ? `Your ${w === 'rain' ? 'Rain' : 'Bonus'} wallet is empty.`
              : unlocked
                ? 'Wager done. You can move this balance to your Main wallet.'
                : `Wager ${formatUsd(left)} more with this wallet to unlock it.`}
            {cap && cap > 0 ? ` Up to ${formatUsd(cap)} can move to Main.` : ''}
          </p>
        </div>
        {moveMsg && (
          <div className={`rounded-xl px-3 py-2 text-[12px] ${moveMsg.ok ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/12 text-rose-700 dark:text-rose-300'}`}>
            {moveMsg.text}
          </div>
        )}
        <button
          type="button"
          disabled={!unlocked || moveLoading}
          onClick={() => void moveToMain(w)}
          className="hd-cashier-cta h-11 w-full disabled:cursor-not-allowed disabled:opacity-45"
        >
          {moveLoading ? 'Moving…' : 'Move to Main wallet'}
        </button>
        <div className="grid grid-cols-2 gap-2">
          {onSelectWallet && (
            <button type="button" onClick={() => onSelectWallet('main')} className="hd-cashier-ghost h-10">
              Deposit or withdraw
            </button>
          )}
          {onOpenWalletPage && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenWalletPage();
              }}
              className={`hd-cashier-ghost h-10 ${onSelectWallet ? '' : 'col-span-2'}`}
            >
              Full wallet page
            </button>
          )}
        </div>
      </div>
    );
  };

  // ---- Main: coin grid ----
  const renderPick = () => (
    <div className="space-y-3">
      <label className="flex h-11 items-center gap-2 rounded-xl border border-stone-200 bg-white px-3 dark:border-white/[0.07] dark:bg-white/[0.04]">
        <Search className="h-4 w-4 shrink-0 text-stone-400" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search currencies"
          className="min-w-0 flex-1 bg-transparent text-[13px] text-stone-900 outline-none placeholder:text-stone-400 dark:text-white"
        />
      </label>
      {coinsForTab.length === 0 ? (
        <p className="py-6 text-center text-[13px] text-stone-500">No currency matches.</p>
      ) : (
        <div className="grid grid-cols-3 gap-2" data-testid="cashier-coin-grid">
          {coinsForTab.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => pickCoin(c)}
              className="flex flex-col items-center gap-1.5 rounded-2xl border border-stone-200 bg-white py-3.5 transition hover:border-[var(--wallet-accent,#f5b81c)]/60 hover:bg-stone-50 dark:border-white/[0.06] dark:bg-white/[0.04] dark:hover:bg-white/[0.07]"
            >
              <CoinIcon coin={c} size={34} />
              <span className="text-[12px] font-bold text-stone-900 dark:text-white">{c}</span>
              <span className="text-[10px] text-stone-500 dark:text-stone-400">
                {chainsFor(c).length} network{chainsFor(c).length === 1 ? '' : 's'}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );

  const selectors = (
    <div className="grid grid-cols-2 gap-2 rounded-2xl border border-stone-200 bg-stone-50 p-3 dark:border-white/[0.07] dark:bg-white/[0.03]">
      <Dropdown label="Currency" value={coin} options={Array.from(new Set((tab === 'deposit' ? depositChoices.map((d) => d.coin) : withdrawOptions.map((o) => o.coin))))} render={coinLabel} onChange={changeCoin} testId="cashier-currency" />
      <Dropdown label="Network" value={chain} options={chainsFor(coin)} render={chainLabel} onChange={setChain} testId="cashier-network" />
    </div>
  );

  const renderDeposit = () => {
    if (depositLimitNote) {
      return <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5 text-center text-[13px] text-stone-800 dark:text-amber-100">{depositLimitNote}</div>;
    }
    if (siteSettings?.depositsEnabled === false || depositChoices.length === 0) {
      return <div className="rounded-2xl border border-stone-200 p-5 text-center text-[13px] text-stone-600 dark:border-white/[0.08] dark:text-stone-300">Deposits are paused right now.</div>;
    }
    if (step === 'pick') return renderPick();
    const min = activeChoice?.cfg.minDepositUsd ?? 1;
    const depNum = Number(depAmount);
    return (
      <div className="space-y-3">
        {selectors}
        <div className="flex gap-3 rounded-2xl border border-stone-200 bg-stone-50 p-3 dark:border-white/[0.07] dark:bg-white/[0.03]">
          <div className="h-[112px] w-[112px] shrink-0 overflow-hidden rounded-xl bg-white p-1.5">
            {qr ? <img src={qr} alt={`${coin} ${CHAIN_SHORT[chain]} deposit address QR code`} className="h-full w-full" /> : null}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-stone-500 dark:text-stone-400">Your address</div>
            {depositAddress ? (
              <p className="mt-1 break-all font-mono text-[11.5px] leading-snug text-stone-800 dark:text-stone-100" data-testid="cashier-deposit-address">{depositAddress}</p>
            ) : (
              <p className="mt-1 text-[12px] leading-snug text-stone-600 dark:text-stone-300" data-testid="cashier-deposit-address-wait">
                {isChainAuto && choiceKey && chainAddrFailed[choiceKey]
                  ? 'Your personal address is not available right now. Close the cashier and open it again in a minute.'
                  : 'Getting your personal address…'}
              </p>
            )}
            <button type="button" disabled={!depositAddress} onClick={() => copy(depositAddress)} className="hd-cashier-cta mt-2 h-8 px-3 text-[12px] disabled:opacity-50">
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy address'}
            </button>
          </div>
        </div>
        <div className="rounded-xl bg-amber-500/10 px-3 py-2.5 text-[11.5px] leading-relaxed text-amber-900 dark:text-amber-100">
          Send only <strong>{coin}</strong> on <strong>{CHAIN_LABELS[chain]}</strong>. Anything else sent here is lost. Minimum deposit {formatUsd(min)}.
          {isAutoDeposit ? ' Deposits to this address are credited automatically.' : ''}
          {!isStablecoin(coin) ? ` ${coin} is converted to USD at the market rate${coinPrice > 0 ? ` (1 ${coin} ≈ ${formatUsd(coinPrice)})` : ''}.` : ''}
        </div>
        {!isAutoDeposit && !isChainAuto && (
          <form onSubmit={submitDeposit} className="space-y-2.5 rounded-2xl border border-stone-200 p-3 dark:border-white/[0.07]">
            <div className="text-[12px] font-semibold text-stone-700 dark:text-stone-200">After you send it, tell us the amount so we can match it</div>
            <div className="flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-3 dark:border-white/[0.08] dark:bg-white/[0.05]">
              <input
                inputMode="decimal"
                value={depAmount}
                onChange={(e) => setDepAmount(e.target.value)}
                placeholder="0.00"
                className="h-10 min-w-0 flex-1 bg-transparent font-mono text-[14px] text-stone-900 outline-none dark:text-white"
              />
              <span className="text-[12px] font-bold text-stone-500">{coin}</span>
            </div>
            {!isStablecoin(coin) && depNum > 0 && coinPrice > 0 && (
              <div className="text-[11px] text-stone-500 dark:text-stone-400">≈ {formatUsd(depNum * coinPrice)} credited</div>
            )}
            <input
              value={depTxHash}
              onChange={(e) => setDepTxHash(e.target.value)}
              placeholder="Transaction ID (optional)"
              className="h-10 w-full rounded-xl border border-stone-200 bg-white px-3 font-mono text-[12px] text-stone-900 outline-none dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-white"
            />
            <button type="submit" disabled={depLoading || !(depNum > 0)} className="hd-cashier-cta h-11 w-full disabled:opacity-50">
              {depLoading ? 'Checking…' : 'I have sent it'}
            </button>
          </form>
        )}
        {depMsg && (
          <div className={`rounded-xl px-3 py-2 text-[12px] ${depMsg.ok ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/12 text-rose-700 dark:text-rose-300'}`}>
            {depMsg.text}
          </div>
        )}
      </div>
    );
  };

  const renderWithdraw = () => {
    if (withdrawalsPaused) {
      return (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5 text-center text-[13px] text-stone-800 dark:text-amber-100" data-testid="cashier-withdraw-paused">
          {siteSettings?.withdrawalsPausedMessage || 'Withdrawals are paused right now.'}
        </div>
      );
    }
    if (step === 'pick') return renderPick();
    if (step === 'review') {
      const rows: [string, React.ReactNode][] = [
        ['Currency', coinLabel(coin)],
        ['Network', chainLabel(chain)],
        ['To address', <span className="break-all font-mono text-[11.5px]">{wdAddress.trim()}</span>],
        ['Amount', <span className="font-mono">{formatUsd(wdAmountNum)}</span>],
        ['You receive', <span className="font-mono">{isStablecoin(coin) ? `${wdAmountNum.toFixed(2)} ${coin}` : `≈ ${wdNative.toFixed(6)} ${coin}`}</span>],
      ];
      // On BNB Chain the payout wallet pays the blockchain fee; nothing comes off the amount above.
      if (chain === 'BEP20') rows.push(['Network fee', <span>Paid by {siteSettings?.siteName || 'HourDrop'}</span>]);
      return (
        <div className="space-y-3" data-testid="cashier-withdraw-review">
          <div className="divide-y divide-stone-200 rounded-2xl border border-stone-200 bg-stone-50 dark:divide-white/[0.06] dark:border-white/[0.07] dark:bg-white/[0.03]">
            {rows.map(([k, v]) => (
              <div key={k} className="flex items-start justify-between gap-3 px-3.5 py-2.5 text-[13px]">
                <span className="shrink-0 text-stone-500 dark:text-stone-400">{k}</span>
                <span className="flex min-w-0 items-center justify-end gap-2 text-right font-semibold text-stone-900 dark:text-white">{v}</span>
              </div>
            ))}
          </div>
          <p className="text-[11.5px] text-stone-500 dark:text-stone-400">
            Check the address and network. Funds sent to a wrong address cannot be returned.
            {!isStablecoin(coin) ? ' The final amount uses the market rate when you confirm.' : ''}
          </p>
          <button type="button" disabled={wdLoading} onClick={() => void confirmWithdrawal()} className="hd-cashier-cta h-11 w-full disabled:opacity-50">
            <ArrowUpFromLine className="h-4 w-4" />
            {wdLoading ? 'Sending…' : 'Confirm withdrawal'}
          </button>
          <button type="button" onClick={() => setStep('detail')} className="hd-cashier-ghost h-10 w-full">
            Edit
          </button>
        </div>
      );
    }
    return (
      <form onSubmit={reviewWithdrawal} className="space-y-3">
        {selectors}
        <div>
          <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-stone-500 dark:text-stone-400">Withdraw to</div>
          <div className="flex items-center gap-2 rounded-xl border border-stone-200 bg-white pl-3 pr-1.5 dark:border-white/[0.08] dark:bg-white/[0.05]">
            <input
              value={wdAddress}
              onChange={(e) => setWdAddress(e.target.value)}
              placeholder={`Your ${coin} address`}
              className="h-11 min-w-0 flex-1 bg-transparent font-mono text-[12.5px] text-stone-900 outline-none dark:text-white"
              data-testid="cashier-withdraw-address"
            />
            <button type="button" onClick={() => void paste()} className="inline-flex h-8 items-center gap-1 rounded-lg bg-stone-100 px-2.5 text-[12px] font-bold text-stone-700 dark:bg-white/[0.08] dark:text-stone-200">
              <ClipboardPaste className="h-3.5 w-3.5" />
              Paste
            </button>
          </div>
        </div>
        <div>
          <div className="mb-1 flex items-baseline justify-between">
            <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-stone-500 dark:text-stone-400">Amount to withdraw</span>
            <span className="text-[11px] text-stone-500 dark:text-stone-400">Available {formatUsd(withdrawable)}</span>
          </div>
          <div className="flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white pl-3 pr-1.5 dark:border-white/[0.08] dark:bg-white/[0.05]">
            <input
              inputMode="decimal"
              value={wdAmount}
              onChange={(e) => setWdAmount(e.target.value)}
              placeholder="0.00"
              className="h-11 min-w-0 flex-1 bg-transparent font-mono text-[14px] text-stone-900 outline-none dark:text-white"
              data-testid="cashier-withdraw-amount"
            />
            <span className="pr-1 text-[11px] font-bold text-stone-500">USD</span>
            {[0.25, 0.5, 0.75, 1].map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setWdAmount((Math.floor(withdrawable * f * 100) / 100).toFixed(2))}
                className="h-8 rounded-lg bg-stone-100 px-2 text-[11px] font-bold text-stone-700 dark:bg-white/[0.08] dark:text-stone-200"
              >
                {f === 1 ? 'Max' : `${f * 100}%`}
              </button>
            ))}
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] text-stone-500 dark:text-stone-400">
            <span>Minimum withdrawal {formatUsd(minWd)}</span>
            {!isStablecoin(coin) && wdNative > 0 && <span className="font-mono">≈ {wdNative.toFixed(6)} {coin}</span>}
          </div>
        </div>
        {(user.loanOwedUsd || 0) > 0 && (
          <p className="text-[11px] text-amber-700 dark:text-amber-300">Your open DEGEN loan of {formatUsd(user.loanOwedUsd || 0)} is held back.</p>
        )}
        {wdMsg && (
          <div className={`rounded-xl px-3 py-2 text-[12px] ${wdMsg.ok ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/12 text-rose-700 dark:text-rose-300'}`}>
            {wdMsg.text}
          </div>
        )}
        <p className="text-center text-[11px] text-stone-500 dark:text-stone-400">
          {isStablecoin(coin) ? `Paid in ${coin}, 1 USD = 1 ${coin}` : 'Converted at the market rate'}
        </p>
        <button type="submit" className="hd-cashier-cta h-11 w-full">
          <ArrowUpFromLine className="h-4 w-4" />
          Review withdrawal
        </button>
      </form>
    );
  };

  const isMain = showWallet === 'main';
  const canGoBack = isMain && step !== 'pick';

  return createPortal(
    <div
      className={`fixed inset-0 z-[70] flex items-end justify-center bg-black/60 p-0 backdrop-blur-md sm:items-center sm:p-4 ${closing ? 'animate-backdrop-fade-out' : 'animate-backdrop-fade'}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="cashier-sheet-title"
        data-testid="cashier-sheet"
        className={`hd-cashier flex max-h-[92dvh] w-full max-w-[440px] flex-col overflow-hidden rounded-t-[1.6rem] border border-stone-200 bg-white shadow-2xl dark:border-white/[0.08] dark:bg-[#15161c] sm:rounded-[1.6rem] ${closing ? 'hd-cashier-out' : 'hd-cashier-in'}`}
      >
        <div className="shrink-0 px-4 pb-3 pt-4">
          <div className="flex items-center gap-2">
            {canGoBack && (
              <button
                type="button"
                onClick={() => setStep(step === 'review' ? 'detail' : 'pick')}
                aria-label="Back"
                className="-ml-1 flex h-9 w-9 items-center justify-center rounded-xl text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-white/[0.06]"
              >
                <ArrowLeft className="h-4.5 w-4.5" />
              </button>
            )}
            <h2 id="cashier-sheet-title" className="flex-1 font-display text-xl font-extrabold text-stone-900 dark:text-white">
              {isMain ? 'Cashier' : showWallet === 'rain' ? 'Rain wallet' : 'Bonus wallet'}
            </h2>
            {isMain && (
              <span className="mr-1 inline-flex items-center gap-1.5 rounded-full bg-stone-100 px-2.5 py-1 font-mono text-[11.5px] font-bold tabular-nums text-stone-700 dark:bg-white/[0.06] dark:text-stone-200">
                <Wallet className="h-3.5 w-3.5 text-[var(--wallet-accent,#f5b81c)]" />
                {formatUsd(mainUsd)}
              </span>
            )}
            <button
              type="button"
              onClick={requestClose}
              aria-label="Close cashier"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-white/[0.06]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          {isMain && (
            <div className="mt-3 inline-grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1 dark:bg-white/[0.05]">
              {(['deposit', 'withdraw'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTab(t);
                    setDepMsg(null);
                    setWdMsg(null);
                    const chains = t === 'deposit'
                      ? depositChoices.filter((d) => d.coin === coin).map((d) => d.chain)
                      : withdrawOptions.filter((o) => o.coin === coin).map((o) => o.chain);
                    if (step !== 'pick' && !chains.includes(chain)) setStep('pick');
                    if (step === 'review') setStep('detail');
                  }}
                  className={`min-w-[92px] rounded-lg px-4 py-1.5 text-[13px] font-bold transition ${
                    tab === t ? 'bg-white text-stone-900 shadow-sm dark:bg-white/[0.14] dark:text-white' : 'text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-white'
                  }`}
                >
                  {t === 'deposit' ? 'Deposit' : 'Withdraw'}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-5">
          {isMain ? (tab === 'deposit' ? renderDeposit() : renderWithdraw()) : renderBonusWallet(showWallet as 'rain' | 'bonus')}
          {isMain && onOpenWalletPage && step === 'pick' && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenWalletPage();
              }}
              className="mt-4 w-full text-center text-[12px] font-semibold text-stone-500 underline-offset-2 hover:underline dark:text-stone-400"
            >
              Open the full wallet page
            </button>
          )}
        </div>
      </section>
    </div>,
    document.body
  );
}
