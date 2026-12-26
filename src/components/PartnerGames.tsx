import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Loader2, Star, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { ClientUser } from '../types';

interface PartnerGame {
  portId: string;
  gameId: string;
  name: string;
  image: string;
  category: string;
  provider: string;
  rtp: string;
  featured: boolean;
}

/** Lobby section for games connected through the admin API Port. Renders nothing until the admin switches games on. */
export function PartnerGames({ user, onRequireAuth }: { user: ClientUser | null; onRequireAuth: () => void }) {
  const [games, setGames] = useState<PartnerGame[]>([]);
  const [cat, setCat] = useState('All');
  const [launching, setLaunching] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState<{ game: PartnerGame; url: string; mode: 'iframe' | 'redirect' } | null>(null);

  useEffect(() => {
    let alive = true;
    apiRequest<{ games: PartnerGame[] }>('/api/partner-games')
      .then((d) => {
        if (alive) setGames(d.games);
      })
      .catch(() => {
        /* the section simply stays hidden */
      });
    return () => {
      alive = false;
    };
  }, []);

  const cats = useMemo(() => ['All', ...Array.from(new Set(games.map((g) => g.category))).slice(0, 12)], [games]);
  const featured = useMemo(() => games.filter((g) => g.featured), [games]);
  const shown = useMemo(() => (cat === 'All' ? games : games.filter((g) => g.category === cat)), [games, cat]);

  if (games.length === 0) return null;

  const play = async (g: PartnerGame) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setError('');
    setLaunching(`${g.portId}:${g.gameId}`);
    try {
      const d = await apiRequest<{ url: string; mode: 'iframe' | 'redirect' }>(`/api/partner-games/${encodeURIComponent(g.portId)}/${encodeURIComponent(g.gameId)}/launch`, { method: 'POST' });
      setPlaying({ game: g, url: d.url, mode: d.mode });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The game could not be started.');
    } finally {
      setLaunching(null);
    }
  };

  const tile = (g: PartnerGame, big = false) => {
    const key = `${g.portId}:${g.gameId}`;
    return (
      <button
        key={key}
        type="button"
        onClick={() => void play(g)}
        disabled={launching === key}
        className={`group relative shrink-0 ${big ? 'w-40 sm:w-48' : 'w-full'} text-left rounded-xl overflow-hidden border border-stone-200 dark:border-[var(--hd-line)] bg-white dark:bg-night-900 cursor-pointer transition-transform hover:-translate-y-0.5`}
      >
        <div className="aspect-[4/3] bg-stone-100 dark:bg-night-950 overflow-hidden">
          {g.image ? (
            <img src={g.image} alt={g.name} loading="lazy" referrerPolicy="no-referrer" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-2xl font-black text-amber-500/60">{g.name.slice(0, 1).toUpperCase()}</div>
          )}
        </div>
        {g.featured && (
          <span className="absolute top-1.5 left-1.5 inline-flex items-center gap-1 rounded-full bg-amber-500 text-black text-[9px] font-bold px-1.5 py-0.5">
            <Star className="w-2.5 h-2.5" fill="currentColor" /> Featured
          </span>
        )}
        {launching === key && (
          <span className="absolute inset-0 flex items-center justify-center bg-black/50">
            <Loader2 className="w-5 h-5 animate-spin text-white" />
          </span>
        )}
        <div className="p-2">
          <div className="text-xs font-semibold text-stone-900 dark:text-white truncate">{g.name}</div>
          <div className="text-[10px] text-stone-500 dark:text-slate-400 truncate">
            {g.provider}
            {g.rtp ? ` · ${g.rtp}% RTP` : ''}
          </div>
        </div>
      </button>
    );
  };

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-black tracking-wide text-stone-900 dark:text-white">PARTNER GAMES</h2>
        <div className="flex gap-1.5 overflow-x-auto">
          {cats.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCat(c)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap cursor-pointer border ${cat === c ? 'bg-amber-500 text-black border-amber-500' : 'border-stone-300 dark:border-slate-700 text-stone-600 dark:text-slate-300'}`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>
      {error && <div className="text-xs text-red-600 dark:text-red-400">{error}</div>}
      {cat === 'All' && featured.length > 0 && <div className="flex gap-3 overflow-x-auto pb-1">{featured.map((g) => tile(g, true))}</div>}
      <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-3">{shown.map((g) => tile(g))}</div>

      {playing && (
        <div className="fixed inset-0 z-[100] bg-black/90 flex flex-col">
          <div className="flex items-center justify-between px-3 py-2 bg-night-950 text-white text-sm">
            <span className="font-semibold truncate">{playing.game.name}</span>
            <button type="button" onClick={() => setPlaying(null)} className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer" aria-label="Close game">
              <X className="w-5 h-5" />
            </button>
          </div>
          {playing.mode === 'iframe' ? (
            <iframe
              title={playing.game.name}
              src={playing.url}
              className="flex-1 w-full border-0 bg-black"
              allow="autoplay; fullscreen; clipboard-write; encrypted-media"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="flex-1 flex items-center justify-center">
              <a href={playing.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-amber-500 text-black font-bold">
                <ExternalLink className="w-4 h-4" /> Open {playing.game.name}
              </a>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
