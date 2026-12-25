import { memo, useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Maximize2, Minimize2, Minus, X } from 'lucide-react';
import type { GameType } from '../../types';
import { GAME_META } from './GameWindow';

export const MAX_FLOATING_GAMES = 2;

interface Geo {
  x: number;
  y: number;
  w: number;
  h: number;
}

const MIN_W = 360;
const MIN_H = 300;
const TITLE_H = 40;

const isSmallViewport = () => typeof window !== 'undefined' && window.innerWidth < 768;

function clampGeo(g: Geo): Geo {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = Math.min(Math.max(MIN_W, g.w), vw);
  const h = Math.min(Math.max(MIN_H, g.h), vh);
  const x = Math.min(Math.max(g.x, 80 - w), vw - 80);
  const y = Math.min(Math.max(g.y, 0), vh - TITLE_H);
  return { x, y, w, h };
}

function initialGeo(index: number): Geo {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = Math.min(1040, vw - 48);
  const h = Math.min(720, vh - 64);
  const off = index * 36;
  return clampGeo({ x: Math.round((vw - w) / 2) + off, y: Math.round((vh - h) / 2) + off - 8, w, h });
}

type Dir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

const HANDLES: { dir: Dir; className: string; cursor: string }[] = [
  { dir: 'n', className: 'top-0 left-3 right-3 h-1.5', cursor: 'ns-resize' },
  { dir: 's', className: 'bottom-0 left-3 right-3 h-1.5', cursor: 'ns-resize' },
  { dir: 'e', className: 'right-0 top-3 bottom-3 w-1.5', cursor: 'ew-resize' },
  { dir: 'w', className: 'left-0 top-3 bottom-3 w-1.5', cursor: 'ew-resize' },
  { dir: 'ne', className: 'top-0 right-0 w-3.5 h-3.5', cursor: 'nesw-resize' },
  { dir: 'nw', className: 'top-0 left-0 w-3.5 h-3.5', cursor: 'nwse-resize' },
  { dir: 'se', className: 'bottom-0 right-0 w-8 h-8', cursor: 'nwse-resize' },
  { dir: 'sw', className: 'bottom-0 left-0 w-3.5 h-3.5', cursor: 'nesw-resize' },
];

interface FrameProps {
  game: GameType;
  index: number;
  z: number;
  isTop: boolean;
  minimized: boolean;
  onFocus: (game: GameType) => void;
  onClose: (game: GameType) => void;
  onMinimize: (game: GameType) => void;
  children: ReactNode;
}

