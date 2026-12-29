import { isAdminApp, wantsLoginOnLoad } from './lib/appMode';
import { useSportsbookOpen, useStudioOpen } from './lib/studioOpen';
import { startTransition, useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, BarChart3, Bell, Search, ChevronDown, ExternalLink, Gamepad2, LogOut, Megaphone, Menu, MessageSquare, Moon, Settings, Shield, ShieldCheck, Snowflake, Sun, Swords, Hourglass, Trophy, User, Wallet, X } from 'lucide-react';
import { applyTheme, getStoredTheme, type ThemeMode } from './lib/theme';
import { footerCurrencies } from './lib/footerCurrencies';
import { applyWalletTheme } from './lib/walletTheme';
import {
  apiRequest,
  getSessionToken,
  registerUnauthorizedResumeHandler,
  setSessionToken,
} from './lib/api';
import {
  auth,
  getCurrentFirebaseIdToken,
  signOutFirebase,
  subscribeFirebaseAuth,
  waitForFirebaseAuthReady,
} from './lib/firebase';
import { DEFAULT_SITE_SETTINGS } from './lib/siteSettings';
import {
  registerNotificationServiceWorker,
  sendAdminPhoneNotification,
} from './lib/phoneNotify';
import { soundFX } from './lib/sound';
import type {
  AdminTxRequestAlert,
  BetRecord,
  ChatMessage,
  ClientLudoMatch,
  ClientUser,
  CoinDropRecord,
  DepositCurrencyConfig,
  GameType,
  LudoLobbySummary,
  PromoBannerConfig,
  RainConfig,
  RainRound,
  SiteSettings,
  SupportMessage,
  TransactionRecord,
  TriviaDropRecord,
  TxNotification,
  WagerRaceRecord,
  WalletType,
} from './types';
import { formatUsd } from './components/CryptoIcon';
import { TopWalletBar } from './components/TopWalletBar';
import { CashierSheet } from './components/CashierSheet';
import { VipTransferModal } from './components/VipTransferBanner';
import { ProfileMenu } from './components/ProfileMenu';
import { KycModal, openKyc } from './components/KycModal';
import { ModeratorPanel } from './components/ModeratorPanel';
import { MovableButton } from './components/MovableButton';
import { OxGameWindow } from './components/OxGameWindow';
import { openSportsbook, usePcStatus } from './components/PolygonCasino';
import { useHdSportsStatus } from './lib/hdSportsStatus';
import { ChatEdgeToggle } from './components/ChatEdgeToggle';
import { TxPopup } from './components/TxPopup';
import { AdminAiHeaderButton } from './components/AdminAiChat';
import { AuthModal } from './components/AuthModal';
import { PokerSite } from './components/PokerSite';
import { PokerGame } from './components/games/poker/PokerGame';
import { isPokerHost, sendToPoker, shouldSendToPoker } from './lib/pokerHost';
import { ProvablyFairModal } from './components/ProvablyFairModal';
import { BigWinTicker } from './components/BigWinTicker';
import { ChatSidebar } from './components/ChatSidebar';
import { FloatingLiveStream, LiveBroadcastPill, StreamAreaFrame } from './components/LiveStreamsPanel';
import { bindStreamSocket, handleStreamEvent, setStreamList, setStreamUser, type LiveStreamSummary } from './lib/liveStreamClient';
import { LiveBetsBar } from './components/LiveBetsBar';
import { AppSidebar, type AppSectionId } from './components/AppSidebar';
import { BadgesView } from './components/BadgesView';
import { FuturesTradingPostgres } from './plugins/futures/FuturesTradingPostgres';
import { HomeView } from './components/HomeView';
import { GamesHub } from './components/games/GamesHub';
import MaintenancePage from './components/MaintenancePage';
import { FooterInfoModal, type FooterPageKey } from './components/FooterInfoModal';
import { AegtVerifiedBadge } from './components/AegtVerifiedBadge';
import { GameWindow } from './components/games/GameWindow';
import { FloatingGameWindows, MAX_FLOATING_GAMES } from './components/games/FloatingGameWindows';
import { RainView } from './components/RainView';
import { WalletView } from './components/WalletView';
import { ProfileView, requestProfileTab } from './components/ProfileView';
import { isVipReloadNotification, refreshVipReloads } from './lib/vipReload';
import { SecurityView } from './components/SecurityView';
import { AdminConsoleView } from './components/AdminConsoleView';
import { PlayerAvatar } from './components/PlayerAvatar';
import { NotificationBar, NotificationBell } from './components/NotificationBar';
import { PersonalChatBox } from './components/PersonalChatBox';
import { PlayerCard } from './components/PlayerCard';
import { useFriends } from './components/Friends';
import { openFriendsInbox } from './lib/social';
import { ALL_KIT_EDGES } from './lib/originalsSingleShot';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallPrompt';
import { StartupSplash } from './components/StartupSplash';
import { ThemeStudio, applyUiThemeCss } from './components/ThemeStudio';
import { AddedElements } from './components/AddedElements';
import { buildThemeCss } from './lib/uiTheme';

type SectionId = AppSectionId;

const SECTION_TITLES: Partial<Record<SectionId, string>> = {
  home: 'Casino',
  games: 'Originals',
  rain: 'Hourly Rain & Race',
  futures: 'Futures',
  wallet: 'Wallet',
  profile: 'Profile & VIP',
  security: 'Security',
  badges: 'My badges',
  admin: 'Admin Console',
};

const DEFAULT_RAIN_CONFIG: RainConfig = {
  rewardPercent: 0.3,
  minBalanceUsd: 0.1,
  maxClaimUsd: 1,
  dropIntervalMinutes: 60,
  claimWindowMinutes: 5,
  payoutCurrency: 'USDT',
  autoRainEnabled: true,
  wagerRainEnabled: true,
  wagerRainPotUsd: 5,
  wagerRainMinWagerUsd: 1000,
  wagerRainMinOdd: 1.2,
  wagerRainLookbackDays: 7,
  wagerRainIntervalMinutes: 60,
  wagerRainJoinWindowMinutes: 5,
  rates: { USDT: 1 },
  gameHouseEdges: {
    ludo: 2,
    poker: 0,
    originals_dice: 1,
    ...ALL_KIT_EDGES,
  },
};

function buildUserNotificationsFromTxs(txs: TransactionRecord[]): TxNotification[] {
  return txs
    .filter((t) => (t.type === 'deposit' || t.type === 'withdrawal') && t.status)
    .slice(0, 15)
    .map((t) => {
      const actionLabel = t.type === 'deposit' ? 'Deposit' : 'Withdrawal';
      const statusLabel =
        t.status === 'approved'
          ? 'approved'
          : t.status === 'rejected'
            ? 'rejected'
            : 'pending admin review';
      return {
        id: `notif_${t.id}`,
        txId: t.id,
        type: t.type as 'deposit' | 'withdrawal',
        status: t.status!,
        amount: Math.abs(t.amount),
        network: t.network,
        address: t.address,
        txHash: t.txHash,
        adminNote: t.adminNote,
        message: `${actionLabel} of $${Math.abs(t.amount).toFixed(2)} USDT is ${statusLabel}.`,
        createdAt: t.reviewedAt || t.createdAt,
        read: t.status !== 'pending',
      };
    });
}

/** Password-reset link token (?reset=...), read once at load and removed from the address bar. */
const INITIAL_RESET_TOKEN: string | null = (() => {
  try {
    const t = new URLSearchParams(window.location.search).get('reset');
    if (t) window.history.replaceState(null, '', window.location.pathname + window.location.hash);
    return t && t.length < 600 ? t : null;
  } catch {
    return null;
  }
})();

/** Bet lookup link (?bet=...): opens the fairness window on that bet. Read once at load. */
const INITIAL_LOOKUP_BET: string | null = (() => {
  try {
    const qs = new URLSearchParams(window.location.search);
    const id = qs.get('bet');
    if (!id) return null;
    qs.delete('bet');
    const rest = qs.toString();
    window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : '') + window.location.hash);
    return id.length <= 80 ? id : null;
  } catch {
    return null;
  }
})();

