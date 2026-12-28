import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Minus, Palette, Plus, RotateCcw, Scan, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { MovableButton } from './MovableButton';
import { EDITOR_ATTR, EditFrame, ElementControls, ElementPicker, clippingBox, selectorFor, type Picked } from './ElementEditor';
import { AddedControls, KIND_LABEL } from './AddedControls';
import { ADDED_ATTR, DEFAULT_ANCHOR, anchorRect, placeOf, setAddedPreview } from './AddedElements';
import { apiRequest } from '../lib/api';
import {
  buildThemeCss,
  sanitizeUiTheme,
  UI_THEME_DEFAULT_COLORS,
  UI_THEME_PRESETS,
  UI_ZOOM_MAX,
  UI_ZOOM_MIN,
  type UiAddedElement,
  type UiAddedKind,
  type UiBodyFont,
  type UiElementEdit,
  type UiFont,
  type UiMotion,
  type UiRadius,
  type UiTheme,
} from '../lib/uiTheme';
import type { SiteSettings } from '../types';

const STYLE_ID = 'hd-ui-theme';

/** Writes (or clears) the theme override stylesheet. */
export function applyUiThemeCss(css: string): void {
  if (typeof document === 'undefined') return;
  let el = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!css) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement('style');
    el.id = STYLE_ID;
    document.head.appendChild(el);
  }
  el.textContent = css;
}

const COLOR_FIELDS: Array<{ key: 'primary' | 'secondary' | 'pageBg' | 'cardBg' | 'headerBg'; label: string; hint: string }> = [
  { key: 'primary', label: 'Button / accent', hint: 'Gold buttons, highlights, badges' },
  { key: 'secondary', label: 'Button 2nd color', hint: 'End of the button gradient' },
  { key: 'headerBg', label: 'Header', hint: 'Top bar (dark theme)' },
  { key: 'pageBg', label: 'Page background', hint: 'Dark theme' },
  { key: 'cardBg', label: 'Cards & panels', hint: 'Dark theme' },
];

