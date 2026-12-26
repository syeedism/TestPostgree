import { useState } from 'react';
import { apiRequest } from '../lib/api';
import { loadBadges, useBadges } from '../lib/badges';

const OPTIONS = [
  ['mod', 'Mod', 'Delete, pin and mute in public chat, and answer personal chats'],
  ['support', 'Support', 'See player details and answer personal chats'],
  ['streamer', 'Streamer', 'Can always go live'],
  ['dev', 'Dev', 'Edit the site look for everyone: colours, fonts, zoom and where any element sits'],
  ['degen', 'DEGEN', 'Can ask HourDrop for a loan of up to $500 from the Loan tab; you approve each one'],
] as const;

/** Admin only: gives or removes a badge together with its powers. */
export function BadgeControls({ userId }: { userId: string }) {
  const badges = useBadges(userId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const flip = async (badge: string, label: string, enabled: boolean, power: string) => {
    const maint = badge === 'degen' ? 'This badge does not get into the site during maintenance.' : 'This badge also gets into the site during maintenance.';
    if (!window.confirm(`${enabled ? 'Give' : 'Remove'} the ${label} badge?\n${power}.\n${maint}`)) return;
    setBusy(true);
    setError('');
    try {
      await apiRequest(`/api/admin/users/${userId}/badges`, { method: 'POST', body: JSON.stringify({ badge, enabled }) });
      await loadBadges();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not change the badge.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
      <span className="text-slate-500">Badges:</span>
      {OPTIONS.map(([badge, label, power]) => {
        const on = badges.includes(badge);
        return (
          <button key={badge} type="button" disabled={busy} title={power} aria-pressed={on} onClick={() => void flip(badge, label, !on, power)} className={`rounded-lg border px-2 py-1 font-semibold cursor-pointer disabled:opacity-50 ${on ? 'border-emerald-500 bg-emerald-600 text-white' : 'border-slate-400/40 text-slate-600 dark:text-slate-300'}`}>
            {on ? '✓ ' : '+ '}{label}
          </button>
        );
      })}
      {error && <span className="text-red-600">{error}</span>}
    </div>
  );
}
