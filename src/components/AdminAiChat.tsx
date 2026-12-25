import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Bot, Check, CloudRain, GripHorizontal, Gift, Image, Loader2, Megaphone, MessageSquare, MoveDiagonal2, RotateCcw, Send, Sparkles, X } from 'lucide-react';
import { apiRequest } from '../lib/api';

/* -------------------------------------------------------------------------- */
/* Shared session: the Admin-tab chat and the floating chat show the same talk */
/* -------------------------------------------------------------------------- */

interface ActionCard {
  id: string;
  kind: 'bonus' | 'notify' | 'dm' | 'chat_post' | 'rain' | 'banner' | 'chat_reply' | 'cancel_show' | 'bot_name' | 'deposit_match' | 'bonus_cap' | 'broadcast' | 'player_timer' | 'cash_code' | 'delete_messages' | 'chat_game';
  title: string;
  lines: string[];
  expiresAt: number;
  state: 'pending' | 'working' | 'done' | 'cancelled' | 'error';
  result?: string;
}

interface UiMsg {
  id: string;
  role: 'user' | 'assistant' | 'event';
  text: string;
  actions?: ActionCard[];
}

interface AiStatus {
  configured: boolean;
  bonusLimitUsd: number;
}

interface Session {
  messages: UiMsg[];
  busy: boolean;
  error: string | null;
  status: AiStatus | null;
}

let session: Session = { messages: [], busy: false, error: null, status: null };
const listeners = new Set<() => void>();
const setSession = (patch: Partial<Session>) => {
  session = { ...session, ...patch };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const uid = () => Math.random().toString(36).slice(2, 10);

/** Text-only history the server expects (cards are summarised in the assistant's own words). */
function toHistory(msgs: UiMsg[]) {
  return msgs.map((m) => ({
    role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const),
    content: m.role === 'event' ? `(${m.text})` : m.text,
  }));
}

async function loadStatus() {
  try {
    setSession({ status: await apiRequest<AiStatus>('/api/admin/ai/status') });
  } catch {
    /* leave as is */
  }
}

async function send(text: string) {
  const clean = text.trim();
  if (!clean || session.busy) return;
  const next = [...session.messages, { id: uid(), role: 'user' as const, text: clean }];
  setSession({ messages: next, busy: true, error: null });
  try {
    const res = await apiRequest<{ reply: string; actions: Omit<ActionCard, 'state'>[] }>('/api/admin/ai/chat', {
      method: 'POST',
      body: JSON.stringify({ messages: toHistory(next) }),
    });
    setSession({
      messages: [
        ...next,
        {
          id: uid(),
          role: 'assistant',
          text: res.reply,
          actions: (res.actions || []).map((a) => ({ ...a, state: 'pending' as const })),
        },
      ],
      busy: false,
    });
  } catch (e) {
    setSession({ busy: false, error: e instanceof Error ? e.message : 'Something went wrong.' });
  }
}

function patchAction(actionId: string, patch: Partial<ActionCard>) {
  setSession({
    messages: session.messages.map((m) =>
      m.actions ? { ...m, actions: m.actions.map((a) => (a.id === actionId ? { ...a, ...patch } : a)) } : m
    ),
  });
}

async function decide(card: ActionCard, confirm: boolean) {
  patchAction(card.id, { state: 'working' });
  try {
    if (confirm) {
      const res = await apiRequest<{ ok: boolean; message: string }>('/api/admin/ai/confirm', {
        method: 'POST',
        body: JSON.stringify({ id: card.id }),
      });
      patchAction(card.id, { state: 'done', result: res.message });
      setSession({
        messages: [...session.messages, { id: uid(), role: 'event', text: `Admin pressed Confirm: ${card.title}. ${res.message}` }],
      });
    } else {
      await apiRequest('/api/admin/ai/cancel', { method: 'POST', body: JSON.stringify({ id: card.id }) });
      patchAction(card.id, { state: 'cancelled', result: 'Cancelled. Nothing was changed.' });
      setSession({
        messages: [...session.messages, { id: uid(), role: 'event', text: `Admin cancelled: ${card.title}` }],
      });
    }
  } catch (e) {
    patchAction(card.id, { state: 'error', result: e instanceof Error ? e.message : 'Failed.' });
  }
}

