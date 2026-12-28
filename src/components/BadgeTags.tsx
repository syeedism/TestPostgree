import { isNoDepoOff, useBadges } from '../lib/badges';
import { useBadgeDef } from '../lib/badgeInfo';
import { BadgeEmblem, BadgeIcon } from './BadgeEmblem';

/** A badge with its logo and name, for the player card where there is room. */
function NamedBadge({ id }: { id: string }) {
  const badge = useBadgeDef(id);
  if (!badge) return null;
  return (
    <span
      title={badge.meaning}
      className={`inline-flex shrink-0 items-center gap-1 rounded-md border py-px pl-0.5 pr-1.5 text-[9.5px] font-bold ${badge.warning ? 'border-red-500/70 bg-red-500/15 text-red-600 dark:text-red-300' : 'border-white/15 bg-black/5 dark:bg-white/5'}`}
      style={badge.warning ? undefined : { color: badge.color }}
    >
      <BadgeEmblem badge={badge} size={14} />
      {badge.name}
    </span>
  );
}

/** A player's admin-given badges. Icons only (tap for the name) unless withNames is set. */
export function BadgeTags({ userId, withNames = false, size = 16, extra = [] }: { userId: string; withNames?: boolean; size?: number; extra?: string[] }) {
  const listed = useBadges(userId);
  const added = extra.filter((b) => !listed.includes(b) && !(b === 'nodepo' && isNoDepoOff(userId)));
  const badges = added.length ? [...listed, ...added] : listed;
  return (
    <>
      {badges.map((b) => (withNames ? <NamedBadge key={b} id={b} /> : <BadgeIcon key={b} id={b} size={size} />))}
    </>
  );
}
