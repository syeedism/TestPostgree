import { useEffect, useId, useRef, useState, type ComponentType, type SVGProps } from 'react';
import { createPortal } from 'react-dom';
import {
  Award,
  BanknoteX,
  CodeXml,
  Coins,
  Crown,
  Dices,
  Gavel,
  Gem,
  Handshake,
  Headset,
  Hexagon,
  Medal,
  Megaphone,
  Radio,
  Skull,
  Sparkle,
  Star,
  Trophy,
  Wheat,
} from 'lucide-react';
import { useBadgeDef, type ResolvedBadge } from '../lib/badgeInfo';

type IconCmp = ComponentType<SVGProps<SVGSVGElement> & { strokeWidth?: number; size?: number | string }>;

/** A tiara: a lower, rounder crown with a heart in the middle, so QUEEN never looks like KING. */
function QueenCrown({ strokeWidth = 2, ...props }: SVGProps<SVGSVGElement> & { strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M3.5 18.5h17" />
      <path d="M4.5 18.5 3 9.5l4.5 3.5L12 6l4.5 7 4.5-3.5-1.5 9" />
      <circle cx="3" cy="8.2" r="1.1" />
      <circle cx="21" cy="8.2" r="1.1" />
      <circle cx="12" cy="4.6" r="1.1" />
      <path d="M12 16.6s-2-1.2-2-2.5a1 1 0 0 1 2-.4 1 1 0 0 1 2 .4c0 1.3-2 2.5-2 2.5Z" fill="currentColor" strokeWidth={1} />
    </svg>
  );
}

/** An empty wallet with a line through it: no deposit yet. */
function NoDepositWallet({ strokeWidth = 2, ...props }: SVGProps<SVGSVGElement> & { strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M19 7V5a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v3" />
      <path d="M3 6v12a2 2 0 0 0 2 2h13" />
      <path d="M21 12h-3a2 2 0 0 0 0 4h1" />
      <path d="M3 3l18 18" />
    </svg>
  );
}

/** One picture per badge. Each one says the role on its own, because chat shows only the icon. */
export const BADGE_ICONS: Record<string, IconCmp> = {
  vip_bronze: Medal,
  vip_silver: Award,
  vip_gold: Coins,
  vip_platinum: Sparkle,
  vip_diamond: Gem,
  vip_partner: Hexagon,
  vip_legend: Star,
  mod: Gavel,
  support: Headset,
  streamer: Radio,
  dev: CodeXml,
  degen: Dices,
  king: Crown,
  queen: QueenCrown as IconCmp,
  ambassador: Handshake,
  winner: Trophy,
  reporter: Megaphone,
  loser: BanknoteX,
  farmer: Wheat,
  nodepo: NoDepositWallet as IconCmp,
  scammer: Skull,
};

const SHAPES: Record<ResolvedBadge['shape'], string> = {
  coin: 'M20 2a18 18 0 1 0 0.001 0Z',
  shield: 'M20 2 35 7.5V19c0 9-6.5 15.5-15 19C11.5 34.5 5 28 5 19V7.5Z',
  hex: 'M20 2 35.6 11v18L20 38 4.4 29V11Z',
  octagon: 'M13 2h14l11 11v14L27 38H13L2 27V13Z',
};

/** Dark ink on light colours, white on deep ones, so the picture reads at 16px. */
function inkFor(hex: string): string {
  const n = parseInt(hex.replace('#', ''), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#15120B' : '#FFFFFF';
}

/** The badge's logo: its own outline in its own colour with its own picture inside. Warning badges get a red frame. */
export function BadgeEmblem({ badge, size = 40, className = '' }: { badge: ResolvedBadge; size?: number; className?: string }) {
  const gid = useId().replace(/:/g, '');
  const Icon = BADGE_ICONS[badge.id] ?? Star;
  const ink = inkFor(badge.color);
  const small = size <= 20;
  const warn = badge.warning;
  return (
    <span className={`relative inline-flex shrink-0 items-center justify-center ${className}`} style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 40 40" width={size} height={size} className="absolute inset-0 overflow-visible">
        <defs>
          <linearGradient id={`g${gid}`} x1="0" y1="0" x2="0.4" y2="1">
            <stop offset="0" stopColor={badge.color} stopOpacity="1" />
            <stop offset="1" stopColor={badge.color} stopOpacity="0.72" />
          </linearGradient>
        </defs>
        {warn && <path d={SHAPES[badge.shape]} fill="none" stroke="#EF4444" strokeWidth={small ? 7 : 5} strokeLinejoin="round" opacity="0.55" />}
        <path d={SHAPES[badge.shape]} fill="#0B0D14" />
        <path d={SHAPES[badge.shape]} fill={`url(#g${gid})`} stroke={warn ? '#FCA5A5' : 'rgba(255,255,255,0.55)'} strokeWidth={small ? 2.2 : 1.6} strokeLinejoin="round" />
        {!small && badge.shape === 'coin' && <circle cx="20" cy="20" r="14.2" fill="none" stroke={ink} strokeOpacity="0.28" strokeWidth="1.2" />}
      </svg>
      <Icon
        className="relative"
        style={{ color: ink, width: size * (badge.shape === 'shield' ? 0.46 : 0.5), height: size * (badge.shape === 'shield' ? 0.46 : 0.5), marginTop: badge.shape === 'shield' ? -size * 0.04 : 0 }}
        strokeWidth={small ? 2.6 : 2.2}
      />
    </span>
  );
}

/**
 * Icon-only badge for chat and name rows. Hover shows the name; a tap shows the name and what it means,
 * and does not open the player's card.
 */
export function BadgeIcon({ id, size = 16 }: { id: string; size?: number }) {
  const badge = useBadgeDef(id);
  // Where the label shows (screen pixels). Drawn on the page body so a clipped chat row never hides it.
  const [open, setOpen] = useState<{ x: number; y: number } | null>(null);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => setOpen(null), 2600);
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(null);
    };
    window.addEventListener('pointerdown', away);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('pointerdown', away);
    };
  }, [open]);
  if (!badge) return null;
  const label = `${badge.name}: ${badge.meaning}`;
  return (
    <button
      ref={ref}
      type="button"
      title={label}
      aria-label={label}
      data-badge={badge.id}
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        const r = e.currentTarget.getBoundingClientRect();
        setOpen((v) => (v ? null : { x: r.left + r.width / 2, y: r.top }));
      }}
      className="relative inline-flex shrink-0 cursor-pointer items-center rounded-sm align-middle focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400"
    >
      <BadgeEmblem badge={badge} size={size} />
      {open &&
        createPortal(
          <span
            role="status"
            style={{ left: Math.min(Math.max(open.x, 90), window.innerWidth - 90), top: Math.max(open.y - 6, 8) }}
            className={`pointer-events-none fixed z-[200] max-w-[min(18rem,92vw)] -translate-x-1/2 -translate-y-full rounded-lg border px-2 py-1 text-center text-[11px] font-semibold leading-snug shadow-xl ${
              badge.warning ? 'border-red-500/70 bg-red-950/95 text-red-100' : 'border-white/15 bg-[#10131c]/95 text-white'
            }`}
          >
            <span className="font-extrabold" style={{ color: badge.warning ? '#FCA5A5' : badge.color }}>{badge.name}</span>
            <span className="opacity-80"> · {badge.meaning}</span>
          </span>,
          document.body,
        )}
    </button>
  );
}
