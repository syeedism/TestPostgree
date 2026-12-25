import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bot,
  CheckCircle2,
  Coins,
  Crown,
  Dices,
  Flag,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Star,
  Swords,
  Timer,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import {
  LUDO_HOME_STRETCH,
  LUDO_OUTER_TRACK,
  LUDO_STAR_GLOBAL_INDICES,
  LUDO_YARD_SLOTS,
  getTokenBoardPoint,
} from '../../lib/ludoBoard';
import { soundFX } from '../../lib/sound';
import type {
  BetRecord,
  ClientLudoMatch,
  ClientUser,
  LudoColor,
  LudoLobbySummary,
  LudoMode,
  WalletType,
} from '../../types';
import { formatCryptoAmount } from '../CryptoIcon';
import { PlayerAvatar } from '../PlayerAvatar';
import { LudoArenaMatch } from './studio/LudoArenaMatch';
import './studio/studio.css';

interface LudoGameProps {
  user: ClientUser | null;
  houseEdge: number;
  walletType: WalletType;
  ludoLobbies: LudoLobbySummary[];
  latestLudoMatch: ClientLudoMatch | null;
  onWalletTypeChange: (w: WalletType) => void;
  onLobbiesUpdated: (lobbies: LudoLobbySummary[]) => void;
  onUserUpdate: (u: ClientUser) => void;
  onBetCompleted: (b: BetRecord) => void;
  onRequireAuth: () => void;
  /** Close the surrounding game window (used by the full-screen Ludo Arena). */
  onExit?: () => void;
}

const COLOR_STYLES: Record<
  LudoColor,
  {
    name: string;
    bg: string;
    softBg: string;
    border: string;
    text: string;
    pawnFill: string;
    pawnRing: string;
    triangleHex: string;
  }
> = {
  red: {
    name: 'Crimson',
    bg: 'bg-rose-600',
    softBg: 'bg-rose-500/15 dark:bg-rose-500/20',
    border: 'border-rose-500/50',
    text: 'text-rose-600 dark:text-rose-400',
    pawnFill: 'bg-gradient-to-br from-rose-400 via-red-500 to-rose-700',
    pawnRing: 'ring-rose-300',
    triangleHex: '#e11d48',
  },
  green: {
    name: 'Emerald',
    bg: 'bg-emerald-600',
    softBg: 'bg-emerald-500/15 dark:bg-emerald-500/20',
    border: 'border-emerald-500/50',
    text: 'text-emerald-600 dark:text-emerald-400',
    pawnFill: 'bg-gradient-to-br from-emerald-400 via-emerald-500 to-teal-700',
    pawnRing: 'ring-emerald-200',
    triangleHex: '#059669',
  },
  yellow: {
    name: 'Solar',
    bg: 'bg-amber-500',
    softBg: 'bg-amber-500/15 dark:bg-amber-500/20',
    border: 'border-amber-500/50',
    text: 'text-amber-600 dark:text-amber-400',
    pawnFill: 'bg-gradient-to-br from-yellow-300 via-amber-400 to-orange-500',
    pawnRing: 'ring-amber-100',
    triangleHex: '#E5A93C',
  },
  blue: {
    name: 'Cobalt',
    bg: 'bg-sky-600',
    softBg: 'bg-sky-500/15 dark:bg-sky-500/20',
    border: 'border-sky-500/50',
    text: 'text-sky-600 dark:text-sky-400',
    pawnFill: 'bg-gradient-to-br from-sky-400 via-blue-500 to-indigo-700',
    pawnRing: 'ring-sky-200',
    triangleHex: '#0284c7',
  },
};

const START_CELL_ARROWS: Record<number, { color: LudoColor; arrow: string }> = {
  0: { color: 'red', arrow: '→' },
  13: { color: 'green', arrow: '↓' },
  26: { color: 'yellow', arrow: '←' },
  39: { color: 'blue', arrow: '↑' },
};

