import ChatGameCard from './ChatGameCard';
import ChatDuelCard, { rememberDuel, type ClientDuel } from './ChatDuelCard';
import { DUEL_GAMES, DUEL_LIMITS, type DuelGame } from '../../server/chatDuelsCore';
import { FriendChat, FriendList, FriendRequestBanner, useFriends } from './Friends';
import { AdminRainPanel } from './AdminRainPanel';
import { RainJoinNeeds } from './RainJoinNeeds';
import { refreshRainRules, useRainRuleProgress } from '../lib/rainRules';
import { useAdminRain } from '../lib/adminRain';
import { BadgeTags } from './BadgeTags';
import { BadgeIcon } from './BadgeEmblem';
import { supportSenderLabel } from '../lib/badges';

const NO_DEPOSIT_BADGE = ['nodepo'];
import { openPlayer, type FriendRow } from '../lib/social';
import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Bell,
  BellOff,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Coins,
  Copy,
  ExternalLink,
  EyeOff,
  Flame,
  Gift,
  Headphones,
  Menu as MenuIcon,
  HelpCircle,
  Maximize2,
  MessageSquare,
  PanelRight,
  Pin,
  PinOff,
  Send,
  Shield,
  Ticket,
  Trash2,
  Trophy,
  Tv,
  Users,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { soundFX } from '../lib/sound';
import type {
  AdminSupportThread,
  ChatMessage,
  ClientUser,
  CoinDropRecord,
  RainConfig,
  RainRound,
  SiteSettings,
  SupportMessage,
  TriviaDropRecord,
} from '../types';
import { formatCryptoAmount, formatUsd } from './CryptoIcon';
import { PlayerAvatar } from './PlayerAvatar';
import { isSharedBetMeta } from '../lib/betDisplay';
import { SharedBetCard } from './SharedBetCard';
import { SupportImage } from './SupportImage';
import { VipBadge } from './VipBadge';
import { LiveStreamsPanel } from './LiveStreamsPanel';
import { ChatMessageMenu, type ChatMenuItem } from './ChatMessageMenu';
import { useLiveStreams } from '../lib/liveStreamClient';

function canAdminTipUserBase(m: { userId: string }, selfId?: string): boolean {
  return Boolean(m.userId) && m.userId !== 'system' && m.userId !== 'rainbot' && !m.userId.startsWith('bot_') && m.userId !== selfId;
}

interface ChatSidebarProps {
  user: ClientUser | null;
  siteSettings?: SiteSettings;
  onlineCount: number;
  messages: ChatMessage[];
  pinnedMessage?: ChatMessage | null;
  coinDrops?: CoinDropRecord[];
  triviaDrops?: TriviaDropRecord[];
  latestSupportMessage?: SupportMessage | null;
  rainConfig: RainConfig;
  currentRainRound: RainRound | null;
  nextRainAt: number;
  currentWagerRainRound?: RainRound | null;
  nextWagerRainAt?: number;
  onUserUpdate: (u: ClientUser) => void;
  onRoundUpdate: (r: RainRound) => void;
  onWagerRoundUpdate?: (r: RainRound) => void;
  onCoinDropsUpdated?: (drops: CoinDropRecord[]) => void;
  onTriviaDropsUpdated?: (trivias: TriviaDropRecord[]) => void;
  onRainJoined?: (info: {
    roundId: string;
    rainType?: 'balance' | 'wager';
    estimatedUsd: number;
    estimatedCrypto: number;
    currency: string;
  }) => void;
  onRequireAuth: () => void;
  onGoToWallet: () => void;
  onGoToGames?: () => void;
  onOpenAdminPersonalChat?: (userId: string) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  desktopOpen?: boolean;
  onToggleDesktop?: () => void;
  /** The chat room: chat opened mostly full screen with the live streams beside it (desktop). */
  roomOpen?: boolean;
  onOpenRoom?: () => void;
  onCloseRoom?: () => void;
  onDockRoom?: () => void;
}

const RAIN_COLLAPSED_KEY = 'hd.chat.rainCollapsed';

function useIsWide(): boolean {
  const query = '(min-width: 1024px)';
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
}

const USERNAME_COLOR_CLASSES = [
  'text-emerald-700 dark:text-emerald-300',
  'text-amber-700 dark:text-amber-300',
  'text-red-700 dark:text-red-300',
  'text-emerald-600 dark:text-emerald-400',
  'text-amber-600 dark:text-amber-400',
  'text-red-600 dark:text-red-400',
  'text-emerald-700 dark:text-emerald-300',
  'text-amber-700 dark:text-amber-300',
];

const USER_BUBBLE_TINTS = [
  'bg-emerald-500/[0.06] border-emerald-500/20 hover:bg-emerald-500/[0.10] dark:bg-emerald-500/[0.04] dark:border-emerald-500/15 dark:hover:bg-emerald-500/[0.08]',
  'bg-amber-400/[0.06] border-amber-400/25 hover:bg-amber-400/[0.10] dark:bg-amber-400/[0.04] dark:border-amber-400/15 dark:hover:bg-amber-400/[0.08]',
  'bg-red-500/[0.06] border-red-500/20 hover:bg-red-500/[0.10] dark:bg-red-500/[0.04] dark:border-red-500/15 dark:hover:bg-red-500/[0.08]',
  'bg-slate-500/[0.05] border-slate-300/60 hover:bg-slate-500/[0.09] dark:bg-white/[0.025] dark:border-white/[0.08] dark:hover:bg-white/[0.05]',
];

