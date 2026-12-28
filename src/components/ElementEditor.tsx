import { useEffect, useRef, useState } from 'react';
import { ADDED_ATTR } from './AddedElements';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Crosshair, Maximize2, Minus, Move, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { isSafeSelector, type UiElementEdit } from '../lib/uiTheme';

/** Everything that belongs to the editor itself carries this, so it can never be picked or moved by mistake. */
export const EDITOR_ATTR = 'data-hd-editor';

const SAFE_ID = /^[A-Za-z][A-Za-z0-9_-]*$/;
const SAFE_VALUE = /^[A-Za-z0-9_\- .:()]+$/;
const ANCHOR_ATTRS = ['data-testid', 'data-hd', 'aria-label'] as const;

function anchorOf(el: Element): string | null {
  if (el.id && SAFE_ID.test(el.id)) return `#${el.id}`;
  for (const a of ANCHOR_ATTRS) {
    const v = el.getAttribute(a);
    if (v && SAFE_VALUE.test(v)) return `${el.tagName.toLowerCase()}[${a}="${v}"]`;
  }
  return null;
}

const unique = (sel: string): boolean => {
  try {
    return document.querySelectorAll(sel).length === 1;
  } catch {
    return false;
  }
};

/** A selector that finds this one element again after a reload: named ancestors where there are any, positions otherwise. */
export function selectorFor(el: Element): string | null {
  const parts: string[] = [];
  let node: Element | null = el;
  while (node && node !== document.body && node !== document.documentElement) {
    const a = anchorOf(node);
    if (a) {
      parts.unshift(a);
      if (unique(parts.join(' > '))) break;
    } else {
      let idx = 1;
      for (const sib of Array.from(node.parentElement?.children ?? [])) {
        if (sib === node) break;
        if (sib.tagName === node.tagName) idx++;
      }
      parts.unshift(`${node.tagName.toLowerCase()}:nth-of-type(${idx})`);
    }
    node = node.parentElement;
  }
  if (node === document.body) parts.unshift('body');
  const sel = parts.join(' > ');
  return isSafeSelector(sel) && unique(sel) ? sel : null;
}

/** What a tap picks: an element of the page (found again by selector) or one of the added elements. */
export type Picked = { sel: string } | { added: string };

/** Icons are picked whole, not one stroke of them. */
function pickable(target: EventTarget | null, allowAdded: boolean): Element | null {
  if (!(target instanceof Element) || target.closest(`[${EDITOR_ATTR}]`)) return null;
  const added = target.closest(`[${ADDED_ATTR}]`);
  if (added) return allowAdded ? added : null;
  const svg = target.closest('svg');
  return svg ?? target;
}

