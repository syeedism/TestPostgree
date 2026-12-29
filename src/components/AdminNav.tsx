import type { ComponentType } from 'react';

export type AdminNavIcon = ComponentType<{ className?: string }>;

export interface AdminNavItem<T extends string = string> {
  id: T;
  label: string;
  icon: AdminNavIcon;
  /** Small number shown beside the label (pending items, unread chats...). */
  count?: number;
  /** Shorter label for the narrow phone rail. */
  short?: string;
  /** When true the count is drawn in gold, as something that needs attention. */
  alert?: boolean;
}

/**
 * Admin console sidebar: the main sections.
 * Phones get a slim sticky icon rail with tiny labels; wider screens get a labelled list.
 */
export function AdminSidebar<T extends string>({
  items,
  active,
  onSelect,
}: {
  items: AdminNavItem<T>[];
  active: T;
  onSelect: (id: T) => void;
}) {
  return (
    <aside
      data-testid="admin-sidebar"
      className="sticky top-[64px] sm:top-[76px] z-20 shrink-0 w-[64px] md:w-48 self-start max-h-[calc(100dvh-170px)] lg:max-h-[calc(100dvh-96px)] overflow-y-auto [scrollbar-width:none] rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white/95 dark:bg-night-900/95 backdrop-blur-md p-1 md:p-1.5 shadow-lg shadow-black/10 dark:shadow-black/30"
    >
      <nav className="flex flex-col gap-1">
        {items.map((it) => {
          const Icon = it.icon;
          const isActive = it.id === active;
          return (
            <button
              key={it.id}
              type="button"
              onClick={() => onSelect(it.id)}
              title={it.label}
              aria-current={isActive ? 'page' : undefined}
              className={`group relative flex flex-col md:flex-row items-center md:gap-2.5 gap-0.5 rounded-xl px-0.5 md:px-2.5 py-1.5 md:py-2 text-center md:text-left cursor-pointer transition-colors ${
                isActive
                  ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/40'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-night-850 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isActive && (
                <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-amber-500 hidden md:block" />
              )}
              <span className="relative inline-flex">
                <Icon className="w-4 h-4 md:w-[18px] md:h-[18px] shrink-0" />
                {typeof it.count === 'number' && it.count > 0 && (
                  <span
                    className={`md:hidden absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-bold leading-4 text-center ${
                      it.alert ? 'bg-amber-500 text-slate-950' : 'bg-slate-200 dark:bg-night-750 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {it.count > 99 ? '99+' : it.count}
                  </span>
                )}
              </span>
              <span className="md:hidden text-[9px] font-semibold leading-[1.1] max-w-full break-words">
                {it.short ?? it.label}
              </span>
              <span className="hidden md:block text-xs font-semibold leading-tight flex-1 truncate">{it.label}</span>
              {typeof it.count === 'number' && it.count > 0 && (
                <span
                  className={`hidden md:inline-block shrink-0 min-w-[20px] px-1.5 py-0.5 rounded-full text-[10px] font-bold text-center ${
                    it.alert ? 'bg-amber-500 text-slate-950' : 'bg-slate-100 dark:bg-night-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {it.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </aside>
  );
}

/** A grid of small icon tiles, one per option inside a section. */
export function AdminTileGrid<T extends string>({
  tiles,
  active,
  onSelect,
  compact = false,
}: {
  tiles: AdminNavItem<T>[];
  active?: T | null;
  onSelect: (id: T) => void;
  /** Smaller tiles, used for the options inside an option (Site & CMS parts). */
  compact?: boolean;
}) {
  return (
    <div
      data-testid="admin-tile-grid"
      className={`grid gap-1.5 sm:gap-2 ${
        compact
          ? 'grid-cols-[repeat(auto-fill,minmax(68px,1fr))] sm:grid-cols-[repeat(auto-fill,minmax(88px,1fr))]'
          : 'grid-cols-[repeat(auto-fill,minmax(62px,1fr))] sm:grid-cols-[repeat(auto-fill,minmax(96px,1fr))]'
      }`}
    >
      {tiles.map((t) => {
        const Icon = t.icon;
        const isActive = active === t.id;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => onSelect(t.id)}
            title={t.label}
            aria-pressed={isActive}
            className={`relative flex flex-col items-center justify-start gap-1.5 rounded-xl border text-center cursor-pointer transition-all ${
              compact ? 'px-1 py-2' : 'px-1 py-2 sm:px-1.5 sm:py-3'
            } ${
              isActive
                ? 'border-amber-500/60 bg-amber-500/10 shadow-[0_0_0_1px_rgba(229,161,58,0.25)]'
                : 'border-slate-200 dark:border-slate-800/80 bg-white dark:bg-night-900 hover:border-amber-500/40 hover:bg-slate-50 dark:hover:bg-night-850'
            }`}
          >
            <span
              className={`inline-flex items-center justify-center rounded-lg ${
                compact ? 'w-7 h-7' : 'w-7 h-7 sm:w-9 sm:h-9'
              } ${
                isActive
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-100 dark:bg-night-800 text-amber-600 dark:text-amber-300'
              }`}
            >
              <Icon className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4 sm:w-[18px] sm:h-[18px]'} />
            </span>
            <span
              className={`font-semibold leading-tight line-clamp-2 ${
                compact ? 'text-[9.5px] sm:text-[10.5px]' : 'text-[9.5px] sm:text-[11px]'
              } ${isActive ? 'text-amber-800 dark:text-amber-200' : 'text-slate-700 dark:text-slate-300'}`}
            >
              {t.label}
            </span>
            {typeof t.count === 'number' && t.count > 0 && (
              <span
                className={`absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-bold leading-4 ${
                  t.alert ? 'bg-amber-500 text-slate-950' : 'bg-slate-200 dark:bg-night-750 text-slate-700 dark:text-slate-200'
                }`}
              >
                {t.count > 999 ? '999+' : t.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