export default function App() {
  const [section, setSection] = useState<SectionId>(() => {
    const wanted = new URLSearchParams(window.location.search).get('section');
    return wanted === 'games' || wanted === 'profile' || wanted === 'badges' ? wanted : 'home';
  });
  const [cashierModal, setCashierModal] = useState<{
    open: boolean;
    tab: 'deposit' | 'withdraw';
    currencyId?: string;
    /** Rain and Bonus open their wager progress; everything else opens Main deposit/withdraw. */
    wallet?: WalletType;
  }>({ open: false, tab: 'deposit' });
  const [activeGame, setActiveGame] = useState<GameType>('originals_crash');
  // Open floating game windows, oldest first (last = focused / on top). Max 2.
  const [openedGames, setOpenedGames] = useState<GameType[]>(() => {
    if (typeof window === 'undefined') return [];
    const qs = new URLSearchParams(window.location.search);
    const code = qs.get('poker');
    // The Android poker app opens https://hourdrop.online/?app=poker straight into the poker lobby.
    const mtt = qs.get('mtt');
    return (code && code.trim()) || (mtt && mtt.trim()) || qs.get('app') === 'poker' ? ['poker'] : [];
  });
  const [selectedWallet, setSelectedWallet] = useState<WalletType>(() => {
    // The Android app passes the wallet the player chose for gameplay: ?wallet=main|rain|bonus.
    try {
      const w = new URLSearchParams(window.location.search).get('wallet');
      return w === 'rain' || w === 'bonus' ? w : 'main';
    } catch {
      return 'main';
    }
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 1280
  );
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [mobileQuickMenuOpen, setMobileQuickMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [vipTransferOpen, setVipTransferOpen] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>(() => applyTheme(getStoredTheme()));
  const [winterEffects, setWinterEffects] = useState(false);
  const [user, setUser] = useState<ClientUser | null>(null);
  // Friend requests and unread friend messages, shown on the Chat buttons.
  const friendsWaiting = useFriends(user?.id).waiting;
  const [rainConfig, setRainConfig] = useState<RainConfig>(DEFAULT_RAIN_CONFIG);
  // Game tiles show RTP only once the server's house edges arrive, so they never flash the built-in defaults.
  const houseEdgesLoaded = rainConfig !== DEFAULT_RAIN_CONFIG;
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [promoBanners, setPromoBanners] = useState<PromoBannerConfig[]>([]);
  const [depositCurrencies, setDepositCurrencies] = useState<DepositCurrencyConfig[]>([]);
  const [currentRainRound, setCurrentRainRound] = useState<RainRound | null>(null);
  const [nextRainAt, setNextRainAt] = useState<number>(Date.now() + 60 * 60_000);
  const [rainHistory, setRainHistory] = useState<RainRound[]>([]);
  const [currentWagerRainRound, setCurrentWagerRainRound] = useState<RainRound | null>(null);
  const [nextWagerRainAt, setNextWagerRainAt] = useState<number>(Date.now() + 60 * 60_000);
  const [wagerRainHistory, setWagerRainHistory] = useState<RainRound[]>([]);
  const [wagerRaces, setWagerRaces] = useState<WagerRaceRecord[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [pinnedChatMessage, setPinnedChatMessage] = useState<ChatMessage | null>(null);
  const [coinDrops, setCoinDrops] = useState<CoinDropRecord[]>([]);
  const [triviaDrops, setTriviaDrops] = useState<TriviaDropRecord[]>([]);
  const [ludoLobbies, setLudoLobbies] = useState<LudoLobbySummary[]>([]);
  const [pokerRefreshTick, setPokerRefreshTick] = useState(0);
  const [initialPokerJoinCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const code = new URLSearchParams(window.location.search).get('poker');
    return code ? code.trim() : null;
  });
  const [latestLudoMatch, setLatestLudoMatch] = useState<ClientLudoMatch | null>(null);
  const [recentBets, setRecentBets] = useState<BetRecord[]>([]);
  const [onlineCount, setOnlineCount] = useState<number>(1);

  const [footerPage, setFooterPage] = useState<FooterPageKey | null>(null);
  const [appDownloadable, setAppDownloadable] = useState(false);
  const studioOpen = useStudioOpen();
  const sportsbookOpen = useSportsbookOpen();
  // The side panels stick under the header, so they must use the header's real height (it changes with the
  // ticker, the wallet row and window size). A fixed number left a gap, or hid the top of the panel.
  useEffect(() => {
    const header = document.querySelector<HTMLElement>('[data-hd="header"]');
    if (!header) return;
    const apply = () => document.documentElement.style.setProperty('--hd-header-h', `${Math.round(header.getBoundingClientRect().height)}px`);
    apply();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(apply) : null;
    ro?.observe(header);
    window.addEventListener('resize', apply);
    return () => { ro?.disconnect(); window.removeEventListener('resize', apply); };
  }, [user, section]);

  useEffect(() => {
    fetch('/api/app/release')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setAppDownloadable(!!d?.available))
      .catch(() => {});
  }, []);
  const [resetToken, setResetToken] = useState<string | null>(INITIAL_RESET_TOKEN);
  const [authModalOpen, setAuthModalOpen] = useState(() => Boolean(resetToken));
  const [fairnessModalOpen, setFairnessModalOpen] = useState(() => Boolean(INITIAL_LOOKUP_BET));
  const [inspectBet, setInspectBet] = useState<BetRecord | null>(null);
  const [lookupBetId, setLookupBetId] = useState<string | null>(INITIAL_LOOKUP_BET);
  useEffect(() => {
    // A bet id clicked in live bets or chat opens the fairness window on that bet.
    const onLookup = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      if (typeof id !== 'string' || !id) return;
      setInspectBet(null);
      setLookupBetId(id);
      setFairnessModalOpen(true);
    };
    window.addEventListener('hourdrop:lookup-bet', onLookup);
    return () => window.removeEventListener('hourdrop:lookup-bet', onLookup);
  }, []);
  // Polygon Casinos pages: sign in from inside them, and keep the header balance in step with bets made there.
  useEffect(() => {
    const signIn = () => {
      if (!userRef.current) setAuthModalOpen(true);
    };
    const updated = (e: Event) => {
      const next = (e as CustomEvent<ClientUser>).detail;
      if (next && typeof next === 'object' && next.id) setUser((prev) => (prev && prev.id === next.id ? next : prev));
    };
    window.addEventListener('hourdrop:require-auth', signIn);
    window.addEventListener('hourdrop:user-updated', updated);
    return () => {
      window.removeEventListener('hourdrop:require-auth', signIn);
      window.removeEventListener('hourdrop:user-updated', updated);
    };
  }, []);
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [desktopChatOpen, setDesktopChatOpen] = useState(
    () => typeof window === 'undefined' || window.innerWidth >= 1180
  );
  /** Opens the chat panel (side panel on wide screens, sheet on phones) on the Personal tab. */
  const openVipReloads = useCallback(() => {
    requestProfileTab('vip');
    setSection('profile');
    window.setTimeout(() => document.getElementById('hd-vip-reload')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
  }, []);
  const openFriendsChat = useCallback(() => {
    if (window.matchMedia('(min-width: 1024px)').matches) setDesktopChatOpen(true);
    else setMobileChatOpen(true);
    window.setTimeout(openFriendsInbox, 0);
  }, []);
  // "Contact admin" (e.g. on the Loan page) opens the Personal chat on the support box.
  useEffect(() => {
    const contact = () => openFriendsChat();
    window.addEventListener('hourdrop:contact-admin', contact);
    return () => window.removeEventListener('hourdrop:contact-admin', contact);
  }, [openFriendsChat]);
  const [chatRoomOpen, setChatRoomOpen] = useState(false);
  const liveStreamUserId = user?.id ?? null;
  useEffect(() => {
    setStreamUser(liveStreamUserId);
  }, [liveStreamUserId]);
  const [walletRefreshTick, setWalletRefreshTick] = useState(0);
  const [adminQueueTick, setAdminQueueTick] = useState(0);
  const [focusPersonalChatUserId, setFocusPersonalChatUserId] = useState<string | null>(null);
  const [latestSupportMessage, setLatestSupportMessage] = useState<SupportMessage | null>(null);
  const [personalChatOpen, setPersonalChatOpen] = useState(false);
  const requireAuthModal = useCallback(() => setAuthModalOpen(true), []);
  const [focusDetailUserId, setFocusDetailUserId] = useState<string | null>(null);

  const [userNotifications, setUserNotifications] = useState<TxNotification[]>([]);
  const [txPopups, setTxPopups] = useState<TxNotification[]>([]);
  const [adminAlerts, setAdminAlerts] = useState<AdminTxRequestAlert[]>([]);

  // Pull in notifications that arrived while this device was not connected (deposit approved, withdrawal paid...).
  const notifUserId = user?.id;
  useEffect(() => {
    if (!notifUserId) return;
    let live = true;
    const pull = async () => {
      try {
        const res = await apiRequest<{ notifications: (TxNotification & { read?: boolean })[] }>('/api/notifications?limit=30');
        if (!live || !Array.isArray(res?.notifications)) return;
        const list = res.notifications;
        setUserNotifications((prev) => {
          const known = new Set(prev.map((n) => n.id));
          const fresh = list.filter((n) => !known.has(n.id)).map((n) => ({ ...n, read: Boolean(n.read) }));
          return fresh.length ? [...prev, ...fresh].sort((a, b) => b.createdAt - a.createdAt).slice(0, 40) : prev;
        });
        const unseen = list.filter((n) => !n.read && n.status !== 'pending' && Date.now() - n.createdAt < 24 * 60 * 60 * 1000);
        if (unseen.length) {
          setTxPopups((prev) => {
            const have = new Set(prev.map((n) => n.id));
            return [...prev, ...unseen.filter((n) => !have.has(n.id))].slice(-5);
          });
          soundFX.win();
          void apiRequest('/api/notifications/read', { method: 'POST', body: JSON.stringify({ ids: unseen.map((n) => n.id) }) }).catch(() => undefined);
        }
      } catch {
        /* the live socket still works */
      }
    };
    void pull();
    const timer = window.setInterval(() => void pull(), 60000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void pull();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      live = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [notifUserId]);

  useEffect(() => {
    applyWalletTheme(selectedWallet, theme);
  }, [selectedWallet, theme]);

  const [rainToast, setRainToast] = useState<{
    roundId: string;
    rainType?: 'balance' | 'wager';
    estimatedUsd: number;
    estimatedCrypto: number;
    currency: string;
  } | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const serverBootIdRef = useRef<string | null>(null);
  const resumePromiseRef = useRef<Promise<ClientUser | null> | null>(null);
  const explicitSignOutRef = useRef<boolean>(false);
  const userRef = useRef<ClientUser | null>(null);
  // The separate HourDrop Admin app opens the site with ?app=admin: land in the admin console once signed in.
  useEffect(() => {
    if (user?.isAdmin && isAdminApp()) setSection('admin');
  }, [user?.id, user?.isAdmin]);
  // The mobile app's Sign in buttons open the site with ?login=1: show the email/password form right away.
  useEffect(() => {
    if (!wantsLoginOnLoad()) return;
    const t = window.setTimeout(() => {
      if (!userRef.current) setAuthModalOpen(true);
    }, 1500);
    return () => window.clearTimeout(t);
  }, []);
  const themeRef = useRef<ThemeMode>(theme);
  const lastBootstrapAtRef = useRef<number>(0);
  const lastRainRoundSigRef = useRef<string>('');
  const currentRainRoundRef = useRef<RainRound | null>(null);
  const currentWagerRainRoundRef = useRef<RainRound | null>(null);
  const hasWsConnectedOnceRef = useRef<boolean>(false);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !profileMenuRef.current?.contains(event.target)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [profileMenuOpen]);

  useEffect(() => {
    // Player data is server-authoritative; the client no longer mirrors it to Firestore.
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    currentRainRoundRef.current = currentRainRound;
  }, [currentRainRound]);

  useEffect(() => {
    currentWagerRainRoundRef.current = currentWagerRainRound;
  }, [currentWagerRainRound]);

  useEffect(() => {
    document.title = `${siteSettings.siteName || 'HourDrop'} — Provably Fair USDT Casino`;
  }, [siteSettings.siteName]);

  // Site look chosen by the admin (colors, corners, animation). Empty = built-in look.
  useEffect(() => {
    applyUiThemeCss(buildThemeCss(siteSettings.uiTheme));
  }, [siteSettings.uiTheme]);

  const applySiteSettingsFromPayload = useCallback(
    (incoming?: SiteSettings | null, rc?: RainConfig | null) => {
      const next = incoming ?? rc?.siteSettings;
      if (next) {
        setSiteSettings({ ...DEFAULT_SITE_SETTINGS, ...next });
      }
    },
    []
  );

  const handleSetTheme = useCallback((nextTheme: ThemeMode) => {
    const applied = applyTheme(nextTheme);
    setTheme(applied);
    if (userRef.current) {
      void apiRequest('/api/profile/theme', {
        method: 'POST',
        body: JSON.stringify({ theme: applied }),
      }).catch(() => undefined);
    }
  }, []);

  const handleToggleTheme = useCallback(() => {
    const next: ThemeMode = themeRef.current === 'dark' ? 'light' : 'dark';
    handleSetTheme(next);
  }, [handleSetTheme]);

  const showRainJoinedNotification = useCallback(
    (info: {
      roundId: string;
      rainType?: 'balance' | 'wager';
      estimatedUsd: number;
      estimatedCrypto: number;
      currency: string;
    }) => {
      setRainToast(info);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => {
        setRainToast(null);
      }, 6500);
    },
    []
  );

  const syncWebSocketToken = useCallback((token: string | null) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN && token) {
      ws.send(JSON.stringify({ type: 'auth', token }));
    }
  }, []);

  // Automatically restore Firebase Auth session directly against PostgreSQL
  const attemptAutoResume = useCallback(async (): Promise<ClientUser | null> => {
    if (explicitSignOutRef.current) return null;
    if (resumePromiseRef.current) {
      return await resumePromiseRef.current;
    }

    const runResume = async (): Promise<ClientUser | null> => {
      try {
        await waitForFirebaseAuthReady();
        const fbToken = await getCurrentFirebaseIdToken(false);
        if (!fbToken || !auth.currentUser) return null;

        const res = await apiRequest<{
          token: string;
          user: ClientUser;
          transactions?: TransactionRecord[];
        }>('/api/auth/firebase-resume', {
          method: 'POST',
          body: JSON.stringify({ idToken: fbToken }),
        });

        if (res.token && res.user) {
          setSessionToken(res.token);
          setUser(res.user);
          const txs = Array.isArray(res.transactions) ? res.transactions : [];
          setUserNotifications(buildUserNotificationsFromTxs(txs));

          if (res.user.theme && res.user.theme !== themeRef.current) {
            setTheme(applyTheme(res.user.theme));
          }

          syncWebSocketToken(res.token);
          return res.user;
        }
        return null;
      } catch (err) {
        console.error('Firebase session auto-resume failed:', err);
        return null;
      } finally {
        resumePromiseRef.current = null;
      }
    };

    const promise = runResume();
    resumePromiseRef.current = promise;
    return await promise;
  }, [syncWebSocketToken]);

  const loadBootstrap = useCallback(async () => {
    lastBootstrapAtRef.current = Date.now();
    try {
      const res = await apiRequest<{
        user: ClientUser | null;
        rainConfig: RainConfig;
        siteSettings?: SiteSettings;
        promoBanners?: PromoBannerConfig[];
        depositCurrencies?: DepositCurrencyConfig[];
        currentRainRound: RainRound | null;
        nextRainAt: number;
        rainHistory: RainRound[];
        currentWagerRainRound?: RainRound | null;
        nextWagerRainAt?: number;
        wagerRainHistory?: RainRound[];
        wagerRaces?: WagerRaceRecord[];
        chatMessages: ChatMessage[];
        pinnedChatMessage?: ChatMessage | null;
        coinDrops?: CoinDropRecord[];
        triviaDrops?: TriviaDropRecord[];
        ludoLobbies?: LudoLobbySummary[];
        activeLudoMatch?: ClientLudoMatch | null;
        recentBets: BetRecord[];
        onlineCount: number;
        serverBootId?: string;
      }>('/api/bootstrap');

      lastBootstrapAtRef.current = Date.now();
      if (res.serverBootId) {
        serverBootIdRef.current = res.serverBootId;
      }

      if (res.user) {
        setUser(res.user);
        if (res.user.theme && res.user.theme !== themeRef.current) {
          setTheme(applyTheme(res.user.theme));
        }
        void apiRequest<{ transactions: TransactionRecord[] }>('/api/wallet')
          .then((walletRes) => {
            if (Array.isArray(walletRes.transactions)) {
              setUserNotifications((prev) => {
                const existingIds = new Set(prev.map((n) => n.id));
                const derived = buildUserNotificationsFromTxs(walletRes.transactions);
                const merged = [...prev];
                for (const d of derived) {
                  if (!existingIds.has(d.id)) merged.push(d);
                }
                return merged.slice(0, 40);
              });
            }
          })
          .catch(() => undefined);
      } else {
        const resumed = await attemptAutoResume();
        if (resumed) {
          const retry = await apiRequest<{
            rainConfig: RainConfig;
            siteSettings?: SiteSettings;
            promoBanners?: PromoBannerConfig[];
            depositCurrencies?: DepositCurrencyConfig[];
            currentRainRound: RainRound | null;
            nextRainAt: number;
            rainHistory: RainRound[];
            currentWagerRainRound?: RainRound | null;
            nextWagerRainAt?: number;
            wagerRainHistory?: RainRound[];
            wagerRaces?: WagerRaceRecord[];
            chatMessages: ChatMessage[];
            pinnedChatMessage?: ChatMessage | null;
            coinDrops?: CoinDropRecord[];
            triviaDrops?: TriviaDropRecord[];
            ludoLobbies?: LudoLobbySummary[];
            activeLudoMatch?: ClientLudoMatch | null;
            recentBets: BetRecord[];
            onlineCount: number;
          }>('/api/bootstrap');
          setRainConfig(retry.rainConfig);
          applySiteSettingsFromPayload(retry.siteSettings, retry.rainConfig);
          if (Array.isArray(retry.promoBanners)) {
            setPromoBanners(retry.promoBanners);
          }
          if (Array.isArray(retry.depositCurrencies)) {
            setDepositCurrencies(retry.depositCurrencies);
          }
          setCurrentRainRound(retry.currentRainRound);
          setNextRainAt(retry.nextRainAt);
          setRainHistory(Array.isArray(retry.rainHistory) ? retry.rainHistory : []);
          if (retry.currentWagerRainRound !== undefined) {
            setCurrentWagerRainRound(retry.currentWagerRainRound);
          }
          if (typeof retry.nextWagerRainAt === 'number') {
            setNextWagerRainAt(retry.nextWagerRainAt);
          }
          if (Array.isArray(retry.wagerRainHistory)) {
            setWagerRainHistory(retry.wagerRainHistory);
          }
          if (Array.isArray(retry.wagerRaces)) {
            setWagerRaces(retry.wagerRaces);
          }
          setChatMessages(Array.isArray(retry.chatMessages) ? retry.chatMessages : []);
          setPinnedChatMessage(retry.pinnedChatMessage || null);
          if (Array.isArray(retry.coinDrops)) {
            setCoinDrops(retry.coinDrops);
          }
          if (Array.isArray(retry.triviaDrops)) {
            setTriviaDrops(retry.triviaDrops);
          }
          if (Array.isArray(retry.ludoLobbies)) {
            setLudoLobbies(retry.ludoLobbies);
          }
          if (retry.activeLudoMatch) {
            setLatestLudoMatch(retry.activeLudoMatch);
          }
          setRecentBets(Array.isArray(retry.recentBets) ? retry.recentBets : []);
          setOnlineCount(retry.onlineCount);
          return;
        }
      }

      setRainConfig(res.rainConfig);
      applySiteSettingsFromPayload(res.siteSettings, res.rainConfig);
      if (Array.isArray(res.promoBanners)) {
        setPromoBanners(res.promoBanners);
      }
      if (Array.isArray(res.depositCurrencies)) {
        setDepositCurrencies(res.depositCurrencies);
      }
      setCurrentRainRound(res.currentRainRound);
      setNextRainAt(res.nextRainAt);
      setRainHistory(Array.isArray(res.rainHistory) ? res.rainHistory : []);
      if (res.currentWagerRainRound !== undefined) {
        setCurrentWagerRainRound(res.currentWagerRainRound);
      }
      if (typeof res.nextWagerRainAt === 'number') {
        setNextWagerRainAt(res.nextWagerRainAt);
      }
      if (Array.isArray(res.wagerRainHistory)) {
        setWagerRainHistory(res.wagerRainHistory);
      }
      if (Array.isArray(res.wagerRaces)) {
        setWagerRaces(res.wagerRaces);
      }
      setChatMessages(Array.isArray(res.chatMessages) ? res.chatMessages : []);
      setPinnedChatMessage(res.pinnedChatMessage || null);
      if (Array.isArray(res.coinDrops)) {
        setCoinDrops(res.coinDrops);
      }
      if (Array.isArray(res.triviaDrops)) {
        setTriviaDrops(res.triviaDrops);
      }
      if (Array.isArray(res.ludoLobbies)) {
        setLudoLobbies(res.ludoLobbies);
      }
      if (res.activeLudoMatch) {
        setLatestLudoMatch(res.activeLudoMatch);
      }
      setRecentBets(Array.isArray(res.recentBets) ? res.recentBets : []);
      setOnlineCount(res.onlineCount);
    } catch (err) {
      console.error('Bootstrap error:', err);
    }
  }, [applySiteSettingsFromPayload, attemptAutoResume]);

  // Only one reload at a time; calls made while it runs are folded into a single follow-up.
  const bootstrapInFlightRef = useRef<Promise<void> | null>(null);
  const bootstrapAgainRef = useRef(false);
  const refreshBootstrap = useCallback((): Promise<void> => {
    if (bootstrapInFlightRef.current) {
      bootstrapAgainRef.current = true;
      return bootstrapInFlightRef.current;
    }
    const run = (async () => {
      do {
        bootstrapAgainRef.current = false;
        await loadBootstrap();
      } while (bootstrapAgainRef.current);
    })().finally(() => {
      bootstrapInFlightRef.current = null;
    });
    bootstrapInFlightRef.current = run;
    return run;
  }, [loadBootstrap]);

  useEffect(() => {
    registerUnauthorizedResumeHandler(async () => {
      if (explicitSignOutRef.current) return false;
      const resumed = await attemptAutoResume();
      return Boolean(resumed);
    });
  }, [attemptAutoResume]);

  useEffect(() => {
    let active = true;
    void registerNotificationServiceWorker();

    const boot = async () => {
      await waitForFirebaseAuthReady();
      if (!active) return;
      await refreshBootstrap();

      if (active && !userRef.current && !explicitSignOutRef.current && auth.currentUser) {
        setTimeout(() => {
          if (active && !userRef.current && !explicitSignOutRef.current) {
            void attemptAutoResume().then((resumed) => {
              if (resumed) void refreshBootstrap();
            });
          }
        }, 1600);
      }
    };
    void boot();

    const unsubscribe = subscribeFirebaseAuth((fbUser) => {
      if (fbUser && !userRef.current && !explicitSignOutRef.current) {
        void attemptAutoResume().then((resumed) => {
          if (resumed) {
            void refreshBootstrap();
          }
        });
      }
    });

    const handleResumeTrigger = () => {
      if (document.visibilityState === 'hidden') return;
      if (!userRef.current && !explicitSignOutRef.current) {
        void attemptAutoResume().then((resumed) => {
          if (resumed) void refreshBootstrap();
        });
      } else if (Date.now() - lastBootstrapAtRef.current >= 15_000) {
        void refreshBootstrap();
      }
    };

    window.addEventListener('online', handleResumeTrigger);
    window.addEventListener('focus', handleResumeTrigger);
    document.addEventListener('visibilitychange', handleResumeTrigger);

    // Periodic safety sync when tab is visible or if a live rain timer crossed endsAt without a WS frame
    const syncGuardTimer = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      const balEnd = currentRainRoundRef.current?.status === 'LIVE' ? currentRainRoundRef.current.endsAt : 0;
      const wgrEnd = currentWagerRainRoundRef.current?.status === 'LIVE' ? currentWagerRainRoundRef.current.endsAt : 0;
      const expiredWaitingRollover =
        (balEnd > 0 && now > balEnd + 3500) || (wgrEnd > 0 && now > wgrEnd + 3500);
      const staleSync = now - lastBootstrapAtRef.current >= (userRef.current ? 15_000 : 60_000);
      if ((expiredWaitingRollover && now - lastBootstrapAtRef.current >= 8_000) || staleSync) {
        void refreshBootstrap();
      }
    }, 5_000);

    return () => {
      active = false;
      unsubscribe();
      clearInterval(syncGuardTimer);
      window.removeEventListener('online', handleResumeTrigger);
      window.removeEventListener('focus', handleResumeTrigger);
      document.removeEventListener('visibilitychange', handleResumeTrigger);
    };
  }, [refreshBootstrap, attemptAutoResume]);

  // WebSocket real-time synchronization
  useEffect(() => {
    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;

    const connect = () => {
      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;
      bindStreamSocket(ws);

      ws.onopen = () => {
        const token = getSessionToken();
        if (token) {
          ws.send(JSON.stringify({ type: 'auth', token }));
        }
        if (hasWsConnectedOnceRef.current) {
          void refreshBootstrap();
        }
        hasWsConnectedOnceRef.current = true;
        if (pingTimer) clearInterval(pingTimer);
        pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25_000);
      };

      ws.onmessage = (evt) => {
        try {
          const payload = JSON.parse(evt.data) as { event: string; data: unknown };
          if (typeof payload.event === 'string' && payload.event.startsWith('stream')) {
            handleStreamEvent(payload.event, payload.data);
            return;
          }
          if (payload.event === 'init') {
            const d = payload.data as {
              onlineCount: number;
              rainConfig: RainConfig;
              siteSettings?: SiteSettings;
              promoBanners?: PromoBannerConfig[];
              depositCurrencies?: DepositCurrencyConfig[];
              currentRainRound: RainRound | null;
              nextRainAt: number;
              rainHistory: RainRound[];
              currentWagerRainRound?: RainRound | null;
              nextWagerRainAt?: number;
              wagerRainHistory?: RainRound[];
              wagerRaces?: WagerRaceRecord[];
              chatMessages: ChatMessage[];
              pinnedChatMessage?: ChatMessage | null;
              coinDrops?: CoinDropRecord[];
              triviaDrops?: TriviaDropRecord[];
              ludoLobbies?: LudoLobbySummary[];
              serverBootId?: string;
              recentBets: BetRecord[];
              liveStreams?: LiveStreamSummary[];
            };
            setStreamList(d.liveStreams);
            const bootChanged =
              Boolean(d.serverBootId) &&
              serverBootIdRef.current !== null &&
              serverBootIdRef.current !== d.serverBootId;
            if (d.serverBootId) {
              serverBootIdRef.current = d.serverBootId;
            }
            if (bootChanged) {
              void refreshBootstrap();
            }

            startTransition(() => setOnlineCount(d.onlineCount));
            setRainConfig(d.rainConfig);
            applySiteSettingsFromPayload(d.siteSettings, d.rainConfig);
            if (Array.isArray(d.promoBanners) && d.promoBanners.length > 0) {
              setPromoBanners(d.promoBanners);
            }
            if (Array.isArray(d.depositCurrencies) && d.depositCurrencies.length > 0) {
              setDepositCurrencies(d.depositCurrencies);
            }
            setCurrentRainRound(d.currentRainRound);
            setNextRainAt(d.nextRainAt);
            setRainHistory(Array.isArray(d.rainHistory) ? d.rainHistory : []);
            if (d.currentWagerRainRound !== undefined) {
              setCurrentWagerRainRound(d.currentWagerRainRound);
            }
            if (typeof d.nextWagerRainAt === 'number') {
              setNextWagerRainAt(d.nextWagerRainAt);
            }
            if (Array.isArray(d.wagerRainHistory)) {
              setWagerRainHistory(d.wagerRainHistory);
            }
            if (Array.isArray(d.wagerRaces)) {
              setWagerRaces(d.wagerRaces);
            }
            setChatMessages(Array.isArray(d.chatMessages) ? d.chatMessages : []);
            setPinnedChatMessage(d.pinnedChatMessage || null);
            if (Array.isArray(d.coinDrops)) {
              setCoinDrops(d.coinDrops);
            }
            if (Array.isArray(d.triviaDrops)) {
              setTriviaDrops(d.triviaDrops);
            }
            if (Array.isArray(d.ludoLobbies)) {
              setLudoLobbies(d.ludoLobbies);
            }
            setRecentBets(Array.isArray(d.recentBets) ? d.recentBets : []);
          } else if (payload.event === 'presence:count') {
            const d = payload.data as { onlineCount: number };
            setOnlineCount(d.onlineCount);
          } else if (payload.event === 'chat:message') {
            const msg = payload.data as ChatMessage;
            startTransition(() => {
              setChatMessages((prev) =>
                prev.some((m) => m.id === msg.id) ? prev : [...prev.slice(-149), msg]
              );
            });
          } else if (payload.event === 'chat:pin') {
            const d = payload.data as { pinnedMessage: ChatMessage | null };
            setPinnedChatMessage(d.pinnedMessage || null);
          } else if (payload.event === 'chat:remove') {
            const d = payload.data as { messageId: string; pinnedMessage: ChatMessage | null };
            setChatMessages((prev) => prev.filter((m) => m.id !== d.messageId));
            setPinnedChatMessage(d.pinnedMessage || null);
          } else if (payload.event === 'chat:cleared') {
            setChatMessages([]);
            setPinnedChatMessage(null);
          } else if (payload.event === 'coindrop:updated') {
            if (Array.isArray(payload.data)) {
              setCoinDrops(payload.data as CoinDropRecord[]);
            }
          } else if (payload.event === 'trivia:updated') {
            if (Array.isArray(payload.data)) {
              setTriviaDrops(payload.data as TriviaDropRecord[]);
            }
          } else if (payload.event === 'wager_race:updated') {
            if (Array.isArray(payload.data)) {
              setWagerRaces(payload.data as WagerRaceRecord[]);
            }
          } else if (payload.event === 'ludo:lobbies') {
            if (Array.isArray(payload.data)) {
              setLudoLobbies(payload.data as LudoLobbySummary[]);
            }
          } else if (payload.event === 'ludo:match') {
            if (payload.data && typeof payload.data === 'object') {
              setLatestLudoMatch(payload.data as ClientLudoMatch);
            }
          } else if (payload.event === 'poker:lobbies' || payload.event === 'poker:table') {
            setPokerRefreshTick((t) => t + 1);
          } else if (payload.event === 'duels:update') {
            window.dispatchEvent(new CustomEvent('duels:update', { detail: payload.data }));
          } else if (payload.event === 'games:updated') {
            window.dispatchEvent(new CustomEvent('chatgames:list', { detail: payload.data }));
          } else if (payload.event === 'games:result') {
            const d = payload.data as { messageId: string; meta: Record<string, unknown> };
            setChatMessages((prev) => prev.map((m) => (m.id === d.messageId ? { ...m, meta: d.meta } : m)));
          } else if (payload.event === 'admin-rain:state') {
            window.dispatchEvent(new CustomEvent('admin-rain:state', { detail: payload.data }));
          } else if (payload.event === 'rain-rules:updated') {
            window.dispatchEvent(new CustomEvent('rain-rules:updated'));
          } else if (payload.event === 'social:update') {
            window.dispatchEvent(new Event('social:update'));
          } else if (payload.event === 'badges:update') {
            window.dispatchEvent(new Event('badges:update'));
          } else if (payload.event === 'badge-info:update') {
            window.dispatchEvent(new Event('badge-info:update'));
          } else if (payload.event === 'support:remove') {
            // Drop the cached newest message so no screen adds a deleted one back.
            setLatestSupportMessage(null);
            window.dispatchEvent(new Event('support:remove'));
          } else if (payload.event === 'support:message') {
            const msg = payload.data as SupportMessage;
            setLatestSupportMessage(msg);
          } else if (payload.event === 'tx:notification') {
            const notif = payload.data as TxNotification;
            if (isVipReloadNotification(notif.id)) refreshVipReloads();
            if ((notif.type === 'deposit' || notif.type === 'withdrawal' || notif.type === 'admin' || notif.type === 'tip') && notif.status !== 'pending') {
              setTxPopups((prev) => (prev.some((n) => n.id === notif.id) ? prev : [...prev, notif].slice(-5)));
              soundFX.win();
            }
            setUserNotifications((prev) =>
              prev.some((n) => n.id === notif.id)
                ? prev
                : [{ ...notif, read: false }, ...prev.slice(0, 39)]
            );
          } else if (payload.event === 'admin:tx_request') {
            const alert = payload.data as AdminTxRequestAlert;
            setAdminAlerts((prev) =>
              prev.some((a) => a.id === alert.id)
                ? prev
                : [{ ...alert, read: false }, ...prev.slice(0, 39)]
            );
            setAdminQueueTick((t) => t + 1);
            if (userRef.current?.isAdmin) {
              soundFX.rain();
              const actionLabel = alert.type === 'deposit' ? 'Deposit' : 'Withdrawal';
              void sendAdminPhoneNotification({
                title: `New ${actionLabel} Request ($${alert.amount.toFixed(2)} USDT)`,
                body: `${alert.username} requested a ${actionLabel.toLowerCase()} of $${alert.amount.toFixed(2)} USDT${alert.network ? ` (${alert.network})` : ''}. Tap to review in Admin Console.`,
                tag: `valence-tx-${alert.txId}`,
              });
            }
          } else if (payload.event === 'bet:new') {
            const bet = payload.data as BetRecord;
            startTransition(() => {
              setRecentBets((prev) =>
                prev.some((b) => b.id === bet.id) ? prev : [bet, ...prev.slice(0, 49)]
              );
            });
          } else if (payload.event === 'rain:state') {
            const d = payload.data as {
              rainConfig: RainConfig;
              siteSettings?: SiteSettings;
              currentRainRound: RainRound | null;
              nextRainAt: number;
              rainHistory: RainRound[];
              currentWagerRainRound?: RainRound | null;
              nextWagerRainAt?: number;
              wagerRainHistory?: RainRound[];
            };
            setRainConfig(d.rainConfig);
            applySiteSettingsFromPayload(d.siteSettings, d.rainConfig);
            setCurrentRainRound(d.currentRainRound);
            setNextRainAt(d.nextRainAt);
            setRainHistory(d.rainHistory);
            if (d.currentWagerRainRound !== undefined) {
              setCurrentWagerRainRound(d.currentWagerRainRound);
            }
            if (typeof d.nextWagerRainAt === 'number') {
              setNextWagerRainAt(d.nextWagerRainAt);
            }
            if (Array.isArray(d.wagerRainHistory)) {
              setWagerRainHistory(d.wagerRainHistory);
            }
            const sig = `${d.currentRainRound?.roundId || ''}:${d.currentRainRound?.status || ''}|${d.currentWagerRainRound?.roundId || ''}:${d.currentWagerRainRound?.status || ''}`;
            const roundTransitioned = lastRainRoundSigRef.current !== '' && lastRainRoundSigRef.current !== sig;
            lastRainRoundSigRef.current = sig;
            if (roundTransitioned && (getSessionToken() || userRef.current)) {
              void refreshBootstrap();
            }
          } else if (payload.event === 'promos:updated') {
            if (Array.isArray(payload.data)) {
              setPromoBanners(payload.data as PromoBannerConfig[]);
            }
          } else if (payload.event === 'deposit_currencies:updated') {
            if (Array.isArray(payload.data)) {
              setDepositCurrencies(payload.data as DepositCurrencyConfig[]);
            }
          } else if (payload.event === 'rain:joined') {
            const d = payload.data as {
              roundId: string;
              rainType?: 'balance' | 'wager';
              estimatedUsd: number;
              estimatedCrypto: number;
              currency: string;
            };
            showRainJoinedNotification(d);
          } else if (payload.event === 'wallet:updated') {
            if (getSessionToken() || userRef.current) {
              void refreshBootstrap();
              setWalletRefreshTick((t) => t + 1);
            }
          } else if (payload.event === 'admin:wallet_queue') {
            setAdminQueueTick((t) => t + 1);
          } else if (payload.event === 'profile:updated') {
            const d = payload.data as {
              userId: string;
              username: string;
              avatarUrl: string | null;
            };
            const nextAvatar = d.avatarUrl || undefined;
            setChatMessages((prev) =>
              prev.map((m) =>
                m.userId === d.userId
                  ? {
                      ...m,
                      username: m.isAdmin ? m.username : d.username,
                      avatarUrl: nextAvatar,
                    }
                  : m
              )
            );
            setRecentBets((prev) =>
              prev.map((b) =>
                b.userId === d.userId
                  ? { ...b, username: d.username, avatarUrl: nextAvatar }
                  : b
              )
            );
            setUser((prev) => {
              if (prev && prev.id === d.userId) {
                return { ...prev, username: d.username, avatarUrl: nextAvatar };
              }
              return prev;
            });
          }
        } catch {
          // Ignore malformed WS frames
        }
      };

      ws.onclose = () => {
        if (wsRef.current === ws) bindStreamSocket(null);
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        if (!closed) {
          reconnectTimer = setTimeout(connect, 2000);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (pingTimer) clearInterval(pingTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      wsRef.current?.close();
    };
  }, [applySiteSettingsFromPayload, refreshBootstrap, showRainJoinedNotification]);

  useEffect(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'auth', token: getSessionToken() }));
    }
  }, [user?.id]);

  const handleUserUpdate = useCallback((updated: ClientUser) => {
    setUser(updated);
  }, []);

  const handleAuthenticated = (
    authedUser: ClientUser,
    txs?: TransactionRecord[],
    savedTheme?: ThemeMode
  ) => {
    explicitSignOutRef.current = false;
    setUser(authedUser);
    if (txs && txs.length > 0) {
      setUserNotifications(buildUserNotificationsFromTxs(txs));
    }
    const targetTheme = savedTheme || authedUser.theme;
    if (targetTheme) {
      setTheme(applyTheme(targetTheme));
    }
    if (authedUser.isAdmin) {
      setSection('admin');
    }
  };

  const handleLogout = async () => {
    explicitSignOutRef.current = true;
    await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    setSessionToken(null);
    setUser(null);
    setUserNotifications([]);
    setAdminAlerts([]);
    if (section === 'admin') {
      setSection('home');
    }
    await signOutFirebase();
  };

  const handleBetCompleted = (bet: BetRecord) => {
    setRecentBets((prev) => (prev.some((b) => b.id === bet.id) ? prev : [bet, ...prev.slice(0, 49)]));
  };

  const handleLaunchGame = useCallback((game: GameType) => {
    setActiveGame(game);
    setOpenedGames((prev) => {
      if (prev[prev.length - 1] === game) return prev;
      return [...prev.filter((g) => g !== game), game].slice(-MAX_FLOATING_GAMES);
    });
  }, []);

  // Every poker button, promo and invite link ends up opening the poker window, so redirect from here.
  useEffect(() => {
    // Admin signs in with Google, which the poker address does not offer, so admin stays here.
    if (!shouldSendToPoker || user?.isAdmin || !openedGames.includes('poker')) return;
    setOpenedGames((prev) => prev.filter((g) => g !== 'poker'));
    sendToPoker();
  }, [openedGames, user?.isAdmin]);

  // The native app opens one game with ?game=<id> (e.g. originals_crash, poker, ludo) once the player is signed in.
  const deepLinkedGameRef = useRef(false);
  useEffect(() => {
    if (!user || deepLinkedGameRef.current) return;
    const wanted = new URLSearchParams(window.location.search).get('game');
    if (!wanted || !/^(ludo|poker|originals_[a-z_]+)$/.test(wanted)) return;
    deepLinkedGameRef.current = true;
    setSection('games');
    handleLaunchGame(wanted as GameType);
  }, [user, handleLaunchGame]);

  // studio.hourdrop.online sends players here with ?connect=studio to play with their HourDrop wallet.
  const studioConnectRef = useRef(false);
  useEffect(() => {
    if (studioConnectRef.current) return;
    if (new URLSearchParams(window.location.search).get('connect') !== 'studio') return;
    if (!user) {
      const t = window.setTimeout(() => {
        if (!userRef.current) setAuthModalOpen(true);
      }, 1500);
      return () => window.clearTimeout(t);
    }
    studioConnectRef.current = true;
    apiRequest<{ url: string }>('/api/studio/launch', { method: 'POST' })
      .then((r) => window.location.replace(r.url))
      .catch((e) => alert(e instanceof Error ? e.message : 'Could not open the studio.'));
  }, [user]);

  // The native app can also open a lobby with ?open=original|pvp|studio.
  const deepLinkedZoneRef = useRef(false);
  useEffect(() => {
    if (!user || deepLinkedZoneRef.current) return;
    const zone = new URLSearchParams(window.location.search).get('open');
    if (zone !== 'original' && zone !== 'pvp' && zone !== 'studio' && zone !== 'casino' && zone !== 'sports') return;
    deepLinkedZoneRef.current = true;
    setSection('home');
  }, [user]);

  const focusGameWindow = useCallback((game: GameType) => {
    setOpenedGames((prev) =>
      prev[prev.length - 1] === game ? prev : [...prev.filter((g) => g !== game), game]
    );
  }, []);

  const closeGameWindow = useCallback((game: GameType) => {
    setOpenedGames((prev) => prev.filter((g) => g !== game));
  }, []);

  const openCashierModal = useCallback(
    (tab: 'deposit' | 'withdraw' = 'deposit', currencyId?: string, wallet: WalletType = 'main') => {
      setCashierModal({ open: true, tab, currencyId, wallet });
    },
    []
  );

  const closeCashierModal = useCallback(() => {
    setCashierModal((prev) => ({ ...prev, open: false }));
  }, []);

  // The header wallet button opens the cashier for whichever wallet is picked.
  const handleOpenWalletCashier = (tab?: 'deposit' | 'withdraw') => {
    openCashierModal(tab ?? 'deposit', undefined, selectedWallet);
  };

  const selectMobileQuickMenuItem = (
    destination: 'wallet' | 'profile' | 'originals' | 'pvp' | 'studio' | 'search'
  ) => {
    setMobileQuickMenuOpen(false);
    if (destination === 'search') {
      openGameSearch();
      return;
    }
    if (destination === 'studio') {
      setSection('home');
      window.setTimeout(() => window.dispatchEvent(new CustomEvent('hourdrop:open-category', { detail: 'studio' })), 60);
      return;
    }
    if (destination === 'pvp') {
      setActiveGame('ludo');
      setSection('games');
      return;
    }
    setSection(destination === 'originals' ? 'games' : destination);
  };

  const pcStatus = usePcStatus();
  const hdSports = useHdSportsStatus();
  // Sports shows when either sportsbook is on: HourDrop's own, or Polygon Casinos'
  const sportsTabOn = Boolean(hdSports?.enabled || (pcStatus?.configured && (pcStatus.sports || user?.isAdmin)));

  const openGameSearch = () => {
    setMobileQuickMenuOpen(false);
    setSection('home');
    window.setTimeout(() => {
      const el = document.getElementById('hd-game-search') as HTMLInputElement | null;
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el?.focus({ preventScroll: true });
    }, 150);
  };

  const mobileQuickMenuItems: {
    id: 'wallet' | 'profile' | 'originals' | 'pvp' | 'studio' | 'search';
    label: string;
    Icon: typeof Wallet;
  }[] = [
    { id: 'wallet', label: 'Wallet', Icon: Wallet },
    { id: 'profile', label: 'Profile', Icon: User },
    { id: 'originals', label: 'Originals', Icon: Gamepad2 },
    { id: 'pvp', label: 'PvP', Icon: Swords },
    { id: 'studio', label: 'Studio', Icon: Hourglass },
    // With Sports in the bottom bar, Search moves here
    ...(sportsTabOn ? [{ id: 'search' as const, label: 'Search', Icon: Search }] : []),
  ];

  const liveWagerRacesCount = wagerRaces.filter((r) => r.status === 'LIVE').length;
  const liveRainWindowOpen = Boolean(
    (currentRainRound && currentRainRound.status === 'LIVE') ||
      (currentWagerRainRound && currentWagerRainRound.status === 'LIVE')
  );

  if (isPokerHost) {
    return (
      <PokerSite
        user={user}
        onSignIn={() => setAuthModalOpen(true)}
        onLogout={() => void handleLogout()}
        onCashier={openCashierModal}
        modals={
          <>
            {user && (
              <CashierSheet
                mainOnly
                open={cashierModal.open}
                onClose={closeCashierModal}
                user={user}
                siteSettings={siteSettings}
                depositCurrencies={depositCurrencies}
                initialTab={cashierModal.tab}
                initialCurrencyId={cashierModal.currencyId}
                onUserUpdate={handleUserUpdate}
                onWalletUpdated={() => setWalletRefreshTick((tick) => tick + 1)}
              />
            )}
            <AuthModal
              open={authModalOpen}
              onClose={() => {
                setAuthModalOpen(false);
                setResetToken(null);
              }}
              onAuthenticated={handleAuthenticated}
              resetToken={resetToken}
              onResetFinished={() => setResetToken(null)}
              registrationsOpen={siteSettings.registrationsOpen}
              siteName={siteSettings.siteName}
            />
          </>
        }
      >
        <PokerGame
          user={user}
          pokerRefreshTick={pokerRefreshTick}
          initialJoinCode={initialPokerJoinCode}
          onUserUpdate={handleUserUpdate}
          onRequireAuth={() => setAuthModalOpen(true)}
        />
      </PokerSite>
    );
  }

  return (
    <div className="min-h-dvh w-full max-w-full overflow-x-clip bg-[var(--valence-bg)] dark:bg-night-950 text-stone-900 dark:text-stone-100 flex flex-col transition-colors duration-200">
      <StartupSplash siteName={siteSettings.siteName || 'HourDrop'} />
      {winterEffects && (
        <div className="winter-snow" aria-hidden="true">
          {Array.from({ length: 24 }, (_, index) => (
            <span
              key={index}
              style={{
                left: `${(index * 37) % 100}%`,
                animationDelay: `${(index % 8) * -0.8}s`,
                animationDuration: `${7 + (index % 5)}s`,
                fontSize: `${10 + (index % 4) * 4}px`,
              }}
            >
              •
            </span>
          ))}
        </div>
      )}
      <div className="flex flex-1 min-w-0">
      <AppSidebar
        section={section}
        activeGame={activeGame}
        collapsed={sidebarCollapsed}
        mobileOpen={mobileSidebarOpen}
        user={user}
        siteSettings={siteSettings}
        liveWagerRacesCount={liveWagerRacesCount}
        liveRainWindowOpen={liveRainWindowOpen}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        onSelectSection={setSection}
        onSelectGame={handleLaunchGame}
        onOpenFairness={() => {
          setInspectBet(null);
          setFairnessModalOpen(true);
        }}
        onOpenSupport={() => setPersonalChatOpen(true)}
        onOpenVipTransfer={() => (user ? setVipTransferOpen(true) : setAuthModalOpen(true))}
        onRequireAuth={() => setAuthModalOpen(true)}
      />
      <div className="flex flex-1 min-w-0 flex-col">
      <header data-hd="header" className="hd-header sticky top-0 z-40">
        <div className="h-16 px-3 sm:px-5 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className={`${user ? 'hidden' : 'md:hidden'} hd-icon-btn !px-0`}
              aria-label="Open navigation sidebar"
            >
              <Menu className="w-[1.1rem] h-[1.1rem]" />
            </button>
            <button
              type="button"
              onClick={() => setSection('home')}
              className="md:hidden flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span className="hd-logo-mark !h-9 !w-9">
                <img
                  src="/assets/aistudio/1797083378671_bf045f2e.jpg"
                  alt={`${siteSettings.siteName || 'HourDrop'} logo`}
                  decoding="async"
                  className="w-full h-full object-cover scale-[1.12]"
                />
              </span>
              {/* Signed-in phones also show the bell and profile, so the wordmark stays hidden there. */}
              <span className={`hd-wordmark text-lg hidden ${user ? 'md:inline' : 'min-[380px]:inline'}`}>{siteSettings.siteName || 'HourDrop'}</span>
            </button>
            <div className="hidden md:block hd-wordmark text-xl truncate">{SECTION_TITLES[section] ?? 'HourDrop'}</div>
            {/* Signed-in phones keep the header clear; the AEGT badge stays in the footer. */}
            <span className={user ? 'hidden md:contents' : 'contents'}>
              <AegtVerifiedBadge size="compact" />
            </span>
          </div>

          {user && (
            <div className="xl:hidden flex min-w-0 flex-1 justify-end md:flex-none">
              <div className="min-w-0 w-full max-w-[15.5rem]">
                <TopWalletBar
                  user={user}
                  selectedWallet={selectedWallet}
                  onSelectWallet={setSelectedWallet}
                  onOpenWallet={handleOpenWalletCashier}
                  onGoToWallet={() => setSection('wallet')}
                  compact
                />
              </div>
            </div>
          )}

          {user && (
            <div className="hidden xl:flex items-center justify-center min-w-0">
              <TopWalletBar
                user={user}
                selectedWallet={selectedWallet}
                onSelectWallet={setSelectedWallet}
                onOpenWallet={handleOpenWalletCashier}
                onGoToWallet={() => setSection('wallet')}
              />
            </div>
          )}

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton />

            {user?.isAdmin && <AdminAiHeaderButton />}

            <button type="button" onClick={openGameSearch} className="hd-icon-btn !px-0 hidden sm:inline-flex" aria-label="Search games" title="Search games">
              <Search className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setChatRoomOpen((v) => !v)}
              aria-pressed={chatRoomOpen}
              className="hidden lg:inline-flex hd-icon-btn whitespace-nowrap shrink-0"
              title={chatRoomOpen ? 'Close the chat room' : 'Open the chat room'}
            >
              <MessageSquare className="w-4 h-4" />
              <span>Chat</span>
              <span className="inline-flex items-center gap-1 tabular-nums text-[11px] opacity-80"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />{onlineCount}</span>
              {friendsWaiting > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white font-mono text-[10px] font-bold inline-flex items-center justify-center" title="Friend requests and messages waiting" data-testid="chat-friends-badge">
                  {friendsWaiting > 9 ? '9+' : friendsWaiting}
                </span>
              )}
            </button>

            {user ? (
              <div className="flex items-center gap-1.5 sm:gap-2">
                <NotificationBell
                  isAdmin={user.isAdmin}
                  userNotifications={userNotifications}
                  adminAlerts={adminAlerts}
                  onMarkAllRead={() => {
                    setUserNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
                    setAdminAlerts((prev) => prev.map((a) => ({ ...a, read: true })));
                  }}
                  onGoToWallet={() => setSection('wallet')}
                  onGoToAdmin={() => setSection('admin')}
                  onOpenChat={openFriendsChat}
        onOpenVip={openVipReloads}
                />
                <div className="relative" ref={profileMenuRef}>
                  <button
                    type="button"
                    onClick={() => setProfileMenuOpen((open) => !open)}
                    className="hd-icon-btn !h-11 !pl-1 !pr-1 sm:!pr-2.5 whitespace-nowrap shrink-0"
                    title="Open profile menu"
                    aria-label="Open profile menu"
                    aria-expanded={profileMenuOpen}
                    aria-haspopup="menu"
                  >
                    <PlayerAvatar
                      username={user.username}
                      avatarUrl={user.avatarUrl}
                      size="lg"
                      isAdmin={user.isAdmin}
                    />
                    <span className="hidden sm:inline max-w-[96px] truncate">{user.username}</span>
                    <ChevronDown className="hidden sm:block w-3.5 h-3.5" />
                  </button>
                  {profileMenuOpen && (
                    <ProfileMenu
                      user={user}
                      theme={theme}
                      affiliateEnabled={siteSettings.affiliateEnabled}
                      onClose={() => setProfileMenuOpen(false)}
                      onProfile={() => {
                        requestProfileTab('profile');
                        setSection('profile');
                      }}
                      onCashier={() => openCashierModal('deposit')}
                      onWallet={() => setSection('wallet')}
                      onRewards={openVipReloads}
                      onVip={() => {
                        requestProfileTab('vip');
                        setSection('profile');
                      }}
                      onVerification={openKyc}
                      onSettings={() => {
                        requestProfileTab('more');
                        setSection('profile');
                      }}
                      onStatistics={() => {
                        setSection('profile');
                        requestProfileTab('profile');
                        window.setTimeout(() => document.getElementById('account-statistics')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
                      }}
                      onReferEarn={() => {
                        setSection('wallet');
                        window.setTimeout(() => document.getElementById('affiliate-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 250);
                      }}
                      onFairness={() => {
                        setInspectBet(null);
                        setFairnessModalOpen(true);
                      }}
                      onResponsibleGaming={() => setSection('security')}
                      onLiveSupport={() => setPersonalChatOpen(true)}
                      onToggleTheme={handleToggleTheme}
                      onSignOut={() => void handleLogout()}
                    />
                  )}
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="hd-cta px-4 h-10 text-[13px] whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            )}

          </div>
        </div>

        {!studioOpen && !sportsbookOpen && <BigWinTicker bets={recentBets} />}
      </header>

      {user && (
        <NotificationBar
          isAdmin={user.isAdmin}
          userNotifications={userNotifications}
          adminAlerts={adminAlerts}
          onDismissUserNotification={(id) =>
            setUserNotifications((prev) =>
              prev.map((n) => (n.id === id ? { ...n, read: true } : n))
            )
          }
          onDismissAdminAlert={(id) =>
            setAdminAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, read: true } : a)))
          }
          onClearAll={() => {
            setUserNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
            setAdminAlerts((prev) => prev.map((a) => ({ ...a, read: true })));
          }}
          onGoToWallet={() => setSection('wallet')}
          onGoToAdmin={() => setSection('admin')}
          onOpenChat={openFriendsChat}
        onOpenVip={openVipReloads}
        />
      )}

      {!studioOpen && !sportsbookOpen && section === 'home' && siteSettings.announcementEnabled && siteSettings.announcementText.trim() && (
        <div className="px-3 py-2 sm:px-5">
          <div
            className={`mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-3 rounded-xl border px-3.5 py-2.5 text-xs shadow-sm ${
              siteSettings.announcementTone === 'amber'
                ? 'bg-amber-500/15 border-amber-500/35 text-amber-900 dark:text-amber-200'
                : siteSettings.announcementTone === 'rose'
                  ? 'bg-rose-500/15 border-rose-500/35 text-rose-900 dark:text-rose-200'
                  : siteSettings.announcementTone === 'cyan'
                    ? 'bg-cyan-500/15 border-cyan-500/35 text-cyan-900 dark:text-cyan-200'
                    : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-900 dark:text-emerald-200'
            }`}
          >
            <div className="flex items-center gap-2 font-medium">
              <Megaphone className="w-3.5 h-3.5 shrink-0" />
              <span>{siteSettings.announcementText}</span>
            </div>
            {siteSettings.announcementCtaLabel.trim() &&
              siteSettings.announcementCtaTarget !== 'none' && (
                <button
                  type="button"
                  onClick={() => {
                    if (siteSettings.announcementCtaTarget === 'wallet') setSection('wallet');
                    else if (siteSettings.announcementCtaTarget === 'rain') setSection('rain');
                    else if (siteSettings.announcementCtaTarget === 'games') setSection('games');
                  }}
                  className="rounded-lg bg-slate-900/10 px-2.5 py-1 font-bold text-[11px] cursor-pointer transition-colors hover:bg-slate-900/20 dark:bg-white/10 dark:hover:bg-white/20"
                >
                  {siteSettings.announcementCtaLabel}
                </button>
              )}
          </div>
        </div>
      )}

      <div className="flex-1 flex min-w-0">

        <main data-hd="main" className="flex-1 min-w-0 px-3 pt-4 sm:px-5 lg:px-7 lg:pt-6 pb-28 lg:pb-10 max-w-[1440px] mx-auto w-full flex flex-col justify-between">
          <div>
            {siteSettings.maintenanceMode && !sportsbookOpen && (
              <div className="mb-4 rounded-xl border border-amber-500/50 bg-amber-500/10 px-4 py-3 flex items-start gap-3">
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                <div className="text-xs space-y-0.5">
                  <div className="font-bold text-amber-800 dark:text-amber-300">
                    Scheduled Platform Maintenance
                    {user?.isAdmin && ' — Admin Bypass Active'}
                  </div>
                  <p className="text-amber-900/90 dark:text-amber-200/90">
                    {siteSettings.maintenanceMessage ||
                      'Scheduled maintenance is underway. Wagering and cashier actions may be temporarily paused.'}
                  </p>
                </div>
              </div>
            )}

            {section === 'home' && (
              <HomeView
                user={user}
                siteSettings={siteSettings}
                promoBanners={promoBanners}
                chatMessages={chatMessages}
                pinnedChatMessage={pinnedChatMessage}
                coinDrops={coinDrops}
                triviaDrops={triviaDrops}
                rainConfig={rainConfig}
                houseEdgesLoaded={houseEdgesLoaded}
                currentRainRound={currentRainRound}
                nextRainAt={nextRainAt}
                currentWagerRainRound={currentWagerRainRound}
                nextWagerRainAt={nextWagerRainAt}
                wagerRaces={wagerRaces}
                recentBets={recentBets}
                onNavigateSection={setSection}
                onLaunchGame={handleLaunchGame}
                onOpenChat={() => setMobileChatOpen(true)}
                onRequireAuth={() => setAuthModalOpen(true)}
              />
            )}

            {section === 'games' && (
              <GamesHub
                user={user}
                siteSettings={siteSettings}
                rates={rainConfig.rates}
                gameHouseEdges={rainConfig.gameHouseEdges}
                promoBanners={promoBanners}
                recentBets={recentBets}
                activeGame={activeGame}
                walletType={selectedWallet}
                onWalletTypeChange={setSelectedWallet}
                onSelectGame={setActiveGame}
                onLaunchGame={handleLaunchGame}
                onUserUpdate={handleUserUpdate}
                onBetCompleted={handleBetCompleted}
                onRequireAuth={() => setAuthModalOpen(true)}
                onNavigateSection={setSection}
                onOpenFairness={(bet) => {
                  setInspectBet(bet);
                  setFairnessModalOpen(true);
                }}
              />
            )}

            {section === 'futures' && (
              user ? (
                <FuturesTradingPostgres
                  refreshTick={walletRefreshTick}
                  onWalletChanged={() => void refreshBootstrap()}
                />
              ) : (
                <div className="px-6 py-20 text-center">
                  <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
                    Sign in to trade futures with your Main Wallet.
                  </p>
                  <button
                    type="button"
                    onClick={() => setAuthModalOpen(true)}
                    className="px-4 py-2 rounded-xl text-sm font-semibold bg-amber-500 text-black"
                  >
                    Sign in
                  </button>
                </div>
              )
            )}

            {section === 'rain' && (
              <RainView
                user={user}
                rainConfig={rainConfig}
                currentRainRound={currentRainRound}
                nextRainAt={nextRainAt}
                rainHistory={rainHistory}
                currentWagerRainRound={currentWagerRainRound}
                nextWagerRainAt={nextWagerRainAt}
                wagerRainHistory={wagerRainHistory}
                wagerRaces={wagerRaces}
                onUserUpdate={handleUserUpdate}
                onRoundUpdate={setCurrentRainRound}
                onWagerRoundUpdate={setCurrentWagerRainRound}
                onRainJoined={showRainJoinedNotification}
                onRequireAuth={() => setAuthModalOpen(true)}
                onGoToWallet={() => setSection('wallet')}
                onGoToGames={() => setSection('games')}
              />
            )}

            {section === 'wallet' && (
              <WalletView
                user={user}
                siteSettings={siteSettings}
                depositCurrencies={depositCurrencies}
                selectedWallet={selectedWallet}
                onOpenCashier={openCashierModal}
                onSelectWallet={setSelectedWallet}
                refreshTick={walletRefreshTick}
                onUserUpdate={handleUserUpdate}
                onDepositCurrenciesUpdated={setDepositCurrencies}
                onRequireAuth={() => setAuthModalOpen(true)}
              />
            )}

            {section === 'profile' && (
              <ProfileView
                user={user}
                theme={theme}
                onThemeChange={handleSetTheme}
                onUserUpdate={handleUserUpdate}
                onRequireAuth={() => setAuthModalOpen(true)}
                onOpenFairness={() => {
                  setInspectBet(null);
                  setFairnessModalOpen(true);
                }}
                appBonus={siteSettings.appBonusEnabled ? { amount: siteSettings.appBonusUsdt, mult: siteSettings.appBonusWagerMult } : null}
              />
            )}

            {section === 'badges' && <BadgesView user={user} onRequireAuth={() => setAuthModalOpen(true)} />}

            {section === 'security' && (
              <SecurityView
                user={user}
                onUserUpdate={handleUserUpdate}
                onRequireAuth={() => setAuthModalOpen(true)}
                onOpenFairness={() => {
                  setInspectBet(null);
                  setFairnessModalOpen(true);
                }}
              />
            )}

            {user?.isAdmin && section !== 'admin' && (
              <MovableButton
                storageKey="admin"
                onClick={() => setSection('admin')}
                data-testid="admin-quick-access"
                title="Open Admin Console"
                className="fixed bottom-24 left-3 md:left-[16.5rem] z-40 inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-fuchsia-500/50 bg-white/95 px-3 py-2 text-xs font-bold text-fuchsia-700 shadow-lg backdrop-blur-md transition-colors hover:bg-fuchsia-50 dark:bg-night-900/95 dark:text-fuchsia-300 dark:hover:bg-night-850 lg:bottom-4"
              >
                <Shield className="h-4 w-4" />
                Admin
              </MovableButton>
            )}

            {section === 'admin' && user?.isAdmin && (
              <AdminConsoleView
                queueRefreshTick={adminQueueTick}
                latestSupportMessage={latestSupportMessage}
                focusPersonalChatUserId={focusPersonalChatUserId}
                focusDetailUserId={focusDetailUserId}
                onConsumeFocusDetail={() => setFocusDetailUserId(null)}
                siteSettings={siteSettings}
                onConsumeFocusPersonalChat={() => setFocusPersonalChatUserId(null)}
                onConfigUpdated={setRainConfig}
                onSiteSettingsUpdated={setSiteSettings}
                onPromosUpdated={setPromoBanners}
                onDepositCurrenciesUpdated={setDepositCurrencies}
              />
            )}
          </div>

          <footer className="hd-footer mt-8 pt-8 pb-4 sm:mt-12 sm:pt-10">
            <div className="grid gap-8 sm:grid-cols-2 xl:grid-cols-[1.25fr_0.8fr_0.9fr_1.45fr]">
              <div className="space-y-4">
                <div className="flex items-center gap-2.5">
                  <span className="hd-logo-mark !h-9 !w-9">
                    <img src="/assets/aistudio/1797083378671_bf045f2e.jpg" alt="" className="h-full w-full object-cover" />
                  </span>
                  <span className="hd-wordmark text-lg">{siteSettings.siteName || 'HourDrop'}</span>
                </div>
                <p className="max-w-xs text-sm leading-relaxed">
                  Provably fair originals, live PvP tables and a rain of USDT every hour.
                </p>
                <div className="flex items-center gap-2.5">
                  <div className="inline-flex items-center gap-2 rounded-xl border border-[var(--hd-line)] px-3 py-2">
                    <ShieldCheck className="h-5 w-5 text-emerald-500" aria-hidden="true" />
                    <span className="leading-tight">
                      <strong className="block text-[13px] text-stone-900 dark:text-white">Provably Fair</strong>
                      <span className="block text-[11px]">{siteSettings.siteName || 'HourDrop'} Originals</span>
                    </span>
                  </div>
                  <div className="hd-chip !h-11 !min-w-11 !rounded-full !border-2 !border-rose-500/70 !text-rose-500" aria-label="18 plus">18+</div>
                </div>
              </div>
              <div>
                <h2>Support</h2>
                <button type="button" className="hd-footer-link" onClick={() => setFooterPage('help')}>Help Center</button>
                <button type="button" className="hd-footer-link" onClick={() => setFooterPage('support')}>Live Support</button>
                <button type="button" className="hd-footer-link" onClick={() => setFooterPage('fair')}>Provably Fair</button>
                <button type="button" className="hd-footer-link" onClick={() => setFooterPage('safezone')}>SafeZone</button>
                <button type="button" className="hd-footer-link" onClick={() => setFooterPage('blog')}>Blog</button>
                {appDownloadable && (
                  <a href="/api/app/download/player" className="hd-footer-link font-semibold !text-[var(--wallet-accent)]">Download Android app</a>
                )}
              </div>
              <div>
                <h2>Legal</h2>
                <button type="button" className="hd-footer-link" onClick={() => setFooterPage('terms')}>Terms of Service</button>
                <button type="button" className="hd-footer-link" onClick={() => setFooterPage('privacy')}>Privacy Policy</button>
                <button type="button" className="hd-footer-link" onClick={() => setFooterPage('cookies')}>Cookie Policy</button>
                <button type="button" className="hd-footer-link" onClick={() => setFooterPage('aml')}>AML Policy</button>
                <button type="button" className="hd-footer-link" onClick={() => setFooterPage('responsible')}>Responsible Gaming</button>
              </div>
              <div className="space-y-3">
                <div className="flex items-center gap-3 rounded-2xl border border-[var(--hd-line)] p-3.5">
                  <Snowflake className="h-5 w-5 shrink-0 text-sky-400" aria-hidden="true" />
                  <div className="min-w-0 flex-1 leading-tight">
                    <strong className="block text-[13px] text-stone-900 dark:text-white">Winter effects</strong>
                    <span className="block text-[11px]">Snow on the page for the season.</span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={winterEffects}
                    aria-label="Toggle winter effects"
                    className="hd-switch"
                    onClick={() => setWinterEffects((enabled) => !enabled)}
                  >
                    <span />
                  </button>
                </div>
                <div className="flex items-center gap-3 rounded-2xl border border-[var(--hd-line)] p-3.5" aria-label="Game check">
                  <div className="grid h-10 w-10 shrink-0 grid-cols-3 gap-[3px] rounded-md bg-white p-1" aria-hidden="true">
                    {[1, 0, 1, 0, 1, 1, 1, 0, 1].map((on, i) => (
                      <i key={i} className={on ? 'bg-night-925' : ''} />
                    ))}
                  </div>
                  <div className="min-w-0 leading-tight">
                    <strong className="block text-[13px] text-stone-900 dark:text-white">GameCheck</strong>
                    <span className="block text-[11px]">Click or scan</span>
                    <b className="block text-[11px] font-semibold">Member ID: {siteSettings.siteName?.slice(0, 3).toUpperCase() || 'HD'}-00381</b>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-8 flex flex-col gap-4 border-t border-[var(--hd-line)] pt-6 lg:flex-row lg:items-center lg:justify-between">
              {/* Only what the cashier really takes: the enabled deposit coins and their networks, from the server. */}
              <div className="flex flex-wrap items-center gap-1.5" aria-label="Supported currencies" data-testid="footer-currencies">
                {footerCurrencies(depositCurrencies).map((c) => (
                  <span key={c.symbol} title={`${c.symbol} on ${c.networks.join(', ')}`} className="hd-chip">
                    <b className="font-semibold">{c.symbol}</b>
                    <span className="text-[10px] opacity-75">{c.networks.join(' · ')}</span>
                  </span>
                ))}
              </div>
              <AegtVerifiedBadge className="self-start lg:self-auto" />
            </div>
            <p className="mt-6 text-[11px]">© {new Date().getFullYear()} {siteSettings.siteName || 'HourDrop'}. Play responsibly.</p>
          </footer>
        </main>

        <ChatSidebar
          user={user}
          siteSettings={siteSettings}
          onlineCount={onlineCount}
          messages={chatMessages}
          pinnedMessage={pinnedChatMessage}
          coinDrops={coinDrops}
          triviaDrops={triviaDrops}
          latestSupportMessage={latestSupportMessage}
          rainConfig={rainConfig}
          currentRainRound={currentRainRound}
          nextRainAt={nextRainAt}
          currentWagerRainRound={currentWagerRainRound}
          nextWagerRainAt={nextWagerRainAt}
          onUserUpdate={handleUserUpdate}
          onRoundUpdate={setCurrentRainRound}
          onWagerRoundUpdate={setCurrentWagerRainRound}
          onCoinDropsUpdated={setCoinDrops}
          onTriviaDropsUpdated={setTriviaDrops}
          onRainJoined={showRainJoinedNotification}
          onRequireAuth={() => setAuthModalOpen(true)}
          onGoToWallet={() => {
            setMobileChatOpen(false);
            setChatRoomOpen(false);
            setSection('wallet');
          }}
          onGoToGames={() => {
            setMobileChatOpen(false);
            setChatRoomOpen(false);
            setSection('games');
          }}
          onOpenAdminPersonalChat={(uid) => {
            if (!user?.isAdmin) return;
            setMobileChatOpen(false);
            setChatRoomOpen(false);
            setSection('admin');
            setFocusPersonalChatUserId(uid);
          }}
          mobileOpen={mobileChatOpen}
          onCloseMobile={() => setMobileChatOpen(false)}
          desktopOpen={desktopChatOpen}
          onToggleDesktop={() => setDesktopChatOpen((v) => !v)}
          roomOpen={chatRoomOpen}
          onOpenRoom={() => setChatRoomOpen(true)}
          onCloseRoom={() => setChatRoomOpen(false)}
          onDockRoom={() => {
            setChatRoomOpen(false);
            setDesktopChatOpen(true);
          }}
        />
      </div>
      </div>
      </div>

      {!(siteSettings.maintenanceMode && !user?.isAdmin && !user?.maintenancePass) && (
        <ChatEdgeToggle
          mobileOpen={mobileChatOpen}
          desktopOpen={desktopChatOpen}
          roomOpen={chatRoomOpen}
          hideOnMobile={openedGames.length > 0 && !mobileChatOpen}
          onOpenMobile={() => setMobileChatOpen(true)}
          onCloseMobile={() => setMobileChatOpen(false)}
          onToggleDesktop={() => setDesktopChatOpen((v) => !v)}
        />
      )}
      <LiveBetsBar bets={recentBets} user={user} />
      <LiveBroadcastPill />
      <FloatingLiveStream user={user} />
      <StreamAreaFrame />

      {mobileQuickMenuOpen && (
        <div
          id="mobile-quick-menu"
          className="hd-quick-menu animate-fade-up lg:hidden fixed bottom-[calc(env(safe-area-inset-bottom)+5.25rem)] left-3 right-3 z-50 grid grid-cols-5 gap-1 p-2"
          aria-label="Quick navigation"
        >
          {mobileQuickMenuItems.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => selectMobileQuickMenuItem(id)}
              className="hd-quick-item"
            >
              <Icon aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      )}

      <nav aria-label="Mobile navigation" className="hd-tabbar lg:hidden fixed bottom-0 left-0 right-0 z-40">
        <div className="grid grid-cols-5 items-center px-1">
          <button
            type="button"
            onClick={() => {
              setMobileQuickMenuOpen(false);
              setMobileSidebarOpen(true);
            }}
            aria-label="Open sidebar menu"
            className="hd-tab"
          >
            <Menu aria-hidden="true" />
            <span>Menu</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSection('home');
              window.dispatchEvent(new CustomEvent('hourdrop:open-category', { detail: 'lobby' }));
            }}
            aria-current={section === 'home' ? 'page' : undefined}
            className="hd-tab"
          >
            <Gamepad2 aria-hidden="true" />
            <span>Casino</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileQuickMenuOpen((open) => !open)}
            aria-label="Open quick navigation"
            aria-expanded={mobileQuickMenuOpen}
            aria-controls="mobile-quick-menu"
            className="hd-tab-center"
          >
            <video
              src="/assets/startup-animation.mp4?v=2"
              autoPlay
              muted
              loop
              playsInline
              aria-hidden="true"
              draggable={false}
            />
            <span className="sr-only">Quick navigation</span>
          </button>
          {sportsTabOn ? (
            <button
              type="button"
              onClick={() => {
                setMobileQuickMenuOpen(false);
                setSection('home');
                window.setTimeout(() => openSportsbook(''), 60);
              }}
              className="hd-tab"
              data-testid="tab-sports"
            >
              <Trophy aria-hidden="true" />
              <span>Sports</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={openGameSearch}
              className="hd-tab"
            >
              <Search aria-hidden="true" />
              <span>Search</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setMobileChatOpen(true)}
            className="hd-tab relative"
          >
            <MessageSquare aria-hidden="true" />
            <span>Chat</span>
            {friendsWaiting > 0 && (
              <span className="absolute top-1 right-[calc(50%-1.1rem)] min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white font-mono text-[10px] font-bold flex items-center justify-center" aria-label={`${friendsWaiting} friend requests or messages waiting`} data-testid="tab-friends-badge">
                {friendsWaiting > 9 ? '9+' : friendsWaiting}
              </span>
            )}
          </button>
        </div>
      </nav>

      {rainToast && (
        <div
          className="txp-small fixed left-1/2 z-[121] flex w-[min(92vw,340px)] -translate-x-1/2 items-center gap-2 rounded-xl border border-amber-500/40 bg-white/95 px-2.5 py-2 shadow-xl backdrop-blur-md dark:bg-night-900/95"
          style={{ top: 'calc(env(safe-area-inset-top, 0px) + 10px)' }}
          role="status"
          data-testid="rain-joined-toast"
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300">
            <Bell className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-[11.5px] font-bold text-slate-900 dark:text-white">
              Joined {rainToast.rainType === 'wager' ? 'Wager Rain' : 'Balance Rain'}
            </p>
            <p className="truncate text-[10.5px] text-slate-600 dark:text-mist-300">
              Est.{' '}
              <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">{formatUsd(rainToast.estimatedUsd)}</span>{' '}
              when the timer ends
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRainToast(null)}
            className="shrink-0 cursor-pointer rounded p-0.5 text-slate-400 hover:text-slate-800 dark:hover:text-white"
            aria-label="Dismiss notification"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {siteSettings.maintenanceMode && !user?.isAdmin && !user?.maintenancePass && (
        <MaintenancePage
          siteSettings={siteSettings}
          user={user}
          onSignIn={() => setAuthModalOpen(true)}
        />
      )}

      <FooterInfoModal
        page={footerPage}
        onClose={() => setFooterPage(null)}
        action={
          footerPage === 'help' || footerPage === 'support'
            ? { label: 'Open Live Support chat', onClick: () => setPersonalChatOpen(true) }
            : footerPage === 'fair'
              ? { label: 'Open fairness verifier', onClick: () => setFairnessModalOpen(true) }
              : footerPage === 'safezone'
                ? { label: 'Open security settings', onClick: () => setSection('security') }
                : undefined
        }
      />

      <FloatingGameWindows
        games={siteSettings.maintenanceMode && !user?.isAdmin && !user?.maintenancePass ? [] : openedGames}
        onFocus={focusGameWindow}
        onClose={closeGameWindow}
        renderGame={(openedGameWindow, isTop) => (
        <GameWindow
          embedded
          game={openedGameWindow}
          user={user}
          siteSettings={siteSettings}
          rates={rainConfig.rates}
          gameHouseEdges={rainConfig.gameHouseEdges}
          walletType={selectedWallet}
          ludoLobbies={ludoLobbies}
          latestLudoMatch={latestLudoMatch}
          pokerRefreshTick={pokerRefreshTick}
          initialPokerJoinCode={initialPokerJoinCode}
          disableEscapeClose={!isTop || authModalOpen || fairnessModalOpen}
          onWalletTypeChange={setSelectedWallet}
          onLobbiesUpdated={setLudoLobbies}
          onUserUpdate={handleUserUpdate}
          onBetCompleted={handleBetCompleted}
          onRequireAuth={() => setAuthModalOpen(true)}
          onOpenProvablyFair={(bet) => {
            setInspectBet(bet ?? null);
            setFairnessModalOpen(true);
          }}
          onClose={() => closeGameWindow(openedGameWindow)}
        />
        )}
      />

      <TxPopup
        items={txPopups}
        onDismiss={(id) => setTxPopups((prev) => prev.filter((n) => n.id !== id))}
        onGoToWallet={() => setSection('wallet')}
        onOpenChat={openFriendsChat}
        onOpenVip={openVipReloads}
      />

      {user && vipTransferOpen && (
        <VipTransferModal
          onClose={() => setVipTransferOpen(false)}
          onGoToWallet={() => {
            setVipTransferOpen(false);
            setSection('wallet');
          }}
        />
      )}

      {user && (
        <CashierSheet
          open={cashierModal.open}
          onClose={closeCashierModal}
          user={user}
          siteSettings={siteSettings}
          depositCurrencies={depositCurrencies}
          initialTab={cashierModal.tab}
          initialCurrencyId={cashierModal.currencyId}
          walletType={cashierModal.wallet ?? 'main'}
          onSelectWallet={(w) => {
            setSelectedWallet(w);
            setCashierModal((prev) => ({ ...prev, wallet: w }));
          }}
          onOpenWalletPage={() => setSection('wallet')}
          onUserUpdate={handleUserUpdate}
          onWalletUpdated={() => setWalletRefreshTick((tick) => tick + 1)}
        />
      )}

      {user && <KycModal user={user} onUserUpdate={handleUserUpdate} />}
      {(user?.moderator || user?.support) && <ModeratorPanel key={`${user.moderator}-${user.support}`} moderator={Boolean(user.moderator)} support={Boolean(user.support)} />}

      <AuthModal
        open={authModalOpen}
        onClose={() => {
          setAuthModalOpen(false);
          setResetToken(null);
        }}
        onAuthenticated={handleAuthenticated}
        resetToken={resetToken}
        onResetFinished={() => setResetToken(null)}
        registrationsOpen={siteSettings.registrationsOpen}
        siteName={siteSettings.siteName}
      />

      <AddedElements items={siteSettings.uiTheme?.added} />
      {(user?.isAdmin || user?.dev) && (
        <ThemeStudio saved={siteSettings.uiTheme} onSaved={(s) => setSiteSettings({ ...DEFAULT_SITE_SETTINGS, ...s })} />
      )}

      <OxGameWindow
        user={user}
        hidden={
          (siteSettings.maintenanceMode && !user?.isAdmin && !user?.maintenancePass) ||
          Boolean(siteSettings.disabledGames?.includes('originals_ox'))
        }
        hideLauncher={mobileSidebarOpen}
        onRequireAuth={() => setAuthModalOpen(true)}
        onOpenCashier={() => openCashierModal('deposit')}
        onOpenFairness={() => {
          setInspectBet(null);
          setFairnessModalOpen(true);
        }}
        onUserUpdate={handleUserUpdate}
      />

      <ProvablyFairModal
        open={fairnessModalOpen}
        onClose={() => {
          setFairnessModalOpen(false);
          setLookupBetId(null);
        }}
        user={user}
        onUserUpdate={handleUserUpdate}
        inspectBet={inspectBet}
        onBetsUpdate={setRecentBets}
        lookupId={lookupBetId}
      />

      <PlayerCard
        user={user}
        onRequireAuth={requireAuthModal}
        onUserUpdate={handleUserUpdate}
        onOpenChat={() => {
          if (window.matchMedia('(min-width: 1024px)').matches) setDesktopChatOpen(true);
          else setMobileChatOpen(true);
        }}
        onOpenInAdmin={(uid) => {
          setMobileChatOpen(false);
          setChatRoomOpen(false);
          setSection('admin');
          setFocusDetailUserId(uid);
        }}
      />

      <PersonalChatBox
        user={user}
        latestSupportMessage={latestSupportMessage}
        liveSupportUrl={
          siteSettings.telegramUrl?.startsWith('https://')
            ? siteSettings.telegramUrl
            : 'https://t.me/Hourdrop'
        }
        open={personalChatOpen}
        onOpenChange={setPersonalChatOpen}
        onRequireAuth={() => setAuthModalOpen(true)}
      />

      <OfflineIndicator />
    </div>
  );
}