function FloatingFrameBase({ game, index, z, isTop, minimized, onFocus, onClose, onMinimize, children }: FrameProps) {
  const meta = GAME_META[game];
  const Icon = meta.icon;
  const frameRef = useRef<HTMLDivElement | null>(null);
  const geoRef = useRef<Geo>(initialGeo(index));
  const [maximized, setMaximized] = useState(isSmallViewport);
  const [interacting, setInteracting] = useState(false);

  // Write geometry straight to the DOM: no React render while dragging/resizing.
  const apply = useCallback((g: Geo) => {
    geoRef.current = g;
    const el = frameRef.current;
    if (!el) return;
    el.style.transform = `translate3d(${g.x}px, ${g.y}px, 0)`;
    el.style.width = `${g.w}px`;
    el.style.height = `${g.h}px`;
  }, []);

  useEffect(() => {
    const onResize = () => {
      if (!isSmallViewport()) apply(clampGeo(geoRef.current));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [apply]);

  const startInteraction = (
    e: ReactPointerEvent<HTMLElement>,
    compute: (start: Geo, dx: number, dy: number) => Geo
  ) => {
    if (maximized || e.button !== 0) return;
    e.preventDefault();
    const target = e.currentTarget;
    const startGeo = { ...geoRef.current };
    const sx = e.clientX;
    const sy = e.clientY;
    let raf = 0;
    let last: { x: number; y: number } | null = null;
    target.setPointerCapture(e.pointerId);
    setInteracting(true);
    document.body.style.userSelect = 'none';

    const flush = () => {
      raf = 0;
      if (!last) return;
      apply(compute(startGeo, last.x - sx, last.y - sy));
    };
    const onMove = (ev: PointerEvent) => {
      last = { x: ev.clientX, y: ev.clientY };
      if (!raf) raf = requestAnimationFrame(flush);
    };
    const finish = () => {
      if (raf) cancelAnimationFrame(raf);
      flush();
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerup', finish);
      target.removeEventListener('pointercancel', finish);
      document.body.style.userSelect = '';
      setInteracting(false);
    };
    target.addEventListener('pointermove', onMove);
    target.addEventListener('pointerup', finish);
    target.addEventListener('pointercancel', finish);
  };

  const onTitlePointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    startInteraction(e, (s, dx, dy) => clampGeo({ ...s, x: s.x + dx, y: s.y + dy }));
  };

  const onHandlePointerDown = (dir: Dir) => (e: ReactPointerEvent<HTMLElement>) => {
    e.stopPropagation();
    startInteraction(e, (s, dx, dy) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let { x, y, w, h } = s;
      if (dir.includes('e')) w = Math.min(Math.max(MIN_W, s.w + dx), vw - s.x);
      if (dir.includes('s')) h = Math.min(Math.max(MIN_H, s.h + dy), vh - s.y);
      if (dir.includes('w')) {
        const nw = Math.min(Math.max(MIN_W, s.w - dx), s.x + s.w);
        x = s.x + s.w - nw;
        w = nw;
      }
      if (dir.includes('n')) {
        const nh = Math.min(Math.max(MIN_H, s.h - dy), s.y + s.h);
        y = s.y + s.h - nh;
        h = nh;
      }
      return { x, y, w, h };
    });
  };

  const g = geoRef.current;
  const style = maximized
    ? { transform: 'translate3d(0,0,0)', width: '100vw', height: '100dvh', zIndex: z }
    : { transform: `translate3d(${g.x}px, ${g.y}px, 0)`, width: g.w, height: g.h, zIndex: z };

  return (
    <div
      ref={frameRef}
      style={{ ...style, display: minimized ? 'none' : 'flex', willChange: interacting ? 'transform, width, height' : undefined }}
      onPointerDownCapture={() => {
        if (!isTop) onFocus(game);
      }}
      className={`fixed left-0 top-0 flex-col overflow-hidden bg-night-950 ${
        maximized ? '' : 'rounded-xl border border-amber-500/25 shadow-[0_20px_70px_rgba(0,0,0,0.65)]'
      } ${isTop ? 'ring-1 ring-amber-400/40' : 'opacity-[0.97]'}`}
      role="dialog"
      data-game-window
      aria-label={`${meta.label} floating window`}
    >
      <div
        onPointerDown={onTitlePointerDown}
        onDoubleClick={(e) => {
          if (!(e.target as HTMLElement).closest('button')) setMaximized((m) => !m);
        }}
        style={{ height: TITLE_H, touchAction: 'none' }}
        className={`shrink-0 flex items-center justify-between gap-2 px-2.5 bg-night-900 border-b border-amber-500/15 select-none ${
          maximized ? '' : 'cursor-move'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className={`w-6 h-6 rounded-md ${meta.iconBg} flex items-center justify-center shrink-0`}>
            <Icon className="w-3.5 h-3.5" />
          </span>
          <span className="text-xs font-semibold text-stone-100 truncate">{meta.label}</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onMinimize(game)}
            className="p-1.5 rounded-md text-stone-400 hover:text-white hover:bg-white/10 cursor-pointer"
            title="Minimize"
            aria-label="Minimize window"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setMaximized((m) => !m)}
            className="p-1.5 rounded-md text-stone-400 hover:text-white hover:bg-white/10 cursor-pointer"
            title={maximized ? 'Restore' : 'Maximize'}
            aria-label={maximized ? 'Restore window' : 'Maximize window'}
          >
            {maximized ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => onClose(game)}
            className="p-1.5 rounded-md text-stone-400 hover:text-white hover:bg-rose-600/80 cursor-pointer"
            title="Close"
            aria-label="Close window"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* layout+paint containment makes `fixed` children (poker table, dialogs) fill this box only */}
      <div className="relative flex-1 min-h-0" style={{ contain: 'layout paint' }}>
        {children}
        {/* Dialogs from inside the game portal here so they cover the visible window, not the scrolled page */}
        <div data-modal-host className="pointer-events-none absolute inset-0 z-[65]" />
        {interacting && <div className="absolute inset-0 z-[66]" aria-hidden="true" />}
      </div>

      {!maximized &&
        HANDLES.map((h) => (
          <div
            key={h.dir}
            onPointerDown={onHandlePointerDown(h.dir)}
            style={{ cursor: h.cursor, touchAction: 'none' }}
            className={`absolute z-[70] ${h.className}`}
            aria-hidden="true"
          >
            {h.dir === 'se' && (
              <svg viewBox="0 0 32 32" className="absolute bottom-0.5 right-0.5 h-6 w-6 text-amber-500 drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
                <path d="M27 11 11 27M27 19 19 27M27 3 3 27" opacity="0.95" />
              </svg>
            )}
          </div>
        ))}
    </div>
  );
}

const FloatingFrame = memo(FloatingFrameBase);

interface ManagerProps {
  /** Open games, oldest first; the last one is on top. */
  games: GameType[];
  onFocus: (game: GameType) => void;
  onClose: (game: GameType) => void;
  renderGame: (game: GameType, isTop: boolean) => ReactNode;
}

export function FloatingGameWindows({ games, onFocus, onClose, renderGame }: ManagerProps) {
  const [minimized, setMinimized] = useState<Record<string, boolean>>({});
  const top = games[games.length - 1];

  // Launching or focusing a window restores it.
  useEffect(() => {
    if (top) setMinimized((m) => (m[top] ? { ...m, [top]: false } : m));
  }, [top]);

  const handleMinimize = useCallback((game: GameType) => {
    setMinimized((m) => ({ ...m, [game]: true }));
  }, []);

  if (games.length === 0) return null;

  return (
    <>
      {games.map((game, index) => (
        <FloatingFrame
          key={game}
          game={game}
          index={index}
          z={45 + index}
          isTop={game === top}
          minimized={Boolean(minimized[game])}
          onFocus={onFocus}
          onClose={onClose}
          onMinimize={handleMinimize}
        >
          {renderGame(game, game === top)}
        </FloatingFrame>
      ))}

      {(games.length > 1 || games.some((g) => minimized[g])) && (
        <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-[47] flex items-center gap-1.5 rounded-full border border-amber-500/25 bg-night-925/95 backdrop-blur px-2 py-1.5 shadow-xl">
          {games.map((game) => {
            const meta = GAME_META[game];
            const Icon = meta.icon;
            const isMin = Boolean(minimized[game]);
            return (
              <button
                key={game}
                type="button"
                onClick={() => {
                  setMinimized((m) => ({ ...m, [game]: false }));
                  onFocus(game);
                }}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                  game === top && !isMin
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-white/10 text-stone-200 hover:bg-white/20'
                }`}
              >
                <Icon className="w-3 h-3" />
                {meta.label}
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}
