/**
 * Lets a fixed-position element (a floating button or window) be dragged to a new spot.
 * The spot is kept per device in localStorage, as a share of the free screen space, so it stays
 * in a sensible place when the window is resized or the phone is turned. Until it is moved, the
 * element keeps the position its own classes give it.
 */
import { useCallback, useEffect, useRef, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';

const PREFIX = 'hd.float.pos.';
const EDGE = 6;

interface Saved {
  fx: number;
  fy: number;
}

function read(key: string): Saved | null {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const v = JSON.parse(raw) as Saved;
    if (typeof v?.fx !== 'number' || typeof v?.fy !== 'number') return null;
    return { fx: Math.min(1, Math.max(0, v.fx)), fy: Math.min(1, Math.max(0, v.fy)) };
  } catch {
    return null;
  }
}

function write(key: string, v: Saved | null) {
  try {
    if (v) window.localStorage.setItem(PREFIX + key, JSON.stringify(v));
    else window.localStorage.removeItem(PREFIX + key);
  } catch {
    // Private mode: the spot lasts for this visit only
  }
}

function freeSpace(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  return {
    w: Math.max(0, window.innerWidth - r.width - EDGE * 2),
    h: Math.max(0, window.innerHeight - r.height - EDGE * 2),
  };
}

function place(el: HTMLElement, left: number, top: number) {
  const { w, h } = freeSpace(el);
  const x = Math.min(EDGE + w, Math.max(EDGE, left));
  const y = Math.min(EDGE + h, Math.max(EDGE, top));
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.style.right = 'auto';
  el.style.bottom = 'auto';
  return { x, y };
}

function apply(el: HTMLElement, v: Saved) {
  const { w, h } = freeSpace(el);
  place(el, EDGE + v.fx * w, EDGE + v.fy * h);
}

export function clearDragPosition(key: string) {
  write(key, null);
}

/**
 * `targetRef` goes on the element that moves. `handleProps` go on the part you grab (often the same
 * element). Children marked `data-no-drag` (buttons in a window's title bar) never start a drag.
 * A real drag swallows the click that follows it, so a moved button does not also open.
 */
export function useDragPosition(key: string, opts: { threshold?: number; onMoved?: () => void } = {}) {
  const threshold = opts.threshold ?? 6;
  const el = useRef<HTMLElement | null>(null);
  const saved = useRef<Saved | null>(null);
  const swallowClick = useRef(false);
  const onMoved = useRef(opts.onMoved);
  onMoved.current = opts.onMoved;

  const targetRef = useCallback(
    (node: HTMLElement | null) => {
      el.current = node;
      if (!node) return;
      saved.current = read(key);
      if (saved.current) apply(node, saved.current);
    },
    [key]
  );

  // Keep the element on screen when the window size changes or its own size changes.
  useEffect(() => {
    const again = () => {
      if (el.current && saved.current) apply(el.current, saved.current);
    };
    window.addEventListener('resize', again);
    window.addEventListener('orientationchange', again);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && el.current) {
      ro = new ResizeObserver(again);
      ro.observe(el.current);
    }
    return () => {
      window.removeEventListener('resize', again);
      window.removeEventListener('orientationchange', again);
      ro?.disconnect();
    };
  }, [key]);

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const node = el.current;
      if (!node || (e.pointerType === 'mouse' && e.button !== 0)) return;
      if ((e.target as HTMLElement).closest('[data-no-drag]')) return;
      const start = node.getBoundingClientRect();
      const sx = e.clientX;
      const sy = e.clientY;
      let moving = false;
      const move = (ev: PointerEvent) => {
        const dx = ev.clientX - sx;
        const dy = ev.clientY - sy;
        if (!moving) {
          if (Math.hypot(dx, dy) < threshold) return;
          moving = true;
          node.dataset.dragging = '1';
        }
        ev.preventDefault();
        place(node, start.left + dx, start.top + dy);
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        if (!moving) return;
        delete node.dataset.dragging;
        swallowClick.current = true;
        window.setTimeout(() => (swallowClick.current = false), 400);
        const r = node.getBoundingClientRect();
        const { w, h } = freeSpace(node);
        const v = { fx: w ? (r.left - EDGE) / w : 0, fy: h ? (r.top - EDGE) / h : 0 };
        saved.current = v;
        write(key, v);
        onMoved.current?.();
      };
      window.addEventListener('pointermove', move, { passive: false });
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    },
    [key, threshold]
  );

  const onClickCapture = useCallback((e: ReactMouseEvent) => {
    if (!swallowClick.current) return;
    swallowClick.current = false;
    e.preventDefault();
    e.stopPropagation();
  }, []);

  /** Back to where the element's own classes put it. */
  const reset = useCallback(() => {
    saved.current = null;
    write(key, null);
    const node = el.current;
    if (node) {
      node.style.left = '';
      node.style.top = '';
      node.style.right = '';
      node.style.bottom = '';
    }
  }, [key]);

  /** Saves where the element is now (used while a window is being resized, so it does not jump). */
  const remember = useCallback(() => {
    const node = el.current;
    if (!node || !saved.current) return;
    const r = node.getBoundingClientRect();
    const { w, h } = freeSpace(node);
    const v = { fx: w ? Math.min(1, Math.max(0, (r.left - EDGE) / w)) : 0, fy: h ? Math.min(1, Math.max(0, (r.top - EDGE) / h)) : 0 };
    saved.current = v;
    write(key, v);
  }, [key]);

  /** Re-applies the saved spot, for when the element's size changes in one go (minimise, resize). */
  const refresh = useCallback(() => {
    if (el.current && saved.current) apply(el.current, saved.current);
  }, []);

  return {
    targetRef,
    handleProps: { onPointerDown, onClickCapture, style: { touchAction: 'none' as const } },
    reset,
    refresh,
    remember,
  };
}
