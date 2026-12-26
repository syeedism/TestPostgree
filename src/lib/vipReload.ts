/** Notifications sent when admin gives a VIP Reload; the popup and bell offer "Open VIP" for these. */
export const isVipReloadNotification = (id: string): boolean => id.startsWith('ntf_vipreload_');

/** Ask the VIP Reload card to fetch its list again (a new reload arrived). */
export function refreshVipReloads() {
  window.dispatchEvent(new CustomEvent('vip-reload:refresh'));
}

export interface VipReloadItem {
  id: string;
  amountUsd: number;
  wagerMult: number;
  note: string;
  grantedAt: number;
  expiresAt: number | null;
  claimedAt: number | null;
}

type ReloadState = 'ready' | 'claimed' | 'expired';

export function reloadState(r: VipReloadItem, now = Date.now()): ReloadState {
  if (r.claimedAt) return 'claimed';
  if (r.expiresAt && r.expiresAt <= now) return 'expired';
  return 'ready';
}
