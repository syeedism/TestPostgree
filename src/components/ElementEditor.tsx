import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Crosshair, Minus, Plus, RotateCcw, Trash2, X } from 'lucide-react';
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

/** Icons are picked whole, not one stroke of them. */
function pickable(target: EventTarget | null): Element | null {
  if (!(target instanceof Element) || target.closest(`[${EDITOR_ATTR}]`)) return null;
  const svg = target.closest('svg');
  return svg ?? target;
}

function useBox(el: Element | null) {
  const [box, setBox] = useState<DOMRect | null>(null);
  useEffect(() => {
    if (!el) return setBox(null);
    let raf = 0;
    const tick = () => {
      setBox(el.isConnected ? el.getBoundingClientRect() : null);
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

/** While picking: the next tap or click chooses an element instead of using it. */
export function ElementPicker({ onPick, onCancel }: { onPick: (sel: string) => void; onCancel: (problem?: string) => void }) {
  const [hover, setHover] = useState<Element | null>(null);
  const picked = useRef(onPick);
  picked.current = onPick;
  useEffect(() => {
    const block = (e: Event) => {
      if (!pickable(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const move = (e: PointerEvent) => setHover(pickable(document.elementFromPoint(e.clientX, e.clientY)));
    const click = (e: MouseEvent) => {
      const el = pickable(e.target);
      if (!el) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      const sel = selectorFor(el);
      if (sel) picked.current(sel);
      else onCancel('That element cannot be picked. Try the box around it.');
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onCancel();
    window.addEventListener('pointermove', move, true);
    for (const t of ['pointerdown', 'mousedown', 'touchstart', 'pointerup', 'mouseup'] as const) window.addEventListener(t, block, { capture: true, passive: false });
    window.addEventListener('click', click, true);
    window.addEventListener('keydown', key, true);
    document.documentElement.style.cursor = 'crosshair';
    return () => {
      window.removeEventListener('pointermove', move, true);
      for (const t of ['pointerdown', 'mousedown', 'touchstart', 'pointerup', 'mouseup'] as const) window.removeEventListener(t, block, true);
      window.removeEventListener('click', click, true);
      window.removeEventListener('keydown', key, true);
      document.documentElement.style.cursor = '';
    };
  }, [onCancel]);
  return (
    <>
      <Outline el={hover} tone="hover" />
      <div
        {...{ [EDITOR_ATTR]: '' }}
        className="fixed inset-x-3 top-3 z-[99] mx-auto flex max-w-md items-center gap-2 rounded-xl border border-violet-400/60 bg-night-925 px-3 py-2 text-xs text-mist-50 shadow-2xl"
        data-testid="element-picker-bar"
      >
        <Crosshair className="h-4 w-4 shrink-0 text-violet-300" />
        <span className="flex-1">Tap or click any icon, button or block to move it.</span>
        <button type="button" onClick={() => onCancel()} className="rounded-lg border border-white/15 px-2 py-1 font-semibold cursor-pointer hover:bg-white/10">
          Cancel
        </button>
      </div>
    </>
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
      <Outline el={target} tone="selected" />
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
        <p className="text-[11px] text-stone-400">Pick an icon, button or block, then move it with the arrows or change its size.</p>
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
