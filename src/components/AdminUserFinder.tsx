import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, UserRound } from 'lucide-react';
import type { AdminUserRow } from '../types';
import { PlayerAvatar } from './PlayerAvatar';

interface Props {
  users: AdminUserRow[];
  onOpen: (userId: string) => void;
}

/** Search any player from any admin tab; press "/" or Ctrl/Cmd+K to focus. Enter opens the first match. */
export function AdminUserFinder({ users, onOpen }: Props) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^@/, '');
    if (!q) return [];
    const scored: { u: AdminUserRow; score: number }[] = [];
    for (const u of users) {
      const name = u.username.toLowerCase();
      const email = u.email.toLowerCase();
      let score = -1;
      if (name === q) score = 0;
      else if (name.startsWith(q)) score = 1;
      else if (name.includes(q)) score = 2;
      else if (email.startsWith(q)) score = 3;
      else if (email.includes(q) || u.id.toLowerCase().includes(q)) score = 4;
      if (score >= 0) scored.push({ u, score });
    }
    scored.sort((a, b) => a.score - b.score || a.u.username.localeCompare(b.u.username));
    return scored.slice(0, 8).map((s) => s.u);
  }, [query, users]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement | null)?.isContentEditable;
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    const onClick = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onClick);
    };
  }, []);

  const choose = (u: AdminUserRow) => {
    onOpen(u.id);
    setQuery('');
    setOpen(false);
    inputRef.current?.blur();
  };

  return (
    <div ref={boxRef} className="relative min-w-[11rem] flex-1 sm:max-w-xs" data-testid="admin-user-finder">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((a) => Math.min(results.length - 1, a + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(0, a - 1));
          } else if (e.key === 'Enter' && results[active]) {
            e.preventDefault();
            choose(results[active]);
          } else if (e.key === 'Escape') {
            setOpen(false);
            inputRef.current?.blur();
          }
        }}
        placeholder="Find player…  ( / )"
        aria-label="Find player"
        className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-night-950 dark:text-white"
      />
      {open && query.trim() && (
        <div data-motion="drop" className="absolute left-0 right-0 top-full z-40 mt-1 max-h-80 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-2xl dark:border-slate-700 dark:bg-night-900">
          {results.length === 0 ? (
            <div className="flex items-center gap-2 px-3 py-3 text-[11px] text-slate-500">
              <UserRound className="h-3.5 w-3.5" /> No player matches “{query}”.
            </div>
          ) : (
            results.map((u, i) => (
              <button
                key={u.id}
                type="button"
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(u)}
                className={`flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left ${
                  i === active ? 'bg-emerald-500/10' : ''
                }`}
              >
                <PlayerAvatar username={u.username} avatarUrl={u.avatarUrl} size="xs" isAdmin={u.isAdmin} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                    {u.username}
                    {u.suspended && <span className="ml-1 text-rose-500">(suspended)</span>}
                  </div>
                  <div className="truncate text-[10px] text-slate-500">{u.email}</div>
                </div>
                <div className="shrink-0 font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                  ${Number(u.balances?.USDT || 0).toFixed(2)}
                </div>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
