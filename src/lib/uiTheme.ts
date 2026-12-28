/** Site look that the admin and DEV badge holders can edit. Pure functions only (shared by the server sanitizer, the editor and the tests). */

export type UiRadius = 'sharp' | 'normal' | 'round';
export type UiMotion = 'full' | 'calm' | 'off';
export type UiFont = 'default' | 'elegant' | 'classic' | 'system';
export type UiBodyFont = 'default' | 'system' | 'classic' | 'rounded';

/** One element moved or resized in edit mode, found by a CSS selector. */
export interface UiElementEdit {
  sel: string;
  /** Move right (+) or left (-), in pixels. */
  x?: number;
  /** Move down (+) or up (-), in pixels. */
  y?: number;
  /** Size, 1 = as built. */
  scale?: number;
}

/** A new element a DEV added in edit mode. It is drawn on top of the page, attached to an existing element or to the screen. */
export type UiAddedKind = 'button' | 'link' | 'text' | 'image';
export interface UiAddedElement {
  id: string;
  kind: UiAddedKind;
  /** Words on a button, link or text. */
  text?: string;
  /** Where a button or link goes: https://… or a path on this site starting with '/'. */
  href?: string;
  /** Picture address for an image: https://… only. */
  src?: string;
  /** Open the link in a new tab. */
  newTab?: boolean;
  /** 'screen' stays in the same spot while scrolling; 'page' sits on the page next to an existing element. */
  pin: 'page' | 'screen';
  /** The existing element it is attached to when pinned to the page ('body' = the top-left of the page). */
  anchor?: string;
  /** Offset in pixels from the anchor's (or the screen's) top-left corner. */
  x: number;
  y: number;
  /** Size in pixels. */
  w: number;
  h: number;
  /** Text size in pixels. */
  fontSize?: number;
  /** Text color and background color, #RRGGBB. */
  color?: string;
  bg?: string;
}

export interface UiTheme {
  /** Main button / accent color (gold by default). */
  primary?: string;
  /** Second color used at the end of button gradients (orange by default). */
  secondary?: string;
  /** Dark theme page background. */
  pageBg?: string;
  /** Dark theme card / panel background. */
  cardBg?: string;
  /** Dark theme header background. */
  headerBg?: string;
  radius?: UiRadius;
  motion?: UiMotion;
  font?: UiFont;
  /** Text font for everything that is not a heading. */
  bodyFont?: UiBodyFont;
  /** Whole-site zoom in percent, 100 = as built. */
  zoom?: number;
  elements?: UiElementEdit[];
  /** New buttons, links, text and pictures. */
  added?: UiAddedElement[];
}

export const UI_ZOOM_MIN = 75;
export const UI_ZOOM_MAX = 130;
export const UI_MAX_ELEMENTS = 150;
export const UI_MAX_ADDED = 40;
export const UI_ADDED_TEXT_MAX = 300;
const MAX_MOVE = 2000;

/**
 * A selector made in edit mode: tags, ids, classes, nth-of-type and simple attribute tests joined by '>' or spaces.
 * Anything that could end the rule or start another (braces, semicolons, '<', '@', slashes, backslashes) is refused.
 */