function hashName(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function getUsernameColorClass(name: string): string {
  return USERNAME_COLOR_CLASSES[hashName(name || '?') % USERNAME_COLOR_CLASSES.length];
}

function getUserBubbleTint(name: string): string {
  return USER_BUBBLE_TINTS[hashName(name || '?') % USER_BUBBLE_TINTS.length];
}

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function ChatSidebar({
  user,
  siteSettings,
  onlineCount,
  messages,
  pinnedMessage = null,
  coinDrops = [],
  triviaDrops = [],
  latestSupportMessage = null,
  rainConfig,
  currentRainRound,
  nextRainAt,
  currentWagerRainRound = null,
  nextWagerRainAt = Date.now() + 60 * 60_000,
  onUserUpdate,
  onRoundUpdate,
  onWagerRoundUpdate,
  onCoinDropsUpdated,
  onTriviaDropsUpdated,
  onRainJoined,
  onRequireAuth,
  onGoToWallet,
  onGoToGames,
  onOpenAdminPersonalChat,
  mobileOpen,
  onCloseMobile,
  desktopOpen = true,
  onToggleDesktop,
  roomOpen = false,
  onOpenRoom,
  onCloseRoom,
  onDockRoom,
}: ChatSidebarProps) {
  const safeMessages = Array.isArray(messages)
    ? messages.filter(
        (message) =>
          !(
            message.type === 'rainbot_claim' &&
            typeof message.meta?.roundId === 'string' &&
            typeof message.meta?.userId === 'string'
          )
      )
    : [];
  const safeCoinDrops = Array.isArray(coinDrops) ? coinDrops : [];
  const safeTriviaDrops = Array.isArray(triviaDrops) ? triviaDrops : [];

  const [activeTab, setActiveTab] = useState<'public' | 'support' | 'live'>('public');
  // Personal tab: null shows Support, otherwise a friend's chat.
  const [friendPeer, setFriendPeer] = useState<FriendRow | null>(null);
  const social = useFriends(user?.id);
  useEffect(() => {
    setFriendPeer(null);
    const open = (e: Event) => {
      setFriendPeer((e as CustomEvent<FriendRow>).detail);
      setActiveTab('support');
    };
    const thread = (e: Event) => {
      setFriendPeer(null);
      setActiveTab('support');
      setSelectedAdminUserId(String((e as CustomEvent).detail));
    };
    const inbox = () => {
      setFriendPeer(null);
      setActiveTab('support');
    };
    window.addEventListener('friend:chat', open);
    window.addEventListener('support:thread', thread);
    window.addEventListener('social:open', inbox);
    return () => {
      window.removeEventListener('friend:chat', open);
      window.removeEventListener('support:thread', thread);
      window.removeEventListener('social:open', inbox);
    };
  }, [user?.id]);
  const isWide = useIsWide();
  const liveStreams = useLiveStreams();
  const liveCount = liveStreams.streams.length;
  // In the wide chat room the live streams sit beside the chat, so the Live tab is not needed there.
  const liveBeside = roomOpen && isWide;
  useEffect(() => {
    if (liveBeside && activeTab === 'live') setActiveTab('public');
  }, [liveBeside, activeTab]);
  useEffect(() => {
    if (!roomOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRoom?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [roomOpen, onCloseRoom]);
  const [rainCollapsed, setRainCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem(RAIN_COLLAPSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  // Do not disturb: tags (@name) in chat send no pop-up or notification while it is on. Saved on the account.
  const [dnd, setDnd] = useState(false);
  const [dndBusy, setDndBusy] = useState(false);
  useEffect(() => {
    if (!user) {
      setDnd(false);
      return;
    }
    let live = true;
    apiRequest<{ dnd?: boolean }>('/api/chat/dnd')
      .then((r) => live && setDnd(Boolean(r.dnd)))
      .catch(() => null);
    return () => {
      live = false;
    };
  }, [user?.id]);
  const toggleDnd = async () => {
    if (!user) {
      onRequireAuth?.();
      return;
    }
    const next = !dnd;
    setDnd(next);
    setDndBusy(true);
    try {
      await apiRequest('/api/chat/dnd', { method: 'POST', body: JSON.stringify({ enabled: next }) });
    } catch {
      setDnd(!next);
    } finally {
      setDndBusy(false);
    }
  };
  const toggleRainCollapsed = () => {
    setRainCollapsed((v) => {
      try {
        window.localStorage.setItem(RAIN_COLLAPSED_KEY, v ? '0' : '1');
      } catch {
        // Private mode: keep it for this visit only
      }
      return !v;
    });
  };
  const [rainCardMode, setRainCardMode] = useState<'balance' | 'wager' | 'admin'>('balance');
  // Admin Rain: an extra rain the admin starts by hand. Players see its tile while it runs; the admin always does.
  const adminRound = useAdminRain().current;
  const isAdminRainLive = Boolean(adminRound && adminRound.status === 'LIVE');
  const showAdminRainTile = isAdminRainLive || Boolean(user?.isAdmin);
  const adminRainRoundId = isAdminRainLive ? adminRound!.roundId : null;
  useEffect(() => {
    if (adminRainRoundId) setRainCardMode('admin');
  }, [adminRainRoundId]);
  useEffect(() => {
    if (rainCardMode === 'admin' && !showAdminRainTile) setRainCardMode('balance');
  }, [rainCardMode, showAdminRainTile]);
  const [mobileMounted, setMobileMounted] = useState(mobileOpen);
  const [mobileClosing, setMobileClosing] = useState(false);
  const [desktopMounted, setDesktopMounted] = useState(desktopOpen);
  const [desktopClosing, setDesktopClosing] = useState(false);

  // Public chat state
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [claimFeedback, setClaimFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(
    null
  );
  const [chatError, setChatError] = useState('');
  const [now, setNow] = useState(Date.now());
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [joiningDropId, setJoiningDropId] = useState<string | null>(null);
  const [dropFeedback, setDropFeedback] = useState<
    Record<string, { ok: boolean; msg: string }>
  >({});
  const [triviaInputs, setTriviaInputs] = useState<Record<string, string>>({});
  const [triviaBusyId, setTriviaBusyId] = useState<string | null>(null);
  const [triviaFeedback, setTriviaFeedback] = useState<
    Record<string, { ok: boolean; msg: string }>
  >({});
  const publicFeedRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (mobileOpen) {
      setMobileMounted(true);
      setMobileClosing(false);
      return;
    }
    if (!mobileMounted) return;

    setMobileClosing(true);
    const timer = window.setTimeout(() => setMobileMounted(false), 240);
    return () => window.clearTimeout(timer);
  }, [mobileOpen, mobileMounted]);

  useEffect(() => {
    if (desktopOpen) {
      setDesktopMounted(true);
      setDesktopClosing(false);
      return;
    }
    if (!desktopMounted) return;

    setDesktopClosing(true);
    const timer = window.setTimeout(() => setDesktopMounted(false), 220);
    return () => window.clearTimeout(timer);
  }, [desktopOpen, desktopMounted]);

  // Admin inline tip popover inside chat
  const [tipTarget, setTipTarget] = useState<{ userId: string; username: string } | null>(null);
  const [tipAmount, setTipAmount] = useState('5.00');
  const [tipNote, setTipNote] = useState('');
  const [tipBusy, setTipBusy] = useState(false);
  const [dropOpen, setDropOpen] = useState(false);
  const [dropPot, setDropPot] = useState('5');
  const [dropMax, setDropMax] = useState('5');
  const [dropMins, setDropMins] = useState('2');
  const [dropAnon, setDropAnon] = useState(false);
  // The admin's extra rain join rules (chat activity, deposit, wager) and this player's progress.
  const rainRules = useRainRuleProgress(user?.id);
  const [dropBusy, setDropBusy] = useState(false);
  // Chat menu: Drop, then each duel game in order.
  const [chatMenuOpen, setChatMenuOpen] = useState(false);
  const [duelGame, setDuelGame] = useState<DuelGame | null>(null);
  const [duelStake, setDuelStake] = useState('1');
  const [duelOpponent, setDuelOpponent] = useState('');
  const [duelPick, setDuelPick] = useState(0);
  const [duelBusy, setDuelBusy] = useState(false);
  // Answers to "zyp balance" and the like: shown only to this player, never posted.
  const [privateReplies, setPrivateReplies] = useState<{ id: number; text: string }[]>([]);
  const [modFeedback, setModFeedback] = useState('');

  // Private support chat state
  const [supportMessages, setSupportMessages] = useState<SupportMessage[]>([]);
  const [supportUnread, setSupportUnread] = useState(0);
  const [adminThreads, setAdminThreads] = useState<AdminSupportThread[]>([]);
  const [selectedAdminUserId, setSelectedAdminUserId] = useState<string>('');
  const [supportInput, setSupportInput] = useState('');
  const [supportSending, setSupportSending] = useState(false);
  const [supportError, setSupportError] = useState('');
  const supportFeedRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Opening a tab or a conversation jumps straight to the newest message (the list is still laying out, so repeat
  // once or twice). A new message while reading scrolls smoothly.
  const jumpToBottom = useCallback((feed: HTMLDivElement | null) => {
    if (!feed) return;
    const go = () => { feed.scrollTop = feed.scrollHeight; };
    go();
    requestAnimationFrame(go);
    window.setTimeout(go, 120);
    window.setTimeout(go, 400);
  }, []);

  // The feeds mount again each time chat opens (phone drawer, side panel, chat room), while the tab stays the
  // same, so also jump whenever a feed element appears.
  const setPublicFeed = useCallback((el: HTMLDivElement | null) => {
    publicFeedRef.current = el;
    if (el) jumpToBottom(el);
  }, [jumpToBottom]);
  const setSupportFeed = useCallback((el: HTMLDivElement | null) => {
    supportFeedRef.current = el;
    if (el) jumpToBottom(el);
  }, [jumpToBottom]);

  useEffect(() => {
    if (activeTab === 'public') jumpToBottom(publicFeedRef.current);
  }, [activeTab, jumpToBottom]);

  useEffect(() => {
    if (activeTab === 'support') jumpToBottom(supportFeedRef.current);
  }, [activeTab, selectedAdminUserId, jumpToBottom]);

  useEffect(() => {
    if (activeTab === 'public') {
      const feed = publicFeedRef.current;
      feed?.scrollTo({ top: feed.scrollHeight, behavior: 'smooth' });
    }
  }, [safeMessages.length, activeTab]);

  useEffect(() => {
    if (activeTab === 'support') {
      const feed = supportFeedRef.current;
      feed?.scrollTo({ top: feed.scrollHeight, behavior: 'smooth' });
    }
  }, [supportMessages.length, adminThreads.length, activeTab]);

  // Messages that arrive after the panel opened (the first load) also land at the bottom.
  const firstSupportLoad = useRef(true);
  useEffect(() => {
    if (supportMessages.length > 0 && firstSupportLoad.current) {
      firstSupportLoad.current = false;
      jumpToBottom(supportFeedRef.current);
    }
  }, [supportMessages.length, jumpToBottom]);

  const loadSupportData = useCallback(async () => {
    if (!user) {
      setSupportMessages([]);
      setAdminThreads([]);
      setSupportUnread(0);
      return;
    }
    try {
      if (user.isAdmin) {
        const res = await apiRequest<{ threads?: AdminSupportThread[] }>(
          '/api/admin/support/threads'
        );
        const nextThreads = Array.isArray(res?.threads) ? res.threads : [];
        setAdminThreads(nextThreads);
        const totalUnread = nextThreads.reduce((acc, t) => acc + (t.unreadCount || 0), 0);
        setSupportUnread(totalUnread);
        if (!selectedAdminUserId && nextThreads.length > 0) {
          setSelectedAdminUserId(nextThreads[0].userId);
        }
      } else {
        const res = await apiRequest<{ messages?: SupportMessage[]; unreadCount?: number }>(
          '/api/support/messages'
        );
        setSupportMessages(Array.isArray(res?.messages) ? res.messages : []);
        setSupportUnread(res?.unreadCount || 0);
      }
    } catch {
      // Ignore transient poll errors
    }
  }, [user, selectedAdminUserId]);

  useEffect(() => {
    void loadSupportData();
    const reload = () => void loadSupportData();
    window.addEventListener('support:remove', reload);
    return () => window.removeEventListener('support:remove', reload);
  }, [loadSupportData]);

  // Mark messages read when Support tab is opened
  useEffect(() => {
    if (activeTab !== 'support' || friendPeer || !user) return;
    if (user.isAdmin) {
      if (selectedAdminUserId) {
        void apiRequest(`/api/admin/support/${selectedAdminUserId}/read`, { method: 'POST' })
          .then(() => loadSupportData())
          .catch(() => {});
      }
    } else if (supportUnread > 0) {
      void apiRequest('/api/support/read', { method: 'POST' })
        .then(() => setSupportUnread(0))
        .catch(() => {});
    }
  }, [activeTab, friendPeer, user, selectedAdminUserId, supportUnread, loadSupportData]);

  // Real-time incoming support message via WebSocket prop
  useEffect(() => {
    if (!latestSupportMessage || !user) return;
    if (user.isAdmin) {
      void loadSupportData();
      if (activeTab === 'support' && !friendPeer && selectedAdminUserId === latestSupportMessage.userId) {
        void apiRequest(`/api/admin/support/${latestSupportMessage.userId}/read`, {
          method: 'POST',
        }).catch(() => {});
      }
    } else if (latestSupportMessage.userId === user.id) {
      setSupportMessages((prev) =>
        prev.some((m) => m.id === latestSupportMessage.id)
          ? prev
          : [...prev, latestSupportMessage]
      );
      if (activeTab === 'support' && !friendPeer) {
        void apiRequest('/api/support/read', { method: 'POST' }).catch(() => {});
        setSupportUnread(0);
      } else if (latestSupportMessage.senderRole === 'admin') {
        setSupportUnread((u) => u + 1);
      }
    }
  }, [latestSupportMessage, user, activeTab, friendPeer, selectedAdminUserId, loadSupportData]);

  const isLive = Boolean(
    currentRainRound && currentRainRound.status === 'LIVE' && now < currentRainRound.endsAt
  );
  const msUntilEnd = isLive ? Math.max(0, currentRainRound!.endsAt - now) : 0;
  const joinWindowMinutes = Math.max(
    1,
    Math.min(
      rainConfig.dropIntervalMinutes || 60,
      currentRainRound?.joinWindowMinutes ?? rainConfig.claimWindowMinutes ?? 5
    )
  );
  const joinWindowMs =
    currentRainRound && currentRainRound.endsAt > currentRainRound.startedAt
      ? Math.min(joinWindowMinutes * 60_000, currentRainRound.endsAt - currentRainRound.startedAt)
      : joinWindowMinutes * 60_000;
  const effectiveJoinMins = Math.max(1, Math.round(joinWindowMs / 60_000));
  const inJoinWindow = isLive && msUntilEnd <= joinWindowMs;
  const countdownMs = isLive ? msUntilEnd : Math.max(0, nextRainAt - now);
  const msUntilJoinOpens =
    isLive && !inJoinWindow ? Math.max(0, msUntilEnd - joinWindowMs) : countdownMs;

  // Wager-based rain countdown & window calculations
  const isWagerLive = Boolean(
    currentWagerRainRound &&
      currentWagerRainRound.status === 'LIVE' &&
      now < currentWagerRainRound.endsAt
  );
  const wagerMsUntilEnd = isWagerLive ? Math.max(0, currentWagerRainRound!.endsAt - now) : 0;
  const wagerJoinWindowMinutes = Math.max(
    1,
    Math.min(
      rainConfig.wagerRainIntervalMinutes || 60,
      currentWagerRainRound?.joinWindowMinutes ?? rainConfig.wagerRainJoinWindowMinutes ?? 5
    )
  );
  const wagerJoinWindowMs =
    currentWagerRainRound && currentWagerRainRound.endsAt > currentWagerRainRound.startedAt
      ? Math.min(
          wagerJoinWindowMinutes * 60_000,
          currentWagerRainRound.endsAt - currentWagerRainRound.startedAt
        )
      : wagerJoinWindowMinutes * 60_000;
  const effectiveWagerJoinMins = Math.max(1, Math.round(wagerJoinWindowMs / 60_000));
  const inWagerJoinWindow = isWagerLive && wagerMsUntilEnd <= wagerJoinWindowMs;
  const wagerCountdownMs = isWagerLive ? wagerMsUntilEnd : Math.max(0, nextWagerRainAt - now);
  const wagerMsUntilJoinOpens =
    isWagerLive && !inWagerJoinWindow
      ? Math.max(0, wagerMsUntilEnd - wagerJoinWindowMs)
      : wagerCountdownMs;

  const wagerPotUsd =
    currentWagerRainRound?.wagerPotUsd ?? rainConfig.wagerRainPotUsd ?? 5;
  const wagerMinUsd =
    currentWagerRainRound?.minWagerUsd ?? rainConfig.wagerRainMinWagerUsd ?? 1000;
  const wagerMinOdd =
    currentWagerRainRound?.minOdd ?? rainConfig.wagerRainMinOdd ?? 1.2;
  const wagerLookbackDays =
    currentWagerRainRound?.lookbackDays ?? rainConfig.wagerRainLookbackDays ?? 7;

  const handleJoinRain = async (targetType: 'balance' | 'wager') => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setClaimFeedback(null);
    setClaiming(true);
    try {
      const res = await apiRequest<{
        rainType: 'balance' | 'wager';
        joinedAsBot?: boolean;
        bot?: { id: string; username: string; avatarUrl?: string };
        participantsCount?: number;
        joined: { estimatedUsd: number; estimatedCrypto: number; currency: string };
        user: ClientUser;
        currentRainRound?: RainRound;
        currentWagerRainRound?: RainRound;
      }>('/api/rain/join', {
        method: 'POST',
        body: JSON.stringify({ rainType: targetType }),
      });
      soundFX.rain();
      onUserUpdate(res.user);
      const activeRound =
        targetType === 'wager' ? res.currentWagerRainRound : res.currentRainRound;
      if (targetType === 'wager' && res.currentWagerRainRound) {
        onWagerRoundUpdate?.(res.currentWagerRainRound);
      } else if (res.currentRainRound) {
        onRoundUpdate(res.currentRainRound);
      }
      if (res.joinedAsBot && res.bot) {
        const joinCount = res.participantsCount ?? activeRound?.participants?.length ?? 1;
        setClaimFeedback({
          type: 'ok',
          msg: `Joined ${targetType === 'wager' ? 'Wager' : 'Balance'} Rain as @${
            res.bot.username
          } (${joinCount} joiner${joinCount === 1 ? '' : 's'}). Click Join again for another bot.`,
        });
      } else {
        if (onRainJoined && activeRound) {
          onRainJoined({
            roundId: activeRound.roundId,
            rainType: targetType,
            estimatedUsd: res.joined.estimatedUsd,
            estimatedCrypto: res.joined.estimatedCrypto,
            currency: res.joined.currency,
          });
        }
        setClaimFeedback({
          type: 'ok',
          msg: `Joined ${targetType === 'wager' ? 'Wager' : 'Balance'} Rain (${
            activeRound?.roundId || ''
          })! Est. ${formatUsd(res.joined.estimatedUsd)} (${res.joined.estimatedCrypto} ${
            res.joined.currency
          }) at drop.`,
        });
      }
    } catch (err) {
      void refreshRainRules();
      setClaimFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Unable to join rain.',
      });
    } finally {
      setClaiming(false);
    }
  };

  const handleJoinCoinDrop = async (dropId: string) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setJoiningDropId(dropId);
    setDropFeedback((prev) => ({ ...prev, [dropId]: { ok: true, msg: '' } }));
    try {
      const res = await apiRequest<{
        drop: CoinDropRecord;
        settled: boolean;
        user: ClientUser;
      }>(`/api/chat/coindrops/${dropId}/join`, { method: 'POST' });
      soundFX.rain();
      onUserUpdate(res.user);
      if (res.drop && onCoinDropsUpdated) {
        onCoinDropsUpdated(
          safeCoinDrops.some((d) => d.id === res.drop.id)
            ? safeCoinDrops.map((d) => (d.id === res.drop.id ? res.drop : d))
            : [res.drop, ...safeCoinDrops]
        );
      }
      setDropFeedback((prev) => ({
        ...prev,
        [dropId]: {
          ok: true,
          msg: res.settled
            ? 'Joined and Coin Drop settled! Check your wallet.'
            : 'Joined Coin Drop! Payout credits when timer ends or spots fill.',
        },
      }));
    } catch (err) {
      setDropFeedback((prev) => ({
        ...prev,
        [dropId]: {
          ok: false,
          msg: err instanceof Error ? err.message : 'Unable to join coin drop.',
        },
      }));
    } finally {
      setJoiningDropId(null);
    }
  };

  const handleSubmitTriviaAnswer = async (e: React.FormEvent, triviaId: string) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    const answer = (triviaInputs[triviaId] || '').trim();
    if (!answer) return;
    setTriviaBusyId(triviaId);
    try {
      const res = await apiRequest<{
        correct: boolean;
        alreadyWon?: boolean;
        wonAmountUsdt?: number;
        walletType?: 'main' | 'bonus';
        trivia?: TriviaDropRecord;
        user: ClientUser;
      }>(`/api/chat/trivia/${triviaId}/answer`, {
        method: 'POST',
        body: JSON.stringify({ answer }),
      });
      onUserUpdate(res.user);
      if (res.trivia && onTriviaDropsUpdated) {
        onTriviaDropsUpdated(
          safeTriviaDrops.some((t) => t.id === res.trivia!.id)
            ? safeTriviaDrops.map((t) => (t.id === res.trivia!.id ? res.trivia! : t))
            : [res.trivia, ...safeTriviaDrops]
        );
      }
      if (res.correct) {
        soundFX.rain();
        setTriviaInputs((prev) => ({ ...prev, [triviaId]: '' }));
        setTriviaFeedback((prev) => ({
          ...prev,
          [triviaId]: {
            ok: true,
            msg: `Correct! +$${(res.wonAmountUsdt || 0).toFixed(2)} USDT -> ${
              res.walletType === 'bonus' ? 'Bonus' : 'Main'
            } Wallet`,
          },
        }));
      } else if (res.alreadyWon) {
        setTriviaFeedback((prev) => ({
          ...prev,
          [triviaId]: { ok: true, msg: 'You already won this trivia round!' },
        }));
      } else {
        setTriviaFeedback((prev) => ({
          ...prev,
          [triviaId]: { ok: false, msg: 'Not quite — try again!' },
        }));
      }
    } catch (err) {
      setTriviaFeedback((prev) => ({
        ...prev,
        [triviaId]: {
          ok: false,
          msg: err instanceof Error ? err.message : 'Unable to submit answer.',
        },
      }));
    } finally {
      setTriviaBusyId(null);
    }
  };

  const handleStartDrop = async (e: React.FormEvent) => {
    e.preventDefault();
    setChatError('');
    setDropBusy(true);
    try {
      const res = await apiRequest<{ user?: ClientUser }>('/api/chat/coindrops/create', {
        method: 'POST',
        body: JSON.stringify({ potUsdt: Number(dropPot), maxParticipants: Number(dropMax), durationMinutes: Number(dropMins), anonymous: dropAnon }),
      });
      if (res.user) onUserUpdate(res.user);
      setDropOpen(false);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Could not start the coin drop.');
    } finally {
      setDropBusy(false);
    }
  };

  const handleStartDuel = async () => {
    if (!duelGame) return;
    setChatError('');
    setDuelBusy(true);
    try {
      const game = DUEL_GAMES.find((g) => g.id === duelGame)!;
      const res = await apiRequest<{ duel: ClientDuel; user?: ClientUser }>('/api/chat/duels', {
        method: 'POST',
        body: JSON.stringify({
          game: duelGame,
          stakeUsd: Number(duelStake),
          pick: game.picks.length ? duelPick : undefined,
          opponent: duelOpponent.trim() || undefined,
        }),
      });
      rememberDuel(res.duel);
      if (res.user) onUserUpdate(res.user);
      setDuelGame(null);
      setDuelOpponent('');
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Could not start the duel.');
    } finally {
      setDuelBusy(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!text.trim() || sending) return;
    setChatError('');
    setSending(true);
    try {
      const res = await apiRequest<{
        triviaWon?: { triviaId: string; amountUsdt: number; walletType: 'main' | 'bonus' } | null;
        user?: ClientUser;
        privateReply?: string;
      }>('/api/chat/send', {
        method: 'POST',
        body: JSON.stringify({ text: text.trim() }),
      });
      if (res.privateReply) {
        const reply = res.privateReply;
        setPrivateReplies((prev) => [...prev.slice(-2), { id: Date.now(), text: reply }]);
      }
      if (res.user) {
        onUserUpdate(res.user);
      }
      if (res.triviaWon) {
        soundFX.rain();
      }
      setText('');
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleTogglePin = async (messageId: string, forceUnpin = false) => {
    setModFeedback('');
    try {
      await apiRequest(`/api/admin/chat/${messageId}/pin`, {
        method: 'POST',
        body: JSON.stringify({ unpin: forceUnpin }),
      });
    } catch (err) {
      setModFeedback(err instanceof Error ? err.message : 'Failed to update pin.');
    }
  };

  const handleRemoveMessage = async (messageId: string) => {
    setModFeedback('');
    try {
      await apiRequest(`/api/admin/chat/${messageId}`, { method: 'DELETE' });
    } catch (err) {
      setModFeedback(err instanceof Error ? err.message : 'Failed to remove message.');
    }
  };

  const handleSendQuickTip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tipTarget) return;
    setTipBusy(true);
    setModFeedback('');
    try {
      const res = await apiRequest<{ user?: ClientUser }>(user?.isAdmin ? '/api/admin/tip' : '/api/tips/send', {
        method: 'POST',
        body: JSON.stringify(
          user?.isAdmin
            ? { userId: tipTarget.userId, amountUsdt: Number(tipAmount), note: tipNote.trim() || undefined }
            : { toUserId: tipTarget.userId, amountUsdt: Number(tipAmount), note: tipNote.trim() || undefined }
        ),
      });
      if (res?.user) onUserUpdate(res.user);
      setModFeedback(`Tipped @${tipTarget.username} +$${Number(tipAmount).toFixed(2)} USDT!`);
      setTipTarget(null);
      setTipNote('');
      setTimeout(() => setModFeedback(''), 3500);
    } catch (err) {
      setModFeedback(err instanceof Error ? err.message : 'Tip failed.');
    } finally {
      setTipBusy(false);
    }
  };

  const handleSendSupport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!supportInput.trim() || supportSending) return;
    setSupportError('');
    setSupportSending(true);
    try {
      if (user.isAdmin) {
        if (!selectedAdminUserId) {
          setSupportError('Select a player first.');
          return;
        }
        await apiRequest(`/api/admin/support/${selectedAdminUserId}/reply`, {
          method: 'POST',
          body: JSON.stringify({ text: supportInput.trim() }),
        });
        await loadSupportData();
      } else {
        const res = await apiRequest<{ message: SupportMessage }>('/api/support/send', {
          method: 'POST',
          body: JSON.stringify({ text: supportInput.trim() }),
        });
        setSupportMessages((prev) =>
          prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
        );
      }
      setSupportInput('');
    } catch (err) {
      setSupportError(err instanceof Error ? err.message : 'Failed to send support message.');
    } finally {
      setSupportSending(false);
    }
  };

  const safeAdminThreads = Array.isArray(adminThreads) ? adminThreads : [];
  const safeSupportMessages = Array.isArray(supportMessages) ? supportMessages : [];
  const selectedAdminThread =
    safeAdminThreads.find((t) => t.userId === selectedAdminUserId) || safeAdminThreads[0] || null;
  const activeSupportFeed = user?.isAdmin
    ? Array.isArray(selectedAdminThread?.messages)
      ? selectedAdminThread.messages
      : []
    : safeSupportMessages;

  const content = (
    <aside className="relative isolate flex flex-col h-full bg-[var(--valence-bg)] dark:bg-night-925 border-l border-[var(--wallet-border)] dark:border-night-850 text-[var(--valence-text)] dark:text-mist-50 transition-colors duration-250">
      <div className="holo-layer" aria-hidden="true">
        <div className="holo-grid" />
      </div>
      {/* Header + Public / Support Tabs */}
      <div className="px-3.5 h-12 border-b border-[var(--wallet-border)] dark:border-night-850 bg-[var(--valence-bg)] dark:bg-night-925 flex items-center justify-between gap-2 shrink-0 transition-colors duration-250">
        <div className="flex items-center gap-1 bg-slate-100 dark:bg-night-900 p-1 rounded-lg border border-slate-200 dark:border-[var(--hd-line)] flex-1">
          <button
            type="button"
            onClick={() => setActiveTab('public')}
            className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'public'
                ? 'bg-amber-700/12 text-amber-700 border border-amber-700/35 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/40'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white border border-transparent'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Chat</span>
            <span className="inline-flex items-center gap-0.5 text-[10px] font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
              <Users className="w-3 h-3" />
              {onlineCount}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('support')}
            className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'support'
                ? 'bg-amber-400/15 text-amber-700 dark:text-amber-300 border border-amber-400/40'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white border border-transparent'
            }`}
          >
            <Headphones className="w-3.5 h-3.5" />
            <span>Personal</span>
            {supportUnread + social.waiting > 0 && (
              <span className="min-w-[16px] h-4 px-1 rounded bg-red-600 text-white font-mono text-[10px] font-bold flex items-center justify-center">
                {supportUnread + social.waiting > 9 ? '9+' : supportUnread + social.waiting}
              </span>
            )}
          </button>
          {!liveBeside && (
            <button
              type="button"
              onClick={() => setActiveTab('live')}
              data-testid="chat-live-tab"
              className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'live'
                  ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/40'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white border border-transparent'
              }`}
            >
              <Tv className="w-3.5 h-3.5" />
              <span>Live</span>
              {liveCount > 0 && (
                <span className="min-w-[16px] h-4 px-1 rounded bg-rose-600 text-white font-mono text-[10px] font-bold flex items-center justify-center">
                  {liveCount}
                </span>
              )}
            </button>
          )}
        </div>

        {!roomOpen && onOpenRoom && (
          <button
            type="button"
            onClick={onOpenRoom}
            data-testid="open-chat-room"
            className="hidden lg:inline-flex p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
            aria-label="Open the chat room full screen"
            title="Open the chat room full screen"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        )}
        {roomOpen && onDockRoom && (
          <button
            type="button"
            onClick={onDockRoom}
            className="hidden lg:inline-flex p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
            aria-label="Shrink chat to the side panel"
            title="Shrink chat to the side panel"
          >
            <PanelRight className="w-4 h-4" />
          </button>
        )}

        {(roomOpen ? onCloseRoom : onToggleDesktop) && (
          <button
            type="button"
            onClick={roomOpen ? onCloseRoom : onToggleDesktop}
            className="hidden lg:inline-flex p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
            aria-label={roomOpen ? 'Close the chat room' : 'Hide chat panel'}
            title={roomOpen ? 'Close the chat room' : 'Hide chat panel'}
          >
            <X className="w-4 h-4" />
          </button>
        )}

        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06]"
          aria-label="Close chat"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Rain: the full panel and the slim timer row slide into each other when minimized or opened */}
      <div className={`hd-rain-fold shrink-0 ${rainCollapsed ? 'is-open' : ''}`} aria-hidden={!rainCollapsed} inert={!rainCollapsed} data-testid="rain-fold-collapsed">
        <div className="hd-rain-fold-inner">
        <div className="px-2.5 py-1.5 border-b border-[var(--wallet-border)] dark:border-night-850 bg-[var(--valence-inset)] dark:bg-night-900 shrink-0">
          <button
            type="button"
            onClick={toggleRainCollapsed}
            data-testid="rain-expand"
            aria-expanded="false"
            aria-label="Show the rain panel"
            className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left font-mono text-[11px] tabular-nums hover:bg-slate-200/50 dark:hover:bg-white/[0.04] cursor-pointer"
          >
            <CloudRain className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span className={`truncate ${isLive ? 'font-semibold text-amber-600 dark:text-amber-400' : 'text-slate-600 dark:text-mist-300'}`}>
              Balance {isAdminRainLive ? '' : isLive ? 'ends ' : 'in '}{formatCountdown(countdownMs)}
            </span>
            <span className="text-slate-400 dark:text-mist-500" aria-hidden="true">·</span>
            <span className={`truncate ${isWagerLive ? 'font-semibold text-teal-700 dark:text-[#2EC486]' : 'text-slate-600 dark:text-mist-300'}`}>
              Wager {isAdminRainLive ? '' : isWagerLive ? 'ends ' : 'in '}{formatCountdown(wagerCountdownMs)}
            </span>
            {isAdminRainLive && (
              <>
                <span className="text-slate-400 dark:text-mist-500" aria-hidden="true">·</span>
                <span className="truncate font-semibold text-violet-600 dark:text-violet-400" data-testid="admin-rain-collapsed">Admin {formatCountdown(adminRound!.endsAt - now)}</span>
              </>
            )}
            <ChevronDown className="ml-auto h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-mist-400" aria-hidden="true" />
          </button>
        </div>
        </div>
      </div>
      <div className={`hd-rain-fold shrink-0 ${rainCollapsed ? '' : 'is-open'}`} aria-hidden={rainCollapsed} inert={rainCollapsed} data-testid="rain-fold-full">
        <div className="hd-rain-fold-inner">
      {/* Interactive Dual Claim Airdrop Card (Balance Rain + Wager Rain) */}
      <div className="p-2.5 border-b border-[var(--wallet-border)] dark:border-night-850 bg-[var(--valence-inset)] dark:bg-night-900 shrink-0 transition-colors duration-250">
        <div className="mb-1.5 flex items-center justify-between px-0.5">
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-mist-400">
            <CloudRain className="h-3 w-3" aria-hidden="true" /> Rain
          </span>
          <button
            type="button"
            onClick={toggleRainCollapsed}
            data-testid="rain-collapse"
            aria-expanded="true"
            className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px] font-semibold text-slate-500 hover:bg-slate-200/60 hover:text-slate-900 dark:text-mist-400 dark:hover:bg-white/[0.06] dark:hover:text-white cursor-pointer"
          >
            Minimize <ChevronUp className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
        <div
          className={`rounded-xl p-3 space-y-2.5 border ${
            rainCardMode === 'admin'
              ? 'bg-gradient-to-br from-violet-600/12 via-[var(--valence-surface)] to-[var(--valence-surface)] dark:from-violet-600/14 dark:via-night-900 dark:to-night-900 border-violet-500/35'
              : rainCardMode === 'wager'
              ? 'bg-gradient-to-br from-emerald-600/12 via-slate-100 to-slate-100 dark:from-emerald-600/12 dark:via-night-900 dark:to-night-900 border-emerald-500/35'
              : 'bg-gradient-to-br from-amber-400/12 via-[var(--valence-surface)] to-[var(--valence-surface)] dark:from-amber-400/12 dark:via-night-900 dark:to-night-900 border-amber-400/35'
          }`}
        >
          {/* Dual hourly rain dock: Balance Rain + Wager Rain side by side */}
          <div className={`grid gap-2 ${showAdminRainTile ? 'grid-cols-3' : 'grid-cols-2'}`}>
            {(['balance', 'wager'] as const).map((mode) => {
              const isBal = mode === 'balance';
              const selected = rainCardMode === mode;
              const live = isBal ? isLive : isWagerLive;
              const ms = isBal ? countdownMs : wagerCountdownMs;
              const intervalMs =
                Math.max(1, (isBal ? rainConfig.dropIntervalMinutes : rainConfig.wagerRainIntervalMinutes) || 60) *
                60000;
              const progress = Math.max(0, Math.min(100, 100 - (ms / intervalMs) * 100));
              const joined = isBal ? user?.joinedThisRound : user?.joinedWagerRound;
              const accent = isBal ? 'text-amber-700 dark:text-amber-500' : 'text-teal-700 dark:text-[#2EC486]';
              const bar = isBal ? 'bg-amber-600 dark:bg-amber-500' : 'bg-teal-700 dark:bg-[#2EC486]';
              return (
                <button
                  key={mode}
                  type="button"
                  data-testid={`${mode}-rain-card`}
                  onClick={() => {
                    setRainCardMode(mode);
                    setClaimFeedback(null);
                  }}
                  className={`rounded-lg border p-2.5 text-left flex flex-col gap-1.5 transition-colors cursor-pointer ${
                    selected
                      ? isBal
                        ? 'bg-[var(--valence-surface)] border-amber-600/50 dark:bg-night-900 dark:border-amber-500/45'
                        : 'bg-[var(--valence-surface)] border-teal-700/50 dark:bg-night-900 dark:border-[#2EC486]/45'
                      : 'bg-[var(--valence-inset)] border-[var(--wallet-border)] dark:bg-night-925 dark:border-night-850 opacity-75 hover:opacity-100'
                  }`}
                >
                  <span className="flex items-center justify-between gap-1">
                    <span
                      className={`flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide truncate ${accent}`}
                    >
                      {isBal ? <Coins className="w-3 h-3 shrink-0" /> : <Flame className="w-3 h-3 shrink-0" />}
                      {isBal ? 'Balance' : 'Wager'}
                      {joined && <span>✓</span>}
                    </span>
                    {!showAdminRainTile && (
                      <span className="font-mono text-[10px] text-slate-500 dark:text-mist-400 tabular-nums shrink-0">
                        {isBal ? `${rainConfig.rewardPercent}%` : `$${wagerPotUsd.toFixed(0)}`}
                      </span>
                    )}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500 dark:text-mist-400 tabular-nums">
                    {live ? 'Ends' : 'Next'} {formatCountdown(ms)}
                  </span>
                  <span className="h-1 rounded-full bg-slate-300 dark:bg-night-800 overflow-hidden">
                    <span
                      className={`block h-full ${bar} transition-[width] duration-700`}
                      style={{ width: `${live ? 100 : progress}%` }}
                    />
                  </span>
                </button>
              );
            })}
            {showAdminRainTile && (
              <button
                type="button"
                data-testid="admin-rain-card"
                onClick={() => {
                  setRainCardMode('admin');
                  setClaimFeedback(null);
                }}
                className={`rounded-lg border p-2.5 text-left flex flex-col gap-1.5 transition-colors cursor-pointer ${
                  rainCardMode === 'admin'
                    ? 'bg-[var(--valence-surface)] border-violet-500/55 dark:bg-night-900 dark:border-violet-400/50'
                    : 'bg-[var(--valence-inset)] border-[var(--wallet-border)] dark:bg-night-925 dark:border-night-850 opacity-75 hover:opacity-100'
                }`}
              >
                <span className="flex items-center justify-between gap-1">
                  <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide truncate text-violet-700 dark:text-violet-400">
                    <Gift className="w-3 h-3 shrink-0" />
                    Admin
                    {user && adminRound?.participants?.some((p) => p.userId === user.id) && <span>✓</span>}
                  </span>
                </span>
                <span className="font-mono text-[10px] text-slate-500 dark:text-mist-400 tabular-nums">
                  {isAdminRainLive ? `Ends ${formatCountdown(adminRound!.endsAt - now)}` : 'Start one'}
                </span>
                <span className="h-1 rounded-full bg-slate-300 dark:bg-night-800 overflow-hidden">
                  <span
                    className="block h-full bg-violet-600 dark:bg-violet-400 transition-[width] duration-700"
                    style={{
                      width: `${isAdminRainLive ? Math.max(0, Math.min(100, ((adminRound!.endsAt - now) / Math.max(1, adminRound!.endsAt - adminRound!.startedAt)) * 100)) : 0}%`,
                    }}
                  />
                </span>
              </button>
            )}
          </div>

          {rainCardMode === 'admin' ? (
            <AdminRainPanel user={user} round={isAdminRainLive ? adminRound : null} onRequireAuth={onRequireAuth} />
          ) : rainCardMode === 'balance' ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CloudRain className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span className="text-xs font-semibold text-slate-900 dark:text-white">
                    {rainConfig.rewardPercent}% Balance Rain
                  </span>
                </div>
                <span
                  className={`text-[11px] font-mono tabular-nums font-medium ${
                    isLive ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {isLive
                    ? `Ends ${formatCountdown(countdownMs)}`
                    : `Next ${formatCountdown(countdownMs)}`}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-[11px] bg-white dark:bg-night-950 rounded-lg p-2 border border-slate-200 dark:border-[var(--hd-line)]">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Main Bal</div>
                  <div className="font-mono tabular-nums text-slate-900 dark:text-white font-medium">
                    {user ? formatUsd(user.totalBalanceUsd) : '$0.00'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">
                    Est. (Max ${(rainConfig.maxClaimUsd ?? 1).toFixed(2)})
                  </div>
                  <div className="font-mono tabular-nums text-amber-600 dark:text-amber-400 font-semibold">
                    {user ? `$${user.estimatedRainUsd.toFixed(4)}` : '$0.0000'}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-slate-500 dark:text-slate-400">Joiners</div>
                  <div className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-medium">
                    {Array.isArray(currentRainRound?.participants)
                      ? currentRainRound.participants.length
                      : 0}
                  </div>
                </div>
              </div>

              {user?.rainBypassRequirements && (
                <div className="text-[10.5px] font-mono text-emerald-700 dark:text-emerald-300 flex items-center justify-between px-1">
                  <span>VIP Rain Bypass Active</span>
                  <span>No min balance required</span>
                </div>
              )}

              {user && !user.isAdmin && <RainJoinNeeds progress={rainRules.balance} />}

              {user?.isAdmin && isLive ? (
                <button
                  type="button"
                  disabled={claiming}
                  onClick={() => void handleJoinRain('balance')}
                  className="w-full py-2 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-xs transition-colors cursor-pointer disabled:opacity-45 whitespace-nowrap"
                >
                  {claiming ? 'Joining Bot...' : 'Join as Random Bot'}
                </button>
              ) : !inJoinWindow ? (
                <div className="w-full py-1.5 px-3 rounded-lg bg-white dark:bg-night-950 border border-slate-200 dark:border-[var(--hd-line)] text-center text-[11px] font-mono text-slate-700 dark:text-slate-300">
                  {isLive
                    ? `Join opens in ${formatCountdown(msUntilJoinOpens)} (last ${effectiveJoinMins}m)`
                    : `Next drop in ${formatCountdown(countdownMs)}`}
                </div>
              ) : user ? (
                rainRules.balance && !rainRules.balance.ok ? (
                  <button
                    type="button"
                    disabled
                    className="w-full py-2 px-3 rounded-lg bg-white dark:bg-night-950 border border-slate-300 dark:border-white/[0.1] text-amber-700 dark:text-amber-300 font-medium text-xs cursor-not-allowed opacity-80"
                    data-testid="rain-join-locked-balance"
                  >
                    Meet the rules above to join
                  </button>
                ) : user.rainEligible ? (
                  <button
                    type="button"
                    disabled={claiming || user.joinedThisRound}
                    onClick={() => void handleJoinRain('balance')}
                    className={`w-full py-2 px-3 rounded-lg font-semibold text-xs transition-colors cursor-pointer ${
                      user.joinedThisRound
                        ? 'bg-emerald-600/20 border border-emerald-500/50 text-emerald-700 dark:text-emerald-300 cursor-default'
                        : 'bg-amber-400 hover:bg-amber-300 text-slate-950 disabled:opacity-45'
                    }`}
                  >
                    {user.joinedThisRound
                      ? 'Joined Balance Rain ✓ (Pays at Drop)'
                      : `Join Balance Rain (est. ${formatCryptoAmount(
                          user.estimatedRainCrypto,
                          rainConfig.payoutCurrency
                        )} ${rainConfig.payoutCurrency})`}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onGoToWallet}
                    className="w-full py-2 px-3 rounded-lg bg-white hover:bg-slate-100 dark:bg-night-950 dark:hover:bg-white/[0.06] border border-slate-300 dark:border-white/[0.1] text-amber-700 dark:text-amber-300 font-medium text-xs transition-colors cursor-pointer"
                  >
                    Hold ≥ ${rainConfig.minBalanceUsd.toFixed(2)} USD to Join
                  </button>
                )
              ) : (
                <button
                  type="button"
                  onClick={onRequireAuth}
                  className="w-full py-2 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-xs transition-colors cursor-pointer"
                >
                  Sign In to Join Balance Rain
                </button>
              )}
            </>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CloudRain className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="text-xs font-semibold text-slate-900 dark:text-white">
                    ${wagerPotUsd.toFixed(2)} Equal Wager Rain
                  </span>
                </div>
                <span
                  className={`text-[11px] font-mono tabular-nums font-medium ${
                    isWagerLive ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {isWagerLive
                    ? `Ends ${formatCountdown(wagerCountdownMs)}`
                    : `Next ${formatCountdown(wagerCountdownMs)}`}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-[11px] bg-white dark:bg-night-950 rounded-lg p-2 border border-slate-200 dark:border-[var(--hd-line)]">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">{wagerLookbackDays}d Wager</div>
                  <div className="font-mono tabular-nums text-slate-900 dark:text-white font-medium">
                    ${user ? (user.wagerRainQualifiedUsd || 0).toFixed(0) : '0'}/${wagerMinUsd}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Est. Equal</div>
                  <div className="font-mono tabular-nums text-emerald-700 dark:text-emerald-300 font-semibold">
                    ${user ? (user.estimatedWagerRainUsd || 0).toFixed(4) : '0.0000'}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-slate-500 dark:text-slate-400">Joiners</div>
                  <div className="font-mono tabular-nums text-amber-600 dark:text-amber-400 font-medium">
                    {Array.isArray(currentWagerRainRound?.participants)
                      ? currentWagerRainRound.participants.length
                      : 0}
                  </div>
                </div>
              </div>

              {user?.rainBypassRequirements && (
                <div className="text-[10.5px] font-mono text-emerald-700 dark:text-emerald-300 flex items-center justify-between px-1">
                  <span>VIP Rain Bypass Active</span>
                  <span>No min wager required</span>
                </div>
              )}

              {user && !user.isAdmin && <RainJoinNeeds progress={rainRules.wager} />}

              {user?.isAdmin && isWagerLive && rainConfig.wagerRainEnabled ? (
                <button
                  type="button"
                  disabled={claiming}
                  onClick={() => void handleJoinRain('wager')}
                  className="w-full py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition-colors cursor-pointer disabled:opacity-45 whitespace-nowrap"
                >
                  {claiming ? 'Joining Bot...' : 'Join as Random Bot'}
                </button>
              ) : !inWagerJoinWindow ? (
                <div className="w-full py-1.5 px-3 rounded-lg bg-white dark:bg-night-950 border border-slate-200 dark:border-[var(--hd-line)] text-center text-[11px] font-mono text-slate-700 dark:text-slate-300">
                  {isWagerLive
                    ? `Join opens in ${formatCountdown(wagerMsUntilJoinOpens)} (last ${effectiveWagerJoinMins}m)`
                    : `Next wager drop in ${formatCountdown(wagerCountdownMs)}`}
                </div>
              ) : user ? (
                rainRules.wager && !rainRules.wager.ok ? (
                  <button
                    type="button"
                    disabled
                    className="w-full py-2 px-3 rounded-lg bg-white dark:bg-night-950 border border-slate-300 dark:border-white/[0.1] text-emerald-700 dark:text-emerald-300 font-medium text-xs cursor-not-allowed opacity-80"
                    data-testid="rain-join-locked-wager"
                  >
                    Meet the rules above to join
                  </button>
                ) : user.wagerRainEligible ? (
                  <button
                    type="button"
                    disabled={claiming || user.joinedWagerRound}
                    onClick={() => void handleJoinRain('wager')}
                    className={`w-full py-2 px-3 rounded-lg font-semibold text-xs transition-colors cursor-pointer ${
                      user.joinedWagerRound
                        ? 'bg-emerald-600/20 border border-emerald-500/50 text-emerald-700 dark:text-emerald-300 cursor-default'
                        : 'bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-45'
                    }`}
                  >
                    {user.joinedWagerRound
                      ? 'Joined Wager Rain ✓ (Equal Split at Drop)'
                      : `Join Wager Rain (est. $${(user.estimatedWagerRainUsd || 0).toFixed(4)} USDT)`}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={(user.wagerRainDepositNeededUsd ?? 0) > 0 ? onGoToWallet || onGoToGames : onGoToGames || onGoToWallet}
                    className="w-full py-2 px-3 rounded-lg bg-white hover:bg-slate-100 dark:bg-night-950 dark:hover:bg-white/[0.06] border border-slate-300 dark:border-white/[0.1] text-emerald-700 dark:text-emerald-300 font-medium text-xs transition-colors cursor-pointer"
                  >
                    {(user.wagerRainDepositNeededUsd ?? 0) > 0
                      ? `Deposit $${(user.wagerRainDepositNeededUsd ?? 0).toFixed(2)} more to Join`
                      : `Wager $${wagerMinUsd.toLocaleString()} @ ≥${wagerMinOdd.toFixed(2)}x (${wagerLookbackDays}d) to Join`}
                  </button>
                )
              ) : (
                <button
                  type="button"
                  onClick={onRequireAuth}
                  className="w-full py-2 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-xs transition-colors cursor-pointer"
                >
                  Sign In to Join Wager Rain
                </button>
              )}
            </>
          )}

          {claimFeedback && (
            <p
              className={`text-[11px] font-mono ${
                claimFeedback.type === 'ok' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
              }`}
            >
              {claimFeedback.msg}
            </p>
          )}
        </div>
      </div>
        </div>
      </div>

      {activeTab === 'live' ? (
        <LiveStreamsPanel user={user} onRequireAuth={onRequireAuth} showHeader={false} className="relative flex-1" />
      ) : activeTab === 'public' ? (
        <>
          {/* New friend requests, answered right here */}
          <FriendRequestBanner
            requests={social.requests}
            onAccepted={(peer) => {
              setFriendPeer(peer);
              setActiveTab('support');
            }}
            onShowAll={() => {
              setFriendPeer(null);
              setActiveTab('support');
            }}
          />
          {/* Pinned Chat Message Banner */}
          {pinnedMessage && (
            <div
              className={`flex shrink-0 items-start justify-between gap-3 px-3 py-3 ${
                pinnedMessage.isAdmin
                  ? 'border-b border-amber-500/60 bg-gradient-to-r from-amber-300/30 via-amber-100/20 to-orange-300/20 shadow-md dark:from-amber-400/20 dark:via-night-900 dark:to-night-900'
                  : 'border-b border-amber-400/35 bg-amber-400/12'
              }`}
            >
              <div className="flex min-w-0 items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-500/40 bg-amber-400/25 text-amber-700 shadow-sm dark:text-amber-300">
                  <Pin className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="font-mono text-[11px] font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                    {pinnedMessage.isAdmin
                      ? 'Admin pinned announcement'
                      : `Pinned · ${pinnedMessage.username}`}
                  </div>
                  <p className="mt-1 break-words text-sm font-semibold leading-relaxed text-slate-900 dark:text-slate-100">
                    {pinnedMessage.text}
                  </p>
                </div>
              </div>
              {user?.isAdmin && (
                <button
                  type="button"
                  onClick={() => void handleTogglePin(pinnedMessage.id, true)}
                  className="shrink-0 rounded-lg border border-amber-500/30 bg-white p-2 text-slate-600 shadow-sm hover:text-slate-900 dark:bg-night-950 dark:text-slate-300 dark:hover:text-white cursor-pointer"
                  title="Unpin message"
                >
                  <PinOff className="h-4 w-4" />
                </button>
              )}
            </div>
          )}

          {/* Admin Quick Tip Mini-Bar */}
          {user && tipTarget && (user.isAdmin || siteSettings?.playerTipsEnabled !== false) && (
            <form
              onSubmit={handleSendQuickTip}
              className="p-3 bg-slate-50 dark:bg-night-950 border-b border-emerald-500/40 space-y-2 shrink-0 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
                  <Gift className="w-3.5 h-3.5" />
                  Tip @{tipTarget.username} (USDT{user.isAdmin ? '' : ' · from your Main Wallet'})
                </span>
                <button
                  type="button"
                  onClick={() => setTipTarget(null)}
                  className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="0.01"
                  min={user.isAdmin ? 0.01 : siteSettings?.playerTipMinUsd ?? 0.1}
                  max={user.isAdmin ? undefined : siteSettings?.playerTipMaxUsd ?? 500}
                  required
                  value={tipAmount}
                  onChange={(e) => setTipAmount(e.target.value)}
                  className="w-24 bg-white dark:bg-night-900 border border-slate-300 dark:border-white/[0.1] rounded px-2 py-1.5 font-mono text-slate-900 dark:text-white"
                  placeholder="5.00"
                />
                <input
                  type="text"
                  value={tipNote}
                  onChange={(e) => setTipNote(e.target.value)}
                  placeholder="Optional note"
                  className="flex-1 bg-white dark:bg-night-900 border border-slate-300 dark:border-white/[0.1] rounded px-2 py-1.5 text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  disabled={tipBusy}
                  className="px-2.5 py-1.5 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold cursor-pointer disabled:opacity-50"
                >
                  Send
                </button>
              </div>
            </form>
          )}

          {modFeedback && (
            <div className="px-3 py-1.5 bg-emerald-500/10 border-b border-emerald-500/30 text-[11px] font-mono text-emerald-700 dark:text-emerald-300 shrink-0">
              {modFeedback}
            </div>
          )}

          {/* Live Public Messages Feed */}
          <div
            ref={setPublicFeed}
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 space-y-2.5"
          >
            {safeMessages.map((m) => {
              const timeStr = new Date(m.createdAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              });
              const isPinned = pinnedMessage?.id === m.id;
              const canAdminTipUser =
                Boolean(user?.isAdmin) &&
                Boolean(m.userId) &&
                m.userId !== 'system' &&
                m.userId !== 'rainbot' &&
                !m.userId.startsWith('bot_') &&
                m.userId !== user?.id;

              const canPlayerTip =
                Boolean(user) &&
                !user?.isAdmin &&
                siteSettings?.playerTipsEnabled !== false &&
                canAdminTipUserBase(m, user?.id);

              // Tip, pin and delete sit in one 3-dot menu per message (the @ tag button stays on its own).
              const menuItems = (playerTip: boolean): ChatMenuItem[] => {
                const items: ChatMenuItem[] = [];
                if (canAdminTipUser || (playerTip && canPlayerTip)) {
                  items.push({
                    key: 'tip',
                    label: `Tip ${m.username}`,
                    icon: <Gift className="w-3.5 h-3.5" />,
                    tone: 'accent',
                    onSelect: () => {
                      setTipTarget({ userId: m.userId, username: m.username });
                      setTipAmount(user?.isAdmin ? '5.00' : '1.00');
                    },
                  });
                }
                if (user?.isAdmin) {
                  items.push({
                    key: 'pin',
                    label: isPinned ? 'Unpin message' : 'Pin message',
                    icon: <Pin className={`w-3.5 h-3.5 ${isPinned ? 'text-amber-500' : ''}`} />,
                    onSelect: () => void handleTogglePin(m.id),
                  });
                  items.push({
                    key: 'delete',
                    label: 'Delete message',
                    icon: <Trash2 className="w-3.5 h-3.5" />,
                    tone: 'danger',
                    onSelect: () => void handleRemoveMessage(m.id),
                  });
                }
                return items;
              };
              const modControls = user?.isAdmin && (
                <ChatMessageMenu items={menuItems(false)} label={`Message options for ${m.username}`} />
              );
              const messageMenu = <ChatMessageMenu items={menuItems(true)} label={`Message options for ${m.username}`} />;

              // 1. Admin Notice Card
              if (m.type === 'admin_notice') {
                const cat =
                  m.meta?.category === 'promo' ||
                  m.meta?.category === 'maintenance' ||
                  m.meta?.category === 'alert'
                    ? (m.meta.category as 'promo' | 'maintenance' | 'alert')
                    : 'info';
                const noticeTitle =
                  typeof m.meta?.title === 'string' ? m.meta.title : 'Platform Notice';
                const noticeBody = typeof m.meta?.body === 'string' ? m.meta.body : m.text;
                const ctaLabel =
                  typeof m.meta?.ctaLabel === 'string' ? m.meta.ctaLabel : undefined;
                const ctaTarget =
                  m.meta?.ctaTarget === 'wallet' ||
                  m.meta?.ctaTarget === 'rain' ||
                  m.meta?.ctaTarget === 'games'
                    ? m.meta.ctaTarget
                    : undefined;

                const catTheme =
                  cat === 'promo'
                    ? 'from-amber-500/15 via-[var(--valence-surface)] to-[var(--valence-surface)] dark:via-night-900 dark:to-night-950 border-amber-500/45 text-amber-700 dark:text-amber-300'
                    : cat === 'maintenance'
                    ? 'from-amber-400/15 via-[var(--valence-surface)] to-[var(--valence-surface)] dark:via-night-900 dark:to-night-950 border-amber-400/45 text-amber-700 dark:text-amber-300'
                    : cat === 'alert'
                    ? 'from-red-600/15 via-red-50 to-white dark:via-night-900 dark:to-night-950 border-red-500/45 text-red-700 dark:text-red-300'
                    : 'from-orange-500/15 via-orange-50 to-white dark:via-night-900 dark:to-night-950 border-orange-500/45 text-orange-700 dark:text-orange-300';

                return (
                  <div
                    key={m.id}
                    className={`group p-3 rounded-xl border bg-gradient-to-br text-xs space-y-2 ${catTheme}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wide text-[11px]">
                        <Bell className="w-3.5 h-3.5" />
                        <span>{noticeTitle}</span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        {modControls}
                        <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {timeStr}
                        </span>
                      </div>
                    </div>
                    <p className="text-slate-800 dark:text-slate-100 text-[11.5px] leading-relaxed break-words">
                      {noticeBody}
                    </p>
                    {ctaLabel && ctaTarget && (
                      <button
                        type="button"
                        onClick={() => {
                          if (ctaTarget === 'wallet') onGoToWallet();
                          else if (ctaTarget === 'games') onGoToGames?.();
                          else onCloseMobile();
                        }}
                        className="w-full py-1.5 px-3 rounded-lg bg-white/90 hover:bg-slate-100 dark:bg-night-950/90 dark:hover:bg-white/[0.06] border border-current/40 text-xs font-semibold cursor-pointer transition-colors"
                      >
                        {ctaLabel}
                      </button>
                    )}
                  </div>
                );
              }

              // 2. Coin Drop Live & Settlement Cards
              if (m.type === 'coindrop_live' || m.type === 'coindrop_report') {
                const dropId =
                  typeof m.meta?.coinDropId === 'string' ? m.meta.coinDropId : '';
                const liveDrop = safeCoinDrops.find((d) => d.id === dropId);
                const dropParticipants = Array.isArray(liveDrop?.participants)
                  ? liveDrop.participants
                  : [];
                const dropClaims = Array.isArray(liveDrop?.claims) ? liveDrop.claims : [];
                const isLiveDrop =
                  Boolean(liveDrop) && liveDrop!.status === 'LIVE' && now < liveDrop!.endsAt;
                const userJoinedDrop = Boolean(
                  user && dropParticipants.some((p) => p.userId === user.id)
                );
                const reportClaims = Array.isArray(m.meta?.claims)
                  ? (m.meta.claims as Array<{
                      userId?: string;
                      username: string;
                      avatarUrl?: string;
                      usdAmount: number;
                    }>)
                  : dropClaims;
                const fb = dropId ? dropFeedback[dropId] : undefined;

                return (
                  <div
                    key={m.id}
                    className="group p-3 rounded-xl border bg-gradient-to-br from-amber-400/15 via-[var(--valence-surface)] to-[var(--valence-surface)] dark:via-night-925 dark:to-night-950 border-amber-400/45 text-xs space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
                        <Coins className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                        <span>{liveDrop?.title || 'ADMIN Coin Drop'}</span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        {modControls}
                        <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {isLiveDrop
                            ? formatCountdown(liveDrop!.endsAt - now)
                            : timeStr}
                        </span>
                      </div>
                    </div>

                    {liveDrop ? (
                      <>
                        <div className="grid grid-cols-3 gap-1.5 bg-white/85 dark:bg-night-950/85 border border-amber-400/20 rounded-lg px-2.5 py-1.5 text-[11px] font-mono tabular-nums">
                          <div>
                            <div className="text-[9px] text-slate-500 dark:text-slate-400">Pot</div>
                            <div className="text-emerald-700 dark:text-emerald-300 font-bold">
                              ${liveDrop.potUsdt.toFixed(2)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[9px] text-slate-500 dark:text-slate-400">Spots</div>
                            <div className="text-amber-700 dark:text-amber-300 font-semibold">
                              {dropParticipants.length}/{liveDrop.maxParticipants}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-[9px] text-slate-500 dark:text-slate-400">Wager</div>
                            <div className="text-red-600 dark:text-red-400 font-semibold">
                              {liveDrop.wagerMultiplier > 0
                                ? `${liveDrop.wagerMultiplier}x Bonus`
                                : '0x Main'}
                            </div>
                          </div>
                        </div>

                        {(liveDrop.minBalanceUsd > 0 || liveDrop.minWagerUsd > 0) && (
                          <div className="text-[10px] font-mono text-slate-700 dark:text-slate-300">
                            Req:{' '}
                            {[
                              liveDrop.minBalanceUsd > 0
                                ? `Bal ≥ $${liveDrop.minBalanceUsd.toFixed(2)}`
                                : '',
                              liveDrop.minWagerUsd > 0
                                ? `Wager ≥ $${liveDrop.minWagerUsd.toLocaleString()} (${liveDrop.lookbackDays}d @ ≥${liveDrop.minOdd.toFixed(2)}x)`
                                : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}

                        {dropParticipants.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {dropParticipants.slice(0, 12).map((p) => (
                              <span
                                key={p.userId}
                                onClick={() => openPlayer(p.userId)}
                                className="cursor-pointer inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/90 dark:bg-night-950/90 border border-slate-200 dark:border-[var(--hd-line)] text-[10px]"
                              >
                                <PlayerAvatar
                                  username={p.username}
                                  avatarUrl={p.avatarUrl}
                                  size="xs"
                                />
                                <span className={getUsernameColorClass(p.username)}>
                                  {p.username}
                                </span>
                              </span>
                            ))}
                            {dropParticipants.length > 12 && (
                              <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 px-1">
                                +{dropParticipants.length - 12} more
                              </span>
                            )}
                          </div>
                        )}

                        {m.type === 'coindrop_live' && (
                          isLiveDrop ? (
                            <button
                              type="button"
                              disabled={
                                joiningDropId === liveDrop.id ||
                                userJoinedDrop ||
                                dropParticipants.length >= liveDrop.maxParticipants
                              }
                              onClick={() => void handleJoinCoinDrop(liveDrop.id)}
                              className={`w-full py-1.5 px-3 rounded-lg font-semibold text-xs cursor-pointer transition-colors ${
                                userJoinedDrop
                                  ? 'bg-emerald-600/20 border border-emerald-500/45 text-emerald-700 dark:text-emerald-300 cursor-default'
                                  : 'bg-amber-400 hover:bg-amber-300 text-slate-950 disabled:opacity-50'
                              }`}
                            >
                              {joiningDropId === liveDrop.id
                                ? 'Joining Coin Drop...'
                                : userJoinedDrop
                                ? 'Joined Coin Drop ✓'
                                : !user
                                ? 'Sign In to Join Coin Drop'
                                : 'Join Coin Drop'}
                            </button>
                          ) : (
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              Coin Drop closed · {dropClaims.length} paid ($
                              {liveDrop.totalDistributedUsd.toFixed(2)} USDT)
                            </div>
                          )
                        )}
                      </>
                    ) : (
                      <p className="text-slate-700 dark:text-slate-200 break-words">{m.text}</p>
                    )}

                    {m.type === 'coindrop_report' && reportClaims.length > 0 && (
                      <div className="max-h-32 overflow-y-auto divide-y divide-slate-200 dark:divide-white/[0.06] bg-white/80 dark:bg-night-950/80 border border-slate-200 dark:border-[var(--hd-line)] rounded-lg">
                        {reportClaims.map((c, idx) => (
                          <div
                            key={`${c.userId || c.username}-${idx}`}
                            onClick={() => openPlayer(c.userId || c.username)}
                            className="cursor-pointer flex items-center justify-between gap-2 px-2.5 py-1 text-[11px]"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <PlayerAvatar
                                username={c.username}
                                avatarUrl={c.avatarUrl}
                                size="xs"
                              />
                              <span className={`font-medium truncate ${getUsernameColorClass(c.username)}`}>
                                {c.username}
                              </span>
                            </div>
                            <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
                              +${c.usdAmount.toFixed(4)} USDT
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {fb?.msg && (
                      <div
                        className={`text-[10.5px] font-mono ${
                          fb.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {fb.msg}
                      </div>
                    )}
                  </div>
                );
              }

              if (m.type === 'chat_game') {
                return <ChatGameCard key={m.id} message={m} user={user} onRequireAuth={onRequireAuth} />;
              }

              if (m.type === 'chat_duel') {
                return <ChatDuelCard key={m.id} message={m} user={user} onRequireAuth={onRequireAuth} onUserUpdate={onUserUpdate} />;
              }

              // 3. Trivia Live & Winner Cards
              if (m.type === 'trivia_live' || m.type === 'trivia_winner') {
                const triviaId =
                  typeof m.meta?.triviaId === 'string' ? m.meta.triviaId : '';
                const liveTrivia = safeTriviaDrops.find((t) => t.id === triviaId);
                const triviaWinners = Array.isArray(liveTrivia?.winners)
                  ? liveTrivia.winners
                  : [];
                const isLiveTrivia =
                  Boolean(liveTrivia) &&
                  liveTrivia!.status === 'LIVE' &&
                  now < liveTrivia!.endsAt;
                const alreadyWon = Boolean(
                  user && triviaWinners.some((w) => w.userId === user.id)
                );
                const fb = triviaId ? triviaFeedback[triviaId] : undefined;

                if (m.type === 'trivia_winner') {
                  const winnerName =
                    typeof m.meta?.username === 'string' ? m.meta.username : '';
                  const winnerAvatar =
                    typeof m.meta?.avatarUrl === 'string' ? m.meta.avatarUrl : undefined;
                  return (
                    <div
                      key={m.id}
                      className="group p-2.5 rounded-xl border bg-gradient-to-r from-emerald-600/15 via-slate-100 to-slate-100 dark:via-night-900 dark:to-night-950 border-emerald-500/40 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
                          <Trophy className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                          <span>Trivia Result</span>
                        </span>
                        <div className="flex items-center gap-1.5">
                          {modControls}
                          <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {timeStr}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-start gap-2">
                        {winnerName && (
                          <PlayerAvatar
                            username={winnerName}
                            avatarUrl={winnerAvatar}
                            size="xs"
                          />
                        )}
                        <p className="text-slate-800 dark:text-slate-100 break-words leading-snug">{m.text}</p>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={m.id}
                    className="group p-3 rounded-xl border bg-gradient-to-br from-emerald-600/15 via-slate-100 to-slate-100 dark:via-night-900 dark:to-night-950 border-emerald-500/45 text-xs space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
                        <HelpCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>Live Chat Trivia</span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        {modControls}
                        <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {isLiveTrivia
                            ? formatCountdown(liveTrivia!.endsAt - now)
                            : timeStr}
                        </span>
                      </div>
                    </div>

                    {liveTrivia ? (
                      <>
                        <div className="font-semibold text-slate-900 dark:text-white text-[12px] leading-snug">
                          {liveTrivia.question}
                        </div>
                        {liveTrivia.hint && (
                          <div className="text-[11px] font-mono text-amber-700 dark:text-amber-300">
                            Hint: {liveTrivia.hint}
                          </div>
                        )}
                        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums bg-white/80 dark:bg-night-950/80 border border-emerald-500/25 rounded-lg px-2.5 py-1.5">
                          <span className="text-emerald-700 dark:text-emerald-300 font-bold">
                            Reward: ${liveTrivia.rewardUsdt.toFixed(2)} USDT
                          </span>
                          <span className="text-slate-700 dark:text-slate-300">
                            Winners: {triviaWinners.length}/{liveTrivia.maxWinners}
                          </span>
                        </div>

                        {triviaWinners.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {triviaWinners.map((w) => (
                              <span
                                key={w.userId}
                                onClick={() => openPlayer(w.userId)}
                                className="cursor-pointer inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/90 dark:bg-night-950/90 border border-emerald-500/35 text-[10px]"
                              >
                                <PlayerAvatar
                                  username={w.username}
                                  avatarUrl={w.avatarUrl}
                                  size="xs"
                                />
                                <span className="text-emerald-700 dark:text-emerald-300 font-medium">{w.username}</span>
                              </span>
                            ))}
                          </div>
                        )}

                        {isLiveTrivia && !alreadyWon && (
                          <form
                            onSubmit={(e) => void handleSubmitTriviaAnswer(e, liveTrivia.id)}
                            className="flex items-center gap-1.5"
                          >
                            <input
                              type="text"
                              value={triviaInputs[liveTrivia.id] || ''}
                              onChange={(e) =>
                                setTriviaInputs((prev) => ({
                                  ...prev,
                                  [liveTrivia.id]: e.target.value,
                                }))
                              }
                              placeholder="Type exact answer..."
                              className="flex-1 min-w-0 bg-white dark:bg-night-950 border border-slate-300 dark:border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 dark:focus:border-emerald-400"
                            />
                            <button
                              type="submit"
                              disabled={
                                triviaBusyId === liveTrivia.id ||
                                !(triviaInputs[liveTrivia.id] || '').trim()
                              }
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs cursor-pointer disabled:opacity-45 shrink-0"
                            >
                              Answer
                            </button>
                          </form>
                        )}
                        {alreadyWon && (
                          <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                            You won this Trivia round!
                          </div>
                        )}
                      </>
                    ) : (
                      <p className="text-slate-700 dark:text-slate-200 break-words">{m.text}</p>
                    )}

                    {fb?.msg && (
                      <div
                        className={`text-[10.5px] font-mono ${
                          fb.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {fb.msg}
                      </div>
                    )}
                  </div>
                );
              }

              // 4. Rainbot Reports & Live / Claim Announcements
              const isRainbot = m.type !== 'user' && m.type !== 'system';
              if (isRainbot) {
                const reportClaims =
                  m.type === 'rainbot_report' && Array.isArray(m.meta?.claims)
                    ? (m.meta.claims as Array<{
                        userId?: string;
                        username: string;
                        avatarUrl?: string;
                        usdAmount: number;
                        cryptoAmount: number;
                        currency: string;
                      }>)
                    : null;
                const reportRoundId =
                  typeof m.meta?.roundId === 'string' ? m.meta.roundId : '';
                const reportRainType = m.meta?.rainType === 'wager' ? 'wager' : m.meta?.rainType === 'admin' ? 'admin' : 'balance';
                const reportTotalUsd =
                  typeof m.meta?.totalUsdDistributed === 'number'
                    ? m.meta.totalUsdDistributed
                    : 0;

                return (
                  <div
                    key={m.id}
                    className={`group p-3 rounded-xl border text-xs leading-relaxed ${
                      m.type === 'rainbot_report'
                        ? reportRainType === 'admin'
                          ? 'bg-gradient-to-br from-violet-600/15 via-[var(--valence-surface)] to-[var(--valence-surface)] dark:via-night-925 dark:to-night-950 border-violet-500/45 text-slate-800 dark:text-slate-100'
                          : reportRainType === 'wager'
                          ? 'bg-gradient-to-br from-emerald-600/15 via-slate-100 to-slate-100 dark:via-night-900 dark:to-night-950 border-emerald-500/45 text-slate-800 dark:text-slate-100'
                          : 'bg-gradient-to-br from-amber-400/15 via-[var(--valence-surface)] to-[var(--valence-surface)] dark:via-night-925 dark:to-night-950 border-amber-400/45 text-slate-800 dark:text-slate-100'
                        : m.type === 'rainbot_live'
                        ? 'bg-gradient-to-r from-amber-400/14 via-[var(--valence-surface)] to-[var(--valence-surface)] dark:via-night-925 dark:to-night-950 border-amber-400/35 text-slate-800 dark:text-slate-100'
                        : 'bg-slate-100 dark:bg-white/[0.04] border-emerald-500/25 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
                        <Bot className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>{m.username?.trim() || 'Rainbot'}</span>
                        {m.type === 'rainbot_report' && (
                          <span
                            className={`text-[10px] font-mono uppercase font-semibold ${
                              reportRainType === 'admin' ? 'text-violet-700 dark:text-violet-300' : reportRainType === 'wager' ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            · {reportRainType === 'admin' ? 'Admin Rain' : reportRainType === 'wager' ? 'Wager Rain Drop' : 'Balance Rain Drop'}
                          </span>
                        )}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {modControls}
                        <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {timeStr}
                        </span>
                      </div>
                    </div>

                    {reportClaims ? (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 text-[11px] bg-white/85 dark:bg-night-950/85 border border-emerald-500/25 rounded-lg px-2.5 py-2">
                          <div className="space-y-0.5">
                            <div className="text-slate-900 dark:text-white font-semibold">
                              {reportClaims.length} Player{reportClaims.length === 1 ? '' : 's'} Paid
                            </div>
                            {reportRoundId && (
                              <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                                Round {reportRoundId}
                              </div>
                            )}
                          </div>
                          <div className="text-right font-mono tabular-nums">
                            <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                              ${reportTotalUsd.toFixed(4)}
                            </div>
                            <div className="text-[10px] text-amber-700 dark:text-amber-300">USDT Distributed</div>
                          </div>
                        </div>

                        {reportClaims.length === 0 ? (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 px-1">
                            {reportRainType === 'admin' ? m.text : 'No eligible joiners recorded this round.'}
                          </p>
                        ) : (
                          <div className="max-h-48 overflow-y-auto divide-y divide-slate-200 dark:divide-white/[0.06] bg-white/80 dark:bg-night-950/80 border border-slate-200 dark:border-[var(--hd-line)] rounded-lg">
                            {reportClaims.map((c, idx) => (
                              <div
                                key={`${c.userId || c.username}-${idx}`}
                                onClick={() => openPlayer(c.userId || c.username)}
                                className="cursor-pointer flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] hover:bg-slate-50 dark:hover:bg-night-900"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="text-[10px] font-mono tabular-nums text-slate-500 w-5 shrink-0">
                                    #{idx + 1}
                                  </span>
                                  <PlayerAvatar
                                    username={c.username}
                                    avatarUrl={c.avatarUrl}
                                    size="xs"
                                  />
                                  <span
                                    className={`font-semibold truncate ${getUsernameColorClass(
                                      c.username
                                    )}`}
                                  >
                                    {c.username}
                                  </span>
                                </div>
                                <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
                                  +{formatCryptoAmount(c.cryptoAmount, 'USDT')} {c.currency}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="text-slate-700 dark:text-slate-200 break-words">{m.text}</p>
                    )}
                  </div>
                );
              }

              // 5. Standard User & Admin Messages (+ Interactive Cash Code Drop Card)
              const isAdminChat = Boolean(m.isAdmin || m.username === 'ADMIN');
              const sharedCashCode =
                typeof m.meta?.cashCode === 'string' ? m.meta.cashCode : null;
              const sharedAmount =
                typeof m.meta?.amountUsdt === 'number' ? m.meta.amountUsdt : 0;
              const sharedWagerMult =
                typeof m.meta?.wagerMultiplier === 'number' ? m.meta.wagerMultiplier : 0;
              const sharedRemaining =
                typeof m.meta?.remaining === 'number' ? m.meta.remaining : null;
              const sharedMaxUses =
                typeof m.meta?.maxUses === 'number' ? m.meta.maxUses : null;

              return (
                <div
                  key={m.id}
                  className={`group rounded-xl border transition-colors ${
                    isPinned
                      ? 'px-3 py-3 bg-amber-400/20 border-amber-500/60 shadow-sm text-sm'
                      : isAdminChat
                      ? 'px-2.5 py-2 bg-gradient-to-r from-amber-400/12 to-red-500/8 border-amber-400/35 text-xs'
                      : `px-2.5 py-2 text-xs ${getUserBubbleTint(m.username)}`
                  } ${
                    user && Array.isArray(m.meta?.mentions) && (m.meta.mentions as Array<{ userId: string }>).some((x) => x.userId === user.id)
                      ? 'ring-2 ring-amber-400/80'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      onClick={isAdminChat ? undefined : () => openPlayer(m.userId)}
                      className={`inline-flex items-center gap-1.5 font-semibold truncate ${isAdminChat ? '' : 'cursor-pointer hover:underline'} ${
                        isAdminChat ? 'text-amber-700 dark:text-amber-300 font-mono' : getUsernameColorClass(m.username)
                      }`}
                    >
                      <PlayerAvatar
                        username={isAdminChat ? 'ADMIN' : m.username}
                        avatarUrl={m.avatarUrl}
                        size="xs"
                        isAdmin={isAdminChat}
                      />
                      {isAdminChat && <Shield className="w-3 h-3 shrink-0" />}
                      <span className="truncate">{isAdminChat ? 'ADMIN' : m.username}</span>
                      {!isAdminChat && typeof m.meta?.vipTier === 'string' && <BadgeIcon id={`vip_${m.meta.vipTier}`} />}
                      {!isAdminChat && <BadgeTags userId={m.userId} extra={m.meta?.noDeposit ? NO_DEPOSIT_BADGE : undefined} />}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {user && !isAdminChat && m.userId !== user.id && (
                        <button
                          type="button"
                          onClick={() => setText((t) => (t.includes(`@${m.username} `) ? t : `${t}@${m.username} `))}
                          className="px-0.5 text-[11px] font-bold text-amber-600 hover:text-amber-500 dark:text-amber-400 cursor-pointer"
                          title={`Tag ${m.username}`}
                          aria-label={`Tag ${m.username}`}
                        >
                          @
                        </button>
                      )}
                      {messageMenu}
                      <span className="text-[10px] font-mono tabular-nums text-slate-500">
                        {timeStr}
                      </span>
                    </div>
                  </div>
                  {isSharedBetMeta(m.meta?.sharedBet) ? (
                    <SharedBetCard bet={m.meta.sharedBet} />
                  ) : (
                    <p
                      className={`mt-1 break-words leading-relaxed text-slate-800 dark:text-slate-100 ${
                        isPinned ? 'text-sm font-semibold' : ''
                      } ${isAdminChat ? 'font-bold italic' : ''}`}
                    >
                      {m.text}
                    </p>
                  )}
                  {typeof m.meta?.imageId === 'string' && (
                    <div className="mt-1.5">
                      <SupportImage mediaId={m.meta.imageId} base="chat" />
                    </div>
                  )}

                  {sharedCashCode && (
                    <div className="mt-2 p-2.5 rounded-lg bg-gradient-to-r from-emerald-600/12 to-amber-400/10 border border-emerald-500/35 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[11px] font-mono font-bold text-slate-900 dark:text-white">
                          <Ticket className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                          <span className="tracking-wider truncate">{sharedCashCode}</span>
                          <span className="text-emerald-700 dark:text-emerald-300">${sharedAmount.toFixed(2)}</span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-600 dark:text-slate-300 mt-0.5">
                          {sharedWagerMult > 0 ? `${sharedWagerMult}x Bonus` : '0x Main'}
                          {sharedRemaining !== null && sharedMaxUses !== null
                            ? ` · ${sharedRemaining}/${sharedMaxUses} left`
                            : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(sharedCashCode);
                          setCopiedCode(sharedCashCode);
                          setTimeout(() => setCopiedCode(null), 1500);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-[11px] shrink-0 cursor-pointer"
                      >
                        {copiedCode === sharedCashCode ? (
                          <>
                            <Check className="w-3 h-3" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Public Chat Input */}
          <form
            onSubmit={handleSend}
            className="p-3 border-t border-slate-200 dark:border-[var(--hd-line)] bg-slate-50/80 dark:bg-night-950 shrink-0 space-y-1.5"
          >
            {chatError && <p className="text-[11px] text-red-600 dark:text-red-400">{chatError}</p>}
            {siteSettings?.chatEnabled === false && !user?.isAdmin ? (
              <div className="w-full py-2 px-3 rounded-lg bg-amber-500/10 border border-amber-500/35 text-xs text-amber-800 dark:text-amber-300 text-center">
                Public chatroom is paused by Admin. Support tab remains open.
              </div>
            ) : user ? (
              user.canChat ? (
                <>
                {privateReplies.map((r) => (
                  <div key={r.id} className="flex items-start gap-2 rounded-lg border border-sky-500/35 bg-sky-500/[0.07] px-2.5 py-1.5 text-[11px] text-slate-700 dark:text-sky-100" data-testid="chat-private-reply">
                    <span className="flex-1">{r.text}</span>
                    <button type="button" onClick={() => setPrivateReplies((prev) => prev.filter((x) => x.id !== r.id))} className="shrink-0 text-slate-400 hover:text-slate-700 cursor-pointer" aria-label="Dismiss">
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
                {duelGame && (() => {
                  const g = DUEL_GAMES.find((x) => x.id === duelGame)!;
                  return (
                    <div className="rounded-lg border border-indigo-500/40 bg-indigo-500/5 p-2.5 space-y-2" data-testid="duel-form">
                      <div className="flex items-center justify-between">
                        <p className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">{g.name}</p>
                        <button type="button" onClick={() => setDuelGame(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer" aria-label="Close">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-[10px] text-slate-600 dark:text-slate-400">{g.text} Your stake comes from your Main Wallet; the winner takes both stakes. If nobody accepts in {DUEL_LIMITS.openSeconds / 60} minutes, you get it back.</p>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="text-[10px] text-slate-600 dark:text-slate-400">Stake (USDT)
                          <input id="duel-stake" type="number" min={DUEL_LIMITS.minStakeUsd} max={DUEL_LIMITS.maxStakeUsd} step="0.1" value={duelStake} onChange={(e) => setDuelStake(e.target.value)} className="mt-0.5 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-night-900 px-2 py-1 text-xs text-slate-900 dark:text-white" />
                        </label>
                        <label className="text-[10px] text-slate-600 dark:text-slate-400">Challenge (optional)
                          <input id="duel-opponent" type="text" maxLength={21} placeholder="@username or anyone" value={duelOpponent} onChange={(e) => setDuelOpponent(e.target.value)} className="mt-0.5 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-night-900 px-2 py-1 text-xs text-slate-900 dark:text-white" />
                        </label>
                      </div>
                      {g.picks.length > 0 && (
                        <div className="flex gap-1.5" role="radiogroup" aria-label="Your pick">
                          {g.picks.map((p, i) => (
                            <button key={p} type="button" role="radio" aria-checked={duelPick === i} onClick={() => setDuelPick(i)} className={`flex-1 rounded-md border px-2 py-1 text-[11px] font-semibold cursor-pointer ${duelPick === i ? 'border-indigo-500 bg-indigo-500 text-white' : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'}`}>
                              {p}
                            </button>
                          ))}
                        </div>
                      )}
                      <button type="button" disabled={duelBusy} onClick={() => void handleStartDuel()} className="w-full rounded-lg bg-indigo-500 hover:bg-indigo-400 py-1.5 text-xs font-bold text-white cursor-pointer disabled:opacity-50">
                        {duelBusy ? 'Starting…' : `Start duel · stake $${Number(duelStake || 0).toFixed(2)}`}
                      </button>
                    </div>
                  );
                })()}
                {dropOpen && (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-2.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">Start a coin drop. You pay the pot from your Main Wallet and the joiners share it. Unclaimed money comes back to you.</p>
                      <button type="button" onClick={() => setDropOpen(false)} className="shrink-0 text-slate-400 hover:text-slate-700 cursor-pointer" aria-label="Close">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <label className="text-[10px] text-slate-600 dark:text-slate-400">Pot (USDT)
                        <input type="number" min="1" step="0.5" value={dropPot} onChange={(e) => setDropPot(e.target.value)} className="mt-0.5 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-night-900 px-2 py-1 text-xs text-slate-900 dark:text-white" />
                      </label>
                      <label className="text-[10px] text-slate-600 dark:text-slate-400">Max winners
                        <input type="number" min="1" max="50" value={dropMax} onChange={(e) => setDropMax(e.target.value)} className="mt-0.5 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-night-900 px-2 py-1 text-xs text-slate-900 dark:text-white" />
                      </label>
                      <label className="text-[10px] text-slate-600 dark:text-slate-400">Minutes
                        <input type="number" min="1" max="30" value={dropMins} onChange={(e) => setDropMins(e.target.value)} className="mt-0.5 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-night-900 px-2 py-1 text-xs text-slate-900 dark:text-white" />
                      </label>
                    </div>
                    <label className="flex items-center gap-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-night-900 px-2 py-1.5 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer" data-testid="coindrop-anonymous">
                      <input type="checkbox" checked={dropAnon} onChange={(e) => setDropAnon(e.target.checked)} className="accent-amber-500" />
                      <span className="inline-flex items-center gap-1 font-semibold"><EyeOff className="w-3.5 h-3.5" />Drop as anonymous</span>
                      <span className="text-slate-500 dark:text-slate-400">Players won't see your name.</span>
                    </label>
                    <button type="button" disabled={dropBusy} onClick={(e) => void handleStartDrop(e as unknown as React.FormEvent)} className="w-full rounded-lg bg-gradient-to-b from-amber-300 to-amber-500 py-1.5 text-xs font-bold text-stone-950 cursor-pointer disabled:opacity-50">
                      {dropBusy ? 'Starting…' : `Start ${dropAnon ? 'anonymous ' : ''}drop · pay $${Number(dropPot || 0).toFixed(2)}`}
                    </button>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      onClick={() => setChatMenuOpen((v) => !v)}
                      className="p-2 rounded-lg border border-amber-500/40 text-amber-600 dark:text-amber-400 cursor-pointer"
                      aria-label="Chat menu: drop and games"
                      aria-expanded={chatMenuOpen}
                      title="Drop and games"
                      data-testid="chat-menu-button"
                    >
                      <MenuIcon className="w-4 h-4" />
                    </button>
                    {chatMenuOpen && (
                      <div className="absolute bottom-full left-0 mb-2 w-56 rounded-xl border border-slate-200 dark:border-[var(--hd-line)] bg-white dark:bg-night-900 shadow-xl p-1 z-20" role="menu" data-testid="chat-menu">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => { setChatMenuOpen(false); setDuelGame(null); setDropOpen(true); }}
                          className="w-full text-left rounded-lg px-3 py-2 text-xs hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                        >
                          <span className="block font-bold text-amber-600 dark:text-amber-400">Drop</span>
                          <span className="block text-[10px] text-slate-500">Share a coin drop with the chat</span>
                        </button>
                        <div className="px-3 pt-1.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">Duel a player</div>
                        {DUEL_GAMES.map((g, i) => (
                          <button
                            key={g.id}
                            type="button"
                            role="menuitem"
                            onClick={() => { setChatMenuOpen(false); setDropOpen(false); setDuelGame(g.id); setDuelPick(0); }}
                            className="w-full text-left rounded-lg px-3 py-2 text-xs hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                          >
                            <span className="block font-semibold text-slate-900 dark:text-white">{i + 1}. {g.name}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void toggleDnd()}
                    disabled={dndBusy}
                    aria-pressed={dnd}
                    aria-label={dnd ? 'Do not disturb is on: tags will not notify you. Tap to turn off' : 'Turn on do not disturb: tags will not notify you'}
                    title={dnd ? 'DND on: tags won\'t notify you' : 'DND: stop tag notifications'}
                    data-testid="chat-dnd-toggle"
                    className={`shrink-0 inline-flex items-center gap-1 rounded-lg border px-2 py-2 text-[10px] font-extrabold tracking-wide cursor-pointer disabled:opacity-60 ${
                      dnd
                        ? 'border-rose-500/60 bg-rose-500/15 text-rose-600 dark:text-rose-300'
                        : 'border-slate-300 text-slate-500 hover:text-slate-800 dark:border-[var(--hd-line)] dark:text-mist-400 dark:hover:text-white'
                    }`}
                  >
                    {dnd ? <BellOff className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
                    DND
                  </button>
                  <input
                    type="text"
                    maxLength={280}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="Message player chat..."
                    className="flex-1 bg-white dark:bg-night-900 border border-slate-300 dark:border-[var(--hd-line)] rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="submit"
                    disabled={sending || !text.trim()}
                    className="p-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-40 cursor-pointer shrink-0"
                    aria-label="Send message"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </div>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onGoToWallet}
                  className="w-full py-2 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-night-900 dark:hover:bg-white/[0.06] border border-slate-300 dark:border-white/[0.1] text-xs text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white cursor-pointer"
                >
                  Deposit or fund wallet to unlock chat messaging
                </button>
              )
            ) : (
              <button
                type="button"
                onClick={onRequireAuth}
                className="w-full py-2 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-night-900 dark:hover:bg-white/[0.06] border border-slate-300 dark:border-white/[0.1] text-xs text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white cursor-pointer"
              >
                Sign in with a funded wallet to chat
              </button>
            )}
          </form>
        </>
      ) : (
        /* Private 1-on-1 Support Chat Box */
        <div className="flex-1 flex flex-col min-h-0">
          {!user ? (
            <div className="flex-1 flex flex-col items-center justify-center p-5 text-center gap-3">
              <Headphones className="w-8 h-8 text-amber-600 dark:text-amber-400" />
              <div className="text-xs font-semibold text-slate-900 dark:text-white">Direct Support Chat</div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Sign in to message Admin &amp; Support privately about deposits, withdrawals, or
                your account, or reach our Live Support desk directly on Telegram.
              </p>
              <div className="flex flex-col w-full max-w-[220px] gap-2">
                <button
                  type="button"
                  onClick={onRequireAuth}
                  className="w-full px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-xs cursor-pointer"
                >
                  Sign In to Chat
                </button>
                <a
                  href={
                    siteSettings?.telegramUrl?.startsWith('https://')
                      ? siteSettings.telegramUrl
                      : 'https://t.me/Hourdrop'
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-white font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Headphones className="w-3.5 h-3.5" />
                  <span>Live Support</span>
                  <ExternalLink className="w-3 h-3 opacity-85" />
                </a>
              </div>
            </div>
          ) : (
            <>
              <FriendList requests={social.requests} friends={social.friends} sent={social.sent} selectedId={friendPeer?.userId ?? null} supportUnread={supportUnread} onSelect={setFriendPeer} />
              {friendPeer ? (
                <FriendChat key={friendPeer.userId} userId={user.id} peer={friendPeer} />
              ) : (
              <>
              {user.isAdmin ? (
                <div className="px-3 py-2 bg-slate-50 dark:bg-night-950 border-b border-slate-200 dark:border-[var(--hd-line)] space-y-2 shrink-0">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-amber-700 dark:text-amber-300">Direct Player Chat</span>
                    <div className="flex items-center gap-2">
                      <a
                        href={
                          siteSettings?.telegramUrl?.startsWith('https://')
                            ? siteSettings.telegramUrl
                            : 'https://t.me/Hourdrop'
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 hover:underline font-medium"
                      >
                        Live Support <ExternalLink className="w-3 h-3" />
                      </a>
                      {onOpenAdminPersonalChat && (
                        <button
                          type="button"
                          onClick={() => onOpenAdminPersonalChat(selectedAdminUserId)}
                          className="text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                        >
                          Open Full Inbox
                        </button>
                      )}
                    </div>
                  </div>
                  <select
                    value={selectedAdminUserId}
                    onChange={(e) => setSelectedAdminUserId(e.target.value)}
                    className="w-full bg-white dark:bg-night-900 border border-slate-300 dark:border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                  >
                    {safeAdminThreads.map((t) => (
                      <option key={t.userId} value={t.userId}>
                        {t.username} {t.unreadCount > 0 ? `(${t.unreadCount} new)` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="px-3 py-2 bg-slate-50 dark:bg-night-950 border-b border-slate-200 dark:border-[var(--hd-line)] flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2 text-xs min-w-0">
                    <Shield className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span className="font-semibold text-slate-900 dark:text-white truncate">Personal Box · Support</span>
                  </div>
                  <a
                    href={
                      siteSettings?.telegramUrl?.startsWith('https://')
                        ? siteSettings.telegramUrl
                        : 'https://t.me/Hourdrop'
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 whitespace-nowrap transition-colors shrink-0"
                  >
                    <Headphones className="w-3 h-3" />
                    <span>Live Support</span>
                    <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                </div>
              )}

              <div
                ref={setSupportFeed}
                className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 space-y-2.5"
              >
                {activeSupportFeed.length === 0 ? (
                  <div className="text-center text-xs text-slate-500 dark:text-slate-400 py-8 px-3">
                    {user.isAdmin
                      ? 'No personal messages with this player yet. Send a direct message below.'
                      : 'Need help with a deposit, withdrawal, or bonus? Send a private message to HourDrop Support.'}
                  </div>
                ) : (
                  activeSupportFeed.map((m) => {
                    const isMine = user.isAdmin
                      ? m.senderRole === 'admin'
                      : m.senderRole === 'user';
                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[85%] px-3 py-2 rounded-xl text-xs leading-relaxed border ${
                            m.senderRole === 'admin'
                              ? 'bg-amber-400/15 border-amber-400/40 text-slate-800 dark:text-slate-100'
                              : 'bg-slate-100 dark:bg-white/[0.04] border-slate-200 dark:border-[var(--hd-line)] text-slate-800 dark:text-slate-100'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-0.5">
                            <span
                              className={`text-[10px] font-mono font-semibold ${
                                m.senderRole === 'admin' ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {m.senderRole === 'admin' ? (user.isAdmin ? m.senderName || 'ADMIN Support' : supportSenderLabel(m)) : m.username}
                            </span>
                            <span className="text-[10px] font-mono text-slate-500">
                              {new Date(m.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          <p className="break-words">{m.text}</p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <form
                onSubmit={handleSendSupport}
                className="p-3 border-t border-slate-200 dark:border-[var(--hd-line)] bg-slate-50/80 dark:bg-night-950 shrink-0 space-y-1.5"
              >
                {supportError && <p className="text-[11px] text-red-600 dark:text-red-400">{supportError}</p>}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={500}
                    value={supportInput}
                    onChange={(e) => setSupportInput(e.target.value)}
                    placeholder={
                      user.isAdmin
                        ? `Message ${selectedAdminThread?.username || 'player'}...`
                        : 'Message Support privately...'
                    }
                    className="flex-1 bg-white dark:bg-night-900 border border-slate-300 dark:border-[var(--hd-line)] rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                  />
                  <button
                    type="submit"
                    disabled={supportSending || !supportInput.trim()}
                    className="p-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 disabled:opacity-40 cursor-pointer shrink-0"
                    aria-label="Send support message"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </div>
              </form>
              </>
              )}
            </>
          )}
        </div>
      )}
    </aside>
  );

  return (
    <>
      {/* Desktop docked sidebar with smooth opening animation */}
      {desktopMounted && !roomOpen && (
        <div className={`hidden lg:block w-[300px] xl:w-[320px] 2xl:w-[340px] shrink-0 h-[calc(100dvh-var(--hd-header-h,59px))] sticky top-[var(--hd-header-h,59px)] ${desktopClosing ? 'animate-chat-close-right' : 'animate-chat-open-right'}`}>
          {content}
        </div>
      )}

      {/* Desktop chat room: chat opened mostly full screen, live streams beside it */}
      {roomOpen && (
        <div className="fixed inset-0 z-[55] hidden lg:flex items-stretch justify-center p-3 xl:p-5" data-testid="chat-room">
          <div
            className="fixed inset-0 bg-slate-900/55 dark:bg-black/65 backdrop-blur-sm animate-backdrop-fade"
            onClick={onCloseRoom}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Chat room"
            className="relative z-10 grid h-full w-full max-w-[1560px] grid-cols-[minmax(0,1fr)_minmax(360px,38%)] overflow-hidden rounded-2xl border border-[var(--wallet-border)] dark:border-night-800 shadow-2xl animate-fade-up"
          >
            <div className="min-h-0 min-w-0 [&>aside]:border-l-0">{content}</div>
            <LiveStreamsPanel
              user={user}
              onRequireAuth={onRequireAuth}
              className="border-l border-[var(--wallet-border)] dark:border-night-850"
            />
          </div>
        </div>
      )}

      {/* Mobile slide-over drawer with smooth opening animation */}
      {mobileMounted && (
        <div className="fixed inset-0 z-50 lg:hidden flex justify-end h-dvh min-h-0">
          <div
            className={`fixed inset-0 bg-slate-900/50 dark:bg-black/60 backdrop-blur-sm ${mobileClosing ? 'animate-backdrop-fade-out' : 'animate-backdrop-fade'}`}
            onClick={onCloseMobile}
          />
          <div className={`relative w-full sm:max-w-xl h-full min-h-0 z-10 pt-[env(safe-area-inset-top)] bg-[var(--valence-bg)] dark:bg-night-925 ${mobileClosing ? 'animate-drawer-out-right' : 'animate-drawer-in-right'}`}>
            {content}
          </div>
        </div>
      )}
    </>
  );
}
