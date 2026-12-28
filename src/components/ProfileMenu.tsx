import {
  ArrowLeftRight,
  BarChart3,
  Crown,
  Gift,
  HandHeart,
  Headphones,
  LogOut,
  Moon,
  Scale,
  Settings,
  ShieldCheck,
  Sun,
  User,
  Users,
  Wallet,
} from 'lucide-react';
import { resolveVipStatus } from '../lib/vip';
import type { ClientUser } from '../types';
import { PlayerAvatar } from './PlayerAvatar';
import { VIP_TIER_STYLES } from './VipBadge';

export interface ProfileMenuProps {
  user: ClientUser;
  theme: 'light' | 'dark';
  affiliateEnabled?: boolean;
  onClose: () => void;
  onProfile: () => void;
  onCashier: () => void;
  onWallet: () => void;
  onRewards: () => void;
  onVip: () => void;
  onVerification: () => void;
  onSettings: () => void;
  onStatistics: () => void;
  onReferEarn: () => void;
  onFairness: () => void;
  onResponsibleGaming: () => void;
  onLiveSupport: () => void;
  onToggleTheme: () => void;
  onSignOut: () => void;
}

/** Dropdown from the header avatar: who you are and your VIP climb, then every account shortcut. */
export function ProfileMenu(props: ProfileMenuProps) {
  const { user } = props;
  const vip = resolveVipStatus(user.wagerCompletedUsd, user.vipBadgeOverride);
  const style = vip.tier ? VIP_TIER_STYLES[vip.tier.id] : null;
  const nextStyle = vip.nextTier ? VIP_TIER_STYLES[vip.nextTier.id] : null;
  const pick = (fn: () => void) => () => {
    props.onClose();
    fn();
  };
  const item = (label: string, Icon: typeof User, fn: () => void, tone = '') => (
    <button key={label} type="button" role="menuitem" onClick={pick(fn)} className="hd-pmenu-item">
      <Icon className={tone} aria-hidden="true" />
      <span className="truncate">{label}</span>
    </button>
  );
  return (
    <div
      role="menu"
      aria-label="Profile menu"
      data-testid="profile-menu"
      className="absolute right-0 top-full z-50 mt-2 w-[17.5rem] max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl border border-[var(--hd-line)] bg-[var(--valence-surface)] shadow-[0_24px_48px_-20px_rgba(0,0,0,0.7)] animate-fade-up"
    >
      <div className="flex items-center gap-3 border-b border-[var(--hd-line)] px-3.5 py-3">
        <PlayerAvatar username={user.username} avatarUrl={user.avatarUrl} size="lg" isAdmin={user.isAdmin} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-extrabold text-[var(--valence-text)]">{user.username}</div>
          <div className={`truncate text-[11.5px] font-semibold ${style?.text ?? 'text-stone-500 dark:text-stone-400'}`}>
            {vip.tier ? vip.tier.label : 'Unranked'}
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-stone-200 dark:bg-white/10">
            <div
              className={`h-full rounded-full ${(nextStyle ?? style)?.solid ?? 'bg-amber-500'}`}
              style={{ width: `${Math.round(vip.progressPct)}%` }}
            />
          </div>
        </div>
      </div>
      <div className="max-h-[min(70dvh,34rem)] overflow-y-auto p-1.5">
        {item('Profile', User, props.onProfile, 'text-sky-500')}
        {item('Cashier', ArrowLeftRight, props.onCashier, 'text-amber-500')}
        {item('Wallet', Wallet, props.onWallet, 'text-amber-500')}
        {item('Rewards', Gift, props.onRewards, 'text-fuchsia-500')}
        {item('VIP Club', Crown, props.onVip, 'text-violet-500')}
        {item('Verification', ShieldCheck, props.onVerification, 'text-emerald-500')}
        {item('Account settings', Settings, props.onSettings, 'text-stone-500')}
        {item('Statistics', BarChart3, props.onStatistics, 'text-cyan-500')}
        {props.affiliateEnabled && item('Refer & Earn', Users, props.onReferEarn, 'text-pink-500')}
        <div className="my-1 h-px bg-[var(--hd-line)]" />
        {item('Provably Fair', Scale, props.onFairness, 'text-stone-500')}
        {item('Responsible gaming', HandHeart, props.onResponsibleGaming, 'text-rose-400')}
        {item('Live support', Headphones, props.onLiveSupport, 'text-emerald-400')}
        <button type="button" role="menuitem" onClick={props.onToggleTheme} className="hd-pmenu-item">
          {props.theme === 'dark' ? <Sun className="text-amber-500" aria-hidden="true" /> : <Moon className="text-indigo-500" aria-hidden="true" />}
          <span>{props.theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
        </button>
        <div className="my-1 h-px bg-[var(--hd-line)]" />
        <button type="button" role="menuitem" onClick={pick(props.onSignOut)} className="hd-pmenu-item !text-rose-600 dark:!text-rose-400">
          <LogOut aria-hidden="true" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );
}

/** Thin VIP progress strip shown under the phone header. */
export function VipStrip({ user, onOpen }: { user: ClientUser; onOpen: () => void }) {
  const vip = resolveVipStatus(user.wagerCompletedUsd, user.vipBadgeOverride);
  const style = vip.tier ? VIP_TIER_STYLES[vip.tier.id] : null;
  const nextStyle = vip.nextTier ? VIP_TIER_STYLES[vip.nextTier.id] : null;
  const pct = Math.round(vip.progressPct);
  return (
    <button type="button" onClick={onOpen} className="hd-vip-strip min-w-0 flex-1 text-left" data-testid="header-vip-strip" aria-label="VIP progress">
      <Crown className={`h-4 w-4 shrink-0 ${style?.text ?? 'text-stone-400'}`} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2 text-[11px]">
          <span className="truncate font-bold text-[var(--valence-text)]">{vip.tier ? vip.tier.label : 'Unranked'}</span>
          <span className="shrink-0 tabular-nums text-stone-500 dark:text-stone-400">
            {vip.nextTier ? `${pct}% to ${vip.nextTier.label}` : 'Top tier'}
          </span>
        </span>
        <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-stone-200 dark:bg-white/10">
          <span className={`block h-full rounded-full ${(nextStyle ?? style)?.solid ?? 'bg-amber-500'}`} style={{ width: `${vip.nextTier ? pct : 100}%` }} />
        </span>
      </span>
    </button>
  );
}
