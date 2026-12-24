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
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-amber-600 text-white hover:bg-amber-500 cursor-pointer whitespace-nowrap"
            >
              Start Now
            </button>
          )}

          <button
            type="button"
            onClick={onBackToLobby}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-700/90 bg-slate-900/90 text-slate-100 hover:border-amber-400/70 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Lobby</span>
          </button>
        </div>
      </div>

      <main className="relative min-h-0 flex-1">
        <div ref={hostRef} className="absolute inset-0">
          <div
            className="absolute left-1/2 top-1/2"
            style={{
              width: design.w,
              height: design.h,
              transform: `translate(-50%, -50%) scale(${tableScale})`,
            }}
          >
            {/* Felt */}
            <div className="absolute inset-6 rounded-[46%] border-[10px] border-emerald-900/70 bg-emerald-950/40 shadow-[inset_0_0_90px_rgba(0,0,0,0.6)]" />
            <div className="absolute inset-10 rounded-[46%] border border-emerald-800/40" />

            {/* Community cards */}
            <PokerHandHint
              table={table}
              user={user}
              heroSeat={heroSeat}
              highlighted={table.stage === 'showdown'}
            />

            {table.seats.map((seat) => {
              const coords = getSeatCoords(table.maxSeats, (seat.seatIndex - rotationOffset + table.maxSeats) % table.maxSeats, portrait);
              const isHero = heroSeat?.seatIndex === seat.seatIndex;
              const isTurn = table.currentTurnSeat === seat.seatIndex && table.stage !== 'waiting' && table.stage !== 'showdown';
              return (
                <div
                  key={seat.seatIndex}
                  className="absolute"
                  style={{ left: coords.x, top: coords.y, width: design.seatW, transform: 'translate(-50%, -50%)' }}
                >
                  <div
                    className={`relative rounded-2xl border bg-slate-900/95 px-2 py-1.5 shadow-lg ${
                      isTurn ? 'border-amber-400 ring-2 ring-amber-400/40' : 'border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="flex items-center gap-1 min-w-0 text-xs font-semibold text-white">
                        {seat.avatarUrl && (
                          <img src={seat.avatarUrl} alt="" className="w-5 h-5 shrink-0 rounded-full object-cover" />
                        )}
                        <span className="truncate">{seat.username}</span>
                      </span>
                      <div className="flex items-center gap-1 shrink-0 font-mono text-[10px]">
                        {seat.isDealer && (
                          <span className="w-4 h-4 rounded-full bg-gradient-to-b from-amber-300 to-amber-500 border border-amber-100/70 text-slate-950 font-bold flex items-center justify-center">
                            D
                          </span>
                        )}
                        {seat.isSmallBlind && (
                          <span className="w-4 h-4 rounded-full bg-slate-700 text-slate-200 font-bold flex items-center justify-center">
                            S
                          </span>
                        )}
                        {seat.isBigBlind && (
                          <span className="w-4 h-4 rounded-full bg-slate-700 text-slate-200 font-bold flex items-center justify-center">
                            B
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 font-mono text-[10px] text-slate-300 tabular-nums">
                      <span>{isCash ? `$${seat.stack.toFixed(2)}` : Math.round(seat.stack).toLocaleString()}</span>
                      {seat.currentBet > 0 && (
                        <span className="text-amber-400">bet ${seat.currentBet.toFixed(2)}</span>
                      )}
                    </div>
                    {!isHero && !seat.folded && table.stage !== 'waiting' && (
                      <div className="absolute -top-3 left-1/2 flex -translate-x-1/2 gap-0.5">
                        <PlayingCard faceDown size="xs" />
                        <PlayingCard faceDown size="xs" />
                      </div>
                    )}
                    {isHero && seat.holeCards.length > 0 && (
                      <div className="absolute -top-3 left-1/2 flex -translate-x-1/2 gap-0.5">
                        {seat.holeCards.map((c, i) => (
                          <PlayingCard
                            key={i}
                            card={c}
                            size="xs"
                            animation={table.stage === 'showdown' && !isHero ? 'flip' : 'deal'}
                          />
                        ))}
                      </div>
                    )}
                    {seat.folded && (
                      <div className="absolute inset-0 rounded-2xl bg-slate-950/70 flex items-center justify-center text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Folded
                      </div>
                    )}
                    {seat.eliminated && (
                      <div className="absolute inset-0 rounded-2xl bg-slate-950/80 flex items-center justify-center text-[10px] font-semibold uppercase tracking-wider text-rose-400">
                        Out
                      </div>
                    )}
                  </div>
                  {seat.currentBet > 0 && (
                    <div className="absolute left-1/2 -translate-x-1/2" style={{ top: '100%', marginTop: 6 }}>
                      <PokerChipStack amount={seat.currentBet} isCash={isCash} />
                    </div>
                  )}
                </div>
              );
            })}

            {/* Pot */}
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-center">
              <div className="flex items-center justify-center gap-1.5 text-amber-300">
                <Coins className="w-4 h-4" />
                <span className="font-mono text-lg font-bold tabular-nums">
                  {isCash ? `$${table.pot.toFixed(2)}` : Math.round(table.pot).toLocaleString()}
                </span>
              </div>
              <p className="text-[10px] uppercase tracking-wider text-slate-400">Pot</p>
            </div>
          </div>
        </div>
      </main>

      {/* Action dock */}
      <div className="relative z-40 border-t border-slate-800 bg-slate-950/95 px-3 pb-3 pt-2">
        {isCash && !heroSeat && seatBuyInIndex === null ? (
          <div className="flex flex-wrap items-center justify-center gap-2">
            <p className="text-xs text-slate-400">Pick an open seat to join this table.</p>
            <button
              type="button"
              onClick={() => {
                const taken = new Set(table.seats.map((s) => s.seatIndex));
                for (let i = 0; i < table.maxSeats; i++) {
                  if (!taken.has(i)) {
                    setSeatBuyInIndex(i);
                    break;
                  }
                }
              }}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <Play className="mr-1 inline h-3.5 w-3.5" /> Take a seat
            </button>
          </div>
        ) : isCash && seatBuyInIndex !== null ? (
          <form onSubmit={handleSitCashSeat} className="flex flex-wrap items-center justify-center gap-2">
            <label className="text-xs text-slate-400" htmlFor="buyin">
              Buy-in
            </label>
            <input
              id="buyin"
              type="number"
              min={table.minBuyIn}
              max={table.maxBuyIn}
              step="0.01"
              value={buyInAmount}
              onChange={(e) => setBuyInAmount(Number(e.target.value))}
              className="w-28 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
            />
            <button
              type="submit"
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              Sit down
            </button>
            <button
              type="button"
              onClick={() => setSeatBuyInIndex(null)}
              className="rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            {joinError && <p className="text-xs text-rose-400">{joinError}</p>}
          </form>
        ) : table.kind === 'tournament' && table.status === 'open' && !isRegisteredInOpenTournament ? (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {table.isPasscodeProtected && (
              <span className="flex items-center gap-1 text-xs text-slate-400">
                <Lock className="w-3.5 h-3.5" /> Passcode required
              </span>
            )}
            <button
              type="button"
              onClick={() => void handleTournamentRegister()}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              Register
            </button>
            {canStartTournament && (
              <button
                type="button"
                onClick={() => void handleStartTournament()}
                className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 cursor-pointer"
              >
                Start tournament
              </button>
            )}
          </div>
        ) : isMyTurn ? (
          <div className="space-y-2">
            {!raiseOpen ? (
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  disabled={submittingAction}
                  onClick={() => void handleAction('fold')}
                  className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-200 disabled:opacity-50 cursor-pointer"
                >
                  Fold
                </button>
                <button
                  type="button"
                  disabled={submittingAction}
                  onClick={() => void handleAction(toCall > 0 ? 'call' : 'check')}
                  className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-200 disabled:opacity-50 cursor-pointer"
                >
                  {toCall > 0 ? `Call ${isCash ? `$${toCall.toFixed(2)}` : toCall}` : 'Check'}
                </button>
                <button
                  type="button"
                  disabled={submittingAction}
                  onClick={() => setRaiseOpen(true)}
                  className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 disabled:opacity-50 cursor-pointer"
                >
                  <ChevronUp className="mr-1 inline h-3.5 w-3.5" /> Raise
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-center gap-3">
                <input
                  type="range"
                  min={minRaiseTarget}
                  max={maxBetTotal}
                  step={isCash ? 0.01 : 1}
                  value={raiseAmount}
                  onChange={(e) => setRaiseAmount(clampRaise(Number(e.target.value)))}
                  className="h-1.5 w-56 cursor-pointer accent-amber-500"
                />
                <span className="font-mono text-xs text-amber-300 tabular-nums">
                  {isCash ? `$${raiseAmount.toFixed(2)}` : Math.round(raiseAmount).toLocaleString()}
                </span>
                <button
                  type="button"
                  disabled={submittingAction}
                  onClick={() => void handleAction('raise', raiseAmount)}
                  className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 disabled:opacity-50 cursor-pointer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setRaiseOpen(false)}
                  className="rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
            <div className="flex items-center justify-center gap-2 text-[10px] font-mono text-slate-500">
              <span>Time left {turnSecondsLeft}s</span>
              <span className="h-1 w-24 overflow-hidden rounded-full bg-slate-800">
                <span
                  className="block h-full bg-amber-400"
                  style={{ width: `${turnPct}%` }}
                />
              </span>
            </div>
          </div>
        ) : (
          <p className="py-1 text-center text-xs text-slate-500">
            {table.stage === 'waiting'
              ? 'Waiting for the table to fill up.'
              : 'Waiting for other players…'}
          </p>
        )}
      </div>

      {passcodePromptOpen && (
        <ModalPortal>
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/80 p-4">
            <form
              onSubmit={handleConfirmTournamentPasscode}
              className="w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-3"
            >
              <h2 className="text-sm font-semibold text-white">Tournament passcode</h2>
              <input
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                placeholder="Enter passcode"
              />
              {joinError && <p className="text-xs text-rose-400">{joinError}</p>}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPasscodePromptOpen(false)}
                  className="rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  Register
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {raiseOpen && isMyTurn && (
        <ModalPortal>
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/80 p-4">
            <div className="w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-3">
              <h2 className="text-sm font-semibold text-white">Raise to</h2>
              <input
                type="range"
                min={minRaiseTarget}
                max={maxBetTotal}
                step={isCash ? 0.01 : 1}
                value={raiseAmount}
                onChange={(e) => setRaiseAmount(clampRaise(Number(e.target.value)))}
                className="w-full cursor-pointer accent-amber-500"
              />
              <p className="text-center font-mono text-sm text-amber-300 tabular-nums">
                {isCash ? `$${raiseAmount.toFixed(2)}` : Math.round(raiseAmount).toLocaleString()}
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRaiseOpen(false)}
                  className="rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRaiseOpen(false);
                    void handleAction('raise', raiseAmount);
                  }}
                  className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 cursor-pointer"
                >
                  Confirm
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {sidebarOpen && (
        <div className="fixed inset-0 z-[45]" onClick={() => setSidebarOpen(false)} aria-hidden="true" />
      )}
    </div>
  );

  return tableUi;
}


export function formatPayoutLabel(
  place: number,
  split: number
): string {
  return `${placeLabel(place)} · ${(split * 100).toFixed(0)}%`;
}

export const DEFAULT_SPLITS = defaultPayoutSplits;

export const computeTournamentPayouts = computePayouts;
