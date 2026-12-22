import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Bot, Coins, Crown, Flag, LogOut, Play, RotateCcw, Star, Timer, Trophy, Users, Volume2, VolumeX } from 'lucide-react';
import './studio.css';
import type { ClientLudoMatch, LudoColor } from '../../../types';
import {
  getNextProgress,
  getTokenBoardPoint,
  LUDO_HOME_STRETCH,
  LUDO_OUTER_TRACK,
  LUDO_STAR_GLOBAL_INDICES,
  LUDO_YARD_SLOTS,
} from '../../../lib/ludoBoard';
import { Dice3D } from './Dice3D';
import { HourDropLogo } from './HourDropLogo';
import { useFitScale } from './useFitScale';

const META: Record<LudoColor, { name: string; hex: string; light: string; dark: string }> = {
  red: { name: 'Red', hex: '#ef4444', light: '#fca5a5', dark: '#7f1d1d' },
  green: { name: 'Green', hex: '#22c55e', light: '#86efac', dark: '#14532d' },
  yellow: { name: 'Yellow', hex: '#facc15', light: '#fef08a', dark: '#713f12' },
  blue: { name: 'Blue', hex: '#38bdf8', light: '#bae6fd', dark: '#0c4a6e' },
};

const SEAT_COLORS: LudoColor[] = ['red', 'green', 'yellow', 'blue'];
const START_BY_TRACK: Record<number, LudoColor> = { 0: 'red', 13: 'green', 26: 'yellow', 39: 'blue' };

const TRACK_KEY = new Map<string, number>();
LUDO_OUTER_TRACK.forEach((c, i) => TRACK_KEY.set(`${c.row}:${c.col}`, i));
const HOME_KEY = new Map<string, LudoColor>();
SEAT_COLORS.forEach((col, s) => LUDO_HOME_STRETCH[s].forEach((c) => HOME_KEY.set(`${c.row}:${c.col}`, col)));

export interface LudoPawn {
  key: string;
  seatIndex: number;
  tokenId: number;
  color: LudoColor;
  progress: number;
  x: number;
  y: number;
  stackedCount: number;
  isLegal: boolean;
  isHopping: boolean;
  forfeited: boolean;
}

interface Props {
  match: ClientLudoMatch;
  userId?: string;
  mySeatIndex: number | null;
  pawns: LudoPawn[];
  captureFlash: { x: number; y: number; key: number } | null;
  rolling: boolean;
  nowTs: number;
  canRoll: boolean;
  canMove: boolean;
  isMyTurn: boolean;
  busy: boolean;
  errorMsg: string;
  confirmForfeit: boolean;
  setConfirmForfeit: (v: boolean) => void;
  walletBalance: number;
  muted: boolean;
  onToggleMute: () => void;
  onRoll: () => void;
  onMove: (tokenId: number) => void;
  onForfeit: () => void;
  onLeaveWaiting: () => void;
  onBack: () => void;
  onPlayAgain: () => void;
  onExit?: () => void;
}

/**
 * HourDrop Studio "Ludo Arena" cabinet: the new full-screen Ludo UI, driven by the real
 * server-authoritative match (stakes, wallets, payouts all stay on the existing /api/ludo routes).
 */
