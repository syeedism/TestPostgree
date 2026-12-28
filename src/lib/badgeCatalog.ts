/**
 * Every badge a player can carry, in the order the My badges page shows them.
 * Pure data (no imports but the VIP ladder) so the server and the client share it.
 *
 * The admin can change each badge's shown name, perks text, requirements text and whether it is a
 * warning badge (Admin > Badges). Those texts are only words on the page: they never change what a
 * badge can do. The powers stay in the code (mod, support, streamer, dev, degen).
 */
import { VIP_TIERS, formatVipThreshold } from './vip.ts';

export type BadgeGroup = 'vip' | 'staff' | 'title' | 'auto' | 'warning';

export interface BadgeDef {
  /** Stored id. VIP tiers use vip_<tier>. */
  id: string;
  name: string;
  group: BadgeGroup;
  /** Main colour of the emblem. */
  color: string;
  /** Emblem outline: coin for VIP, shield for staff, hexagon for titles, octagon for warnings. */
  shape: 'coin' | 'shield' | 'hex' | 'octagon';
  /** One line on what the icon means, shown when someone taps it in chat. */
  meaning: string;
  perks: string;
  requirements: string;
  /** Limits that come with the badge ("de-facilities"). Words only unless a switch below is on. */
  restrictions: string;
}

const VIP_COLORS: Record<string, string> = {
  bronze: '#E08A4B',
  silver: '#C3CCD8',
  gold: '#F4C430',
  platinum: '#5EE0E0',
  diamond: '#56B4FF',
  partner: '#A98BFF',
  legend: '#FF9F43',
};

const VIP_BADGES: BadgeDef[] = VIP_TIERS.map((t) => ({
  id: `vip_${t.id}`,
  name: `${t.label} VIP`,
  group: 'vip' as const,
  color: VIP_COLORS[t.id] ?? '#F4C364',
  shape: 'coin' as const,
  meaning: `${t.label} VIP club member`,
  perks: 'Perks for this VIP level will be listed here soon.',
  requirements: `Wager ${formatVipThreshold(t.thresholdUsd)} in total, or get it from the admin.`,
  restrictions: '',
}));

/** Badges the admin gives. The first five carry powers in the code; the rest are titles with no powers. */
export const SPECIAL_BADGES: BadgeDef[] = [
  { id: 'mod', name: 'MOD', group: 'staff', color: '#34D399', shape: 'shield', meaning: 'Chat moderator', perks: 'Deletes, pins and mutes in public chat and answers personal chats.', requirements: 'Given by the admin.', restrictions: '' },
  { id: 'support', name: 'SUPPORT', group: 'staff', color: '#38BDF8', shape: 'shield', meaning: 'HourDrop support', perks: 'Sees player details and answers personal chats.', requirements: 'Given by the admin.', restrictions: '' },
  { id: 'streamer', name: 'STREAMER', group: 'staff', color: '#F43F5E', shape: 'shield', meaning: 'Live streamer', perks: 'Can go live on HourDrop at any time.', requirements: 'Given by the admin.', restrictions: '' },
  { id: 'dev', name: 'DEV', group: 'staff', color: '#A78BFA', shape: 'shield', meaning: 'Site developer', perks: 'Edits the site look for everyone: colours, fonts, zoom and layout.', requirements: 'Given by the admin.', restrictions: '' },
  { id: 'degen', name: 'DEGEN', group: 'staff', color: '#F59E0B', shape: 'shield', meaning: 'DEGEN loan member', perks: 'Can ask HourDrop for a loan of up to $500 from the Loan tab.', requirements: 'Given by the admin.', restrictions: '' },
  { id: 'king', name: 'KING', group: 'title', color: '#FBBF24', shape: 'hex', meaning: 'King of HourDrop', perks: 'Perks will be listed here soon.', requirements: 'Requirements will be listed here soon.', restrictions: '' },
  { id: 'queen', name: 'QUEEN', group: 'title', color: '#F472B6', shape: 'hex', meaning: 'Queen of HourDrop', perks: 'Perks will be listed here soon.', requirements: 'Requirements will be listed here soon.', restrictions: '' },
  { id: 'ambassador', name: 'AMBASSADOR', group: 'title', color: '#2DD4BF', shape: 'hex', meaning: 'HourDrop ambassador', perks: 'Perks will be listed here soon.', requirements: 'Requirements will be listed here soon.', restrictions: '' },
  { id: 'winner', name: 'WINNER', group: 'title', color: '#FACC15', shape: 'hex', meaning: 'Big winner', perks: 'Perks will be listed here soon.', requirements: 'Requirements will be listed here soon.', restrictions: '' },
  { id: 'reporter', name: 'REPORTER', group: 'title', color: '#60A5FA', shape: 'hex', meaning: 'Reports news and problems', perks: 'Perks will be listed here soon.', requirements: 'Requirements will be listed here soon.', restrictions: '' },
  { id: 'loser', name: 'LOSER', group: 'title', color: '#94A3B8', shape: 'hex', meaning: 'Wins but has no goal, never cashes out', perks: 'Perks will be listed here soon.', requirements: 'Requirements will be listed here soon.', restrictions: '' },
  { id: 'farmer', name: 'FARMER', group: 'title', color: '#84CC16', shape: 'hex', meaning: 'Farms free rewards and bonuses', perks: 'Perks will be listed here soon.', requirements: 'Requirements will be listed here soon.', restrictions: '' },
  { id: 'nodepo', name: 'NO DEPO', group: 'auto', color: '#A1A1AA', shape: 'hex', meaning: 'Has not made a deposit yet', perks: 'Perks will be listed here soon.', requirements: 'Given by itself to every account with no deposit yet. It leaves after the first deposit.', restrictions: '' },
  { id: 'scammer', name: 'SCAMMER', group: 'warning', color: '#EF4444', shape: 'octagon', meaning: 'Warning: marked as a scammer by HourDrop', perks: 'None. This badge warns other players.', requirements: 'Given by the admin after a scam.', restrictions: '' },
];

