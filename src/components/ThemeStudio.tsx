import { useCallback, useEffect, useMemo, useState } from 'react';
import { Minus, Palette, Plus, RotateCcw, X } from 'lucide-react';
import { MovableButton } from './MovableButton';
import { EDITOR_ATTR, ElementControls, ElementPicker } from './ElementEditor';
import { apiRequest } from '../lib/api';
import {
  buildThemeCss,
  sanitizeUiTheme,
  UI_THEME_DEFAULT_COLORS,
  UI_THEME_PRESETS,
  UI_ZOOM_MAX,
  UI_ZOOM_MIN,
  type UiBodyFont,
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

interface Props {
  /** The theme everybody currently sees. */
  saved: UiTheme | undefined;
  onSaved: (settings: SiteSettings) => void;
}

/** Floating "Edit UI" bar for the admin and DEV badge holders. Changes preview live; Save publishes them to every player. */
export function ThemeStudio({ saved, onSaved }: Props) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<UiTheme>(() => sanitizeUiTheme(saved));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [tab, setTab] = useState<'look' | 'elements'>('look');
  const [picking, setPicking] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const stopPicking = useCallback((problem?: string) => {
    setPicking(false);
    if (problem) setMsg(problem);
  }, []);
  const savedCss = useMemo(() => buildThemeCss(saved), [saved]);

  // Live preview while the panel is open; the saved look comes back when it closes.
  useEffect(() => {
    if (!open) return;
    applyUiThemeCss(buildThemeCss(draft));
    return () => applyUiThemeCss(savedCss);
  }, [open, draft, savedCss]);

  const set = (patch: Partial<UiTheme>) => {
    setMsg('');
    setDraft((d) => sanitizeUiTheme({ ...d, ...patch }));
  };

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
      setDraft(sanitizeUiTheme(res.siteSettings.uiTheme));
      setMsg('Saved. Every player sees the new look.');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <MovableButton
        storageKey="edit-ui"
        onClick={() => {
          setDraft(sanitizeUiTheme(saved));
          setMsg('');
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
          onPick={(sel) => {
            setSelected(sel);
            setPicking(false);
            setMsg('');
          }}
          onCancel={stopPicking}
        />
      )}

      {open && !picking && (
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
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg p-1.5 text-stone-400 hover:bg-white/10 cursor-pointer" aria-label="Close editor">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mb-3 grid grid-cols-2 gap-1 rounded-lg border border-white/10 bg-black/30 p-1">
            {([['look', 'Colours & fonts'], ['elements', 'Move elements']] as const).map(([id, label]) => (
              <button key={id} type="button" onClick={() => setTab(id)} className={`rounded-md py-1.5 text-[11px] font-bold cursor-pointer ${tab === id ? 'bg-amber-500 text-stone-950' : 'text-stone-300 hover:text-white'}`}>
                {label}
              </button>
            ))}
          </div>

          {tab === 'elements' ? (
            <ElementControls
              elements={draft.elements ?? []}
              selected={selected}
              onSelect={setSelected}
              onChange={(elements) => set({ elements })}
              onStartPicking={() => {
                setMsg('');
                setPicking(true);
              }}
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
                  setDraft((d) => sanitizeUiTheme({ ...p.theme, radius: d.radius, motion: d.motion, font: d.font, bodyFont: d.bodyFont, zoom: d.zoom, elements: d.elements }));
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