/* -------------------------------------------------------------------------- */
/* UI                                                                          */
/* -------------------------------------------------------------------------- */

const SUGGESTIONS = [
  'Give me a platform summary',
  'Show the last 10 deposits and withdrawals of a user',
  'Give a user a $5 bonus',
  'Send a notification to a user',
  'Make a weekend promo banner for homepage and chat',
  'Entertain the public chat with a few jokes',
  'Start a live rain in chat',
];

/** Shows the assistant's **bold** text and "• " lines nicely, without any HTML injection (React escapes the text). */
function RichReply({ text }: { text: string }) {
  const lines = text.replace(/^#{1,3}\s*/gm, '**').split('\n');
  return (
    <div className="space-y-0.5">
      {lines.map((line, i) => {
        if (!line.trim()) return <div key={i} className="h-2" />;
        const isItem = /^\s*[•\-*]\s+/.test(line);
        const body = line.replace(/^\s*[•\-*]\s+/, '');
        const parts = body.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
        const first = i === 0 && /^\*\*.+\*\*$/.test(line.trim());
        return (
          <div key={i} className={`${isItem ? 'flex gap-1.5 pl-1' : ''} ${first ? 'text-[14px] font-bold text-amber-600 dark:text-amber-300' : ''}`}>
            {isItem ? <span className="text-amber-500">•</span> : null}
            <span>
              {parts.map((p, j) => p.startsWith('**') && p.endsWith('**') ? <strong key={j} className="font-semibold">{p.slice(2, -2)}</strong> : <span key={j}>{p}</span>)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function ActionCardView({ card }: { card: ActionCard }) {
  const Icon = card.kind === 'bonus' || card.kind === 'bonus_cap' || card.kind === 'deposit_match' || card.kind === 'cash_code' ? Gift : card.kind === 'rain' ? CloudRain : card.kind === 'banner' ? Image : card.kind === 'dm' ? MessageSquare : Megaphone;
  const settled = card.state === 'done' || card.state === 'cancelled';
  return (
    <div
      className={`mt-2 rounded-xl border p-3 text-xs ${
        card.state === 'done'
          ? 'border-emerald-500/40 bg-emerald-500/10'
          : card.state === 'cancelled'
            ? 'border-slate-500/30 bg-slate-500/10'
            : card.state === 'error'
              ? 'border-rose-500/40 bg-rose-500/10'
              : 'border-amber-500/40 bg-amber-500/10'
      }`}
    >
      <div className="flex items-start gap-2">
        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
        <div className="min-w-0 flex-1">
          <div className="font-bold text-slate-900 dark:text-white">{card.title}</div>
          <ul className="mt-1 space-y-0.5 text-slate-600 dark:text-slate-300">
            {card.lines.map((l, i) => (
              <li key={i} className="break-words">
                {l}
              </li>
            ))}
          </ul>
        </div>
      </div>
      {card.result && (
        <p
          className={`mt-2 font-semibold ${
            card.state === 'error' ? 'text-rose-500' : card.state === 'done' ? 'text-emerald-500' : 'text-slate-500'
          }`}
        >
          {card.result}
        </p>
      )}
      {!settled && (
        <div className="mt-2.5 flex gap-2">
          <button
            type="button"
            disabled={card.state === 'working'}
            onClick={() => void decide(card, true)}
            className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-emerald-500 to-emerald-600 px-3 py-2 font-bold text-white transition hover:brightness-110 disabled:opacity-60"
          >
            {card.state === 'working' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            Confirm
          </button>
          <button
            type="button"
            disabled={card.state === 'working'}
            onClick={() => void decide(card, false)}
            className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 font-bold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
            Cancel
          </button>
        </div>
      )}
      {card.state === 'pending' && (
        <p className="mt-2 text-[10px] text-slate-500">Valid for 10 minutes. Nothing happens until you confirm.</p>
      )}
    </div>
  );
}

export function AdminAiChat({ tall = false }: { tall?: boolean }) {
  const s = useSyncExternalStore(subscribe, () => session);
  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!s.status) void loadStatus();
  }, [s.status]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [s.messages.length, s.busy]);

  const submit = useCallback(() => {
    const t = draft;
    setDraft('');
    void send(t);
  }, [draft]);

  return (
    <div className={`flex min-h-0 flex-col ${tall ? 'h-full' : 'h-[34rem] max-h-[75vh]'}`}>
      {s.status && !s.status.configured && (
        <div className="m-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-slate-700 dark:text-slate-200">
          <b>AI key not set up yet.</b> In Render open your service → <b>Environment</b> → add{' '}
          <code className="rounded bg-black/10 px-1 py-0.5 font-mono dark:bg-white/10">ANTHROPIC_API_KEY</code>{' '}
          with your key from console.anthropic.com (paste it only there, never in chat), save, then redeploy.
        </div>
      )}

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3">
        {s.messages.length === 0 && (
          <div className="py-4 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-amber-400 to-orange-500 text-stone-950">
              <Sparkles className="h-5 w-5" />
            </div>
            <p className="mt-2 text-sm font-bold text-slate-900 dark:text-white">Admin assistant</p>
            <p className="mx-auto mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
              Ask about any user or the platform. I can also give bonuses (up to ${s.status?.bonusLimitUsd ?? 100} each) and
              send notifications, but only after you press Confirm.
            </p>
            <div className="mt-3 flex flex-wrap justify-center gap-1.5">
              {SUGGESTIONS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setDraft(t.startsWith('Give a user') || t.startsWith('Send a') || t.startsWith('Show the') ? `${t}: ` : t)}
                  className="cursor-pointer rounded-full border border-slate-300 px-2.5 py-1 text-[11px] text-slate-600 transition hover:border-amber-500 hover:text-amber-600 dark:border-white/10 dark:text-slate-300"
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        )}

        {s.messages.map((m) =>
          m.role === 'event' ? (
            <div key={m.id} className="text-center text-[10px] text-slate-500">
              {m.text}
            </div>
          ) : (
            <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[92%] ${m.role === 'user' ? '' : 'w-full'}`}>
                <div
                  className={`whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-[13px] leading-relaxed ${
                    m.role === 'user'
                      ? 'rounded-br-md bg-gradient-to-r from-amber-400 to-orange-500 text-stone-950'
                      : 'rounded-bl-md bg-slate-100 text-slate-800 dark:bg-white/[0.06] dark:text-slate-100'
                  }`}
                >
                  {m.role === 'user' ? m.text : <RichReply text={m.text} />}
                </div>
                {m.actions?.map((a) => <ActionCardView key={a.id} card={a} />)}
              </div>
            </div>
          )
        )}

        {s.busy && (
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Looking that up…
          </div>
        )}
        {s.error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-500">{s.error}</div>
        )}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex items-end gap-2 border-t border-slate-200 p-3 dark:border-white/10"
      >
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          rows={1}
          maxLength={2000}
          placeholder="Ask about a user, or say what to do…"
          className="max-h-28 min-h-[2.5rem] flex-1 resize-none rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-amber-500 dark:border-white/10 dark:bg-[#11100E] dark:text-white"
        />
        <button
          type="submit"
          disabled={s.busy || !draft.trim()}
          aria-label="Send"
          className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-stone-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}

const WIN_KEY = 'hd-admin-ai-window-v1';
const MIN_W = 300;
const MIN_H = 320;

interface WinRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function defaultRect(): WinRect {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = Math.min(420, vw - 16);
  const h = Math.min(560, vh - 80);
  return { x: Math.max(8, vw - w - 16), y: 64, w, h };
}

function clampRect(r: WinRect): WinRect {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = Math.min(Math.max(MIN_W, r.w), Math.max(MIN_W, vw - 8));
  const h = Math.min(Math.max(MIN_H, r.h), Math.max(MIN_H, vh - 8));
  const x = Math.min(Math.max(4, r.x), Math.max(4, vw - w - 4));
  const y = Math.min(Math.max(4, r.y), Math.max(4, vh - h - 4));
  return { x, y, w, h };
}

function loadRect(): WinRect {
  try {
    const raw = localStorage.getItem(WIN_KEY);
    if (raw) {
      const r = JSON.parse(raw) as WinRect;
      if ([r.x, r.y, r.w, r.h].every((n) => typeof n === 'number' && Number.isFinite(n))) return clampRect(r);
    }
  } catch {
    /* storage unavailable */
  }
  return clampRect(defaultRect());
}

/** Admin-only button for the site header. Opens the assistant as a floating window you can drag and resize. */
export function AdminAiHeaderButton() {
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState<WinRect>(() => loadRect());
  const [interacting, setInteracting] = useState<'drag' | 'resize' | null>(null);
  const rectRef = useRef(rect);
  rectRef.current = rect;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onResize = () => setRect((r) => clampRect(r));
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  const save = useCallback(() => {
    try {
      localStorage.setItem(WIN_KEY, JSON.stringify(rectRef.current));
    } catch {
      /* ignore */
    }
  }, []);

  const startInteraction = (mode: 'drag' | 'resize') => (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const startY = e.clientY;
    const start = rectRef.current;
    setInteracting(mode);
    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      setRect(
        clampRect(
          mode === 'drag'
            ? { ...start, x: start.x + dx, y: start.y + dy }
            : { ...start, w: start.w + dx, h: start.h + dy }
        )
      );
    };
    const onUp = () => {
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerup', onUp);
      target.removeEventListener('pointercancel', onUp);
      setInteracting(null);
      save();
    };
    target.addEventListener('pointermove', onMove);
    target.addEventListener('pointerup', onUp);
    target.addEventListener('pointercancel', onUp);
  };

  const resetWindow = () => {
    const r = clampRect(defaultRect());
    setRect(r);
    rectRef.current = r;
    save();
  };

  return (
    <div className="shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Admin AI assistant"
        title="Admin AI assistant"
        className={`inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border transition-colors ${
          open
            ? 'border-amber-500/60 bg-amber-500/20 text-amber-600 dark:text-amber-300'
            : 'border-stone-200 bg-stone-100 text-stone-700 hover:bg-stone-200 dark:border-amber-500/[0.15] dark:bg-[#23201C] dark:text-amber-300 dark:hover:bg-[#2C2823]'
        }`}
      >
        <Bot className="h-4.5 w-4.5" />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Admin AI assistant"
          style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
          className={`fixed z-[95] flex flex-col overflow-hidden rounded-2xl border bg-white shadow-2xl shadow-black/40 dark:bg-[#1A1815] ${
            interacting ? 'border-amber-500/70 select-none' : 'border-amber-500/30'
          }`}
        >
          <div
            onPointerDown={startInteraction('drag')}
            title="Drag to move"
            style={{ touchAction: 'none' }}
            className={`flex items-center justify-between gap-2 border-b border-amber-500/20 bg-amber-500/10 px-2 py-2 ${
              interacting === 'drag' ? 'cursor-grabbing' : 'cursor-grab'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <GripHorizontal className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden />
              <Bot className="h-4 w-4 shrink-0 text-amber-500" />
              <span className="truncate">Admin AI</span>
              <span className="hidden rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700 sm:inline dark:text-amber-300">
                Drag to move
              </span>
            </div>
            <div className="flex items-center gap-1" onPointerDown={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={resetWindow}
                aria-label="Reset window size and position"
                title="Reset size and position"
                className="cursor-pointer rounded-lg p-1.5 text-slate-600 hover:bg-black/10 dark:text-slate-300 dark:hover:bg-white/10"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                title="Close"
                className="cursor-pointer rounded-lg p-1.5 text-slate-600 hover:bg-black/10 dark:text-slate-300 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="min-h-0 flex-1">
            <AdminAiChat tall />
          </div>
          <div
            onPointerDown={startInteraction('resize')}
            title="Drag to resize"
            aria-label="Resize window"
            style={{ touchAction: 'none' }}
            className={`absolute bottom-0 right-0 flex h-9 w-9 items-end justify-end rounded-tl-xl border-l border-t border-amber-500/40 bg-amber-500/20 p-1 text-amber-700 hover:bg-amber-500/35 dark:text-amber-300 ${
              interacting === 'resize' ? 'cursor-nwse-resize bg-amber-500/40' : 'cursor-nwse-resize'
            }`}
          >
            <MoveDiagonal2 className="h-4 w-4" aria-hidden />
          </div>
        </div>
      )}
    </div>
  );
}
