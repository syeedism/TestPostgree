import { useState } from 'react';
import { AlertTriangle, Save } from 'lucide-react';
import { BADGE_CATALOG, BADGE_TEXT_LIMITS, type BadgeInfoOverride } from '../lib/badgeCatalog';
import { saveBadgeInfo, useBadgeCatalog, useBadgeInfoRaw, type ResolvedBadge } from '../lib/badgeInfo';
import { BadgeEmblem } from './BadgeEmblem';

const GROUP_LABEL: Record<string, string> = { vip: 'VIP club', staff: 'Staff', title: 'Special', auto: 'Automatic', warning: 'Warning' };

function BadgeEditor({ badge, saved }: { badge: ResolvedBadge; saved: BadgeInfoOverride | undefined }) {
  const def = BADGE_CATALOG.find((b) => b.id === badge.id)!;
  const [draft, setDraft] = useState<BadgeInfoOverride>(() => ({
    name: saved?.name ?? '',
    perks: saved?.perks ?? '',
    restrictions: saved?.restrictions ?? '',
    requirements: saved?.requirements ?? '',
    warning: badge.warning,
    reviewWithdrawals: badge.reviewWithdrawals,
  }));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const canReview = def.group !== 'vip' && def.group !== 'auto';

  const field = (key: 'name' | 'perks' | 'restrictions' | 'requirements', label: string, placeholder: string, rows = 2) => (
    <label className="block space-y-1">
      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">{label}</span>
      {rows === 1 ? (
        <input
          value={draft[key] ?? ''}
          maxLength={BADGE_TEXT_LIMITS[key]}
          placeholder={placeholder}
          onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-night-900"
        />
      ) : (
        <textarea
          value={draft[key] ?? ''}
          rows={rows}
          maxLength={BADGE_TEXT_LIMITS[key]}
          placeholder={placeholder}
          onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-night-900"
        />
      )}
    </label>
  );

  const save = async () => {
    if (draft.reviewWithdrawals && !badge.reviewWithdrawals && !window.confirm(`Turn on withdrawal review for ${badge.name}?\nAutomatic withdrawal will not pay players with this badge. Their requests wait for you in Requests, as manual ones do now.`)) return;
    setBusy(true);
    setNote('');
    try {
      await saveBadgeInfo(badge.id, draft);
      setNote('Saved');
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-testid={`admin-badge-${badge.id}`}
      className={`rounded-xl border p-3 space-y-2.5 ${draft.warning ? 'border-red-500/60 bg-red-500/5' : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-night-900'}`}
    >
      <div className="flex items-center gap-2.5">
        <BadgeEmblem badge={{ ...badge, warning: Boolean(draft.warning) }} size={36} />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-extrabold" style={{ color: draft.warning ? '#F87171' : badge.color }}>{badge.name}</div>
          <div className="text-[11px] text-slate-500">{GROUP_LABEL[def.group]} · {def.meaning}</div>
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {field('name', 'Name shown', def.name, 1)}
        {field('requirements', 'How to get it', def.requirements)}
        {field('perks', 'Perks (facilities)', def.perks)}
        {field('restrictions', 'Limits (de-facilities)', 'None yet')}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11.5px]">
        <label className="inline-flex items-center gap-1.5 cursor-pointer">
          <input type="checkbox" checked={Boolean(draft.warning)} onChange={(e) => setDraft((d) => ({ ...d, warning: e.target.checked }))} />
          <AlertTriangle className="h-3.5 w-3.5 text-red-500" aria-hidden="true" /> Warning badge (red frame)
        </label>
        {canReview && (
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={Boolean(draft.reviewWithdrawals)} onChange={(e) => setDraft((d) => ({ ...d, reviewWithdrawals: e.target.checked }))} />
            Withdrawals wait for my review (never paid automatically)
          </label>
        )}
        <button type="button" disabled={busy} onClick={() => void save()} className="ml-auto inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white cursor-pointer disabled:opacity-50">
          <Save className="h-3.5 w-3.5" aria-hidden="true" /> Save
        </button>
        {note && <span className={note === 'Saved' ? 'text-emerald-600' : 'text-red-600'}>{note}</span>}
      </div>
    </div>
  );
}

/** Admin > Badges: the words on the My badges page for every badge, plus the switches. Everything starts off. */
export function AdminBadgesPanel() {
  const catalog = useBadgeCatalog();
  const raw = useBadgeInfoRaw();
  return (
    <div className="space-y-3" data-testid="admin-badges-panel">
      <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
        Write each badge's perks, limits and how to get it. Empty boxes show the default text. The texts are only words on the My badges page; they do not
        change what a badge can do. The withdrawal review switch is the only setting that acts, and every one starts off. Give or remove badges from a
        player's details in Users or from their player card.
      </div>
      {catalog.map((b) => (
        <BadgeEditor key={`${b.id}-${JSON.stringify(raw[b.id] ?? {})}`} badge={b} saved={raw[b.id]} />
      ))}
    </div>
  );
}