export function useBox(el: Element | null) {
  const [box, setBox] = useState<DOMRect | null>(null);
  useEffect(() => {
    if (!el) return setBox(null);
    let raf = 0;
    let last = '';
    const tick = () => {
      const r = el.isConnected ? el.getBoundingClientRect() : null;
      const key = r ? `${r.left}|${r.top}|${r.width}|${r.height}` : '';
      if (key !== last) {
        last = key;
        setBox(r);
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [el]);
  return box;
}

function Outline({ el, tone }: { el: Element | null; tone: 'hover' | 'selected' }) {
  const box = useBox(el);
  if (!box) return null;
  return (
    <div
      {...{ [EDITOR_ATTR]: '' }}
      aria-hidden="true"
      className={`pointer-events-none fixed z-[98] rounded border-2 ${tone === 'selected' ? 'border-violet-400 bg-violet-400/10' : 'border-dashed border-sky-400 bg-sky-400/10'}`}
      style={{ left: box.left - 2, top: box.top - 2, width: box.width + 4, height: box.height + 4 }}
    />
  );
}

/**
 * While picking: the next tap or click chooses an element instead of using it.
 * It picks on pointer up (a phone never sends a click when touchstart is blocked), and a finger that moved is a scroll, not a pick.
 */
export function ElementPicker({
  onPick,
  onCancel,
  hint = 'Tap or click any icon, button or block to edit it.',
  allowAdded = true,
}: {
  onPick: (p: Picked) => void;
  onCancel: (problem?: string) => void;
  hint?: string;
  allowAdded?: boolean;
}) {
  const [hover, setHover] = useState<Element | null>(null);
  const picked = useRef(onPick);
  picked.current = onPick;
  useEffect(() => {
    let down: { x: number; y: number; id: number } | null = null;
    let swallowClick = false;
    const choose = (el: Element) => {
      const id = el.getAttribute(ADDED_ATTR);
      if (id) return picked.current({ added: id });
      const sel = selectorFor(el);
      if (sel) picked.current({ sel });
      else onCancel('That element cannot be picked. Try the box around it.');
    };
    const onDown = (e: PointerEvent) => {
      const el = pickable(e.target, allowAdded);
      if (!el) return;
      e.preventDefault();
      e.stopPropagation();
      down = { x: e.clientX, y: e.clientY, id: e.pointerId };
      setHover(el);
    };
    const onUp = (e: PointerEvent) => {
      const el = pickable(e.target, allowAdded);
      if (!el || !down || down.id !== e.pointerId) return;
      e.preventDefault();
      e.stopPropagation();
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12;
      down = null;
      if (moved) return;
      swallowClick = true;
      setTimeout(() => (swallowClick = false), 600);
      // The picker closes as soon as something is chosen, before the browser sends the click that follows this tap.
      // Catch that one click here so it does not open the button or link that was just picked.
      const eat = (ev: Event) => {
        ev.preventDefault();
        ev.stopPropagation();
        ev.stopImmediatePropagation();
        stop();
      };
      const stop = () => window.removeEventListener('click', eat, true);
      window.addEventListener('click', eat, true);
      setTimeout(stop, 700);
      choose(el);
    };
    const onCancelPtr = () => (down = null);
    const block = (e: Event) => {
      if (!pickable(e.target, allowAdded) && !swallowClick) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') setHover(pickable(document.elementFromPoint(e.clientX, e.clientY), allowAdded));
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onCancel();
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerdown', onDown, { capture: true, passive: false });
    window.addEventListener('pointerup', onUp, { capture: true, passive: false });
    window.addEventListener('pointercancel', onCancelPtr, true);
    for (const t of ['mousedown', 'mouseup', 'click', 'auxclick'] as const) window.addEventListener(t, block, { capture: true, passive: false });
    window.addEventListener('keydown', key, true);
    document.documentElement.style.cursor = 'crosshair';
    return () => {
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onCancelPtr, true);
      for (const t of ['mousedown', 'mouseup', 'click', 'auxclick'] as const) window.removeEventListener(t, block, true);
      window.removeEventListener('keydown', key, true);
      document.documentElement.style.cursor = '';
    };
  }, [onCancel, allowAdded]);
  return (
    <>
      <Outline el={hover} tone="hover" />
      <div
        {...{ [EDITOR_ATTR]: '' }}
        className="fixed inset-x-3 top-3 z-[99] mx-auto flex max-w-md items-center gap-2 rounded-xl border border-violet-400/60 bg-night-925 px-3 py-2 text-xs text-mist-50 shadow-2xl"
        data-testid="element-picker-bar"
      >
        <Crosshair className="h-4 w-4 shrink-0 text-violet-300" />
        <span className="flex-1">{hint}</span>
        <button type="button" onClick={() => onCancel()} className="rounded-lg border border-white/15 px-2 py-1 font-semibold cursor-pointer hover:bg-white/10">
          Cancel
        </button>
      </div>
    </>
  );
}

type DragPhase = 'move' | 'end';

/** The nearest box around the element that cuts off what sticks out of it, when the element sticks out of it. */
export function clippingBox(el: Element | null): Element | null {
  if (!el || !el.isConnected) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 1 || r.height < 1) return null;
  for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
    const cs = getComputedStyle(a);
    if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
    const b = a.getBoundingClientRect();
    if (r.left < b.left - 1 || r.top < b.top - 1 || r.right > b.right + 1 || r.bottom > b.bottom + 1) return a;
  }
  return null;
}

/**
 * The purple frame over the element being edited. Drag inside it to move the element, drag the round corner handle to resize it.
 * Works with a finger and a mouse (pointer events, no page scrolling while dragging).
 */
export function EditFrame({
  el,
  onMove,
  onResize,
  onStart,
}: {
  el: Element | null;
  onStart?: () => void;
  onMove: (dx: number, dy: number, phase: DragPhase) => void;
  onResize: (dx: number, dy: number, phase: DragPhase, box: { width: number; height: number }) => void;
}) {
  const box = useBox(el);
  const drag = useRef<{ kind: 'move' | 'size'; x: number; y: number; id: number; w: number; h: number } | null>(null);
  if (!box) return null;
  const start = (kind: 'move' | 'size') => (e: React.PointerEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { kind, x: e.clientX, y: e.clientY, id: e.pointerId, w: box.width, h: box.height };
    onStart?.();
  };
  const move = (e: React.PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    e.preventDefault();
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (d.kind === 'move') onMove(dx, dy, 'move');
    else onResize(dx, dy, 'move', { width: d.w, height: d.h });
  };
  const end = (e: React.PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (d.kind === 'move') onMove(dx, dy, 'end');
    else onResize(dx, dy, 'end', { width: d.w, height: d.h });
  };
  const handlers = { onPointerMove: move, onPointerUp: end, onPointerCancel: end };
  return (
    <div {...{ [EDITOR_ATTR]: '' }} className="pointer-events-none fixed inset-0 z-[95]" data-testid="edit-frame">
      <div
        role="button"
        aria-label="Drag to move"
        data-testid="edit-frame-move"
        onPointerDown={start('move')}
        {...handlers}
        className="pointer-events-auto absolute cursor-move touch-none rounded border-2 border-violet-400 bg-violet-400/10"
        style={{ left: box.left - 2, top: box.top - 2, width: box.width + 4, height: box.height + 4 }}
      >
        <span className="pointer-events-none absolute -top-6 left-0 whitespace-nowrap rounded bg-violet-500 px-1.5 py-0.5 text-[10px] font-bold text-white shadow">
          <Move className="mr-1 inline h-3 w-3" />
          Drag to move
        </span>
      </div>
      <div
        role="button"
        aria-label="Drag to resize"
        data-testid="edit-frame-resize"
        onPointerDown={start('size')}
        {...handlers}
        className="pointer-events-auto absolute flex h-7 w-7 cursor-nwse-resize touch-none items-center justify-center rounded-full border-2 border-white bg-violet-500 shadow-lg"
        style={{ left: box.right - 12, top: box.bottom - 12 }}
      >
        <Maximize2 className="pointer-events-none h-3.5 w-3.5 rotate-90 text-white" />
      </div>
    </div>
  );
}

const iconBtn = 'inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-black/30 cursor-pointer hover:border-violet-400/70 disabled:opacity-40';

/** The Elements tab: move or resize the chosen element, and see every element already changed. */
export function ElementControls({
  elements,
  selected,
  onSelect,
  onChange,
  onStartPicking,
}: {
  elements: UiElementEdit[];
  selected: string | null;
  onSelect: (sel: string | null) => void;
  onChange: (next: UiElementEdit[]) => void;
  onStartPicking: () => void;
}) {
  const [step, setStep] = useState(4);
  const current = elements.find((e) => e.sel === selected) ?? (selected ? { sel: selected } : null);
  const [target, setTarget] = useState<Element | null>(null);
  useEffect(() => {
    try {
      setTarget(selected ? document.querySelector(selected) : null);
    } catch {
      setTarget(null);
    }
  }, [selected]);

  const update = (patch: Partial<UiElementEdit>) => {
    if (!current) return;
    const next = { ...current, ...patch };
    const rest = elements.filter((e) => e.sel !== current.sel);
    const changed = (next.x ?? 0) !== 0 || (next.y ?? 0) !== 0 || Math.abs((next.scale ?? 1) - 1) > 0.001;
    onChange(changed ? [...rest, next] : rest);
  };
  const nudge = (dx: number, dy: number) => update({ x: (current?.x ?? 0) + dx * step, y: (current?.y ?? 0) + dy * step });
  const resize = (d: number) => update({ scale: Number(Math.max(0.25, Math.min(4, (current?.scale ?? 1) + d)).toFixed(2)) });

  return (
    <div className="space-y-3" data-testid="element-controls">
      <button type="button" onClick={onStartPicking} className="flex w-full items-center justify-center gap-2 rounded-lg border border-violet-400/60 bg-violet-500/15 py-2.5 text-xs font-bold text-violet-200 cursor-pointer hover:bg-violet-500/25">
        <Crosshair className="h-4 w-4" /> {selected ? 'Pick another element' : 'Pick an element on the page'}
      </button>

      {current ? (
        <div className="space-y-3 rounded-xl border border-white/10 bg-black/20 p-3">
          <div className="flex items-start justify-between gap-2">
            <p className="min-w-0 break-all font-mono text-[10px] text-stone-400">{current.sel}</p>
            <button type="button" onClick={() => onSelect(null)} className="shrink-0 rounded p-1 text-stone-400 hover:bg-white/10 cursor-pointer" aria-label="Stop editing this element">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {!target && <p className="text-[11px] text-amber-300">This element is not on the current page. Its change still applies where it shows.</p>}

          <div className="flex items-center gap-4">
            <div className="grid grid-cols-3 gap-1" aria-label="Move">
              <span />
              <button type="button" onClick={() => nudge(0, -1)} className={iconBtn} aria-label="Move up"><ArrowUp className="h-4 w-4" /></button>
              <span />
              <button type="button" onClick={() => nudge(-1, 0)} className={iconBtn} aria-label="Move left"><ArrowLeft className="h-4 w-4" /></button>
              <span className="flex items-center justify-center text-[10px] text-stone-400">{step}px</span>
              <button type="button" onClick={() => nudge(1, 0)} className={iconBtn} aria-label="Move right"><ArrowRight className="h-4 w-4" /></button>
              <span />
              <button type="button" onClick={() => nudge(0, 1)} className={iconBtn} aria-label="Move down"><ArrowDown className="h-4 w-4" /></button>
              <span />
            </div>
            <div className="flex-1 space-y-2 text-[11px]">
              <div>
                <div className="mb-1 font-semibold uppercase tracking-wider text-stone-400">Step</div>
                <div className="flex gap-1">
                  {[1, 4, 16].map((n) => (
                    <button key={n} type="button" onClick={() => setStep(n)} className={`flex-1 rounded-md px-2 py-1 font-semibold cursor-pointer ${step === n ? 'bg-violet-500 text-white' : 'border border-white/10 text-stone-300'}`}>
                      {n}px
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-1 font-semibold uppercase tracking-wider text-stone-400">Size {Math.round((current.scale ?? 1) * 100)}%</div>
                <div className="flex gap-1">
                  <button type="button" onClick={() => resize(-0.05)} className={iconBtn} aria-label="Smaller"><Minus className="h-4 w-4" /></button>
                  <button type="button" onClick={() => resize(0.05)} className={iconBtn} aria-label="Bigger"><Plus className="h-4 w-4" /></button>
                </div>
              </div>
            </div>
          </div>
          <p className="text-[10px] text-stone-400">
            Moved {current.x ?? 0}px across and {current.y ?? 0}px down.
          </p>
          <button type="button" onClick={() => update({ x: 0, y: 0, scale: 1 })} className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-stone-300 underline cursor-pointer hover:text-white">
            <RotateCcw className="h-3 w-3" /> Put this element back
          </button>
        </div>
      ) : (
        <p className="text-[11px] text-stone-400">Pick an icon, button or block. Then drag it to move it, drag the round corner to resize it, or use the arrows.</p>
      )}

      {elements.length > 0 && (
        <div>
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-stone-400">Changed elements ({elements.length})</div>
          <ul className="max-h-40 space-y-1 overflow-y-auto">
            {elements.map((e) => (
              <li key={e.sel} className={`flex items-center gap-2 rounded-lg border px-2 py-1 ${e.sel === selected ? 'border-violet-400/60' : 'border-white/10'}`}>
                <button type="button" onClick={() => onSelect(e.sel)} className="min-w-0 flex-1 truncate text-left font-mono text-[10px] text-stone-300 cursor-pointer">
                  {e.sel}
                </button>
                <button type="button" onClick={() => onChange(elements.filter((x) => x.sel !== e.sel))} className="shrink-0 rounded p-1 text-stone-400 hover:bg-white/10 cursor-pointer" aria-label="Undo this change">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
