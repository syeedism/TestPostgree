import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from './api';

export type MyGames = { favorites: string[]; recent: string[] };

/**
 * The signed-in player's favorite games and recently played games.
 * `refreshKey` changes (for example the player's balance) reload the recent list after a round.
 */
export function useMyGames(userId: string | null | undefined, refreshKey?: unknown) {
  const [data, setData] = useState<MyGames>({ favorites: [], recent: [] });

  const load = useCallback(async () => {
    if (!userId) {
      setData({ favorites: [], recent: [] });
      return;
    }
    try {
      setData(await apiRequest<MyGames>('/api/me/games'));
    } catch {
      /* keep what we have */
    }
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  useEffect(() => {
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [load]);

  const toggleFavorite = useCallback(
    async (game: string) => {
      if (!userId) return;
      const on = !data.favorites.includes(game);
      // Show the change at once, then keep the server's answer.
      setData((d) => ({ ...d, favorites: on ? [game, ...d.favorites] : d.favorites.filter((g) => g !== game) }));
      try {
        const res = await apiRequest<{ favorites: string[] }>('/api/me/favorites', { method: 'POST', body: JSON.stringify({ game, on }) });
        setData((d) => ({ ...d, favorites: res.favorites }));
      } catch {
        void load();
      }
    },
    [userId, data.favorites, load]
  );

  return { favorites: data.favorites, recent: data.recent, toggleFavorite };
}
