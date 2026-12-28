/**
 * Ox Originals in a small window over the site: a floating button opens it, the top bar drags it, the corner resizes
 * it (phone and desktop) and it minimises to a pill. The games run in ox.html inside an iframe on this same site; this
 * page hands it the player's session over postMessage, and every bet uses the player's HourDrop USDT Main Wallet.
 * It sits above the chat screens (chat is z-50/55), below pop-ups like the cashier (z-70).
 * Admin pauses it with the "Ox Originals" game switch (the button then hides).
 */
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { apiRequest, getSessionToken } from '../lib/api';
import { useDragPosition } from '../lib/useDragPosition';
import type { ClientUser } from '../types';
import { useOxWindowEnabled } from '../lib/oxWindowPref';

const OPEN_KEY = 'hd.ox.open';
const MIN_KEY = 'hd.ox.min';
const SIZE_KEY = 'hd.ox.size';
const MIN_W = 280;
const MIN_H = 320;

const maxW = () => Math.max(MIN_W, window.innerWidth - 12);
const maxH = () => Math.max(MIN_H, window.innerHeight - 24);
const fit = (s: { w: number; h: number }) => ({
  w: Math.round(Math.min(maxW(), Math.max(MIN_W, s.w))),
  h: Math.round(Math.min(maxH(), Math.max(MIN_H, s.h))),
});
const defaultSize = () =>
  window.innerWidth < 640
    ? { w: window.innerWidth - 16, h: Math.min(600, Math.round(window.innerHeight * 0.72)) }
    : { w: 420, h: Math.min(680, window.innerHeight - 120) };

function readSize() {
  try {
    const v = JSON.parse(window.localStorage.getItem(SIZE_KEY) || 'null') as { w?: number; h?: number } | null;
    if (v && typeof v.w === 'number' && typeof v.h === 'number') return fit({ w: v.w, h: v.h });
  } catch {
    // Ignore a broken saved size
  }
  return fit(defaultSize());
}
const readFlag = (k: string) => {
  try {
    return window.localStorage.getItem(k) === '1';
  } catch {
    return false;
  }
};
const saveFlag = (k: string, v: boolean) => {
  try {
    window.localStorage.setItem(k, v ? '1' : '0');
  } catch {
    // Private mode: lasts for this visit
  }
};

interface Props {
  user: ClientUser | null;
  /** Hidden while the maintenance page covers the site, or when Admin pauses Ox Originals */
  hidden?: boolean;
  /** Hides only the round button (the phone menu is open), never an open window */
  hideLauncher?: boolean;
  onRequireAuth: () => void;
  onOpenCashier: () => void;
  onOpenFairness: () => void;
  onUserUpdate: (user: ClientUser) => void;
}

export function OxGameWindow({ user, hidden, hideLauncher, onRequireAuth, onOpenCashier, onOpenFairness, onUserUpdate }: Props) {
  const [open, setOpen] = useState(() => readFlag(OPEN_KEY));
  const enabled = useOxWindowEnabled();
  const setOpenSaved = (v: boolean) => {
    setOpen(v);
    saveFlag(OPEN_KEY, v);
  };
  if (hidden || !enabled) return null;
  return open ? (
    <OxWindow
      user={user}
      onClose={() => setOpenSaved(false)}
      onRequireAuth={onRequireAuth}
      onOpenCashier={onOpenCashier}
      onOpenFairness={onOpenFairness}
      onUserUpdate={onUserUpdate}
    />
  ) : hideLauncher ? null : (
    <OxLauncher onOpen={() => setOpenSaved(true)} />
  );
}

/** The round HourDrop logo button. Drag it anywhere; a tap opens the games. */
function OxLauncher({ onOpen }: { onOpen: () => void }) {
  const { targetRef, handleProps } = useDragPosition('ox-launcher');
  return (
    <button
      type="button"
      ref={targetRef}
      {...handleProps}
      onClick={onOpen}
      data-testid="ox-launcher"
      title="Play Ox Originals (drag to move)"
      aria-label="Open Ox Originals games"
      className="fixed bottom-40 right-3 z-[64] h-14 w-14 cursor-pointer touch-none select-none rounded-full p-0.5 shadow-lg shadow-amber-500/30 ring-2 ring-amber-400/80 transition-transform hover:scale-105 data-[dragging]:scale-110 data-[dragging]:cursor-grabbing lg:bottom-24"
      style={{ background: 'radial-gradient(circle at 30% 30%, #fde68a, #d97706)' }}
    >
      <img
        src="/assets/aistudio/1797083378671_bf045f2e.jpg"
        alt=""
        draggable={false}
        className="pointer-events-none h-full w-full rounded-full object-cover"
      />
      <span className="pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-stone-950 px-1.5 text-[9px] font-extrabold leading-4 tracking-wide text-amber-300 ring-1 ring-amber-400/60">
        GAMES
      </span>
    </button>
  );
}