const PIP_LAYOUTS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function DiceFace({ value, rolling }: { value: number | null; rolling: boolean }) {
  const shown = rolling ? Math.max(1, ((value ?? 3) % 6) + 1) : value ?? 6;
  const pips = PIP_LAYOUTS[shown] || PIP_LAYOUTS[6];
  return (
    <div
      className={`w-14 h-14 rounded-2xl bg-gradient-to-br from-white via-stone-100 to-stone-200 dark:from-stone-100 dark:to-stone-300 border-2 border-amber-400/70 shadow-lg p-2.5 grid grid-cols-3 grid-rows-3 place-items-center ${
        rolling ? 'animate-ludo-dice-shake' : ''
      }`}
    >
      {Array.from({ length: 9 }, (_, idx) => (
        <span
          key={idx}
          className={`w-2.5 h-2.5 rounded-full transition-transform duration-150 ${
            pips.includes(idx)
              ? shown === 6
                ? 'bg-rose-600 scale-100 shadow-xs'
                : 'bg-stone-900 scale-100'
              : 'scale-0 opacity-0'
          }`}
        />
      ))}
    </div>
  );
}

export function LudoGame({
  user,
  houseEdge,
  walletType,
  ludoLobbies,
  latestLudoMatch,
  onWalletTypeChange,
  onLobbiesUpdated,
  onUserUpdate,
  onBetCompleted,
  onRequireAuth,
  onExit,
}: LudoGameProps) {
  const [arenaMuted, setArenaMuted] = useState(() => soundFX.muted);
  const [mode, setMode] = useState<LudoMode>('pvp');
  const [playerCount, setPlayerCount] = useState<2 | 3 | 4>(4);
  const [stakeInput, setStakeInput] = useState('2');
  const [activeMatch, setActiveMatch] = useState<ClientLudoMatch | null>(null);
  const [busyAction, setBusyAction] = useState<'create' | 'join' | 'leave' | 'roll' | 'move' | 'forfeit' | null>(null);
  const [rollingDiceAnim, setRollingDiceAnim] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmForfeit, setConfirmForfeit] = useState(false);
  const [nowTs, setNowTs] = useState(Date.now());

  // Step-by-step pawn hop animation override
  const [hopOverride, setHopOverride] = useState<{
    seatIndex: number;
    tokenId: number;
    progress: number;
    hopTick: number;
  } | null>(null);
  const [captureFlash, setCaptureFlash] = useState<{
    x: number;
    y: number;
    key: number;
  } | null>(null);

  const lastSeqRef = useRef<number>(0);
  const lastWinNotifiedMatchRef = useRef<string | null>(null);
  const animTimersRef = useRef<number[]>([]);

  const clearAnimTimers = useCallback(() => {
    for (const id of animTimersRef.current) {
      window.clearTimeout(id);
    }
    animTimersRef.current = [];
  }, []);

  useEffect(() => {
    return () => clearAnimTimers();
  }, [clearAnimTimers]);

  // Countdown tick for active match turn deadline
  useEffect(() => {
    if (!activeMatch || activeMatch.status !== 'PLAYING') return;
    const t = window.setInterval(() => setNowTs(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [activeMatch?.id, activeMatch?.status]);

  // Initial lobby & active match hydration
  const fetchLobbies = useCallback(async () => {
    try {
      const res = await apiRequest<{
        lobbies: LudoLobbySummary[];
        activeMatch: ClientLudoMatch | null;
      }>('/api/ludo/lobbies');
      if (Array.isArray(res.lobbies)) {
        onLobbiesUpdated(res.lobbies);
      }
      if (res.activeMatch) {
        setActiveMatch((prev) => {
          if (prev && (prev.status === 'FINISHED' || prev.status === 'CANCELLED') && prev.id !== res.activeMatch!.id) {
            return res.activeMatch;
          }
          return res.activeMatch;
        });
      }
    } catch {
      // Ignore transient lobby fetch errors
    }
  }, [onLobbiesUpdated]);

  useEffect(() => {
    void fetchLobbies();
  }, [fetchLobbies, user?.id]);

  // Sync live WS match updates into activeMatch
  useEffect(() => {
    if (!latestLudoMatch) return;
    setActiveMatch((prev) => {
      if (prev && prev.id === latestLudoMatch.id) {
        return latestLudoMatch;
      }
      if (
        !prev &&
        user &&
        (latestLudoMatch.status === 'WAITING' || latestLudoMatch.status === 'PLAYING') &&
        latestLudoMatch.seats.some((s) => s.userId === user.id && !s.forfeited)
      ) {
        return latestLudoMatch;
      }
      return prev;
    });
  }, [latestLudoMatch, user]);

  // Safety polling when in an active room (covers WS hiccups)
  useEffect(() => {
    if (!activeMatch || (activeMatch.status !== 'WAITING' && activeMatch.status !== 'PLAYING')) {
      return;
    }
    const matchId = activeMatch.id;
    const timer = window.setInterval(() => {
      void apiRequest<{ match: ClientLudoMatch }>(`/api/ludo/matches/${matchId}`)
        .then((res) => {
          if (res.match) {
            setActiveMatch((prev) =>
              prev && prev.id === res.match.id && res.match.updatedAt >= prev.updatedAt
                ? res.match
                : prev
            );
          }
        })
        .catch(() => undefined);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [activeMatch?.id, activeMatch?.status]);

  // Animate step-by-step pawn hops & sound FX whenever a new moveSeq arrives
  useEffect(() => {
    if (!activeMatch) {
      lastSeqRef.current = 0;
      setHopOverride(null);
      return;
    }
    const move = activeMatch.lastMove;
    if (!move || move.seq <= lastSeqRef.current) {
      if (activeMatch.moveSeq === 0) lastSeqRef.current = 0;
      return;
    }
    lastSeqRef.current = move.seq;
    clearAnimTimers();

    if (move.tokenId !== null && move.toProgress >= 0) {
      const steps: number[] = [];
      if (move.fromProgress === -1) {
        steps.push(0);
      } else {
        for (let p = move.fromProgress + 1; p <= move.toProgress; p++) {
          steps.push(p);
        }
      }

      if (steps.length > 0) {
        const reduced =
          typeof window !== 'undefined' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const stepMs = reduced ? 0 : 120;

        if (stepMs === 0) {
          soundFX.pawnHop(0);
          setHopOverride(null);
        } else {
          steps.forEach((prog, idx) => {
            const t = window.setTimeout(() => {
              soundFX.pawnHop(idx);
              setHopOverride({
                seatIndex: move.seatIndex,
                tokenId: move.tokenId!,
                progress: prog,
                hopTick: idx + 1,
              });
            }, idx * stepMs);
            animTimersRef.current.push(t);
          });

          const endT = window.setTimeout(() => {
            setHopOverride(null);
            if (move.captured.length > 0) {
              soundFX.pawnCapture();
              const pt = getTokenBoardPoint(move.seatIndex, move.tokenId!, move.toProgress);
              setCaptureFlash({ x: pt.x, y: pt.y, key: move.seq });
            } else if (move.reachedHome) {
              soundFX.pawnHome();
            }
          }, steps.length * stepMs + 40);
          animTimersRef.current.push(endT);
        }
      }
    }

    if (
      activeMatch.status === 'FINISHED' &&
      activeMatch.winnerUserId === user?.id &&
      lastWinNotifiedMatchRef.current !== activeMatch.id
    ) {
      lastWinNotifiedMatchRef.current = activeMatch.id;
      soundFX.win();
      // Refresh user wallet + latest bet record
      void apiRequest<{ user: ClientUser | null; recentBets?: BetRecord[] }>('/api/bootstrap')
        .then((boot) => {
          if (boot.user) onUserUpdate(boot.user);
          if (Array.isArray(boot.recentBets)) {
            const ownBet = boot.recentBets.find(
              (b) => b.game === 'ludo' && b.userId === user?.id
            );
            if (ownBet) onBetCompleted(ownBet);
          }
        })
        .catch(() => undefined);
    } else if (
      activeMatch.status === 'FINISHED' &&
      activeMatch.winnerUserId !== user?.id &&
      lastWinNotifiedMatchRef.current !== activeMatch.id
    ) {
      lastWinNotifiedMatchRef.current = activeMatch.id;
      soundFX.bust();
    }
  }, [activeMatch, clearAnimTimers, onBetCompleted, onUserUpdate, user?.id]);

  // Clear capture ring after animation completes
  useEffect(() => {
    if (!captureFlash) return;
    const t = window.setTimeout(() => setCaptureFlash(null), 650);
    return () => window.clearTimeout(t);
  }, [captureFlash]);

  const effectiveWallet: WalletType = mode === 'pvp' ? 'main' : walletType;
  const stakeNum = Math.max(0, Number(stakeInput) || 0);
  const previewPot = stakeNum * playerCount;
  const previewWinnerPayout = previewPot * ((100 - houseEdge) / 100);

  const selectedBalance = user
    ? effectiveWallet === 'bonus'
      ? user.bonusBalanceUsdt || 0
      : effectiveWallet === 'rain'
        ? user.rainBalanceUsdt || 0
        : user.balances.USDT || 0
    : 0;

  const mySeat = useMemo(() => {
    if (!activeMatch || !user) return null;
    return activeMatch.seats.find((s) => s.userId === user.id && !s.forfeited) || null;
  }, [activeMatch, user]);

  const isMyTurn = Boolean(
    activeMatch &&
      mySeat &&
      activeMatch.status === 'PLAYING' &&
      activeMatch.currentTurnSeatIndex === mySeat.seatIndex
  );

  const canRoll = Boolean(isMyTurn && activeMatch?.turnPhase === 'ROLL' && !busyAction);
  const canMove = Boolean(
    isMyTurn &&
      activeMatch?.turnPhase === 'MOVE' &&
      (activeMatch.legalTokenIds?.length || 0) > 0 &&
      !busyAction
  );

  // Sound cues: opponent dice rolls and "your turn" ping
  const busyRef = useRef(busyAction);
  busyRef.current = busyAction;
  const rollSeenRef = useRef<{ id: string; n: number } | null>(null);
  useEffect(() => {
    if (!activeMatch) {
      rollSeenRef.current = null;
      return;
    }
    const seen = rollSeenRef.current;
    if (seen && seen.id === activeMatch.id && activeMatch.rollCount > seen.n && busyRef.current !== 'roll') {
      soundFX.diceRattle();
    }
    rollSeenRef.current = { id: activeMatch.id, n: activeMatch.rollCount };
  }, [activeMatch]);
  const wasMyTurnRef = useRef(false);
  useEffect(() => {
    if (isMyTurn && !wasMyTurnRef.current) soundFX.safeTile(3);
    wasMyTurnRef.current = isMyTurn;
  }, [isMyTurn]);

  const handleCreateMatch = async () => {
    setErrorMsg('');
    if (!user) {
      onRequireAuth();
      return;
    }
    if (stakeNum <= 0) {
      setErrorMsg('Enter a positive stake amount.');
      return;
    }
    setBusyAction('create');
    try {
      const res = await apiRequest<{
        match: ClientLudoMatch;
        lobbies: LudoLobbySummary[];
        user: ClientUser;
      }>('/api/ludo/create', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          playerCount,
          stakeUsdt: stakeNum,
          walletType: effectiveWallet,
        }),
      });
      soundFX.click();
      onUserUpdate(res.user);
      onLobbiesUpdated(res.lobbies);
      setActiveMatch(res.match);
      setConfirmForfeit(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start Ludo room.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleJoinMatch = async (matchId: string) => {
    setErrorMsg('');
    if (!user) {
      onRequireAuth();
      return;
    }
    setBusyAction('join');
    try {
      const res = await apiRequest<{
        match: ClientLudoMatch;
        lobbies: LudoLobbySummary[];
        user: ClientUser;
      }>('/api/ludo/join', {
        method: 'POST',
        body: JSON.stringify({ matchId }),
      });
      soundFX.click();
      onUserUpdate(res.user);
      onLobbiesUpdated(res.lobbies);
      setActiveMatch(res.match);
      setConfirmForfeit(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to join Ludo room.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleOpenExistingMatch = async (matchId: string) => {
    setErrorMsg('');
    try {
      const res = await apiRequest<{ match: ClientLudoMatch }>(`/api/ludo/matches/${matchId}`);
      setActiveMatch(res.match);
      setConfirmForfeit(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load match.');
    }
  };

  const handleLeaveWaiting = async () => {
    if (!activeMatch) return;
    setErrorMsg('');
    setBusyAction('leave');
    try {
      const res = await apiRequest<{
        match: ClientLudoMatch;
        lobbies: LudoLobbySummary[];
        user: ClientUser;
      }>('/api/ludo/leave', {
        method: 'POST',
        body: JSON.stringify({ matchId: activeMatch.id }),
      });
      soundFX.click();
      onUserUpdate(res.user);
      onLobbiesUpdated(res.lobbies);
      setActiveMatch(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to leave room.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleForfeit = async () => {
    if (!activeMatch) return;
    setErrorMsg('');
    setBusyAction('forfeit');
    try {
      const res = await apiRequest<{
        match: ClientLudoMatch;
        lobbies: LudoLobbySummary[];
        user: ClientUser;
      }>('/api/ludo/forfeit', {
        method: 'POST',
        body: JSON.stringify({ matchId: activeMatch.id }),
      });
      soundFX.bust();
      onUserUpdate(res.user);
      onLobbiesUpdated(res.lobbies);
      setActiveMatch(res.match);
      setConfirmForfeit(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to forfeit match.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRollDice = useCallback(async () => {
    if (!activeMatch || !canRoll) return;
    setErrorMsg('');
    setBusyAction('roll');
    setRollingDiceAnim(true);
    soundFX.diceRattle();
    try {
      const res = await apiRequest<{ match: ClientLudoMatch; user: ClientUser }>(
        '/api/ludo/roll',
        {
          method: 'POST',
          body: JSON.stringify({ matchId: activeMatch.id }),
        }
      );
      window.setTimeout(() => {
        setRollingDiceAnim(false);
      }, 240);
      setActiveMatch(res.match);
      onUserUpdate(res.user);
    } catch (err) {
      setRollingDiceAnim(false);
      setErrorMsg(err instanceof Error ? err.message : 'Failed to roll dice.');
    } finally {
      setBusyAction(null);
    }
  }, [activeMatch, canRoll, onUserUpdate]);

  const handleMoveToken = useCallback(
    async (tokenId: number) => {
      if (!activeMatch || !canMove) return;
      if (!activeMatch.legalTokenIds.includes(tokenId)) return;
      setErrorMsg('');
      setBusyAction('move');
      try {
        const res = await apiRequest<{ match: ClientLudoMatch; user: ClientUser }>(
          '/api/ludo/move',
          {
            method: 'POST',
            body: JSON.stringify({ matchId: activeMatch.id, tokenId }),
          }
        );
        setActiveMatch(res.match);
        onUserUpdate(res.user);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Invalid pawn move.');
      } finally {
        setBusyAction(null);
      }
    },
    [activeMatch, canMove, onUserUpdate]
  );

  // Keyboard shortcuts: Space to roll dice, 1-4 to pick legal pawn
  useEffect(() => {
    if (!activeMatch || activeMatch.status !== 'PLAYING') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.code === 'Space' && canRoll) {
        e.preventDefault();
        void handleRollDice();
      } else if (canMove && ['1', '2', '3', '4'].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (activeMatch.legalTokenIds.includes(idx)) {
          e.preventDefault();
          void handleMoveToken(idx);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeMatch, canMove, canRoll, handleMoveToken, handleRollDice]);

  // Compute rendered pawns with overlap fanning for co-located tokens
  const renderedPawns = useMemo(() => {
    if (!activeMatch) return [];
    const raw: {
      key: string;
      seatIndex: number;
      tokenId: number;
      color: LudoColor;
      progress: number;
      point: { x: number; y: number };
      isLegal: boolean;
      isHopping: boolean;
      forfeited: boolean;
    }[] = [];

    for (const seat of activeMatch.seats) {
      for (const token of seat.tokens) {
        const isHopping =
          Boolean(
            hopOverride &&
              hopOverride.seatIndex === seat.seatIndex &&
              hopOverride.tokenId === token.id
          );
        const effProgress = isHopping ? hopOverride!.progress : token.progress;
        const point = getTokenBoardPoint(seat.seatIndex, token.id, effProgress);
        const isLegal = Boolean(
          canMove &&
            mySeat?.seatIndex === seat.seatIndex &&
            activeMatch.legalTokenIds.includes(token.id)
        );
        raw.push({
          key: `${seat.seatIndex}-${token.id}`,
          seatIndex: seat.seatIndex,
          tokenId: token.id,
          color: seat.color,
          progress: effProgress,
          point,
          isLegal,
          isHopping,
          forfeited: Boolean(seat.forfeited),
        });
      }
    }

    // Group overlapping tokens (same square) into subtle offsets
    const groups = new Map<string, typeof raw>();
    for (const item of raw) {
      const k = `${item.point.x.toFixed(2)}:${item.point.y.toFixed(2)}`;
      const list = groups.get(k) || [];
      list.push(item);
      groups.set(k, list);
    }

    const offsets = [
      { dx: -0.17, dy: -0.17 },
      { dx: 0.17, dy: -0.17 },
      { dx: -0.17, dy: 0.17 },
      { dx: 0.17, dy: 0.17 },
    ];

    return raw.map((item) => {
      const k = `${item.point.x.toFixed(2)}:${item.point.y.toFixed(2)}`;
      const grp = groups.get(k) || [item];
      if (grp.length <= 1 || item.progress === -1) {
        return { ...item, x: item.point.x, y: item.point.y, stackedCount: 1 };
      }
      const posIdx = grp.findIndex((g) => g.key === item.key);
      const off = offsets[posIdx % offsets.length];
      return {
        ...item,
        x: item.point.x + off.dx,
        y: item.point.y + off.dy,
        stackedCount: grp.length,
      };
    });
  }, [activeMatch, canMove, hopOverride, mySeat?.seatIndex]);

  // Helper: map 15x15 home stretch cells for quick styling
  const homeCellColorMap = useMemo(() => {
    const map = new Map<string, LudoColor>();
    const seatColors: LudoColor[] = ['red', 'green', 'yellow', 'blue'];
    for (let s = 0; s < 4; s++) {
      for (const cell of LUDO_HOME_STRETCH[s]) {
        map.set(`${cell.row}:${cell.col}`, seatColors[s]);
      }
    }
    return map;
  }, []);

  const trackCellMap = useMemo(() => {
    const map = new Map<string, number>();
    LUDO_OUTER_TRACK.forEach((cell, idx) => {
      map.set(`${cell.row}:${cell.col}`, idx);
    });
    return map;
  }, []);

  // =======================
  // ARENA LOBBY VIEW
  // =======================
  if (!activeMatch) {
    const waitingOrPlaying = ludoLobbies.filter(
      (l) => l.status === 'WAITING' || l.status === 'PLAYING'
    );

    return (
      <div className="dark space-y-5 rounded-3xl bg-night-925 p-3 sm:p-4 border border-[#f2b824]/20 shadow-[0_0_40px_-12px_rgba(242,184,36,0.35)] text-white">
        {/* Compact Header */}
        <div className="rounded-2xl border border-stone-200 dark:border-[var(--hd-line)] bg-white dark:bg-night-900 p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-mono text-cyan-600 dark:text-cyan-400 font-semibold">
              <Swords className="w-3.5 h-3.5" />
              <span>Skill Game Zone · Provably Fair</span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-stone-950 dark:text-white tracking-tight">
              PvP Ludo Arena
            </h2>
            <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 max-w-xl">
              Challenge live players with your Main Wallet USDT or battle smart bots in 2P, 3P, or 4P tables. Server-authoritative rolls and instant winner payouts.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => void fetchLobbies()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-night-850 dark:hover:bg-night-750 border border-stone-200 dark:border-[var(--hd-line)] text-xs font-semibold text-stone-800 dark:text-stone-200 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh Rooms</span>
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Match Builder Card */}
          <div className="lg:col-span-5 rounded-2xl border border-stone-200 dark:border-[var(--hd-line)] bg-white dark:bg-night-900 p-5 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-stone-950 dark:text-white">
                Create Match
              </h3>
              <span className="text-[11px] font-mono tabular-nums text-stone-500 dark:text-stone-400">
                House Fee: {houseEdge.toFixed(1)}%
              </span>
            </div>

            {/* Opponent Mode */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Match Mode
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMode('pvp')}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                    mode === 'pvp'
                      ? 'bg-cyan-500/15 border-cyan-500/60 text-cyan-800 dark:text-cyan-200 shadow-xs'
                      : 'bg-stone-50 dark:bg-night-925 border-stone-200 dark:border-white/[0.08] text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>vs Players (PvP)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('bots')}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                    mode === 'bots'
                      ? 'bg-amber-500/15 border-amber-500/60 text-amber-800 dark:text-amber-200 shadow-xs'
                      : 'bg-stone-50 dark:bg-night-925 border-stone-200 dark:border-white/[0.08] text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                  }`}
                >
                  <Bot className="w-3.5 h-3.5" />
                  <span>vs Bots (Solo)</span>
                </button>
              </div>
            </div>

            {/* Player Count */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Table Size
              </label>
              <div className="grid grid-cols-3 gap-2">
                {([2, 3, 4] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setPlayerCount(cnt)}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                      playerCount === cnt
                        ? 'bg-emerald-500/15 border-emerald-500/60 text-emerald-800 dark:text-emerald-200'
                        : 'bg-stone-50 dark:bg-night-925 border-stone-200 dark:border-white/[0.08] text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                    }`}
                  >
                    {cnt} Players
                  </button>
                ))}
              </div>
            </div>

            {/* Wallet Source */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  Wallet
                </span>
                {user && (
                  <span className="font-mono tabular-nums text-stone-600 dark:text-stone-300">
                    Avail: {formatCryptoAmount(selectedBalance, 'USDT')} USDT
                  </span>
                )}
              </div>
              {mode === 'pvp' ? (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-xs text-emerald-800 dark:text-emerald-200">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <Wallet className="w-3.5 h-3.5" />
                    Main Wallet (Required for PvP)
                  </span>
                  <span className="font-mono text-[11px] opacity-85">Instant Escrow</span>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-1.5">
                  {(['main', 'rain', 'bonus'] as WalletType[]).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => onWalletTypeChange(w)}
                      className={`py-2 px-2 rounded-xl border text-[11px] font-semibold capitalize whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                        walletType === w
                          ? 'bg-amber-500/15 border-amber-500/60 text-amber-800 dark:text-amber-200'
                          : 'bg-stone-50 dark:bg-night-925 border-stone-200 dark:border-white/[0.08] text-stone-600 dark:text-stone-400'
                      }`}
                    >
                      {w}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Stake Amount */}
            <div className="space-y-2">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Entry Stake (USDT)
              </label>
              <div className="relative">
                <input
                  type="number"
                  min={0.01}
                  step="0.5"
                  value={stakeInput}
                  onChange={(e) => setStakeInput(e.target.value)}
                  className="w-full bg-stone-50 dark:bg-night-950 border border-stone-300 dark:border-[var(--hd-line)] rounded-xl px-3.5 py-2.5 text-sm font-mono tabular-nums font-bold text-stone-950 dark:text-white focus:outline-none focus:border-cyan-500"
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-mono text-stone-500">
                  USDT
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {[1, 2, 5, 10, 25].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setStakeInput(String(preset))}
                    className="py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-night-850 dark:hover:bg-night-750 text-[11px] font-mono tabular-nums font-semibold text-stone-800 dark:text-stone-200 cursor-pointer transition-colors"
                  >
                    ${preset}
                  </button>
                ))}
              </div>
            </div>

            {/* Pot Preview */}
            <div className="rounded-xl bg-stone-50 dark:bg-night-950 border border-stone-200 dark:border-white/[0.08] p-3.5 grid grid-cols-2 gap-3">
              <div>
                <div className="text-[11px] text-stone-500 dark:text-stone-400">Total Pot</div>
                <div className="font-mono tabular-nums text-sm font-bold text-stone-950 dark:text-white">
                  ${previewPot.toFixed(2)} USDT
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-stone-500 dark:text-stone-400">Winner Payout</div>
                <div className="font-mono tabular-nums text-sm font-bold text-emerald-600 dark:text-emerald-400">
                  ${previewWinnerPayout.toFixed(2)} USDT
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleCreateMatch()}
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-cyan-400 via-teal-400 to-emerald-400 hover:brightness-105 text-stone-950 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer shadow-sm transition-all disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>
                {busyAction === 'create'
                  ? 'Creating Table...'
                  : mode === 'pvp'
                    ? `Create ${playerCount}P PvP Room`
                    : `Start ${playerCount}P Bot Match`}
              </span>
            </button>
          </div>

          {/* Open & Active Lobbies */}
          <div className="lg:col-span-7 rounded-2xl border border-stone-200 dark:border-[var(--hd-line)] bg-white dark:bg-night-900 overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-stone-200 dark:border-[var(--hd-line)] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-500" />
                <h3 className="font-display text-base font-bold text-stone-950 dark:text-white">
                  Live PvP Rooms
                </h3>
              </div>
              <span className="font-mono tabular-nums text-xs text-stone-500 dark:text-stone-400">
                {waitingOrPlaying.length} active
              </span>
            </div>

            {waitingOrPlaying.length === 0 ? (
              <div className="flex-1 p-8 flex flex-col items-center justify-center text-center space-y-2">
                <Swords className="w-8 h-8 text-stone-400 dark:text-stone-500" />
                <div className="text-sm font-semibold text-stone-800 dark:text-stone-200">
                  No open PvP rooms right now
                </div>
                <p className="text-xs text-stone-500 dark:text-stone-400 max-w-sm">
                  Create a 2P, 3P, or 4P room on the left for real players to join, or launch an instant solo match against bots.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-stone-200 dark:divide-white/[0.07]">
                {waitingOrPlaying.map((lobby) => {
                  const isJoined = Boolean(
                    user && lobby.seats.some((s) => s.userId === user.id)
                  );
                  const isOpen = lobby.status === 'WAITING';
                  return (
                    <div
                      key={lobby.id}
                      className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-stone-50 dark:hover:bg-white/[0.02] transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <PlayerAvatar
                          username={lobby.hostUsername}
                          avatarUrl={lobby.seats[0]?.avatarUrl}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs font-bold text-stone-950 dark:text-white">
                            <span className="truncate max-w-[130px]">{lobby.hostUsername}</span>
                            <span className="font-mono text-[11px] text-cyan-600 dark:text-cyan-400">
                              {lobby.seats.length}/{lobby.playerCount}P
                            </span>
                            <span
                              className={`text-[10px] font-mono ${
                                isOpen
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {isOpen ? 'Open' : 'Playing'}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-stone-500 dark:text-stone-400 mt-0.5">
                            Stake ${lobby.stakeUsdt.toFixed(2)} · Win Pot $
                            {lobby.winnerPayoutUsdt.toFixed(2)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {isJoined ? (
                          <button
                            type="button"
                            onClick={() => void handleOpenExistingMatch(lobby.id)}
                            className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-bold text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                          >
                            Resume Table
                          </button>
                        ) : isOpen ? (
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => void handleJoinMatch(lobby.id)}
                            className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-400 hover:brightness-105 text-stone-950 font-bold text-xs whitespace-nowrap shrink-0 cursor-pointer transition-all disabled:opacity-50"
                          >
                            Join ${lobby.stakeUsdt.toFixed(2)}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleOpenExistingMatch(lobby.id)}
                            className="px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-night-850 dark:hover:bg-night-750 text-stone-700 dark:text-stone-300 font-semibold text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                          >
                            Spectate
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =======================
  // LIVE MATCH VIEW (HourDrop Studio "Ludo Arena" cabinet)
  // =======================
  const matchWalletBalance = user
    ? activeMatch.walletType === 'bonus'
      ? user.bonusBalanceUsdt || 0
      : activeMatch.walletType === 'rain'
        ? user.rainBalanceUsdt || 0
        : user.balances.USDT || 0
    : 0;

  // Portal to <body>: the game window's content wrapper is animated (transformed), which would
  // otherwise turn this full-screen layer into a zero-height box and leave the screen blank.
  const arena = (
    <LudoArenaMatch
      match={activeMatch}
      userId={user?.id}
      mySeatIndex={mySeat ? mySeat.seatIndex : null}
      pawns={renderedPawns}
      captureFlash={captureFlash}
      rolling={rollingDiceAnim}
      nowTs={nowTs}
      canRoll={canRoll}
      canMove={canMove}
      isMyTurn={isMyTurn}
      busy={busyAction !== null}
      errorMsg={errorMsg}
      confirmForfeit={confirmForfeit}
      setConfirmForfeit={setConfirmForfeit}
      walletBalance={matchWalletBalance}
      muted={arenaMuted}
      onToggleMute={() => {
        soundFX.muted = !soundFX.muted;
        setArenaMuted(soundFX.muted);
      }}
      onRoll={() => void handleRollDice()}
      onMove={(tid) => void handleMoveToken(tid)}
      onForfeit={() => void handleForfeit()}
      onLeaveWaiting={() => void handleLeaveWaiting()}
      onBack={() => setActiveMatch(null)}
      onPlayAgain={() => {
        setActiveMatch(null);
        void handleCreateMatch();
      }}
      onExit={onExit}
    />
  );
  return typeof document === 'undefined' ? arena : createPortal(arena, document.body);
}