export const BADGE_CATALOG: BadgeDef[] = [...VIP_BADGES, ...SPECIAL_BADGES];

/** Admin-given badges with no powers, stored in social_badges next to support, dev and degen. */
export const TITLE_BADGE_IDS = ['king', 'queen', 'ambassador', 'winner', 'reporter', 'loser', 'farmer', 'scammer'] as const;

export const isCatalogBadge = (id: unknown): id is string => typeof id === 'string' && BADGE_CATALOG.some((b) => b.id === id);
export const catalogBadge = (id: string): BadgeDef | undefined => BADGE_CATALOG.find((b) => b.id === id);

/** What the admin saved for one badge (blank fields fall back to the catalog). */
export interface BadgeInfoOverride {
  name?: string;
  perks?: string;
  requirements?: string;
  restrictions?: string;
  /** True: shown with a red warning frame and listed under Warning badges. */
  warning?: boolean;
  /** True: automatic withdrawal never pays this badge's holders; their requests wait for the admin as usual. Off unless the admin turns it on. */
  reviewWithdrawals?: boolean;
}

export const BADGE_TEXT_LIMITS = { name: 24, perks: 600, requirements: 600, restrictions: 600 } as const;

/** The catalog entry with the admin's texts on top. */
export function resolveBadge(def: BadgeDef, o: BadgeInfoOverride | undefined): BadgeDef & { warning: boolean; reviewWithdrawals: boolean } {
  const pick = (v: string | undefined, d: string) => (v && v.trim() ? v.trim() : d);
  return {
    ...def,
    name: pick(o?.name, def.name),
    perks: pick(o?.perks, def.perks),
    requirements: pick(o?.requirements, def.requirements),
    restrictions: pick(o?.restrictions, def.restrictions),
    warning: o?.warning ?? def.group === 'warning',
    // VIP levels come from wagering and NO DEPO from deposits (auto withdrawal already skips players with no deposit),
    // so only admin-given badges carry this switch.
    reviewWithdrawals: def.group !== 'vip' && def.group !== 'auto' && o?.reviewWithdrawals === true,
  };
}

/** Cleans what the admin sends. Throws a full sentence on bad input. */
export function cleanBadgeInfo(raw: unknown): BadgeInfoOverride {
  const r = (raw ?? {}) as Record<string, unknown>;
  const text = (key: keyof typeof BADGE_TEXT_LIMITS) => {
    const v = r[key];
    if (v === undefined || v === null) return '';
    if (typeof v !== 'string') throw new Error(`The ${key} must be text.`);
    const t = v.trim();
    if (t.length > BADGE_TEXT_LIMITS[key]) throw new Error(`The ${key} can be up to ${BADGE_TEXT_LIMITS[key]} characters.`);
    return t;
  };
  for (const key of ['warning', 'reviewWithdrawals'] as const) {
    if (r[key] !== undefined && typeof r[key] !== 'boolean') throw new Error('Switches must be on or off.');
  }
  return {
    name: text('name'),
    perks: text('perks'),
    requirements: text('requirements'),
    restrictions: text('restrictions'),
    ...(typeof r.warning === 'boolean' ? { warning: r.warning } : {}),
    reviewWithdrawals: r.reviewWithdrawals === true,
  };
}
