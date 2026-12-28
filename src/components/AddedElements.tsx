import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { UiAddedElement } from '../lib/uiTheme';

/** The anchor used when a new element is placed: the main content column, so it lines up on phone and desktop. */
export const DEFAULT_ANCHOR = 'main[data-hd="main"]';
export const ADDED_ATTR = 'data-hd-added';

/* While the editor is open it shows its unsaved draft here instead of the saved list, and taps select instead of opening links. */
type Preview = { items: UiAddedElement[]; selectedId: string | null } | null;
let preview: Preview = null;
const listeners = new Set<() => void>();
export function setAddedPreview(p: Preview) {
  preview = p;
  for (const l of listeners) l();
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const getPreview = () => preview;

export function anchorRect(item: Pick<UiAddedElement, 'pin' | 'anchor'>): { left: number; top: number } | null {
  if (item.pin === 'screen') return { left: 0, top: 0 };
  try {
    const el = document.querySelector(item.anchor || 'body');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top };
  } catch {
    return null;
  }
}

/** Where the element sits on screen right now, or null when its anchor is not on this page. */
export function placeOf(item: UiAddedElement): { left: number; top: number } | null {
  const a = anchorRect(item);
  if (!a) return null;
  let left = a.left + item.x;
  let top = a.top + item.y;
  if (item.pin === 'screen') {
    left = Math.max(0, Math.min(window.innerWidth - Math.min(item.w, window.innerWidth), left));
    top = Math.max(0, Math.min(window.innerHeight - Math.min(item.h, window.innerHeight), top));
  }
  return { left, top };
}

function Item({ item, editing }: { item: UiAddedElement; editing: boolean }) {
  const style = {
    width: '100%',
    height: '100%',
    fontSize: item.fontSize ? `${item.fontSize}px` : undefined,
    color: item.color,
    background: item.bg,
  } as const;
  if (item.kind === 'image' && !item.src) {
    return <div className="flex h-full w-full items-center justify-center rounded-lg border-2 border-dashed border-violet-300/70 bg-violet-500/10 text-[11px] font-bold text-violet-100">Picture</div>;
  }
  if (item.kind === 'image') {
    const img = <img src={item.src} alt={item.text || ''} draggable={false} className="h-full w-full rounded-lg object-contain" style={{ background: item.bg }} />;
    if (item.href && !editing) {
      return (
        <a href={item.href} target={item.newTab ? '_blank' : undefined} rel="noopener noreferrer" className="block h-full w-full">
          {img}
        </a>
      );
    }
    return img;
  }
  if (item.kind === 'text') {
    return (
      <div className="h-full w-full overflow-hidden whitespace-pre-wrap break-words leading-snug" style={{ ...style, color: item.color || 'var(--color-mist-50, #F1F4FA)' }}>
        {item.text}
      </div>
    );
  }
  const cls =
    item.kind === 'button'
      ? 'flex h-full w-full items-center justify-center overflow-hidden rounded-xl px-3 text-center font-extrabold shadow-lg transition hover:brightness-110'
      : 'flex h-full w-full items-center overflow-hidden font-semibold underline underline-offset-4 hover:brightness-125';
  const look =
    item.kind === 'button'
      ? { ...style, background: item.bg || 'linear-gradient(to bottom, var(--color-amber-300, #FCD34D), var(--color-amber-500, #F59E0B))', color: item.color || '#1C1917' }
      : { ...style, color: item.color || 'var(--color-amber-300, #FCD34D)' };
  if (editing || !item.href) {
    return (
      <div className={cls} style={look}>
        {item.text}
      </div>
    );
  }
  return (
    <a href={item.href} target={item.newTab ? '_blank' : undefined} rel="noopener noreferrer" className={cls} style={look}>
      {item.text}
    </a>
  );
}

/**
 * Buttons, links, text and pictures a DEV added in edit mode, drawn for every player.
 * Each one follows the element it is attached to (or stays on screen), and is hidden on pages where that element is not shown.
 */
export function AddedElements({ items }: { items: UiAddedElement[] | undefined }) {
  const p = useSyncExternalStore(subscribe, getPreview, getPreview);
  const list = p ? p.items : items ?? [];
  const editing = !!p;
  const refs = useRef(new Map<string, HTMLDivElement>());
  const listRef = useRef(list);
  listRef.current = list;

  useEffect(() => {
    if (!list.length) return;
    let raf = 0;
    const tick = () => {
      for (const item of listRef.current) {
        const el = refs.current.get(item.id);
        if (!el) continue;
        const at = placeOf(item);
        if (!at) {
          el.style.display = 'none';
          continue;
        }
        el.style.display = '';
        el.style.transform = `translate(${Math.round(at.left)}px, ${Math.round(at.top)}px)`;
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [list.length]);

  if (!list.length) return null;
  return (
    <>
      {list.map((item) => (
        <div
          key={item.id}
          ref={(el) => {
            if (el) refs.current.set(item.id, el);
            else refs.current.delete(item.id);
          }}
          {...{ [ADDED_ATTR]: item.id }}
          data-testid={`added-${item.kind}`}
          className={`fixed left-0 top-0 ${item.pin === 'screen' ? 'z-[45]' : 'z-[35]'} ${editing ? 'cursor-pointer' : ''}`}
          style={{ width: item.w, height: item.h, display: 'none' }}
        >
          <Item item={item} editing={editing} />
        </div>
      ))}
    </>
  );
}