const SAFE_SELECTOR = /^[A-Za-z0-9_\-#.:>\[\]=" ()]+$/;
export function isSafeSelector(sel: unknown): sel is string {
  return typeof sel === 'string' && sel.length > 0 && sel.length <= 400 && SAFE_SELECTOR.test(sel) && !/^\s|\s$/.test(sel) && (sel.match(/"/g)?.length ?? 0) % 2 === 0;
}

const round = (n: number, step: number) => Math.round(n / step) * step;

function sanitizeElements(raw: unknown): UiElementEdit[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: UiElementEdit[] = [];
  for (const item of raw) {
    if (out.length >= UI_MAX_ELEMENTS) break;
    const r = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    if (!isSafeSelector(r.sel) || seen.has(r.sel)) continue;
    const e: UiElementEdit = { sel: r.sel };
    const x = Number(r.x);
    const y = Number(r.y);
    const scale = Number(r.scale);
    if (Number.isFinite(x) && Math.round(x) !== 0) e.x = Math.max(-MAX_MOVE, Math.min(MAX_MOVE, Math.round(x)));
    if (Number.isFinite(y) && Math.round(y) !== 0) e.y = Math.max(-MAX_MOVE, Math.min(MAX_MOVE, Math.round(y)));
    if (Number.isFinite(scale)) {
      const s2 = Math.max(0.25, Math.min(4, round(scale, 0.05)));
      if (Math.abs(s2 - 1) > 0.001) e.scale = Number(s2.toFixed(2));
    }
    if (e.x === undefined && e.y === undefined && e.scale === undefined) continue;
    seen.add(r.sel);
    out.push(e);
  }
  return out;
}

const ADDED_KINDS: UiAddedKind[] = ['button', 'link', 'text', 'image'];
const ADDED_ID = /^[a-z0-9]{4,24}$/;
const clampInt = (v: unknown, min: number, max: number, dflt: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : dflt;
};
/** https:// addresses, or a path on this site. Never javascript:, data: or other schemes. */
export function safeHref(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const s = v.trim();
  if (!s || s.length > 500 || /[\s<>"'`\\]/.test(s)) return undefined;
  if (/^\/(?!\/)/.test(s)) return s;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && u.hostname ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}
export function safeImageSrc(v: unknown): string | undefined {
  const h = safeHref(v);
  return h && h.startsWith('https://') ? h : h && h.startsWith('/') ? h : undefined;
}
const cleanText = (v: unknown) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, UI_ADDED_TEXT_MAX) : '');

function sanitizeAdded(raw: unknown): UiAddedElement[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: UiAddedElement[] = [];
  for (const item of raw) {
    if (out.length >= UI_MAX_ADDED) break;
    const r = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    if (typeof r.id !== 'string' || !ADDED_ID.test(r.id) || seen.has(r.id)) continue;
    if (!ADDED_KINDS.includes(r.kind as UiAddedKind)) continue;
    const kind = r.kind as UiAddedKind;
    const pin = r.pin === 'screen' ? 'screen' : 'page';
    const e: UiAddedElement = {
      id: r.id,
      kind,
      pin,
      x: clampInt(r.x, -MAX_MOVE * 5, MAX_MOVE * 5, 0),
      y: clampInt(r.y, -MAX_MOVE * 5, MAX_MOVE * 5, 0),
      w: clampInt(r.w, 16, 1600, kind === 'text' ? 200 : 140),
      h: clampInt(r.h, 12, 1600, 44),
    };
    if (pin === 'page') e.anchor = isSafeSelector(r.anchor) ? r.anchor : 'body';
    if (kind === 'image') {
      const src = safeImageSrc(r.src);
      if (!src) continue;
      e.src = src;
      const alt = cleanText(r.text);
      if (alt) e.text = alt;
    } else {
      const text = cleanText(r.text);
      if (!text) continue;
      e.text = text;
    }
    if (kind === 'button' || kind === 'link' || kind === 'image') {
      const href = safeHref(r.href);
      if (href) e.href = href;
      if (href && r.newTab === true) e.newTab = true;
    }
    if (kind !== 'image') e.fontSize = clampInt(r.fontSize, 8, 72, kind === 'text' ? 14 : 14);
    if (typeof r.color === 'string' && HEX.test(r.color)) e.color = r.color.toUpperCase();
    if (typeof r.bg === 'string' && HEX.test(r.bg)) e.bg = r.bg.toUpperCase();
    seen.add(r.id);
    out.push(e);
  }
  return out;
}

export const UI_THEME_DEFAULT_COLORS = {
  primary: '#E5A13A',
  secondary: '#F7803F',
  pageBg: '#0B1020',
  cardBg: '#121A33',
  headerBg: '#0E1428',
} as const;

const HEX = /^#[0-9a-fA-F]{6}$/;
const COLOR_KEYS = ['primary', 'secondary', 'pageBg', 'cardBg', 'headerBg'] as const;

export function sanitizeUiTheme(raw: unknown): UiTheme {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: UiTheme = {};
  for (const k of COLOR_KEYS) {
    const v = r[k];
    if (typeof v === 'string' && HEX.test(v.trim())) out[k] = v.trim().toUpperCase();
  }
  if (r.radius === 'sharp' || r.radius === 'round') out.radius = r.radius;
  if (r.motion === 'calm' || r.motion === 'off') out.motion = r.motion;
  if (r.font === 'elegant' || r.font === 'classic' || r.font === 'system') out.font = r.font;
  if (r.bodyFont === 'system' || r.bodyFont === 'classic' || r.bodyFont === 'rounded') out.bodyFont = r.bodyFont;
  const zoom = Number(r.zoom);
  if (Number.isFinite(zoom)) {
    const z = Math.max(UI_ZOOM_MIN, Math.min(UI_ZOOM_MAX, round(zoom, 5)));
    if (z !== 100) out.zoom = z;
  }
  const elements = sanitizeElements(r.elements);
  if (elements.length) out.elements = elements;
  const added = sanitizeAdded(r.added);
  if (added.length) out.added = added;
  return out;
}

export const UI_THEME_PRESETS: Array<{ id: string; name: string; theme: UiTheme }> = [
  { id: 'nightfall', name: 'Nightfall (default)', theme: {} },
  { id: 'aurum', name: 'Aurum Gold', theme: { primary: '#E5A93C', secondary: '#F08A3C', pageBg: '#11100E', cardBg: '#1A1815', headerBg: '#141210' } },
  { id: 'emerald', name: 'Emerald', theme: { primary: '#2EC486', secondary: '#14B8A6', pageBg: '#0B1411', cardBg: '#101D18', headerBg: '#0E1814' } },
  { id: 'royal', name: 'Royal Blue', theme: { primary: '#4F8CFF', secondary: '#7C5CFF', pageBg: '#0B1020', cardBg: '#111833', headerBg: '#0D132A' } },
  { id: 'violet', name: 'Violet Neon', theme: { primary: '#A855F7', secondary: '#EC4899', pageBg: '#120B1C', cardBg: '#1B1129', headerBg: '#160D22' } },
  { id: 'crimson', name: 'Crimson', theme: { primary: '#EF4444', secondary: '#F97316', pageBg: '#140B0B', cardBg: '#1F1212', headerBg: '#180D0D' } },
  { id: 'rose', name: 'Rose Pink', theme: { primary: '#F43F5E', secondary: '#FB923C', pageBg: '#150A10', cardBg: '#21121A', headerBg: '#1A0D14' } },
];

function toRgb(hex: string): [number, number, number] {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

function toHex([r, g, b]: [number, number, number]): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}

/** Mix `a` toward `b` by `t` (0 = a, 1 = b). */
export function mixHex(a: string, b: string, t: number): string {
  const x = toRgb(a);
  const y = toRgb(b);
  return toHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}

/** Black or white, whichever reads better on top of `hex` (used for button text). */
export function readableOn(hex: string): '#1A0F05' | '#FFFFFF' {
  const [r, g, b] = toRgb(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#1A0F05' : '#FFFFFF';
}

/** Only fonts the page already loads, or ones every device has, so nothing new is downloaded. */
const HEADING_FONTS: Record<Exclude<UiFont, 'default'>, string> = {
  elegant: '"Cinzel",Georgia,serif',
  classic: 'Georgia,"Times New Roman",serif',
  system: 'ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif',
};
const BODY_FONTS: Record<Exclude<UiBodyFont, 'default'>, string> = {
  system: 'ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif',
  classic: 'Georgia,"Times New Roman",serif',
  rounded: 'ui-rounded,"SF Pro Rounded","Nunito","Figtree",system-ui,sans-serif',
};

const RADIUS_FACTOR: Record<UiRadius, number> = { sharp: 0.2, normal: 1, round: 1.6 };
const RADIUS_BASE: Array<[string, number]> = [
  ['md', 0.375],
  ['lg', 0.5],
  ['xl', 0.75],
  ['2xl', 1],
  ['3xl', 1.5],
];

/** Builds the CSS override for a saved theme. Empty string means "use the built-in look". */
export function buildThemeCss(input: UiTheme | undefined | null): string {
  const t = sanitizeUiTheme(input);
  const rules: string[] = [];
  const root: string[] = [];

  const dark: string[] = [];
  if (t.primary) {
    const p = t.primary;
    const p300 = mixHex(p, '#FFFFFF', 0.4);
    const p400 = mixHex(p, '#FFFFFF', 0.22);
    root.push(
      `--color-amber-300:${p300}`, `--color-amber-400:${p400}`, `--color-amber-500:${p}`,
      `--color-yellow-300:${p300}`, `--color-yellow-400:${p400}`, `--color-yellow-500:${p}`
    );
    dark.push(`--wallet-accent:${p400}`, `--wallet-accent-strong:${p}`);
    rules.push(`.hd-cta,.hd-tab-center{background:linear-gradient(180deg,${p300} 0%,${p} 100%);color:${readableOn(p)}}`);
  }
  if (t.secondary) {
    const s = t.secondary;
    root.push(`--color-orange-400:${mixHex(s, '#FFFFFF', 0.2)}`, `--color-orange-500:${s}`, `--color-orange-600:${mixHex(s, '#000000', 0.15)}`);
  }
  if (t.pageBg) {
    const b = t.pageBg;
    dark.push(`--color-night-950:${b}`, `--color-night-990:${mixHex(b, '#000000', 0.3)}`, `--valence-bg:${b}`, `--valence-inset:${mixHex(b, '#000000', 0.3)}`);
    rules.push(`.dark body{background-color:${b}}`);
  }
  if (t.cardBg) {
    const c = t.cardBg;
    dark.push(
      `--color-night-900:${c}`,
      `--color-night-850:${mixHex(c, '#FFFFFF', 0.05)}`,
      `--color-night-800:${mixHex(c, '#FFFFFF', 0.09)}`,
      `--color-night-750:${mixHex(c, '#FFFFFF', 0.12)}`,
      `--valence-surface:${c}`
    );
  }
  if (t.headerBg) {
    dark.push(`--color-night-925:${t.headerBg}`);
    rules.push(`.dark [data-hd="header"]{background-color:${t.headerBg}}`);
  }
  if (dark.length) rules.unshift(`.dark{${dark.join(';')}}`);
  if (t.radius && t.radius !== 'normal') {
    const f = RADIUS_FACTOR[t.radius];
    for (const [name, rem] of RADIUS_BASE) root.push(`--radius-${name}:${(rem * f).toFixed(3)}rem`);
  }
  if (t.font && t.font !== 'default') root.push(`--font-display:${HEADING_FONTS[t.font]}`);
  if (t.bodyFont && t.bodyFont !== 'default') root.push(`--font-sans:${BODY_FONTS[t.bodyFont]}`);
  if (t.zoom && t.zoom !== 100) rules.push(`html{font-size:${t.zoom}%}`);
  for (const e of t.elements ?? []) {
    // transform (not translate/scale) so it adds to whatever translate or scale the element already has, instead of replacing it.
    const parts: string[] = [];
    if (e.x || e.y) parts.push(`translate(${e.x ?? 0}px,${e.y ?? 0}px)`);
    if (e.scale) parts.push(`scale(${e.scale})`);
    if (parts.length) rules.push(`${e.sel}{transform:${parts.join(' ')}}`);
  }
  if (t.motion === 'calm') {
    rules.push('*:not(.animate-spin),*:not(.animate-spin)::before,*:not(.animate-spin)::after{animation-iteration-count:1!important}');
  } else if (t.motion === 'off') {
    rules.push(
      '*:not(.animate-spin),*:not(.animate-spin)::before,*:not(.animate-spin)::after{animation-duration:.01ms!important;animation-iteration-count:1!important;animation-delay:0s!important;transition-duration:.01ms!important;scroll-behavior:auto!important}'
    );
  }

  if (!root.length && !rules.length) return '';
  return `${root.length ? `:root{${root.join(';')}}\n` : ''}${rules.join('\n')}`;
}
