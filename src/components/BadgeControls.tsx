import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import { loadBadges } from '../lib/badges';
import { useBadgeCatalog } from '../lib/badgeInfo';
import { BadgeEmblem } from './BadgeEmblem';

/** What each power badge does. These five change what the player can do; the rest are names only. */
const POWERS: Record<string, string> = {
  mod: 'Delete, pin and mute in public chat, and answer personal chats',
  support: 'See player details and answer personal chats',
  streamer: 'Can always go live',
  dev: 'Edit the site look for everyone: colours, fonts, zoom and where any element sits',
  degen: 'Can ask HourDrop for a loan of up to $500 from the Loan tab; you approve each one',
};
const MAINTENANCE = new Set(['mod', 'support', 'streamer', 'dev']);

/** Admin only: gives or removes a badge. VIP levels are set in the VIP tab. */
export function BadgeControls({ userId }: { userId: string }) {
  const catalog = useBadgeCatalog().filter((b) => b.group !== 'vip');
  const [held, setHeld] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      setHeld((await apiRequest<{ badges: string[] }>(`/api/players/${encodeURIComponent(userId)}`)).badges ?? []);
    } catch {
      setHeld([]);
    }
  }, [userId]);
  useEffect(() => void refresh(), [refresh]);

  const flip = async (badge: string, label: string, enabled: boolean) => {
    const power = POWERS[badge];
    const lines = [
      `${enabled ? 'Give' : 'Remove'} the ${label} badge?`,
      power ? `${power}.` : badge === 'nodepo' ? (enabled ? 'It shows again while the player has no deposit.' : 'It stays off for this player, even before a deposit.') : 'This badge is a name only. It does not change what the player can do.',
      MAINTENANCE.has(badge) ? 'This badge also gets into the site during maintenance.' : 'This badge does not get into the site during maintenance.',
    ];
    if (!window.confirm(lines.join('\n'))) return;
    setBusy(true);
    setError('');
    try {
      await apiRequest(`/api/admin/users/${userId}/badges`, { method: 'POST', body: JSON.stringify({ badge, enabled }) });
      await Promise.all([loadBadges(), refresh()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not change the badge.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]" data-testid="badge-controls">
      <span className="text-slate-500">Badges:</span>
      {catalog.map((b) => {
        const on = Boolean(held?.includes(b.id));
        return (
          <button
            key={b.id}
            type="button"
            disabled={busy || held === null}
            title={POWERS[b.id] ?? b.meaning}
            aria-pressed={on}
            onClick={() => void flip(b.id, b.name, !on)}
            className={`inline-flex items-center gap-1 rounded-lg border py-0.5 pl-0.5 pr-2 font-semibold cursor-pointer disabled:opacity-50 ${
              on ? (b.warning ? 'border-red-500 bg-red-600 text-white' : 'border-emerald-500 bg-emerald-600 text-white') : 'border-slate-400/40 text-slate-600 dark:text-slate-300'
            }`}
          >
            <BadgeEmblem badge={b} size={16} />
            {on ? '✓ ' : '+ '}
            {b.name}
            {b.group === 'auto' && <span className="opacity-70">(auto)</span>}
          </button>
        );
      })}
      {error && <span className="text-red-600">{error}</span>}
    </div>
  );
}
