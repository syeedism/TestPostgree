import { PokerStartTime } from './PokerStartTime';
import { PokerHandHint } from './PokerHandHint';
import { ModalPortal } from '../../ModalPortal';
import {
  ArrowLeft,
  ChevronUp,
  Coins,
  Copy,
  Lock,
  LogOut,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { computePayouts, defaultPayoutSplits, placeLabel } from '../../../lib/pokerPayouts';
import { createPortal } from 'react-dom';
import { apiRequest } from '../../../lib/api';
import { soundFX } from '../../../lib/sound';
import type {
  ClientUser,
  PokerActionType,
  PokerSeatPublic,
  PokerTableDetail,
  PokerTableSummary,
} from '../../../types';
import { PlayingCard } from './PlayingCard';
import { PokerChipStack } from './PokerChipStack';

interface PokerTableViewProps {
  table: PokerTableDetail;
  user: ClientUser | null;
  onBackToLobby: () => void;
  onCopyShareLink: () => void;
  onTableMutated: (table: PokerTableDetail, tables?: PokerTableSummary[], updatedUser?: ClientUser) => void;
  onRequireAuth: () => void;
  onNotify: (msg: string) => void;
}

const SEAT_POSITIONS: Record<number, { x: string; y: string }[]> = {
  2: [
    { x: '50%', y: '88%' },
    { x: '50%', y: '10%' },
  ],
  4: [
    { x: '50%', y: '88%' },
    { x: '11%', y: '50%' },
    { x: '50%', y: '10%' },
    { x: '89%', y: '50%' },
  ],
  6: [
    { x: '50%', y: '88%' },
    { x: '13%', y: '70%' },
    { x: '13%', y: '28%' },
    { x: '50%', y: '10%' },
    { x: '87%', y: '28%' },
    { x: '87%', y: '70%' },
  ],
  9: [
    { x: '50%', y: '89%' },
    { x: '22%', y: '83%' },
    { x: '9%', y: '58%' },
    { x: '13%', y: '26%' },
    { x: '36%', y: '10%' },
    { x: '64%', y: '10%' },
    { x: '87%', y: '26%' },
    { x: '91%', y: '58%' },
    { x: '78%', y: '83%' },
  ],
};

const SEAT_POSITIONS_PORTRAIT: Record<number, { x: string; y: string }[]> = {
  2: [{ x: '50%', y: '90%' }, { x: '50%', y: '9%' }],
  4: [{ x: '50%', y: '90%' }, { x: '13%', y: '50%' }, { x: '50%', y: '9%' }, { x: '87%', y: '50%' }],
  6: [
    { x: '50%', y: '90%' },
    { x: '14%', y: '72%' },
    { x: '14%', y: '30%' },
    { x: '50%', y: '9%' },
    { x: '86%', y: '30%' },
    { x: '86%', y: '72%' },
  ],
  9: [
    { x: '50%', y: '91%' },
    { x: '17%', y: '82%' },
    { x: '12%', y: '62%' },
    { x: '12%', y: '41%' },
    { x: '26%', y: '19%' },
    { x: '74%', y: '19%' },
    { x: '88%', y: '41%' },
    { x: '88%', y: '62%' },
    { x: '83%', y: '82%' },
  ],
};

// Fixed design spaces; the whole table is scaled to fit the available area.
const DESIGN_LANDSCAPE = { w: 980, h: 540, seatW: 176, inset: 36 };
const DESIGN_PORTRAIT = { w: 440, h: 680, seatW: 120, inset: 18 };

function getSeatCoords(
  maxSeats: number,
  visualSlot: number,
  portrait = false
): { x: string; y: string } {
  const bucket = maxSeats <= 2 ? 2 : maxSeats <= 4 ? 4 : maxSeats <= 6 ? 6 : 9;
  const arr = (portrait ? SEAT_POSITIONS_PORTRAIT : SEAT_POSITIONS)[bucket];
  return arr[visualSlot % arr.length];
}

export function PokerTableView({
  table,
  user,
  onBackToLobby,
  onCopyShareLink,
  onTableMutated,
  onRequireAuth,
  onNotify,
}: PokerTableViewProps) {
  const isCash = table.kind === 'cash';
  const fmtAmt = (n: number) => (isCash ? `$${n.toFixed(2)}` : Math.round(n).toLocaleString());

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isBrowserFullscreen, setIsBrowserFullscreen] = useState(false);
  const [muted, setMuted] = useState(soundFX.muted);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [raiseAmount, setRaiseAmount] = useState(table.minRaiseTo);
  const [submittingAction, setSubmittingAction] = useState(false);
  const [raiseOpen, setRaiseOpen] = useState(false);

  const [seatBuyInIndex, setSeatBuyInIndex] = useState<number | null>(null);
  const [buyInAmount, setBuyInAmount] = useState<number>(table.minBuyIn);
  const [passcodePromptOpen, setPasscodePromptOpen] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);

  const prevStageRef = useRef(table.stage);
  const prevTurnRef = useRef(table.currentTurnSeat);
  // Full-screen table: stop the page behind it from scrolling so the action dock can never be pushed off-screen.
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [hostBox, setHostBox] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const update = () => setHostBox({ w: el.clientWidth, h: el.clientHeight });
    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    }
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const portrait = hostBox.w > 0 && hostBox.h > 0 && hostBox.w / hostBox.h < 0.95;
  const design = portrait ? DESIGN_PORTRAIT : DESIGN_LANDSCAPE;
  const tableScale =
    hostBox.w > 0 && hostBox.h > 0
      ? Math.max(0.3, Math.min(hostBox.w / design.w, hostBox.h / design.h, 1.15))
      : 0.6;

  const heroSeat = useMemo(
    () => (user ? table.seats.find((s) => s.userId === user.id) ?? null : null),
    [table.seats, user]
  );

  const isMyTurn = Boolean(
    heroSeat &&
      !heroSeat.eliminated &&
      !heroSeat.folded &&
      table.currentTurnSeat === heroSeat.seatIndex &&
      table.stage !== 'waiting' &&
      table.stage !== 'showdown'
  );

  useEffect(() => {
    const onFsChange = () => setIsBrowserFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && sidebarOpen) setSidebarOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sidebarOpen]);

  useEffect(() => {
    if (!table.turnDeadlineMs) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 200);
    return () => window.clearInterval(id);
  }, [table.turnDeadlineMs]);

  useEffect(() => {
    if (!heroSeat) return;
    const maxBet = heroSeat.currentBet + heroSeat.stack;
    const clamped = Math.min(maxBet, Math.max(table.minRaiseTo, table.bigBlind));
    setRaiseAmount(isCash ? Number(clamped.toFixed(2)) : Math.round(clamped));
  }, [table.minRaiseTo, table.bigBlind, table.highestBet, heroSeat, isCash]);

  useEffect(() => {
    if (!soundFX.muted) {
      if (prevStageRef.current !== table.stage) {
        if (table.stage === 'showdown') soundFX.win();
        else if (table.stage !== 'waiting') soundFX.click();
      }
      if (
        heroSeat &&
        table.currentTurnSeat === heroSeat.seatIndex &&
        prevTurnRef.current !== heroSeat.seatIndex
      ) {
        soundFX.card();
      }
    }
    prevStageRef.current = table.stage;
    prevTurnRef.current = table.currentTurnSeat;
  }, [table.stage, table.currentTurnSeat, heroSeat]);

  const toggleSound = () => {
    soundFX.muted = !soundFX.muted;
    setMuted(soundFX.muted);
  };

  const toggleBrowserFullscreen = async () => {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
      else await document.exitFullscreen();
    } catch {
      onNotify('Browser fullscreen is restricted in this frame.');
    }
  };

  const turnRemainingMs = table.turnDeadlineMs ? Math.max(0, table.turnDeadlineMs - nowMs) : 0;
  const turnSecondsLeft = Math.ceil(turnRemainingMs / 1000);
  const turnPct = Math.min(100, Math.max(0, (turnRemainingMs / 25000) * 100));

  const seatByIndex = useMemo(() => {
    const m = new Map<number, PokerSeatPublic>();
    for (const s of table.seats) m.set(s.seatIndex, s);
    return m;
  }, [table.seats]);

  const rotationOffset = heroSeat ? heroSeat.seatIndex : 0;

  useEffect(() => {
    if (!isMyTurn) setRaiseOpen(false);
  }, [isMyTurn, table.handNumber, table.stage]);

  const handleAction = async (action: PokerActionType, customRaiseTo?: number) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setSubmittingAction(true);
    try {
      const data = await apiRequest<{ table: PokerTableDetail }>(
        `/api/poker/tables/${table.id}/action`,
        {
          method: 'POST',
          body: JSON.stringify({ action, raiseToAmount: customRaiseTo }),
        }
      );
      if (action !== 'fold') soundFX.click();
      onTableMutated(data.table);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Action rejected.');
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleLeaveOrUnregister = async () => {
    if (!user) return;
    try {
      const data = await apiRequest<{
        table: PokerTableDetail;
        tables: PokerTableSummary[];
        user?: ClientUser;
      }>(`/api/poker/tables/${table.id}/leave`, { method: 'POST' });
      onTableMutated(data.table, data.tables, data.user);
      onNotify(
        isCash ? 'Cashed out remaining stack to your Main Wallet.' : 'Unregistered from tournament.'
      );
      onBackToLobby();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not leave table.');
    }
  };

  const handleStartTournament = async () => {
    if (!user) return;
    try {
      const data = await apiRequest<{ table: PokerTableDetail; tables: PokerTableSummary[] }>(
        `/api/poker/tables/${table.id}/start`,
        { method: 'POST' }
      );
      onTableMutated(data.table, data.tables);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to start tournament.');
    }
  };

  const handleTournamentRegister = async () => {
    if (!user) {
      setSidebarOpen(false);
      onRequireAuth();
      return;
    }
    if (table.isPasscodeProtected) {
      setSidebarOpen(false);
      setPasscodeInput('');
      setJoinError(null);
      setPasscodePromptOpen(true);
      return;
    }
    try {
      const data = await apiRequest<{
        table: PokerTableDetail;
        tables: PokerTableSummary[];
        user?: ClientUser;
      }>(`/api/poker/tables/${table.id}/join`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      onTableMutated(data.table, data.tables, data.user);
      onNotify('Registered for tournament!');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Registration failed.');
    }
  };

  const handleConfirmTournamentPasscode = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!passcodeInput.trim()) {
      setJoinError('Enter the tournament passcode.');
      return;
    }
    setJoinError(null);
    try {
      const data = await apiRequest<{
        table: PokerTableDetail;
        tables: PokerTableSummary[];
        user?: ClientUser;
      }>(`/api/poker/tables/${table.id}/join`, {
        method: 'POST',
        body: JSON.stringify({ passcode: passcodeInput.trim() }),
      });
      setPasscodePromptOpen(false);
      setPasscodeInput('');
      onTableMutated(data.table, data.tables, data.user);
      onNotify('Registered for tournament!');
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Registration failed.');
    }
  };

  const handleSitCashSeat = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || seatBuyInIndex === null) return;
    setJoinError(null);
    try {
      const data = await apiRequest<{
        table: PokerTableDetail;
        tables: PokerTableSummary[];
        user?: ClientUser;
      }>(`/api/poker/tables/${table.id}/join`, {
        method: 'POST',
        body: JSON.stringify({ buyInAmount, seatIndex: seatBuyInIndex }),
      });
      setSeatBuyInIndex(null);
      onTableMutated(data.table, data.tables, data.user);
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Could not join seat.');
    }
  };

  const toCall = heroSeat ? Math.max(0, table.highestBet - heroSeat.currentBet) : 0;
  const maxBetTotal = heroSeat ? heroSeat.currentBet + heroSeat.stack : 0;
  const minRaiseTarget = Math.min(maxBetTotal, Math.max(table.minRaiseTo, table.bigBlind));
  const clampRaise = (v: number) => {
    const c = Math.min(maxBetTotal, Math.max(minRaiseTarget, v));
    return isCash ? Number(c.toFixed(2)) : Math.round(c);
  };

  const canStartTournament =
    table.kind === 'tournament' &&
    table.status === 'open' &&
    table.registeredCount >= 2 &&
    user &&
    (user.isAdmin || table.createdByUserId === user.id);

  const isRegisteredInOpenTournament =
    table.kind === 'tournament' &&
    table.status === 'open' &&
    user &&
    table.registeredUserIds.includes(user.id);

  const tableUi = (
    <div
      className="fixed left-0 top-0 z-[48] flex w-screen flex-col bg-slate-950 text-slate-100 overflow-hidden"
      style={{
        height: '100dvh',
        background:
          'radial-gradient(circle at 50% 45%, rgba(16, 185, 129, 0.1) 0%, #020617 74%)',
      }}
    >
      {/* Collapsible Animated Sidebar Scrim */}
      <div
        onClick={() => setSidebarOpen(false)}
        aria-hidden="true"
        className={`fixed inset-0 z-[48] bg-slate-950/60 backdrop-blur-[2px] transition-opacity duration-300 ${
          sidebarOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      />

      {/* Collapsible Animated Options Sidebar */}
      <aside
        aria-label="Table Options Sidebar"
        className={`fixed inset-y-0 left-0 z-[49] w-80 max-w-[88vw] bg-slate-900/98 border-r border-slate-800 shadow-2xl flex flex-col justify-between transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-5 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-white truncate">{table.name}</h2>
            <p className="text-[11px] font-mono text-slate-400 tabular-nums">
              {fmtAmt(table.smallBlind)}/{fmtAmt(table.bigBlind)} ·{' '}
              {table.variant === 'all_in_fold' ? 'All-In or Fold' : "No-Limit Hold'em"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Collapse options sidebar"
            className="p-1.5 rounded-lg border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Table Controls
            </p>

            <button
              type="button"
              onClick={onCopyShareLink}
              className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-medium rounded-lg border border-slate-700 bg-slate-950 text-slate-200 hover:border-amber-500/60 transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <Copy className="w-3.5 h-3.5 text-amber-400" />
                <span>Copy Share Invite Link</span>
              </span>
              <span className="font-mono text-[11px] text-slate-400">{table.shareCode}</span>
            </button>

            {table.kind === 'tournament' && table.status === 'open' && !isRegisteredInOpenTournament && (
              <button
                type="button"
                onClick={handleTournamentRegister}
                className="w-full px-3.5 py-2.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 transition-colors cursor-pointer"
              >
                Join Tournament ({table.tournamentBuyIn === 0 ? 'Free' : `$${table.tournamentBuyIn.toFixed(2)} USDT`})
              </button>
            )}

            {canStartTournament && (
              <button
                type="button"
                onClick={handleStartTournament}
                className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Start Tournament Now</span>
              </button>
            )}

            {heroSeat && (isCash || table.status === 'open') && (
              <button
                type="button"
                onClick={handleLeaveOrUnregister}
                className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-medium rounded-lg border border-rose-800/70 bg-rose-950/20 text-rose-300 hover:bg-rose-950/40 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{isCash ? 'Cash Out & Leave Seat' : 'Unregister & Refund'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onBackToLobby}
              className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Return to Poker Lobby</span>
            </button>
          </div>

          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Preferences &amp; Wallet
            </p>

            <button
              type="button"
              onClick={toggleSound}
              className="w-full flex items-center justify-between px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-800 bg-slate-950/70 text-slate-200 hover:bg-slate-800 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                {!muted ? <Volume2 className="w-3.5 h-3.5 text-emerald-400" /> : <VolumeX className="w-3.5 h-3.5 text-slate-500" />}
                <span>Sound Effects</span>
              </span>
              <span className="font-mono text-[11px] text-slate-400">{!muted ? 'On' : 'Muted'}</span>
            </button>

            <button
              type="button"
              onClick={toggleBrowserFullscreen}
              className="w-full flex items-center justify-between px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-800 bg-slate-950/70 text-slate-200 hover:bg-slate-800 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                {isBrowserFullscreen ? <Minimize2 className="w-3.5 h-3.5 text-amber-400" /> : <Maximize2 className="w-3.5 h-3.5 text-amber-400" />}
                <span>Browser Fullscreen</span>
              </span>
              <span className="font-mono text-[11px] text-slate-400">
                {isBrowserFullscreen ? 'Active' : 'Expand'}
              </span>
            </button>

            {user ? (
              <div className="w-full flex items-center justify-between px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-800 bg-slate-950/70 text-amber-300">
                <span className="inline-flex items-center gap-2">
                  <Coins className="w-3.5 h-3.5 text-amber-400" />
                  <span>Main Wallet</span>
                </span>
                <span className="font-mono tabular-nums">${(user.balances.USDT || 0).toFixed(2)}</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSidebarOpen(false);
                  onRequireAuth();
                }}
                className="w-full px-3.5 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer"
              >
                Sign In to Play
              </button>
            )}
          </div>

          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {table.payouts ? 'Final Payouts' : 'Room Details'}
            </p>
            {table.payouts ? (
              <ul className="space-y-1.5 text-xs rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                {table.payouts.map((p) => (
                  <li key={p.userId} className="flex items-center justify-between font-mono tabular-nums">
                    <span className="text-slate-200">#{p.place} {p.username}</span>
                    <span className="text-amber-400 font-semibold">+${p.amount.toFixed(2)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 space-y-1 text-xs font-mono tabular-nums text-slate-400">
                <p>Host: {table.createdByUsername}</p>
                <p>Seated: {table.seatedCount} / {table.maxSeats}</p>
                {table.kind === 'tournament' ? (
                  <>
                    <p>Buy-In: {table.tournamentBuyIn === 0 ? 'Freeroll' : `$${table.tournamentBuyIn.toFixed(2)}`}</p>
                    <p>Prize Pool: ${table.prizePool.toFixed(2)} USDT</p>
                    {table.prizePool > 0 &&
                      (() => {
                        const splits = table.payoutSplits?.length
                          ? table.payoutSplits
                          : defaultPayoutSplits(Math.max(table.registeredCount, table.seatedCount));
                        return (
                          <p className="text-slate-400">
                            Paid:{' '}
                            {computePayouts(table.prizePool, splits, splits.length)
                              .map((a, i) => `${placeLabel(i + 1)} $${a.toFixed(2)} (${splits[i]}%)`)
                              .join(' · ')}
                          </p>
                        );
                      })()}
                    <p>Blind Level: {table.blindLevel}</p>
                {table.status === 'open' && table.startsAt && (
                  <p><PokerStartTime startsAt={table.startsAt} /></p>
                )}
                    {table.isPasscodeProtected && (
                      <p className="text-amber-300">Access: Passcode Protected</p>
                    )}
                  </>
                ) : (
                  <p>Buy-In: ${table.minBuyIn.toFixed(2)} – ${table.maxBuyIn.toFixed(2)}</p>
                )}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Live Table Feed
            </p>
            <ul className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 space-y-1.5 text-[11px] font-mono text-slate-300 max-h-52 overflow-y-auto">
              {table.actionLog.map((entry, idx) => (
                <li key={idx} className="leading-snug">{entry}</li>
              ))}
            </ul>
          </div>
        </div>
      </aside>

      {/* Compact Top Overlay Bar */}
      <div className="relative z-30 flex items-center justify-between gap-4 px-4 sm:px-6 pt-3.5 pb-1 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open table options sidebar"
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-700/90 bg-slate-900/90 text-slate-100 hover:border-amber-400/70 hover:text-amber-300 transition-colors shadow-md cursor-pointer shrink-0"
          >
            <PanelLeftOpen className="w-4 h-4 text-amber-400" />
            <span>Options</span>
          </button>

          <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-800/90 bg-slate-900/75 text-xs min-w-0">
            <span className="font-semibold text-white truncate max-w-48">{table.name}</span>
            {table.isPasscodeProtected && (
              <span title="Passcode protected" className="text-amber-400 shrink-0">
                <Lock className="w-3.5 h-3.5" />
              </span>
            )}
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="font-mono text-slate-300 tabular-nums whitespace-nowrap">
              {fmtAmt(table.smallBlind)}/{fmtAmt(table.bigBlind)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {user ? (
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700/90 bg-slate-900/90 text-xs font-mono font-semibold tabular-nums text-amber-300 hover:border-amber-400/70 transition-colors cursor-pointer"
            >
              <Coins className="w-3.5 h-3.5 text-amber-400" />
              <span>${(user.balances.USDT || 0).toFixed(2)}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onRequireAuth}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer"
            >
              Sign In
            </button>
          )}

          {table.kind === 'tournament' && table.status === 'open' && !isRegisteredInOpenTournament && (
            <button
              type="button"
              onClick={handleTournamentRegister}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer whitespace-nowrap"
            >
              Join ({table.tournamentBuyIn === 0 ? 'Free' : `$${table.tournamentBuyIn.toFixed(2)}`})
            </button>
          )}

          {canStartTournament && (
            <button
              type="button"
              onClick={handleStartTournament}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Start</span>
            </button>
          )}
        </div>
      </div>

      {/* Fullscreen Oval Felt Centerpiece */}
      <div
        ref={hostRef}
        className="relative flex-1 min-h-0 min-w-0 flex items-center justify-center overflow-hidden px-1 sm:px-4 py-1"
      >
        <div
          className="relative shrink-0"
          style={{ width: design.w * tableScale, height: design.h * tableScale }}
        >
        <div
          className="absolute left-0 top-0 origin-top-left"
          style={{ width: design.w, height: design.h, transform: `scale(${tableScale})` }}
        >
          <div
            className="absolute rounded-[999px] border-[12px] border-[#381608] ring-1 ring-amber-400/35 shadow-[0_24px_80px_rgba(0,0,0,0.88),inset_0_4px_24px_rgba(0,0,0,0.65)] flex items-center justify-center overflow-hidden"
            style={{
              inset: design.inset,
              background:
                'radial-gradient(ellipse at 50% 44%, #157347 0%, #0F5132 52%, #073320 88%, #042215 100%)',
            }}
          >
            <div className="relative w-[86%] h-[80%] rounded-[999px] border border-amber-400/35 ring-1 ring-inset ring-amber-300/15 flex flex-col items-center justify-center px-6 text-center">
              <div
                className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center opacity-[0.14] select-none"
                aria-hidden="true"
              >
                <span className="font-display text-sm font-bold tracking-[0.28em] uppercase text-amber-200">
                  Hourdrop Poker
                </span>
              </div>

              <div className="relative z-10 mb-3 flex flex-col items-center gap-1.5">
                <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-emerald-100/75">
                  {table.stage === 'waiting'
                    ? table.kind === 'tournament'
                      ? 'Tournament Lobby'
                      : 'Waiting for Players'
                    : `${table.stage} · Hand #${table.handNumber}`}
                </span>
                {table.pot > 0 ? (
                  <PokerChipStack amount={table.pot} label="POT" isCash={isCash} size="md" />
                ) : (
                  <div className="px-3 py-0.5 rounded-full bg-slate-950/40 border border-amber-400/20 font-mono text-xs text-amber-200/70 tabular-nums">
                    Pot {fmtAmt(0)}
                  </div>
                )}
              </div>

              <div className="relative z-10 flex items-center justify-center gap-2 sm:gap-3 min-h-22">
                {table.communityCards.length > 0 ? (
                  table.communityCards.map((card, i) => (
                    <PlayingCard
                      key={`board-${table.handNumber}-${card.rank}-${card.suit}-${i}`}
                      card={card}
                      size="md"
                      animation="flip"
                      delayMs={i < 3 ? i * 95 : 80}
                      highlighted={table.stage === 'showdown'}
                    />
                  ))
                ) : (
                  <div className="text-xs text-emerald-100/75 max-w-xs bg-slate-950/35 border border-emerald-200/10 rounded-lg px-4 py-2">
                    {table.seats.length < 2
                      ? 'Open Options to copy the invite link and invite players.'
                      : table.kind === 'tournament' && table.status === 'open'
                        ? 'Awaiting tournament start or additional players.'
                        : 'Shuffling Hourdrop deck...'}
                  </div>
                )}
              </div>

              {table.winnersSummary && (
                <div className="relative z-10 mt-3 px-4 py-1.5 rounded-lg bg-slate-950/85 border border-amber-400/55 text-xs font-medium text-amber-200 shadow-lg max-w-md animate-poker-chip-drop">
                  {table.winnersSummary}
                </div>
              )}
            </div>
          </div>

          {Array.from({ length: table.maxSeats }, (_, i) => {
            const actualSeatIndex = (i + rotationOffset) % table.maxSeats;
            const seat = seatByIndex.get(actualSeatIndex);
            const pos = getSeatCoords(table.maxSeats, i, portrait);
            const isTurn = table.currentTurnSeat === actualSeatIndex;
            const isHero = Boolean(heroSeat && heroSeat.seatIndex === actualSeatIndex);
            const isWinner = Boolean(
              table.stage === 'showdown' &&
                seat &&
                !seat.folded &&
                !seat.eliminated &&
                table.winnersSummary?.includes(seat.username)
            );

            return (
              <div
                key={actualSeatIndex}
                style={{ left: pos.x, top: pos.y }}
                className="absolute -translate-x-1/2 -translate-y-1/2 z-20"
              >
                {seat ? (
                  <div className="flex flex-col items-center gap-1.5">
                    <div
                      style={{ width: design.seatW }}
                      className={`rounded-xl border px-2.5 py-2 transition-all backdrop-blur-sm ${
                        seat.eliminated
                          ? 'bg-slate-950/85 border-slate-800 opacity-50'
                          : seat.folded
                            ? 'bg-slate-950/90 border-slate-800 opacity-65'
                            : isWinner
                              ? 'bg-slate-900 border-amber-400 animate-poker-winner-aura'
                              : isTurn
                                ? 'bg-slate-900 border-amber-400 shadow-lg shadow-amber-500/20'
                                : isHero
                                  ? 'bg-slate-900/95 border-emerald-500/70 shadow-md'
                                  : 'bg-slate-900/95 border-slate-700/90 shadow-md'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="flex items-center gap-1 min-w-0 text-xs font-semibold text-white">
                          {seat.avatarUrl && (
                            <img src={seat.avatarUrl} alt="" className="w-5 h-5 shrink-0 rounded-full object-cover" />
                          )}
                          {seat.userId.startsWith('bot:') ? (
                            <>
                              {/* Kept outside the truncated name so the label is never cut off. */}
                              <span className="truncate">{seat.username.replace(/ BOT$/, '')}</span>
                              <span className="shrink-0 rounded bg-slate-700 px-1 text-[9px] font-bold text-slate-200">BOT</span>
                            </>
                          ) : (
                            <span className="truncate">{seat.username}</span>
                          )}
                        </span>
                        <div className="flex items-center gap-1 shrink-0 font-mono text-[10px]">
                          {seat.isDealer && (
                            <span className="w-4 h-4 rounded-full bg-gradient-to-b from-amber-300 to-amber-500 border border-amber-100/70 text-slate-950 font-bold flex items-center justify-center shadow-xs">
                              D
                            </span>
                          )}
                          {seat.isSmallBlind && <span className="text-emerald-300/80">SB</span>}
                          {seat.isBigBlind && <span className="text-amber-300/80">BB</span>}
                        </div>
                      </div>

                      <div className="mt-0.5 flex items-center justify-between text-xs font-mono tabular-nums">
                        <span className="text-amber-300 font-semibold">{fmtAmt(seat.stack)}</span>
                        {isTurn && (
                          <span className="text-amber-400 font-semibold">{turnSecondsLeft}s</span>
                        )}
                      </div>

                      {isTurn && (
                        <div className="mt-1.5 h-1 w-full rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-amber-400 transition-all duration-200"
                            style={{ width: `${turnPct}%` }}
                          />
                        </div>
                      )}

                      {!seat.eliminated && (
                        <div className="mt-2 flex items-center justify-center gap-1.5">
                          {seat.holeCards ? (
                            seat.holeCards.map((c, idx) => (
                              <PlayingCard
                                key={`hole-${table.handNumber}-${seat.seatIndex}-${idx}-${c.rank}-${c.suit}`}
                                card={c}
                                size="sm"
                                animation={table.stage === 'showdown' && !isHero ? 'flip' : 'deal'}
                                delayMs={idx * 100}
                                highlighted={isWinner}
                              />
                            ))
                          ) : table.stage !== 'waiting' && !seat.folded ? (
                            <>
                              <PlayingCard
                                key={`back-${table.handNumber}-${seat.seatIndex}-0`}
                                faceDown
                                size="sm"
                                animation="deal"
                                delayMs={60}
                              />
                              <PlayingCard
                                key={`back-${table.handNumber}-${seat.seatIndex}-1`}
                                faceDown
                                size="sm"
                                animation="deal"
                                delayMs={150}
                              />
                            </>
                          ) : null}
                        </div>
                      )}

                      {(seat.eliminated || seat.handCategory || seat.lastAction || seat.allIn) && (
                        <p className="mt-1.5 text-[11px] text-center font-mono truncate text-slate-300">
                          {seat.eliminated
                            ? `Eliminated #${seat.finishPlace}`
                            : seat.handCategory
                              ? seat.handCategory
                              : seat.lastAction ?? (seat.allIn ? 'All-In' : '')}
                        </p>
                      )}
                    </div>

                    {seat.currentBet > 0 && (
                      <PokerChipStack amount={seat.currentBet} isCash={isCash} size="sm" />
                    )}
                  </div>
                ) : isCash && !heroSeat ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (!user) {
                        onRequireAuth();
                        return;
                      }
                      const bal = user.balances.USDT || 0;
                      setSeatBuyInIndex(actualSeatIndex);
                      setBuyInAmount(
                        Math.min(
                          table.maxBuyIn,
                          Math.max(table.minBuyIn, Math.min(bal, table.minBuyIn * 2))
                        )
                      );
                      setJoinError(null);
                    }}
                    className="px-3.5 py-2 rounded-xl border border-dashed border-amber-400/50 bg-slate-950/80 text-xs font-medium text-amber-300 hover:bg-slate-900 hover:border-amber-400 hover:text-amber-200 transition-colors cursor-pointer whitespace-nowrap shadow-md"
                  >
                    + Sit Seat {actualSeatIndex + 1}
                  </button>
                ) : (
                  <div className="px-3 py-1.5 rounded-lg border border-slate-800/80 bg-slate-950/55 text-[11px] text-slate-500 whitespace-nowrap">
                    Seat {actualSeatIndex + 1}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        </div>
        {heroSeat?.holeCards && !heroSeat.folded && !heroSeat.eliminated && (
          <PokerHandHint hole={heroSeat.holeCards} board={table.communityCards} />
        )}
        {/* Action overlay: sits on the table (PokerNow style) so Fold / Call / Raise never need scrolling */}
        {isMyTurn && heroSeat && (
          <div className="absolute z-40 bottom-2 right-2 left-2 sm:left-auto sm:w-[22rem] flex flex-col gap-2 pointer-events-none">
            {table.variant === 'all_in_fold' ? (
              <div className="pointer-events-auto grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={submittingAction}
                  onClick={() => handleAction('fold')}
                  className="py-3 text-sm font-bold rounded-xl border border-slate-600 bg-slate-950/95 text-slate-100 hover:bg-slate-800 shadow-lg cursor-pointer disabled:opacity-60"
                >
                  Fold
                </button>
                <button
                  type="button"
                  disabled={submittingAction}
                  onClick={() => handleAction('all_in')}
                  className="py-3 text-sm font-bold rounded-xl bg-amber-500 text-slate-950 hover:bg-amber-400 shadow-lg cursor-pointer tabular-nums disabled:opacity-60"
                >
                  All-In {fmtAmt(heroSeat.stack)}
                </button>
              </div>
            ) : (
              <>
                {raiseOpen && maxBetTotal > table.highestBet && (
                  <div className="pointer-events-auto rounded-xl border border-slate-700 bg-slate-950/95 p-3 shadow-xl space-y-2">
                    <div className="grid grid-cols-4 gap-1.5">
                      {[
                        { label: 'Min', v: minRaiseTarget },
                        { label: '1/2', v: table.highestBet + (table.pot + toCall) * 0.5 },
                        { label: '3/4', v: table.highestBet + (table.pot + toCall) * 0.75 },
                        { label: 'Pot', v: table.highestBet + table.pot + toCall },
                      ].map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => setRaiseAmount(clampRaise(p.v))}
                          className="py-1.5 text-[11px] font-mono rounded-lg border border-slate-700 text-slate-200 hover:border-amber-400 cursor-pointer"
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={minRaiseTarget}
                        max={maxBetTotal}
                        step={isCash ? Math.max(0.25, table.smallBlind) : Math.max(5, table.smallBlind)}
                        value={raiseAmount}
                        onChange={(e) => setRaiseAmount(Number(e.target.value))}
                        className="flex-1 min-w-0 accent-amber-500"
                      />
                      <input
                        type="number"
                        min={minRaiseTarget}
                        max={maxBetTotal}
                        value={raiseAmount}
                        onChange={(e) => setRaiseAmount(Number(e.target.value))}
                        className="w-20 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-mono tabular-nums text-white focus:border-amber-500 focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setRaiseAmount(maxBetTotal)}
                      className="w-full py-1.5 text-[11px] font-semibold rounded-lg border border-rose-500/50 text-rose-300 hover:bg-rose-500/10 cursor-pointer"
                    >
                      All-In {fmtAmt(maxBetTotal)}
                    </button>
                  </div>
                )}
                <div className="pointer-events-auto grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={submittingAction}
                    onClick={() => handleAction('fold')}
                    className="py-3 text-sm font-bold rounded-xl border border-slate-600 bg-slate-950/95 text-slate-100 hover:bg-slate-800 shadow-lg cursor-pointer disabled:opacity-60"
                  >
                    Fold
                  </button>
                  {toCall <= 0 ? (
                    <button
                      type="button"
                      disabled={submittingAction}
                      onClick={() => handleAction('check')}
                      className="py-3 text-sm font-bold rounded-xl bg-slate-100 text-slate-950 hover:bg-white shadow-lg cursor-pointer disabled:opacity-60"
                    >
                      Check
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={submittingAction}
                      onClick={() => handleAction('call')}
                      className="py-3 text-sm font-bold rounded-xl bg-emerald-600 text-white hover:bg-emerald-500 shadow-lg cursor-pointer tabular-nums disabled:opacity-60"
                    >
                      Call {fmtAmt(Math.min(heroSeat.stack, toCall))}
                    </button>
                  )}
                  {maxBetTotal > table.highestBet ? (
                    raiseOpen ? (
                      <button
                        type="button"
                        disabled={submittingAction}
                        onClick={() =>
                          handleAction(
                            raiseAmount >= maxBetTotal ? 'all_in' : table.highestBet === 0 ? 'bet' : 'raise',
                            raiseAmount
                          )
                        }
                        className="py-3 text-sm font-bold rounded-xl bg-amber-500 text-slate-950 hover:bg-amber-400 shadow-lg cursor-pointer tabular-nums disabled:opacity-60"
                      >
                        {raiseAmount >= maxBetTotal ? 'All-In' : `${table.highestBet === 0 ? 'Bet' : 'Raise'} ${fmtAmt(raiseAmount)}`}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setRaiseOpen(true)}
                        className="py-3 text-sm font-bold rounded-xl bg-amber-500/90 text-slate-950 hover:bg-amber-400 shadow-lg cursor-pointer"
                      >
                        {table.highestBet === 0 ? 'Bet' : 'Raise'}
                      </button>
                    )
                  ) : (
                    <div />
                  )}
                </div>
                {raiseOpen && (
                  <button
                    type="button"
                    onClick={() => setRaiseOpen(false)}
                    className="pointer-events-auto self-end text-[11px] text-slate-300 underline cursor-pointer"
                  >
                    Cancel raise
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Fixed bottom action dock: Fold / Check-Call / Raise are always on screen and reachable with a thumb */}
      <div
        className="relative z-30 shrink-0 border-t border-slate-800/90 bg-slate-950/95 px-3 sm:px-6 pt-2"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
      >
        {/* Raise sheet opens upward over the table so the layout never shifts */}
        {isMyTurn && heroSeat && raiseOpen && table.variant !== 'all_in_fold' && maxBetTotal > table.highestBet && (
          <div className="absolute bottom-full left-3 right-3 mb-2 sm:left-auto sm:right-6 sm:w-[22rem] rounded-2xl border border-slate-700 bg-slate-950/97 p-3 shadow-2xl space-y-2">
            <div className="grid grid-cols-4 gap-1.5">
              {[
                { label: 'Min', v: minRaiseTarget },
                { label: '1/2', v: table.highestBet + (table.pot + toCall) * 0.5 },
                { label: '3/4', v: table.highestBet + (table.pot + toCall) * 0.75 },
                { label: 'Pot', v: table.highestBet + table.pot + toCall },
              ].map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setRaiseAmount(clampRaise(p.v))}
                  className="py-1.5 text-[11px] font-mono rounded-lg border border-slate-700 text-slate-200 hover:border-amber-400 cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={minRaiseTarget}
                max={maxBetTotal}
                step={isCash ? Math.max(0.25, table.smallBlind) : Math.max(5, table.smallBlind)}
                value={raiseAmount}
                onChange={(e) => setRaiseAmount(Number(e.target.value))}
                className="flex-1 min-w-0 accent-amber-500"
              />
              <input
                type="number"
                min={minRaiseTarget}
                max={maxBetTotal}
                value={raiseAmount}
                onChange={(e) => setRaiseAmount(Number(e.target.value))}
                className="w-20 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-mono tabular-nums text-white focus:border-amber-500 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setRaiseAmount(maxBetTotal)}
              className="w-full py-1.5 text-[11px] font-semibold rounded-lg border border-rose-500/50 text-rose-300 hover:bg-rose-500/10 cursor-pointer"
            >
              All-In {fmtAmt(maxBetTotal)}
            </button>
          </div>
        )}

        {/* One-line status (fixed height) */}
        <div className="h-5 mb-1.5 flex items-center justify-between gap-3 text-[11px] text-slate-400 min-w-0">
          <span className="truncate">
            {isMyTurn && heroSeat
              ? `Your turn · ${turnSecondsLeft}s · Stack ${fmtAmt(heroSeat.stack)}${toCall > 0 ? ` · To call ${fmtAmt(Math.min(heroSeat.stack, toCall))}` : ''}`
              : !user
                ? 'Sign in to buy into this table with your Main Wallet USDT.'
                : heroSeat
                  ? table.stage === 'waiting'
                    ? 'Seated and ready. Action begins automatically with 2+ players.'
                    : `Hand #${table.handNumber} · Waiting for ${
                        table.seats.find((s) => s.seatIndex === table.currentTurnSeat)?.username ?? 'next action'
                      }`
                  : isCash
                    ? 'Tap any open seat to buy in and join the next hand.'
                    : table.status === 'open'
                      ? 'Tap Join above to enter this tournament.'
                      : 'Spectating live tournament play.'}
          </span>
          {table.actionLog[0] && (
            <span className="hidden sm:block font-mono text-[10px] text-slate-500 truncate max-w-md">
              Latest: {table.actionLog[0]}
            </span>
          )}
        </div>

        {/* Always-visible pill buttons (dimmed when it is not your turn) */}
        {(() => {
          const live = Boolean(isMyTurn && heroSeat) && !submittingAction;
          const pill =
            'h-12 rounded-full text-sm font-bold uppercase tracking-wider shadow-lg transition-all tabular-nums flex items-center justify-center gap-1.5 border';
          const off = 'opacity-40 pointer-events-none';
          if (table.variant === 'all_in_fold') {
            return (
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={!live}
                  onClick={() => handleAction('fold')}
                  className={`${pill} border-rose-400/40 bg-gradient-to-b from-rose-600 to-rose-800 text-white cursor-pointer ${live ? '' : off}`}
                >
                  Fold
                </button>
                <button
                  type="button"
                  disabled={!live}
                  onClick={() => handleAction('all_in')}
                  className={`${pill} border-amber-300/50 bg-gradient-to-b from-amber-400 to-amber-600 text-slate-950 cursor-pointer ${live ? '' : off}`}
                >
                  All-In{heroSeat ? ` ${fmtAmt(heroSeat.stack)}` : ''}
                </button>
              </div>
            );
          }
          const canRaise = Boolean(heroSeat) && maxBetTotal > table.highestBet;
          return (
            <div className="grid grid-cols-3 gap-3">
              <button
                type="button"
                disabled={!live}
                onClick={() => handleAction('fold')}
                className={`${pill} border-rose-400/40 bg-gradient-to-b from-rose-600 to-rose-800 text-white cursor-pointer ${live ? '' : off}`}
              >
                Fold
              </button>
              {toCall <= 0 ? (
                <button
                  type="button"
                  disabled={!live}
                  onClick={() => handleAction('check')}
                  className={`${pill} border-emerald-300/40 bg-gradient-to-b from-emerald-500 to-emerald-700 text-white cursor-pointer ${live ? '' : off}`}
                >
                  Check
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!live}
                  onClick={() => handleAction('call')}
                  className={`${pill} border-emerald-300/40 bg-gradient-to-b from-emerald-500 to-emerald-700 text-white cursor-pointer ${live ? '' : off}`}
                >
                  Call {heroSeat ? fmtAmt(Math.min(heroSeat.stack, toCall)) : ''}
                </button>
              )}
              {raiseOpen && live && canRaise ? (
                <button
                  type="button"
                  onClick={() =>
                    handleAction(
                      raiseAmount >= maxBetTotal ? 'all_in' : table.highestBet === 0 ? 'bet' : 'raise',
                      raiseAmount
                    )
                  }
                  className={`${pill} border-sky-300/50 bg-gradient-to-b from-sky-500 to-sky-700 text-white cursor-pointer`}
                >
                  {raiseAmount >= maxBetTotal ? 'All-In' : `${table.highestBet === 0 ? 'Bet' : 'Raise'} ${fmtAmt(raiseAmount)}`}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!live || !canRaise}
                  onClick={() => setRaiseOpen(true)}
                  className={`${pill} border-sky-300/50 bg-gradient-to-b from-sky-500 to-sky-700 text-white cursor-pointer ${live && canRaise ? '' : off}`}
                >
                  {table.highestBet === 0 ? 'Bet' : 'Raise'}
                  <ChevronUp className="w-4 h-4" />
                </button>
              )}
            </div>
          );
        })()}
        {isMyTurn && raiseOpen && table.variant !== 'all_in_fold' && (
          <button
            type="button"
            onClick={() => setRaiseOpen(false)}
            className="mt-1.5 block mx-auto text-[11px] text-slate-400 underline cursor-pointer"
          >
            Cancel raise
          </button>
        )}
      </div>

      {/* Inline Seat Buy-In Modal */}
      {seatBuyInIndex !== null && user && (
        <ModalPortal>
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="my-auto w-full max-w-sm rounded-xl bg-slate-900 border border-slate-800 p-6 text-slate-100">
            <h3 className="text-base font-semibold text-white">Sit at Seat {seatBuyInIndex + 1}</h3>
            <p className="text-xs text-slate-400 font-mono tabular-nums mt-1">
              Main Wallet: ${(user.balances.USDT || 0).toFixed(2)} USDT
            </p>
            <form onSubmit={handleSitCashSeat} className="mt-4 space-y-4">
              <div>
                <label htmlFor="pkr-seat-buyin" className="block text-xs text-slate-300 mb-1.5">
                  Buy-in (${table.minBuyIn.toFixed(2)} – ${table.maxBuyIn.toFixed(2)} USDT)
                </label>
                <input
                  id="pkr-seat-buyin"
                  type="number"
                  step="0.5"
                  min={table.minBuyIn}
                  max={table.maxBuyIn}
                  value={buyInAmount}
                  onChange={(e) => setBuyInAmount(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
              {joinError && <p className="text-xs text-rose-400">{joinError}</p>}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSeatBuyInIndex(null)}
                  className="px-4 py-2 text-xs rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer"
                >
                  Take Seat
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* Inline Tournament Passcode Modal */}
      {passcodePromptOpen && user && (
        <ModalPortal>
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="my-auto w-full max-w-sm rounded-xl bg-slate-900 border border-slate-800 p-6 text-slate-100">
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-800">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-white flex items-center gap-2 truncate">
                  <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="truncate">{table.name}</span>
                </h3>
                <p className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                  Buy-In: {table.tournamentBuyIn === 0 ? 'Free' : `$${table.tournamentBuyIn.toFixed(2)} USDT`} · Pool ${table.prizePool.toFixed(2)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPasscodePromptOpen(false)}
                aria-label="Close passcode prompt"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmTournamentPasscode} className="mt-4 space-y-4">
              <div>
                <label htmlFor="pkr-tbl-passcode" className="block text-xs text-slate-300 mb-1.5">
                  Enter Tournament Passcode
                </label>
                <input
                  id="pkr-tbl-passcode"
                  type="password"
                  autoFocus
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  placeholder="Passcode set by tournament host"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                />
              </div>
              {joinError && <p className="text-xs text-rose-400">{joinError}</p>}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPasscodePromptOpen(false)}
                  className="px-4 py-2 text-xs rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer"
                >
                  Unlock &amp; Register
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}
    </div>
  );

  return typeof document === 'undefined' ? tableUi : createPortal(tableUi, document.body);
}
