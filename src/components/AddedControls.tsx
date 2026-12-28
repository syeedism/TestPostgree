import { Crosshair, Image as ImageIcon, Link2, MousePointerClick, Trash2, Type } from 'lucide-react';
import { safeHref, safeImageSrc, UI_ADDED_TEXT_MAX, UI_MAX_ADDED, type UiAddedElement, type UiAddedKind } from '../lib/uiTheme';

export const KIND_LABEL: Record<UiAddedKind, string> = { button: 'Button', link: 'Link', text: 'Text', image: 'Picture' };
const KIND_ICON = { button: MousePointerClick, link: Link2, text: Type, image: ImageIcon } as const;

const field = 'w-full rounded-lg border border-white/15 bg-black/30 px-2.5 py-2 text-xs text-mist-50 outline-none focus:border-violet-400';
const label = 'mb-1 block text-[11px] font-semibold uppercase tracking-wider text-stone-400';

/** The "Add new" tab: make a button, link, text or picture, and edit the one chosen. */
export function AddedControls({
  items,
  selectedId,
  onAdd,
  onSelect,
  onUpdate,
  onDelete,
  onPinChange,
  onAttach,
}: {
  items: UiAddedElement[];
  selectedId: string | null;
  onAdd: (kind: UiAddedKind) => void;
  onSelect: (id: string | null) => void;
  onUpdate: (id: string, patch: Partial<UiAddedElement>) => void;
  onDelete: (id: string) => void;
  onPinChange: (id: string, pin: 'page' | 'screen') => void;
  onAttach: (id: string) => void;
}) {
  const current = items.find((i) => i.id === selectedId) ?? null;
  const full = items.length >= UI_MAX_ADDED;
  return (
    <div className="space-y-3" data-testid="added-controls">
      <div>
        <div className={label}>Add to the page</div>
        <div className="grid grid-cols-4 gap-1.5">
          {(Object.keys(KIND_LABEL) as UiAddedKind[]).map((k) => {
            const Icon = KIND_ICON[k];
            return (
              <button
                key={k}
                type="button"
                disabled={full}
                data-testid={`add-${k}`}
                onClick={() => onAdd(k)}
                className="flex flex-col items-center gap-1 rounded-lg border border-violet-400/40 bg-violet-500/10 py-2 text-[11px] font-bold text-violet-100 cursor-pointer hover:bg-violet-500/25 disabled:opacity-40"
              >
                <Icon className="h-4 w-4" />
                {KIND_LABEL[k]}
              </button>
            );
          })}
        </div>
        <p className="mt-1 text-[10px] text-stone-500">It shows in the middle of the screen. Drag it where you want it, and drag the round corner to resize it.</p>
      </div>

      {current && (
        <div className="space-y-2.5 rounded-xl border border-white/10 bg-black/20 p-3" data-testid="added-form">
          <div className="text-xs font-extrabold">{KIND_LABEL[current.kind]}</div>
          {current.kind !== 'image' ? (
            <div>
              <label className={label} htmlFor="hd-added-text">Words</label>
              <textarea
                id="hd-added-text"
                rows={current.kind === 'text' ? 3 : 1}
                maxLength={UI_ADDED_TEXT_MAX}
                value={current.text ?? ''}
                onChange={(e) => onUpdate(current.id, { text: e.target.value })}
                className={`${field} resize-none`}
              />
              {!current.text?.trim() && <p className="mt-1 text-[10px] text-amber-300">Add some words, or it will not be saved.</p>}
            </div>
          ) : (
            <>
              <div>
                <label className={label} htmlFor="hd-added-src">Picture address</label>
                <input id="hd-added-src" value={current.src ?? ''} placeholder="https://…" onChange={(e) => onUpdate(current.id, { src: e.target.value })} className={field} />
                {!safeImageSrc(current.src) && <p className="mt-1 text-[10px] text-amber-300">Use an https:// picture address, or it will not be saved.</p>}
              </div>
              <div>
                <label className={label} htmlFor="hd-added-alt">Description (for screen readers)</label>
                <input id="hd-added-alt" value={current.text ?? ''} maxLength={UI_ADDED_TEXT_MAX} onChange={(e) => onUpdate(current.id, { text: e.target.value })} className={field} />
              </div>
            </>
          )}
          {current.kind !== 'text' && (
            <div>
              <label className={label} htmlFor="hd-added-href">Opens{current.kind === 'image' ? ' (optional)' : ''}</label>
              <input id="hd-added-href" value={current.href ?? ''} placeholder="https://… or /page" onChange={(e) => onUpdate(current.id, { href: e.target.value })} className={field} />
              {current.href && !safeHref(current.href) && <p className="mt-1 text-[10px] text-amber-300">Use an https:// address or a path on this site starting with /.</p>}
              {!current.href && current.kind !== 'image' && <p className="mt-1 text-[10px] text-stone-500">Without an address it shows but does nothing when tapped.</p>}
              <label className="mt-1.5 flex items-center gap-2 text-[11px] text-stone-300">
                <input type="checkbox" checked={!!current.newTab} onChange={(e) => onUpdate(current.id, { newTab: e.target.checked })} className="accent-violet-500" />
                Open in a new tab
              </label>
            </div>
          )}
          {current.kind !== 'image' && (
            <div>
              <label className={label} htmlFor="hd-added-size">Text size {current.fontSize ?? 14}px</label>
              <input id="hd-added-size" type="range" min={8} max={48} value={current.fontSize ?? 14} onChange={(e) => onUpdate(current.id, { fontSize: Number(e.target.value) })} className="w-full accent-violet-500" />
            </div>
          )}
          <div className="flex gap-3">
            {current.kind !== 'image' && (
              <label className="flex items-center gap-2 text-[11px] text-stone-300">
                <input type="color" value={current.color ?? (current.kind === 'button' ? '#1C1917' : current.kind === 'text' ? '#F1F4FA' : '#FCD34D')} onChange={(e) => onUpdate(current.id, { color: e.target.value })} className="h-8 w-10 cursor-pointer rounded border border-white/15 bg-transparent p-0.5" />
                Text
              </label>
            )}
            <label className="flex items-center gap-2 text-[11px] text-stone-300">
              <input type="color" value={current.bg ?? '#F59E0B'} onChange={(e) => onUpdate(current.id, { bg: e.target.value })} className="h-8 w-10 cursor-pointer rounded border border-white/15 bg-transparent p-0.5" />
              Background
            </label>
            {(current.color || current.bg) && (
              <button type="button" onClick={() => onUpdate(current.id, { color: undefined, bg: undefined })} className="text-[10px] text-stone-400 underline cursor-pointer">
                default colors
              </button>
            )}
          </div>
          <div>
            <div className={label}>Stays</div>
            <div className="grid grid-cols-2 gap-1 rounded-lg border border-white/10 bg-black/30 p-1">
              {([['page', 'On the page'], ['screen', 'On the screen']] as const).map(([v, t]) => (
                <button key={v} type="button" onClick={() => onPinChange(current.id, v)} className={`rounded-md py-1.5 text-[11px] font-semibold cursor-pointer ${current.pin === v ? 'bg-violet-500 text-white' : 'text-stone-300'}`}>
                  {t}
                </button>
              ))}
            </div>
            <p className="mt-1 text-[10px] text-stone-500">
              {current.pin === 'screen' ? 'Stays in the same spot while players scroll, on every page.' : 'Scrolls with the page and shows only where the element it is attached to shows.'}
            </p>
            {current.pin === 'page' && (
              <button type="button" onClick={() => onAttach(current.id)} className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-2.5 py-1.5 text-[11px] font-semibold text-stone-200 cursor-pointer hover:bg-white/10">
                <Crosshair className="h-3.5 w-3.5" /> Attach to another element
              </button>
            )}
          </div>
          <button type="button" onClick={() => onDelete(current.id)} className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-rose-300 underline cursor-pointer">
            <Trash2 className="h-3 w-3" /> Delete this {KIND_LABEL[current.kind].toLowerCase()}
          </button>
        </div>
      )}

      {items.length > 0 && (
        <div>
          <div className={label}>Added ({items.length})</div>
          <ul className="max-h-40 space-y-1 overflow-y-auto">
            {items.map((i) => (
              <li key={i.id} className={`flex items-center gap-2 rounded-lg border px-2 py-1 ${i.id === selectedId ? 'border-violet-400/60' : 'border-white/10'}`}>
                <button type="button" onClick={() => onSelect(i.id)} className="min-w-0 flex-1 truncate text-left text-[11px] text-stone-200 cursor-pointer">
                  <span className="font-bold">{KIND_LABEL[i.kind]}</span> · {i.kind === 'image' ? i.src || 'no picture yet' : i.text || 'no words yet'}
                </button>
                <button type="button" onClick={() => onDelete(i.id)} className="shrink-0 rounded p-1 text-stone-400 hover:bg-white/10 cursor-pointer" aria-label="Delete">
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
