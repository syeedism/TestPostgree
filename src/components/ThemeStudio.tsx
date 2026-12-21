import { useEffect, useMemo, useState } from 'react';
import { Palette, RotateCcw, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import {
  buildThemeCss,
  sanitizeUiTheme,
  UI_THEME_DEFAULT_COLORS,
  UI_THEME_PRESETS,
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

/** Admin-only floating "Edit UI" bar. Changes preview live; Save publishes them to every player. */
export function ThemeStudio({ saved, onSaved }: Props) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<UiTheme>(() => sanitizeUiTheme(saved));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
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
      const res = await apiRequest<{ siteSettings: SiteSettings }>('/api/admin/site-settings', {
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
      <button
        type="button"
        onClick={() => {
          setDraft(sanitizeUiTheme(saved));
          setMsg('');
          setOpen((o) => !o);
        }}
        className="fixed left-3 bottom-28 z-[96] inline-flex h-11 items-center gap-1.5 rounded-full border border-amber-400/50 bg-[#1A1815] px-3.5 text-xs font-bold text-amber-300 shadow-xl cursor-pointer hover:brightness-110 lg:bottom-6"
        aria-label="Edit site look"
        title="Edit UI (admin only)"
      >
        <Palette className="h-4 w-4" /> Edit UI
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Edit UI"
          className="fixed inset-x-0 bottom-0 z-[97] max-h-[78vh] overflow-y-auto rounded-t-2xl border border-amber-500/30 bg-[#141210] p-4 text-[#F4F0E8] shadow-2xl sm:inset-x-auto sm:bottom-4 sm:left-4 sm:w-[360px] sm:rounded-2xl"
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

          <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-stone-400">Quick looks</div>
          <div className="mb-4 flex flex-wrap gap-1.5">
            {UI_THEME_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setMsg('');
                  setDraft((d) => sanitizeUiTheme({ ...p.theme, radius: d.radius, motion: d.motion, font: d.font }));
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
                options={[['default', 'Modern'], ['elegant', 'Elegant']]}
                onChange={(v) => (v === 'default' ? clearKey('font') : set({ font: v }))}
              />
            </div>
          </div>

          <p className="mt-3 text-[10px] text-stone-500">Header, page and card colors apply to the dark theme. Button colors apply to both.</p>
          {msg && <p className="mt-2 text-xs text-amber-300">{msg}</p>}

          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void save(draft)}
              className="flex-1 rounded-lg bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 py-2.5 text-sm font-extrabold text-stone-950 cursor-pointer disabled:opacity-60"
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