function Segment<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<[T, string]>;
  onChange: (v: T) => void;
}) {
  return (
    <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-lg border border-white/10 bg-black/30 p-1">
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          className={`rounded-md px-2 py-1.5 text-[11px] font-semibold cursor-pointer ${value === v ? 'bg-amber-500 text-stone-950' : 'text-stone-300 hover:text-white'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => (b % 36).toString(36)).join('') + Date.now().toString(36).slice(-4);

const ADD_DEFAULTS: Record<UiAddedKind, Pick<UiAddedElement, 'w' | 'h' | 'text' | 'fontSize'>> = {
  button: { w: 150, h: 44, text: 'New button', fontSize: 14 },
  link: { w: 130, h: 28, text: 'New link', fontSize: 14 },
  text: { w: 220, h: 48, text: 'New text', fontSize: 14 },
  image: { w: 160, h: 100 },
};

/** Finds the page element an edit points at, again and again, because pages re-render and swap their elements. */
function useLiveElement(selector: string | null) {
  const [el, setEl] = useState<Element | null>(null);
  useEffect(() => {
    if (!selector) return setEl(null);
    const find = () => {
      let found: Element | null = null;
      try {
        found = document.querySelector(selector);
      } catch {
        found = null;
      }
      setEl((cur) => (cur === found ? cur : found));
    };
    find();
    const t = window.setInterval(find, 400);
    return () => window.clearInterval(t);
  }, [selector]);
  return el;
}

type Selected = Picked | null;
type Tab = 'look' | 'elements' | 'add';

interface Props {
  /** The theme everybody currently sees. */
  saved: UiTheme | undefined;
  onSaved: (settings: SiteSettings) => void;
}

/**
 * Floating "Edit UI" bar for the admin and DEV badge holders. Changes preview live; Save publishes them to every player.
 * Elements: pick one on the page, then drag it to move it and drag the round corner to resize it (finger or mouse).
 * Add new: buttons, links, text and pictures that sit on the page or stay on the screen.
 */
export function ThemeStudio({ saved, onSaved }: Props) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<UiTheme>(() => sanitizeUiTheme(saved));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [tab, setTab] = useState<Tab>('look');
  const [picking, setPicking] = useState<null | 'select' | { attach: string }>(null);
  const [selected, setSelected] = useState<Selected>(null);
  /** Phones: the full panel covers most of the screen, so while dragging only a slim bar shows. */
  const [sheet, setSheet] = useState(true);
  const stopPicking = useCallback((problem?: string) => {
    setPicking(null);
    if (problem) setMsg(problem);
  }, []);
  const savedCss = useMemo(() => buildThemeCss(saved), [saved]);
  const added = draft.added ?? [];
  const elements = draft.elements ?? [];

  // Live preview while the panel is open; the saved look comes back when it closes.
  useEffect(() => {
    if (!open) return;
    applyUiThemeCss(buildThemeCss(draft));
    return () => applyUiThemeCss(savedCss);
  }, [open, draft, savedCss]);

  const selectedAddedId = selected && 'added' in selected ? selected.added : null;
  useEffect(() => {
    if (!open) return;
    setAddedPreview({ items: added, selectedId: selectedAddedId });
  }, [open, added, selectedAddedId]);
  useEffect(() => () => setAddedPreview(null), []);
  useEffect(() => {
    if (!open) setAddedPreview(null);
  }, [open]);

  const set = (patch: Partial<UiTheme>) => {
    setMsg('');
    setDraft((d) => {
      const next = sanitizeUiTheme({ ...d, ...patch, added: undefined });
      return d.added?.length ? { ...next, added: d.added } : next;
    });
  };
  /** Added elements stay as typed while editing (a half-typed address must not vanish); the server checks them on save. */
  const setAdded = (fn: (list: UiAddedElement[]) => UiAddedElement[]) => {
    setMsg('');
    setDraft((d) => {
      const next = fn(d.added ?? []);
      const out = { ...d };
      if (next.length) out.added = next;
      else delete out.added;
      return out;
    });
  };
  const keepAdded = (t: UiTheme): UiTheme => ({ ...sanitizeUiTheme(t), ...(t.added?.length ? { added: t.added } : {}) });

  const clearKey = (k: keyof UiTheme) => {
    setMsg('');
    setDraft((d) => {
      const next = { ...d };
      delete next[k];
      return next;
    });
  };

  const save = async (theme: UiTheme) => {
    setBusy(true);
    setMsg('');
    try {
      const res = await apiRequest<{ siteSettings: SiteSettings }>('/api/design/theme', {
        method: 'POST',
        body: JSON.stringify({ uiTheme: theme }),
      });
      onSaved(res.siteSettings);
      const kept = sanitizeUiTheme(res.siteSettings.uiTheme);
      const dropped = (theme.added?.length ?? 0) - (kept.added?.length ?? 0);
      setDraft(kept);
      if (selectedAddedId && !kept.added?.some((a) => a.id === selectedAddedId)) setSelected(null);
      setMsg(
        dropped > 0
          ? `Saved. ${dropped} added element${dropped === 1 ? ' was' : 's were'} left out because ${dropped === 1 ? 'it has' : 'they have'} no words or no valid picture address.`
          : 'Saved. Every player sees the new look.'
      );
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  /* ----- the element being edited ----- */
  const selSelector = selected && 'sel' in selected ? selected.sel : null;
  const pageEl = useLiveElement(selSelector);
  const addedEl = useLiveElement(selectedAddedId ? `[${ADDED_ATTR}="${selectedAddedId}"]` : null);
  const frameEl = selSelector ? pageEl : addedEl;
  const currentEdit: UiElementEdit | null = selSelector ? elements.find((e) => e.sel === selSelector) ?? { sel: selSelector } : null;
  const currentAdded = selectedAddedId ? added.find((a) => a.id === selectedAddedId) ?? null : null;

  const putEdit = (next: UiElementEdit) => {
    const rest = elements.filter((e) => e.sel !== next.sel);
    const changed = (next.x ?? 0) !== 0 || (next.y ?? 0) !== 0 || Math.abs((next.scale ?? 1) - 1) > 0.001;
    set({ elements: changed ? [...rest, next] : rest });
  };
  const patchAdded = (id: string, patch: Partial<UiAddedElement>) => setAdded((list) => list.map((a) => (a.id === id ? { ...a, ...patch } : a)));

  const base = useRef<{ x: number; y: number; scale: number; w: number; h: number } | null>(null);
  const onDragStart = () => {
    if (currentEdit) base.current = { x: currentEdit.x ?? 0, y: currentEdit.y ?? 0, scale: currentEdit.scale ?? 1, w: 0, h: 0 };
    else if (currentAdded) base.current = { x: currentAdded.x, y: currentAdded.y, scale: 1, w: currentAdded.w, h: currentAdded.h };
  };
  const onMove = (dx: number, dy: number) => {
    const b = base.current;
    if (!b) return;
    if (currentEdit) putEdit({ ...currentEdit, x: Math.round(b.x + dx), y: Math.round(b.y + dy) });
    else if (currentAdded) patchAdded(currentAdded.id, { x: Math.round(b.x + dx), y: Math.round(b.y + dy) });
  };
  const onResize = (dx: number, dy: number, _phase: string, box: { width: number; height: number }) => {
    const b = base.current;
    if (!b) return;
    if (currentEdit) {
      // Elements grow from their middle, so the corner moves half as far as the size changes. The size that puts the corner
      // closest to the finger (least squares over width and height) keeps wide buttons and tall blocks feeling the same.
      const W = Math.max(4, box.width);
      const H = Math.max(4, box.height);
      const f = 1 + (2 * (dx * W + dy * H)) / (W * W + H * H);
      const scale = Math.max(0.25, Math.min(4, b.scale * f));
      putEdit({ ...currentEdit, scale: Number(scale.toFixed(2)) });
    } else if (currentAdded) {
      patchAdded(currentAdded.id, { w: Math.max(16, Math.round(b.w + dx)), h: Math.max(12, Math.round(b.h + dy)) });
    }
  };
  const bump = (dir: 1 | -1) => {
    if (currentEdit) putEdit({ ...currentEdit, scale: Number(Math.max(0.25, Math.min(4, (currentEdit.scale ?? 1) + dir * 0.05)).toFixed(2)) });
    else if (currentAdded) {
      const f = dir > 0 ? 1.1 : 1 / 1.1;
      patchAdded(currentAdded.id, { w: Math.max(16, Math.round(currentAdded.w * f)), h: Math.max(12, Math.round(currentAdded.h * f)) });
    }
  };

  const addNew = (kind: UiAddedKind) => {
    const d = ADD_DEFAULTS[kind];
    const anchorSel = document.querySelector(DEFAULT_ANCHOR) ? DEFAULT_ANCHOR : 'body';
    const a = anchorRect({ pin: 'page', anchor: anchorSel }) ?? { left: 0, top: 0 };
    const item: UiAddedElement = {
      id: newId(),
      kind,
      pin: 'page',
      anchor: anchorSel,
      x: Math.round(window.innerWidth / 2 - d.w / 2 - a.left),
      y: Math.round(window.innerHeight * 0.35 - a.top),
      w: d.w,
      h: d.h,
      ...(d.text ? { text: d.text } : {}),
      ...(d.fontSize ? { fontSize: d.fontSize } : {}),
    };
    setAdded((list) => [...list, item]);
    setSelected({ added: item.id });
    setSheet(false);
  };
  /** Keeps the element where it is on screen while it changes what it is attached to. */
  const reattach = (id: string, pin: 'page' | 'screen', anchor?: string) => {
    const item = added.find((a) => a.id === id);
    if (!item) return;
    const at = placeOf(item) ?? { left: 40, top: 120 };
    const nextAnchor = pin === 'page' ? anchor ?? item.anchor ?? DEFAULT_ANCHOR : undefined;
    const r = anchorRect({ pin, anchor: nextAnchor }) ?? { left: 0, top: 0 };
    patchAdded(id, { pin, anchor: nextAnchor, x: Math.round(at.left - r.left), y: Math.round(at.top - r.top) });
  };

  const choose = (p: Picked) => {
    setPicking(null);
    setMsg('');
    setSelected(p);
    setTab('sel' in p ? 'elements' : 'add');
    setSheet(false);
  };

  const label = currentAdded ? KIND_LABEL[currentAdded.kind] : selSelector ? 'Element' : '';
  // A moved element can slide out of the card it sits in and get cut off. Say so, and offer to move the whole card instead.
  const [clipped, setClipped] = useState(false);
  useEffect(() => {
    if (!pageEl) return setClipped(false);
    const t = window.setInterval(() => setClipped(!!clippingBox(pageEl)), 300);
    return () => window.clearInterval(t);
  }, [pageEl]);
  const pickOuter = () => {
    let p = pageEl?.parentElement ?? null;
    while (p && p !== document.body) {
      const sel = selectorFor(p);
      if (sel) {
        setSelected({ sel });
        return;
      }
      p = p.parentElement;
    }
    setMsg('There is no bigger box around this element to pick.');
  };
  const editingSomething = !!(currentEdit || currentAdded);

  return (
    <>
      <MovableButton
        storageKey="edit-ui"
        onClick={() => {
          setDraft(keepAdded(sanitizeUiTheme(saved)));
          setMsg('');
          setSelected(null);
          setSheet(true);
          setOpen((o) => !o);
        }}
        className="fixed left-3 bottom-[8.5rem] z-[96] inline-flex h-11 items-center gap-1.5 rounded-full border border-amber-400/50 bg-night-900 px-3.5 text-xs font-bold text-amber-300 shadow-xl cursor-pointer hover:brightness-110 md:left-[16.5rem] lg:bottom-16"
        aria-label="Edit site look"
        title="Edit UI (admin and DEV badge)"
        {...{ [EDITOR_ATTR]: '' }}
      >
        <Palette className="h-4 w-4" /> Edit UI
      </MovableButton>

      {open && picking && (
        <ElementPicker
          allowAdded={picking === 'select'}
          hint={picking === 'select' ? 'Tap or click any icon, button, block or added element to edit it.' : 'Tap the element to attach it to. It stays where it is now.'}
          onPick={(p) => {
            if (picking !== 'select' && 'sel' in p) {
              reattach(picking.attach, 'page', p.sel);
              setPicking(null);
              setSheet(false);
              return;
            }
            choose(p);
          }}
          onCancel={stopPicking}
        />
      )}

      {open && !picking && editingSomething && (
        <EditFrame el={frameEl} onStart={onDragStart} onMove={onMove} onResize={onResize} />
      )}

      {open && !picking && editingSomething && !sheet && (
        <div
          {...{ [EDITOR_ATTR]: '' }}
          role="toolbar"
          aria-label="Edit element"
          data-testid="edit-mini-bar"
          className="fixed inset-x-2 bottom-2 z-[97] mx-auto max-w-lg rounded-2xl border border-violet-400/50 bg-night-925/95 p-2 text-mist-50 shadow-2xl backdrop-blur sm:bottom-4"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="min-w-0 flex-1 basis-20 truncate px-1 text-[11px] font-bold">
              {label}
              {!frameEl && <span className="ml-1 font-normal text-amber-300">not on this page</span>}
            </span>
            <button type="button" aria-label="Smaller" onClick={() => bump(-1)} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-black/30 cursor-pointer">
              <Minus className="h-4 w-4" />
            </button>
            <button type="button" aria-label="Bigger" onClick={() => bump(1)} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-black/30 cursor-pointer">
              <Plus className="h-4 w-4" />
            </button>
            {currentEdit && (
              <button type="button" aria-label="Pick the box around it" title="Outer box" onClick={pickOuter} className="inline-flex h-9 items-center gap-1 rounded-lg border border-white/15 bg-black/30 px-2 text-[11px] font-bold cursor-pointer" data-testid="mini-outer">
                <Scan className="h-3.5 w-3.5" /> Outer box
              </button>
            )}
            {currentEdit ? (
              <button type="button" aria-label="Put this element back" title="Put back" onClick={() => putEdit({ sel: currentEdit.sel })} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-black/30 cursor-pointer">
                <RotateCcw className="h-4 w-4" />
              </button>
            ) : currentAdded ? (
              <button
                type="button"
                aria-label="Delete"
                onClick={() => {
                  setAdded((list) => list.filter((a) => a.id !== currentAdded.id));
                  setSelected(null);
                  setSheet(true);
                }}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-rose-400/40 bg-black/30 text-rose-300 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            ) : null}
            <button type="button" onClick={() => setSheet(true)} className="inline-flex h-9 items-center gap-1 rounded-lg border border-white/15 bg-black/30 px-2.5 text-[11px] font-bold cursor-pointer" data-testid="mini-details">
              <SlidersHorizontal className="h-3.5 w-3.5" /> {currentAdded ? 'Edit' : 'More'}
            </button>
            <button
              type="button"
              onClick={() => {
                setSelected(null);
                setSheet(true);
              }}
              className="inline-flex h-9 items-center gap-1 rounded-lg bg-violet-500 px-2.5 text-[11px] font-bold text-white cursor-pointer"
              data-testid="mini-done"
            >
              <Check className="h-3.5 w-3.5" /> Done
            </button>
          </div>
          {clipped ? (
            <p className="mt-1 px-1 text-[10px] text-amber-300" data-testid="mini-clipped">
              Part of it is cut off by the card it sits in. Drag it back, or press Outer box to move the whole card.
            </p>
          ) : (
            <p className="mt-1 px-1 text-[10px] text-stone-400">Drag the purple box to move it. Drag the round corner to resize it. Press Done, then Save for everyone.</p>
          )}
        </div>
      )}

      {open && !picking && (sheet || !editingSomething) && (
        <div
          {...{ [EDITOR_ATTR]: '' }}
          role="dialog"
          aria-label="Edit UI"
          className="fixed inset-x-0 bottom-0 z-[97] max-h-[78vh] overflow-y-auto rounded-t-2xl border border-amber-500/30 bg-night-925 p-4 text-mist-50 shadow-2xl sm:inset-x-auto sm:bottom-4 sm:left-4 sm:w-[360px] sm:rounded-2xl"
        >
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-extrabold">Edit UI</h2>
              <p className="text-[11px] text-stone-400">Changes show live. Press Save to publish them to everyone.</p>
            </div>
            <div className="flex items-center gap-1">
              {editingSomething && (
                <button type="button" onClick={() => setSheet(false)} className="rounded-lg border border-violet-400/50 px-2 py-1 text-[11px] font-bold text-violet-200 cursor-pointer" data-testid="sheet-back-to-drag">
                  Back to dragging
                </button>
              )}
              <button type="button" onClick={() => setOpen(false)} className="rounded-lg p-1.5 text-stone-400 hover:bg-white/10 cursor-pointer" aria-label="Close editor">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mb-3 grid grid-cols-3 gap-1 rounded-lg border border-white/10 bg-black/30 p-1">
            {([['look', 'Colours & fonts'], ['elements', 'Move & resize'], ['add', 'Add new']] as const).map(([id, text]) => (
              <button key={id} type="button" data-testid={`tab-${id}`} onClick={() => setTab(id)} className={`rounded-md py-1.5 text-[11px] font-bold cursor-pointer ${tab === id ? 'bg-amber-500 text-stone-950' : 'text-stone-300 hover:text-white'}`}>
                {text}
              </button>
            ))}
          </div>

          {tab === 'elements' ? (
            <ElementControls
              elements={elements}
              selected={selSelector}
              onSelect={(sel) => {
                setSelected(sel ? { sel } : null);
                if (sel) setSheet(false);
              }}
              onChange={(next) => set({ elements: next })}
              onStartPicking={() => {
                setMsg('');
                setPicking('select');
              }}
            />
          ) : tab === 'add' ? (
            <AddedControls
              items={added}
              selectedId={selectedAddedId}
              onAdd={addNew}
              onSelect={(id) => {
                setSelected(id ? { added: id } : null);
                if (id) setSheet(false);
              }}
              onUpdate={patchAdded}
              onDelete={(id) => {
                setAdded((list) => list.filter((a) => a.id !== id));
                if (selectedAddedId === id) setSelected(null);
              }}
              onPinChange={(id, pin) => reattach(id, pin)}
              onAttach={(id) => setPicking({ attach: id })}
            />
          ) : (
          <>
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-stone-400">Quick looks</div>
          <div className="mb-4 flex flex-wrap gap-1.5">
            {UI_THEME_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setMsg('');
                  setDraft((d) => keepAdded({ ...p.theme, radius: d.radius, motion: d.motion, font: d.font, bodyFont: d.bodyFont, zoom: d.zoom, elements: d.elements, added: d.added }));
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5 text-[11px] font-semibold hover:border-amber-400/60 cursor-pointer"
              >
                <span className="h-3 w-3 rounded-full" style={{ background: p.theme.primary || UI_THEME_DEFAULT_COLORS.primary }} />
                {p.name}
              </button>
            ))}
          </div>

          <div className="mb-4 space-y-2.5">
            {COLOR_FIELDS.map((f) => {
              const value = draft[f.key] || UI_THEME_DEFAULT_COLORS[f.key];
              return (
                <div key={f.key} className="flex items-center gap-3">
                  <input
                    type="color"
                    value={value}
                    onChange={(e) => set({ [f.key]: e.target.value })}
                    className="h-9 w-12 shrink-0 cursor-pointer rounded-md border border-white/15 bg-transparent p-0.5"
                    aria-label={f.label}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold">{f.label}</div>
                    <div className="truncate text-[10px] text-stone-400">{f.hint} · {value}</div>
                  </div>
                  {draft[f.key] && (
                    <button type="button" onClick={() => clearKey(f.key)} className="text-[10px] text-stone-400 underline cursor-pointer hover:text-white">
                      default
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="space-y-3">
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-stone-400">Corners</div>
              <Segment<UiRadius>
                value={draft.radius || 'normal'}
                options={[['sharp', 'Sharp'], ['normal', 'Normal'], ['round', 'Round']]}
                onChange={(v) => (v === 'normal' ? clearKey('radius') : set({ radius: v }))}
              />
            </div>
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-stone-400">Animations</div>
              <Segment<UiMotion>
                value={draft.motion || 'full'}
                options={[['full', 'Full'], ['calm', 'Calm'], ['off', 'Off']]}
                onChange={(v) => (v === 'full' ? clearKey('motion') : set({ motion: v }))}
              />
              <p className="mt-1 text-[10px] text-stone-500">Calm stops endless glows and shimmers. Off removes nearly all movement.</p>
            </div>
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-stone-400">Heading font</div>
              <Segment<UiFont>
                value={draft.font || 'default'}
                options={[['default', 'Modern'], ['elegant', 'Elegant'], ['classic', 'Classic'], ['system', 'Plain']]}
                onChange={(v) => (v === 'default' ? clearKey('font') : set({ font: v }))}
              />
            </div>
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-stone-400">Text font</div>
              <Segment<UiBodyFont>
                value={draft.bodyFont || 'default'}
                options={[['default', 'Modern'], ['rounded', 'Rounded'], ['classic', 'Classic'], ['system', 'Plain']]}
                onChange={(v) => (v === 'default' ? clearKey('bodyFont') : set({ bodyFont: v }))}
              />
            </div>
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-stone-400">Zoom {draft.zoom ?? 100}%</div>
              <div className="flex items-center gap-2" data-testid="zoom-controls">
                <button type="button" aria-label="Zoom out" disabled={(draft.zoom ?? 100) <= UI_ZOOM_MIN} onClick={() => set({ zoom: (draft.zoom ?? 100) - 5 })} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-black/30 cursor-pointer disabled:opacity-40">
                  <Minus className="h-4 w-4" />
                </button>
                <input type="range" min={UI_ZOOM_MIN} max={UI_ZOOM_MAX} step={5} value={draft.zoom ?? 100} onChange={(e) => set({ zoom: Number(e.target.value) })} aria-label="Zoom" className="flex-1 accent-amber-500" />
                <button type="button" aria-label="Zoom in" disabled={(draft.zoom ?? 100) >= UI_ZOOM_MAX} onClick={() => set({ zoom: (draft.zoom ?? 100) + 5 })} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-black/30 cursor-pointer disabled:opacity-40">
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          <p className="mt-3 text-[10px] text-stone-500">Header, page and card colors apply to the dark theme. Button colors apply to both.</p>
          </>
          )}
          {msg && <p className="mt-2 text-xs text-amber-300">{msg}</p>}

          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void save(draft)}
              className="flex-1 rounded-lg bg-gradient-to-b from-amber-300 to-amber-500 py-2.5 text-sm font-extrabold text-stone-950 cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Saving…' : 'Save for everyone'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setDraft({});
                setSelected(null);
                void save({});
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-2.5 text-xs font-semibold text-stone-200 cursor-pointer hover:bg-white/10 disabled:opacity-60"
              title="Back to the original HourDrop look"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
          </div>
        </div>
      )}
    </>
  );
}