function OxWindow({
  user,
  onClose,
  onRequireAuth,
  onOpenCashier,
  onOpenFairness,
  onUserUpdate,
}: Omit<Props, 'hidden' | 'hideLauncher'> & { onClose: () => void }) {
  const { targetRef, handleProps, remember } = useDragPosition('ox-window');
  const [size, setSize] = useState(readSize);
  const [minimized, setMinimized] = useState(() => readFlag(MIN_KEY));
  const [resizing, setResizing] = useState(false);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const refreshTimer = useRef<number | null>(null);
  const userRef = useRef(user);
  userRef.current = user;

  const setMin = (v: boolean) => {
    setMinimized(v);
    saveFlag(MIN_KEY, v);
  };

  useEffect(() => {
    const onResize = () => setSize((s) => fit(s));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const send = useCallback((msg: Record<string, unknown>) => {
    frameRef.current?.contentWindow?.postMessage({ source: 'ox-host', ...msg }, window.location.origin);
  }, []);

  const sendSession = useCallback(() => {
    // The session cookie also reaches the window (same site); the token covers sessions held only in memory
    send({ type: 'OX_INIT', signedIn: Boolean(userRef.current), token: userRef.current ? getSessionToken() : null });
  }, [send]);

  // A bet changed the balance: fetch the HourDrop user once things settle, so the header balance updates too
  const refreshUser = useCallback(() => {
    if (refreshTimer.current) window.clearTimeout(refreshTimer.current);
    refreshTimer.current = window.setTimeout(() => {
      if (!userRef.current) return;
      apiRequest<{ user: ClientUser }>('/api/originals/host-user')
        .then((res) => res.user && onUserUpdate(res.user))
        .catch(() => undefined);
    }, 600);
  }, [onUserUpdate]);

  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin || ev.source !== frameRef.current?.contentWindow) return;
      const data = ev.data as { source?: string; type?: string } | null;
      if (!data || data.source !== 'ox-originals') return;
      switch (data.type) {
        case 'OX_READY':
        case 'OX_NEED_TOKEN':
          sendSession();
          break;
        case 'OX_BET_SETTLED':
        case 'OX_BALANCE_UPDATED':
          refreshUser();
          break;
        case 'OX_REQUEST_WALLET':
          setMin(true);
          onOpenCashier();
          break;
        case 'OX_REQUEST_SIGN_IN':
          setMin(true);
          onRequireAuth();
          break;
        case 'OX_REQUEST_FAIRNESS':
          setMin(true);
          onOpenFairness();
          break;
        case 'OX_CLOSE_WINDOW':
          onClose();
          break;
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [sendSession, refreshUser, onOpenCashier, onRequireAuth, onOpenFairness, onClose]);

  // Signing in or out on the site signs the window in or out too
  useEffect(() => {
    sendSession();
  }, [user?.id, sendSession]);

  // Deposits, tips and rain change the balance outside the window
  const balance = user?.balances?.USDT;
  useEffect(() => {
    if (typeof balance === 'number') send({ type: 'OX_SET_BALANCE', balance });
  }, [balance, send]);

  useEffect(
    () => () => {
      if (refreshTimer.current) window.clearTimeout(refreshTimer.current);
    },
    []
  );

  const startResize = (e: ReactPointerEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const sx = e.clientX;
    const sy = e.clientY;
    const start = size;
    setResizing(true);
    const move = (ev: PointerEvent) => {
      ev.preventDefault();
      setSize(fit({ w: start.w + (ev.clientX - sx), h: start.h + (ev.clientY - sy) }));
      requestAnimationFrame(remember);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      setResizing(false);
      setSize((s) => {
        try {
          window.localStorage.setItem(SIZE_KEY, JSON.stringify(s));
        } catch {
          // Private mode
        }
        return s;
      });
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  return (
    <div
      ref={targetRef}
      role="dialog"
      aria-label="Ox Originals games"
      data-testid="ox-window"
      style={minimized ? undefined : { width: size.w, height: size.h }}
      className={`group fixed bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] right-2 z-[66] flex flex-col overflow-hidden border border-amber-400/40 bg-[#0c0e12] text-white shadow-2xl shadow-black/50 animate-fade-up data-[dragging]:opacity-95 lg:bottom-4 lg:right-4 ${
        minimized ? 'rounded-full' : 'rounded-2xl'
      }`}
    >
      <div
        {...handleProps}
        className={`flex shrink-0 cursor-grab touch-none select-none items-center gap-1.5 data-[dragging]:cursor-grabbing ${
          minimized ? 'py-1 pl-3 pr-1' : 'border-b border-white/10 bg-[#141821] px-2.5 py-1.5'
        }`}
        title="Drag to move"
      >
        <img src="/assets/aistudio/1797083378671_bf045f2e.jpg" alt="" draggable={false} className="pointer-events-none h-4 w-4 shrink-0 rounded-full object-cover" />
        <span className={`min-w-0 truncate text-[11px] font-bold ${minimized ? 'max-w-[150px]' : 'flex-1'}`}>Ox Originals</span>
        <button
          type="button"
          data-no-drag
          onClick={() => setMin(!minimized)}
          className="shrink-0 cursor-pointer rounded-md p-1.5 hover:bg-white/10"
          aria-label={minimized ? 'Open the games window' : 'Minimise the games window'}
          title={minimized ? 'Open' : 'Minimise'}
        >
          {minimized ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
        <button
          type="button"
          data-no-drag
          onClick={onClose}
          className="shrink-0 cursor-pointer rounded-md p-1.5 hover:bg-white/10"
          aria-label="Close the games window"
          title="Close"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Kept loaded while minimised, so an open round is still on screen when the window comes back */}
      <div className={`relative min-h-0 flex-1 ${minimized ? 'hidden' : ''}`}>
        <iframe
          ref={frameRef}
          src="/ox.html"
          title="Ox Originals games"
          allow="autoplay; clipboard-write"
          className={`h-full w-full border-0 bg-[#0c0e12] group-data-[dragging]:pointer-events-none ${resizing ? 'pointer-events-none' : ''}`}
        />
        <div
          onPointerDown={startResize}
          className="absolute bottom-0 right-0 z-10 h-6 w-6 cursor-nwse-resize touch-none"
          aria-hidden="true"
          title="Drag to resize"
        >
          <svg viewBox="0 0 10 10" className="absolute bottom-1 right-1 h-3 w-3 text-white/50">
            <path d="M9 1 1 9M9 5 5 9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </div>
      </div>
    </div>
  );
}