export function LudoArenaMatch(p: Props) {
  const m = p.match;
  const fit = useFitScale();
  const activeSeat = m.seats.find((s) => s.seatIndex === m.currentTurnSeatIndex) ?? m.seats[0];
  const accent = activeSeat ? META[activeSeat.color].hex : '#38bdf8';
  const secs = Math.max(0, Math.ceil((m.turnDeadlineAt - p.nowTs) / 1000));
  const seatByIndex = new Map(m.seats.map((s) => [s.seatIndex, s]));
  const playing = m.status === 'PLAYING';
  const iAmIn = p.mySeatIndex !== null;

  // Banner for captures / home arrivals / wins
  const [banner, setBanner] = useState<{ text: string; color: string } | null>(null);
  const [sparks, setSparks] = useState<{ x: number; y: number; color: string; key: number } | null>(null);
  const [shake, setShake] = useState(false);
  const lastBannerSeq = useRef(0);
  useEffect(() => {
    const mv = m.lastMove;
    if (!mv || mv.seq <= lastBannerSeq.current) return;
    lastBannerSeq.current = mv.seq;
    const col = META[mv.color as LudoColor]?.hex ?? '#f2b824';
    let text = '';
    if (mv.captured && mv.captured.length > 0) text = 'CAPTURED!';
    else if (mv.reachedHome) text = 'HOME!';
    else if (mv.bonusTurn && mv.dice === 6) text = 'SIX! ROLL AGAIN';
    if (!text) return;
    setBanner({ text, color: col });
    const spot =
      mv.tokenId !== null && mv.toProgress >= 0 ? getTokenBoardPoint(mv.seatIndex, mv.tokenId, mv.toProgress) : null;
    if (spot && (mv.reachedHome || (mv.captured && mv.captured.length > 0))) {
      setSparks({ x: spot.x, y: spot.y, color: col, key: mv.seq });
    }
    setShake(Boolean(mv.captured && mv.captured.length > 0));
    const t = window.setTimeout(() => {
      setBanner(null);
      setSparks(null);
      setShake(false);
    }, 1300);
    return () => window.clearTimeout(t);
  }, [m.lastMove]);

  // Big dice that tumbles over the board on every roll (yours or an opponent's)
  const [diceFx, setDiceFx] = useState<{ key: number; value: number; settle: boolean; out: boolean } | null>(null);
  const lastRoll = useRef(m.rollCount);
  useEffect(() => {
    if (m.rollCount === lastRoll.current) return;
    lastRoll.current = m.rollCount;
    if (!m.diceValue) return;
    const v = m.diceValue;
    setDiceFx({ key: m.rollCount, value: v, settle: false, out: false });
    const a = window.setTimeout(() => setDiceFx((d) => (d ? { ...d, settle: true } : d)), 420);
    const b = window.setTimeout(() => setDiceFx((d) => (d ? { ...d, out: true } : d)), 1100);
    const c = window.setTimeout(() => setDiceFx(null), 1500);
    return () => {
      window.clearTimeout(a);
      window.clearTimeout(b);
      window.clearTimeout(c);
    };
  }, [m.rollCount, m.diceValue]);
  const showRollOverlay = p.rolling || diceFx !== null;
  const overlayRolling = p.rolling || (diceFx !== null && !diceFx.settle);
  const overlayValue = diceFx?.value ?? m.diceValue ?? 6;

  const status =
    m.status === 'WAITING'
      ? `Waiting for players ${m.seats.length}/${m.playerCount}`
      : m.status === 'FINISHED'
        ? `${m.winnerUsername ?? 'Winner'} wins the pot!`
        : m.status === 'CANCELLED'
          ? 'Room cancelled, stakes refunded'
          : p.isMyTurn
            ? m.turnPhase === 'ROLL'
              ? 'Your turn: roll the dice'
              : 'Tap a glowing pawn'
            : `${activeSeat?.username ?? 'Opponent'}${activeSeat?.isBot ? ' (bot)' : ''} is playing…`;

  const rollLabel = !iAmIn
    ? 'SPECTATING'
    : m.status === 'WAITING'
      ? 'WAITING…'
      : p.canMove
        ? 'TAP A GLOWING PAWN'
        : p.canRoll
          ? 'ROLL DICE'
          : p.isMyTurn
            ? '…'
            : `${activeSeat?.username ?? 'OPPONENT'}…`;

  return (
    <div
      className="fixed inset-0 z-[120] overflow-hidden flex flex-col select-none"
      style={{
        backgroundColor: '#090c12',
        backgroundImage: 'radial-gradient(circle at 50% 42%, rgba(56,189,248,0.16) 0%, #0e131b 46%, #07090d 86%)',
      }}
    >
      {/* Top bar */}
      <header className="h-11 shrink-0 px-3 sm:px-5 flex items-center justify-between gap-2 border-b border-white/10 bg-black/65 z-20">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => (playing && iAmIn ? p.setConfirmForfeit(true) : p.onBack())}
            aria-label="Back"
            className="h-7 px-2 rounded-lg border border-white/15 bg-white/5 hover:bg-white/12 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <HourDropLogo size={20} />
          </button>
          <div className="hidden min-[430px]:block font-display text-lg font-extrabold text-[#38bdf8] truncate">Ludo Arena</div>
          <span className="hidden sm:inline font-mono text-[11px] text-slate-400">
            {m.playerCount}P · #{m.id.slice(-6)}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {playing && (
            <span
              className={`inline-flex items-center gap-1 h-7 px-2 rounded-lg border text-xs font-mono font-bold tabular-nums ${
                secs <= 6 ? 'border-rose-500/60 text-rose-300 bg-rose-500/10' : 'border-white/12 text-amber-300 bg-white/5'
              }`}
            >
              <Timer className="w-3.5 h-3.5" />
              {secs}s
            </span>
          )}
          {m.status === 'WAITING' && iAmIn && (
            <button
              type="button"
              disabled={p.busy}
              onClick={p.onLeaveWaiting}
              className="h-7 px-2.5 rounded-lg border border-rose-500/40 bg-rose-500/15 text-xs font-bold text-rose-300 flex items-center gap-1 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Leave &amp; Refund</span>
            </button>
          )}
          {playing && iAmIn && (
            <button
              type="button"
              onClick={() => p.setConfirmForfeit(true)}
              className="h-7 px-2.5 rounded-lg border border-white/12 bg-white/5 hover:bg-rose-500/15 text-xs font-semibold text-slate-200 flex items-center gap-1 cursor-pointer"
            >
              <Flag className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Forfeit</span>
            </button>
          )}
          <button
            type="button"
            onClick={p.onToggleMute}
            aria-label={p.muted ? 'Unmute sound' : 'Mute sound'}
            className="h-7 w-7 rounded-lg border border-white/12 bg-white/5 hover:bg-white/12 text-slate-200 flex items-center justify-center cursor-pointer"
          >
            {p.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
          {p.onExit && (
            <button
              type="button"
              onClick={p.onExit}
              className="h-7 px-2.5 rounded-lg border border-white/12 bg-white/5 hover:bg-white/12 text-xs font-semibold text-slate-200 cursor-pointer"
            >
              Close
            </button>
          )}
        </div>
      </header>

      <main ref={fit.stageRef} className="flex-1 min-h-0 relative overflow-hidden z-10">
        <div ref={fit.fitRef} className={`absolute inset-x-0 top-0 px-3 flex justify-center ${shake ? 'anim-cabinet-shake' : ''}`} style={fit.style}>
          <div className="w-full max-w-[920px] flex flex-col lg:flex-row items-center justify-center gap-3 lg:gap-5 pt-1.5">
            {/* Board + under-board roll bar */}
            <div className="shrink-0 mx-auto relative flex flex-col gap-2 w-[max(240px,min(92vw,calc(100dvh-400px),516px))] lg:w-[min(92vw,calc(100dvh-134px),516px)]">
              <div
                className="aspect-square w-full rounded-2xl border-[3px] border-[#f2b824]/60 bg-[#0d1118] p-1 relative overflow-hidden shadow-2xl"
                style={{ boxShadow: '0 22px 60px -16px rgba(0,0,0,0.92), 0 0 38px -12px rgba(56,189,248,0.3)' }}
                data-testid="ludo-board"
              >
                <div
                  className="grid w-full h-full"
                  style={{ gridTemplateColumns: 'repeat(15, minmax(0, 1fr))', gridTemplateRows: 'repeat(15, minmax(0, 1fr))' }}
                >
                  {Array.from({ length: 225 }, (_, i) => {
                    const r = Math.floor(i / 15);
                    const c = i % 15;
                    const key = `${r}:${c}`;
                    const inYard = (r < 6 && c < 6) || (r < 6 && c > 8) || (r > 8 && c > 8) || (r > 8 && c < 6);
                    const inCenter = r >= 6 && r <= 8 && c >= 6 && c <= 8;
                    if (inYard || inCenter) return <div key={key} />;
                    const ti = TRACK_KEY.get(key);
                    const startColor = ti !== undefined ? START_BY_TRACK[ti] : undefined;
                    const homeColor = HOME_KEY.get(key);
                    const isStar = ti !== undefined && LUDO_STAR_GLOBAL_INDICES.has(ti);
                    let bg = '#1b2230';
                    if (startColor) bg = META[startColor].hex;
                    else if (homeColor) bg = META[homeColor].hex;
                    return (
                      <div
                        key={key}
                        className="border border-black/45 flex items-center justify-center relative"
                        style={{ backgroundColor: bg, opacity: homeColor && !startColor ? 0.85 : 1 }}
                      >
                        {isStar && <Star className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#fef08a] fill-[#f2b824]" />}
                      </div>
                    );
                  })}
                </div>

                {/* Yard bases */}
                {(
                  [
                    { seat: 0, pos: 'top-1 left-1' },
                    { seat: 1, pos: 'top-1 right-1' },
                    { seat: 2, pos: 'bottom-1 right-1' },
                    { seat: 3, pos: 'bottom-1 left-1' },
                  ] as const
                ).map(({ seat, pos }) => {
                  const color = SEAT_COLORS[seat];
                  const meta = META[color];
                  const s = seatByIndex.get(seat);
                  const isTurn = playing && m.currentTurnSeatIndex === seat;
                  return (
                    <div
                      key={seat}
                      className={`absolute ${pos} w-[calc(40%-4px)] h-[calc(40%-4px)] p-2.5 sm:p-3.5 flex items-center justify-center rounded-xl transition-all ${s ? '' : 'opacity-40'}`}
                      style={{
                        backgroundColor: meta.dark,
                        border: `2px solid ${isTurn ? '#fef08a' : meta.hex}`,
                        boxShadow: isTurn ? `0 0 24px ${meta.hex}88` : undefined,
                      }}
                    >
                      <div className="w-full h-full rounded-xl bg-[#0e1218]/92 border border-white/10 relative">
                        <div className="absolute inset-x-1.5 top-0.5 flex items-center justify-between text-[9px] font-bold" style={{ color: meta.light }}>
                          <span className="truncate max-w-[80%]">{s ? s.username : 'Open'}</span>
                          {s?.isBot && <Bot className="w-3 h-3 opacity-70 shrink-0" />}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* Yard sockets */}
                {SEAT_COLORS.map((color, seat) =>
                  LUDO_YARD_SLOTS[seat].map((pt, idx) => (
                    <div
                      key={`pad_${seat}_${idx}`}
                      className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-[5.8%] h-[5.8%] rounded-full border-2 opacity-45 z-10"
                      style={{
                        left: `${(pt.x / 15) * 100}%`,
                        top: `${(pt.y / 15) * 100}%`,
                        borderColor: META[color].hex,
                        backgroundColor: `${META[color].hex}18`,
                      }}
                    />
                  ))
                )}

                {/* Center finish triangles */}
                <div className="pointer-events-none absolute left-[40%] top-[40%] w-[20%] h-[20%]">
                  <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
                    <polygon points="0,0 50,50 0,100" fill={META.red.hex} />
                    <polygon points="0,0 100,0 50,50" fill={META.green.hex} />
                    <polygon points="100,0 100,100 50,50" fill={META.yellow.hex} />
                    <polygon points="0,100 50,50 100,100" fill={META.blue.hex} />
                    <circle cx="50" cy="50" r="14" fill="#14161c" stroke="#fef08a" strokeWidth="2.5" />
                  </svg>
                  <Crown className="w-4 h-4 text-[#f2b824] absolute inset-0 m-auto" />
                </div>

                {p.captureFlash && (
                  <div
                    key={`cap-${p.captureFlash.key}`}
                    style={{ left: `${(p.captureFlash.x / 15) * 100}%`, top: `${(p.captureFlash.y / 15) * 100}%` }}
                    className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-[7%] h-[7%] rounded-full border-4 border-rose-500 animate-ludo-capture-ring z-30"
                  />
                )}

                {/* Destination hints for pawns you can move */}
                {p.canMove &&
                  m.diceValue &&
                  p.pawns
                    .filter((pw) => pw.isLegal && !pw.isHopping)
                    .map((pw) => {
                      const d = getTokenBoardPoint(pw.seatIndex, pw.tokenId, getNextProgress(pw.progress, m.diceValue as number));
                      return (
                        <span
                          key={`dest-${pw.key}`}
                          className="pointer-events-none absolute w-[5.5%] h-[5.5%] min-w-[18px] min-h-[18px] rounded-full border-2 border-dashed anim-ludo-dest z-10"
                          style={{ left: `${(d.x / 15) * 100}%`, top: `${(d.y / 15) * 100}%`, borderColor: META[pw.color].light }}
                        />
                      );
                    })}

                {/* Motion trail while a pawn hops */}
                {p.pawns
                  .filter((pw) => pw.isHopping)
                  .map((pw) => (
                    <span
                      key={`trail-${pw.key}-${pw.progress}`}
                      className="pointer-events-none absolute w-[5.5%] h-[5.5%] min-w-[18px] min-h-[18px] rounded-full anim-ludo-trail z-10"
                      style={{
                        left: `${(pw.x / 15) * 100}%`,
                        top: `${(pw.y / 15) * 100}%`,
                        background: `radial-gradient(circle, ${META[pw.color].light}cc 0%, ${META[pw.color].hex}55 60%, transparent 72%)`,
                      }}
                    />
                  ))}

                {/* Capture / home sparks */}
                {sparks && (
                  <div key={`sp-${sparks.key}`} className="pointer-events-none absolute inset-0 z-30">
                    {Array.from({ length: 14 }, (_, i) => {
                      const ang = (i / 14) * Math.PI * 2;
                      const dist = 34 + (i % 3) * 16;
                      return (
                        <span
                          key={i}
                          className="absolute w-1.5 h-1.5 rounded-full anim-ludo-spark"
                          style={{
                            left: `${(sparks.x / 15) * 100}%`,
                            top: `${(sparks.y / 15) * 100}%`,
                            backgroundColor: i % 2 ? sparks.color : '#fef08a',
                            boxShadow: `0 0 8px ${sparks.color}`,
                            ['--dx' as string]: `${Math.cos(ang) * dist}px`,
                            ['--dy' as string]: `${Math.sin(ang) * dist}px`,
                          }}
                        />
                      );
                    })}
                    <span
                      className="absolute w-[6%] h-[6%] rounded-full border-4 anim-ludo-ring"
                      style={{ left: `${(sparks.x / 15) * 100}%`, top: `${(sparks.y / 15) * 100}%`, borderColor: sparks.color }}
                    />
                  </div>
                )}

                {/* Pawns */}
                {p.pawns.map((pw) => {
                  const meta = META[pw.color];
                  return (
                    <button
                      key={pw.key}
                      type="button"
                      data-testid={`ludo-token-${pw.color}-${pw.tokenId}`}
                      disabled={!pw.isLegal}
                      onClick={() => p.onMove(pw.tokenId)}
                      aria-label={`${meta.name} pawn ${pw.tokenId + 1}${pw.isLegal ? ', tap to move' : ''}`}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 w-[5.5%] h-[5.5%] min-w-[18px] min-h-[18px] rounded-full border-2 flex items-center justify-center ${
                        pw.isHopping ? 'animate-ludo-pawn-hop z-40' : pw.isLegal ? 'scale-125 ring-2 ring-[#fef08a] cursor-pointer z-30' : 'cursor-default z-20'
                      } ${pw.forfeited ? 'opacity-30' : ''}`}
                      style={{
                        left: `${(pw.x / 15) * 100}%`,
                        top: `${(pw.y / 15) * 100}%`,
                        transition: 'left 115ms cubic-bezier(0.22,1,0.36,1), top 115ms cubic-bezier(0.22,1,0.36,1)',
                        background: `radial-gradient(circle at 35% 30%, ${meta.light} 0%, ${meta.hex} 58%, ${meta.dark} 100%)`,
                        borderColor: pw.isLegal ? '#ffffff' : '#0f1218',
                        boxShadow: pw.isLegal ? '0 0 16px #fef08a, 0 4px 10px rgba(0,0,0,0.8)' : '0 3px 6px rgba(0,0,0,0.75)',
                      }}
                    >
                      {pw.isLegal && <span className="pointer-events-none absolute -inset-1.5 rounded-full border-2 border-white animate-ludo-legal-pulse" />}
                      <span className="w-1.5 h-1.5 rounded-full bg-white/90" />
                    </button>
                  );
                })}

                {showRollOverlay && m.status === 'PLAYING' && (
                  <div
                    key={`dice-${diceFx?.key ?? 'pending'}`}
                    className={`pointer-events-none absolute left-1/2 top-1/2 z-[45] ${diceFx?.out ? 'anim-ludo-dice-out' : 'anim-ludo-dice-in'}`}
                  >
                    <span
                      className="absolute left-1/2 top-1/2 w-24 h-24 rounded-full animate-ping"
                      style={{ marginLeft: -48, marginTop: -48, backgroundColor: `${accent}33` }}
                    />
                    <div style={{ transform: 'translate(-50%,-50%)', position: 'absolute', left: 0, top: 0 }}>
                      <Dice3D value={overlayValue} rolling={overlayRolling} accent={accent} size="lg" />
                    </div>
                  </div>
                )}

                {banner && (
                  <div className="pointer-events-none absolute inset-x-0 top-[70%] -translate-y-1/2 flex justify-center z-40 px-4">
                    <div
                      className="px-5 py-2 rounded-xl bg-black/90 border-2 font-display text-2xl font-extrabold text-white tracking-wide anim-big-win text-center shadow-2xl"
                      style={{ borderColor: banner.color }}
                    >
                      {banner.text}
                    </div>
                  </div>
                )}

                {/* Waiting overlay */}
                {m.status === 'WAITING' && (
                  <div className="absolute inset-0 z-40 bg-[#080b10]/88 flex items-center justify-center p-4">
                    <div className="text-center space-y-2">
                      <Users className="w-8 h-8 text-[#38bdf8] mx-auto animate-pulse" />
                      <div className="font-display text-xl font-extrabold text-[#f2b824]">
                        Waiting for players ({m.seats.length}/{m.playerCount})
                      </div>
                      <p className="text-[11px] text-slate-400 max-w-[240px] mx-auto">
                        The match starts when every seat is filled. Leave any time before it starts for a full refund.
                      </p>
                    </div>
                  </div>
                )}

                {/* Result overlay */}
                {(m.status === 'FINISHED' || m.status === 'CANCELLED') && (
                  <div className="absolute inset-0 z-40 bg-[#080b10]/90 flex items-center justify-center p-4">
                    <div className="w-full max-w-[280px] rounded-2xl border border-[#f2b824]/50 bg-[#10151e] p-4 text-center space-y-3 shadow-2xl">
                      <Trophy className="w-9 h-9 text-[#f2b824] mx-auto" />
                      {m.status === 'FINISHED' ? (
                        <>
                          <div className="text-[10px] uppercase tracking-widest text-amber-300/80">Match settled</div>
                          <div className="font-display text-xl font-extrabold text-white">{m.winnerUsername} wins!</div>
                          <div className="font-mono text-lg font-extrabold text-emerald-400">+${m.winnerPayoutUsdt.toFixed(2)} USDT</div>
                        </>
                      ) : (
                        <>
                          <div className="font-display text-xl font-extrabold text-white">Room cancelled</div>
                          <div className="text-xs text-slate-400">All stakes were refunded.</div>
                        </>
                      )}
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button type="button" onClick={p.onBack} className="h-9 rounded-lg border border-white/15 bg-white/8 text-xs font-bold text-white cursor-pointer">
                          Lobby
                        </button>
                        <button type="button" onClick={p.onPlayAgain} className="h-9 rounded-lg bg-[#f2b824] text-[#140e06] text-xs font-extrabold flex items-center justify-center gap-1 cursor-pointer">
                          <RotateCcw className="w-3.5 h-3.5" />
                          REMATCH
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Forfeit confirm */}
                {p.confirmForfeit && playing && (
                  <div className="absolute inset-0 z-50 bg-[#080b10]/92 flex items-center justify-center p-4">
                    <div className="w-full max-w-[260px] rounded-2xl border border-rose-500/40 bg-[#10151e] p-4 text-center space-y-3">
                      <Flag className="w-7 h-7 text-rose-400 mx-auto" />
                      <div className="font-display text-lg font-extrabold text-white">Forfeit this match?</div>
                      <p className="text-[11px] text-slate-400">You lose your stake and the match continues without you.</p>
                      <div className="grid grid-cols-2 gap-2">
                        <button type="button" onClick={() => p.setConfirmForfeit(false)} className="h-9 rounded-lg border border-white/15 bg-white/8 text-xs font-bold text-white cursor-pointer">
                          Keep playing
                        </button>
                        <button type="button" disabled={p.busy} onClick={p.onForfeit} className="h-9 rounded-lg bg-rose-600 text-white text-xs font-extrabold cursor-pointer">
                          Forfeit
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Under-board action bar */}
              <div className="w-full rounded-xl border border-white/15 bg-[#0e131b]/95 p-2 flex items-center gap-2 shadow-xl" data-testid="ludo-action-bar">
                <div className="hidden sm:flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/45 px-2.5 h-10 shrink-0">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: accent }} />
                  <div className="leading-tight">
                    <div className="text-[8px] text-slate-400 uppercase tracking-wider">Pot</div>
                    <div className="font-mono text-xs font-extrabold text-[#f2b824] tabular-nums">${m.potUsdt.toFixed(2)}</div>
                  </div>
                </div>
                <div className="lg:hidden shrink-0">
                  <Dice3D value={m.diceValue ?? 6} rolling={p.rolling} accent={accent} size="sm" />
                </div>
                <button
                  type="button"
                  data-testid="ludo-roll-button"
                  disabled={!p.canRoll}
                  onClick={p.onRoll}
                  className="flex-1 h-10 rounded-lg font-display text-base sm:text-lg font-extrabold tracking-wide flex items-center justify-center gap-2 transition-transform active:scale-95 disabled:opacity-45 cursor-pointer shadow-lg"
                  style={{ backgroundColor: accent, color: activeSeat?.color === 'yellow' ? '#140e06' : '#061018' }}
                >
                  <Play className="w-4 h-4 fill-current shrink-0" />
                  <span className="truncate">{rollLabel}</span>
                </button>
                <div className="text-right leading-tight pr-1 shrink-0">
                  <div className="text-[8px] text-slate-400 uppercase tracking-wider">{m.walletType} wallet</div>
                  <div className="font-mono text-xs font-bold text-white tabular-nums">${p.walletBalance.toFixed(2)}</div>
                </div>
              </div>
              {p.errorMsg && <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-[11px] text-rose-300">{p.errorMsg}</div>}
            </div>

            {/* Phone: compact player strip (no scrolling) */}
            <div className="lg:hidden w-full max-w-[516px] grid grid-cols-2 gap-1.5 -mt-1">
              {m.seats.map((s) => {
                const isTurn = playing && m.currentTurnSeatIndex === s.seatIndex;
                return (
                  <div
                    key={s.seatIndex}
                    className={`rounded-lg border px-2 py-1 flex items-center justify-between text-[11px] ${isTurn ? 'border-[#fef08a] bg-white/10' : 'border-white/8 bg-black/35 opacity-80'} ${s.forfeited ? 'opacity-40' : ''}`}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: META[s.color].hex }} />
                      <span className="text-white truncate">{s.username}</span>
                    </span>
                    <span className="font-mono text-slate-300 shrink-0">{s.finishedCount}/4</span>
                  </div>
                );
              })}
              <div className="col-span-2 text-center text-[11px] text-slate-300">{status}</div>
            </div>

            {/* Right panel (desktop) */}
            <aside className="hidden lg:flex lg:flex-col w-full max-w-[340px] lg:w-[250px] shrink-0 rounded-2xl border border-white/12 bg-[#10141b]/95 p-3 gap-2.5 shadow-2xl">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-display text-xl font-extrabold text-[#38bdf8] leading-none">Ludo Arena</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {m.mode === 'pvp' ? 'Live PvP' : 'vs Smart Bots'} · Stake ${m.stakeUsdt.toFixed(2)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-slate-400">WINNER GETS</div>
                  <div className="font-mono text-base font-extrabold text-[#f2b824] tabular-nums">${m.winnerPayoutUsdt.toFixed(2)}</div>
                </div>
              </div>

              <div className="space-y-1.5">
                {m.seats.map((s) => {
                  const meta = META[s.color];
                  const isTurn = playing && m.currentTurnSeatIndex === s.seatIndex;
                  const isMe = p.userId === s.userId;
                  return (
                    <div
                      key={s.seatIndex}
                      className={`rounded-xl border px-3 py-2 flex items-center justify-between text-xs transition-all ${
                        isTurn ? 'border-[#fef08a] bg-white/10' : 'border-white/8 bg-black/35 opacity-80'
                      } ${s.forfeited ? 'opacity-40' : ''}`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`w-3.5 h-3.5 rounded-full shrink-0 ${isTurn ? 'ring-2 ring-white' : ''}`} style={{ backgroundColor: meta.hex }} />
                        <span className="font-semibold text-white truncate">
                          {s.username}
                          {isMe ? ' (You)' : ''}
                          {s.isBot ? ' · Bot' : ''}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-slate-300 shrink-0">{s.forfeited ? 'Out' : `${s.finishedCount}/4 Home`}</span>
                    </div>
                  );
                })}
              </div>

              <div className="rounded-xl border border-white/10 bg-black/45 p-3 flex flex-col items-center gap-2">
                <Dice3D value={m.diceValue ?? 6} rolling={p.rolling} accent={accent} size="lg" />
                <div className="text-center text-xs font-medium text-slate-200 leading-snug" data-testid="ludo-status">
                  {status}
                </div>
              </div>

              {m.recentMoves.length > 0 && (
                <div className="space-y-1 max-h-24 overflow-y-auto">
                  {m.recentMoves.slice(0, 4).map((evt) => (
                    <div key={evt.seq} className="flex items-center justify-between gap-2 text-[10px] rounded-md bg-black/35 border border-white/8 px-2 py-1">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: META[evt.color as LudoColor].hex }} />
                        <span className="text-slate-200 truncate">
                          {evt.username}{' '}
                          <span className="text-slate-400">
                            {evt.reason ? evt.reason : evt.captured.length > 0 ? `captured ${evt.captured[0].username}` : evt.reachedHome ? 'reached home' : `moved pawn ${(evt.tokenId ?? 0) + 1}`}
                          </span>
                        </span>
                      </span>
                      <span className="font-mono font-bold text-amber-300 shrink-0 flex items-center gap-0.5">
                        <Coins className="w-0 h-0" />
                        🎲{evt.dice}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </aside>
          </div>
        </div>
      </main>
    </div>
  );
}
