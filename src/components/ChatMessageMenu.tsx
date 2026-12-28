import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { MoreVertical } from 'lucide-react';

export interface ChatMenuItem {
  key: string;
  label: string;
  icon: ReactNode;
  onSelect: () => void;
  tone?: 'default' | 'danger' | 'accent';
}

/**
 * The 3-dot menu on a chat message (tip, pin, delete). Opens in a layer above the chat so it is
 * never cut off by the message list, and flips up near the bottom of the screen.
 */
export function ChatMessageMenu({ items, label }: { items: ChatMenuItem[]; label: string }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  const place = () => {
    if (!btn.current || !menu.current) return;
    const r = btn.current.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight || (r.width === 0 && r.height === 0)) {
      setOpen(false);
      return;
    }
    const m = menu.current.getBoundingClientRect();
    const below = r.bottom + 4;
    const top = below + m.height > window.innerHeight - 8 ? Math.max(8, r.top - m.height - 4) : below;
    const left = Math.min(window.innerWidth - m.width - 8, Math.max(8, r.right - m.width));
    setPos({ top, left });
  };

  useLayoutEffect(() => {
    if (open) place();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (menu.current?.contains(t) || btn.current?.contains(t)) return;
      setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    // The chat keeps scrolling as new lines arrive, so the menu follows its button instead of closing.
    const follow = () => place();
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', key);
    window.addEventListener('resize', follow);
    document.addEventListener('scroll', follow, true);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', key);
      window.removeEventListener('resize', follow);
      document.removeEventListener('scroll', follow, true);
    };
  }, [open]);

  if (items.length === 0) return null;

  return (
    <>
      <button
        ref={btn}
        type="button"
        onClick={() => {
          setPos(null);
          setOpen((o) => !o);
        }}
        className={`rounded p-0.5 cursor-pointer text-slate-400 hover:bg-slate-200/70 hover:text-slate-800 dark:hover:bg-white/[0.08] dark:hover:text-white ${open ? 'bg-slate-200/70 text-slate-800 dark:bg-white/[0.08] dark:text-white' : ''}`}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        title="More"
        data-testid="chat-message-menu"
      >
        <MoreVertical className="h-3.5 w-3.5" />
      </button>
      {open &&
        createPortal(
          <div
            ref={menu}
            role="menu"
            style={{ position: 'fixed', top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
            className="z-[120] min-w-[150px] overflow-hidden rounded-xl border border-slate-200 bg-white p-1 text-xs shadow-xl dark:border-[var(--hd-line)] dark:bg-night-900"
          >
            {items.map((it) => (
              <button
                key={it.key}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  it.onSelect();
                }}
                className={`flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left font-medium hover:bg-slate-100 dark:hover:bg-white/[0.06] ${
                  it.tone === 'danger'
                    ? 'text-red-600 dark:text-red-400'
                    : it.tone === 'accent'
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-slate-800 dark:text-mist-100'
                }`}
              >
                <span className="shrink-0" aria-hidden="true">
                  {it.icon}
                </span>
                {it.label}
              </button>
            ))}
          </div>,
          document.body
        )}
    </>
  );
}
