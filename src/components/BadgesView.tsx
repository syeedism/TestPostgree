import { useEffect, useState } from 'react';
import { AlertTriangle, BadgeCheck, Crown, Shield, Sparkles, Tag } from 'lucide-react';
import type { ClientUser } from '../types';
import { apiRequest } from '../lib/api';
import { useBadgeCatalog, type ResolvedBadge } from '../lib/badgeInfo';
import { getUserVipTierId } from './VipBadge';
import { BadgeEmblem } from './BadgeEmblem';

const SECTIONS: { key: string; title: string; note: string; Icon: typeof Crown; pick: (b: ResolvedBadge) => boolean }[] = [
  { key: 'vip', title: 'VIP club', note: 'Earned by wagering. Each level replaces the one before.', Icon: Crown, pick: (b) => !b.warning && b.group === 'vip' },
  { key: 'staff', title: 'Staff badges', note: 'Given by the admin. These come with powers on the site.', Icon: Shield, pick: (b) => !b.warning && b.group === 'staff' },
  { key: 'title', title: 'Special badges', note: 'Given by the admin.', Icon: Sparkles, pick: (b) => !b.warning && (b.group === 'title' || b.group === 'auto') },
  { key: 'warning', title: 'Warning badges', note: 'Given by the admin so other players are aware. Players cannot hide them.', Icon: AlertTriangle, pick: (b) => b.warning },
];

function BadgeCard({ badge, held }: { badge: ResolvedBadge; held: boolean }) {
  return (
    <article
      data-testid={`badge-card-${badge.id}`}
      className={`relative flex gap-3 rounded-2xl border p-3.5 ${
        badge.warning
          ? 'border-red-500/60 bg-gradient-to-br from-red-500/15 to-red-950/10 shadow-[0_0_0_1px_rgba(239,68,68,0.25)]'
          : 'border-[var(--hd-line)] bg-[color-mix(in_srgb,var(--valence-surface)_85%,transparent)]'
      }`}
      style={badge.warning ? undefined : { backgroundImage: `radial-gradient(120% 100% at 0% 0%, ${badge.color}26, transparent 60%)` }}
    >
      <BadgeEmblem badge={badge} size={52} />
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <h3 className="font-display text-[15px] font-extrabold tracking-wide" style={{ color: badge.warning ? '#FCA5A5' : badge.color }}>
            {badge.name}
          </h3>
          {held && (
            <span className="inline-flex items-center gap-0.5 rounded-full border border-emerald-500/50 bg-emerald-500/15 px-1.5 py-px text-[9.5px] font-bold text-emerald-600 dark:text-emerald-300">
              <BadgeCheck className="h-3 w-3" aria-hidden="true" /> You have it
            </span>
          )}
          {badge.group === 'auto' && <span className="rounded-full border border-white/15 px-1.5 py-px text-[9.5px] font-semibold text-stone-500 dark:text-stone-400">Automatic</span>}
        </div>
        <p className="text-[12px] text-stone-600 dark:text-stone-300">{badge.meaning}</p>
        <dl className="space-y-1 text-[11.5px] leading-snug">
          <div>
            <dt className="inline font-bold text-stone-800 dark:text-white">Perks: </dt>
            <dd className="inline text-stone-600 dark:text-stone-400">{badge.perks}</dd>
          </div>
          {badge.restrictions && (
            <div>
              <dt className="inline font-bold text-red-600 dark:text-red-300">Limits: </dt>
              <dd className="inline text-stone-600 dark:text-stone-400">{badge.restrictions}</dd>
            </div>
          )}
          <div>
            <dt className="inline font-bold text-stone-800 dark:text-white">How to get it: </dt>
            <dd className="inline text-stone-600 dark:text-stone-400">{badge.requirements}</dd>
          </div>
        </dl>
      </div>
    </article>
  );
}

/** My badges: the badges this player has, then every badge with its logo, perks and how to get it. */
export function BadgesView({ user, onRequireAuth }: { user: ClientUser | null; onRequireAuth: () => void }) {
  const catalog = useBadgeCatalog();
  const [mine, setMine] = useState<string[]>([]);
  const vip = getUserVipTierId(user);

  useEffect(() => {
    if (!user) return setMine([]);
    let alive = true;
    const load = () =>
      apiRequest<{ badges: string[] }>(`/api/players/${encodeURIComponent(user.id)}`)
        .then((r) => alive && setMine(r.badges ?? []))
        .catch(() => undefined);
    void load();
    window.addEventListener('badges:update', load);
    return () => {
      alive = false;
      window.removeEventListener('badges:update', load);
    };
  }, [user?.id, user?.hasDeposited]);

  const heldIds = new Set([...mine, ...(vip ? [`vip_${vip}`] : [])]);
  const held = catalog.filter((b) => heldIds.has(b.id));

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-1 pb-10" data-testid="badges-view">
      <header className="relative overflow-hidden rounded-3xl border border-amber-500/35 bg-gradient-to-br from-amber-500/15 via-fuchsia-500/10 to-cyan-500/10 p-5">
        <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-amber-600 dark:text-amber-300">
          <Tag className="h-3.5 w-3.5" aria-hidden="true" /> HourDrop badges
        </div>
        <h1 className="mt-1 font-display text-2xl font-extrabold text-stone-900 dark:text-white">My badges</h1>
        <p className="mt-1 max-w-xl text-[12.5px] text-stone-600 dark:text-stone-300">
          Badges show next to your name in chat. In chat only the icon shows, so each one has its own picture. Tap an icon in chat to see its name.
        </p>
        <div className="mt-4">
          {!user ? (
            <button type="button" onClick={onRequireAuth} className="hd-cta h-10 px-4 text-sm">
              Sign in to see your badges
            </button>
          ) : held.length ? (
            <div className="flex flex-wrap gap-3" data-testid="my-badges">
              {held.map((b) => (
                <div key={b.id} className="flex w-[4.6rem] flex-col items-center gap-1 text-center">
                  <BadgeEmblem badge={b} size={46} />
                  <span className="text-[10px] font-extrabold leading-tight" style={{ color: b.warning ? '#FCA5A5' : b.color }}>
                    {b.name}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[12.5px] font-semibold text-stone-700 dark:text-stone-200">You have no badges yet. See below how to get them.</p>
          )}
        </div>
      </header>

      {SECTIONS.map((sec) => {
        const list = catalog.filter(sec.pick);
        if (!list.length) return null;
        const warn = sec.key === 'warning';
        return (
          <section key={sec.key} aria-labelledby={`badges-${sec.key}`} className={warn ? 'rounded-3xl border border-red-500/40 bg-red-500/[0.06] p-3' : ''}>
            <div className="mb-2.5 flex items-end justify-between gap-2 px-1">
              <div>
                <h2 id={`badges-${sec.key}`} className={`flex items-center gap-1.5 font-display text-base font-extrabold ${warn ? 'text-red-600 dark:text-red-300' : 'text-stone-900 dark:text-white'}`}>
                  <sec.Icon className="h-4 w-4" aria-hidden="true" /> {sec.title}
                </h2>
                <p className="text-[11px] text-stone-500 dark:text-stone-400">{sec.note}</p>
              </div>
              <span className="text-[11px] font-bold text-stone-500">{list.length}</span>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {list.map((b) => (
                <BadgeCard key={b.id} badge={b} held={heldIds.has(b.id)} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
