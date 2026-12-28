import { useSyncExternalStore } from 'react';
import { apiRequest } from './api';

/** Who carries which staff badge. One shared copy for every name on screen. */
let badges: Record<string, string[]> = {};
/** Players the admin took NO DEPO off by hand: their older chat lines stop showing it too. */
let noDepoOff = new Set<string>();
let loaded = false;
const listeners = new Set<() => void>();
const NONE: string[] = [];

export async function loadBadges(): Promise<void> {
  loaded = true;
  try {
    const r = await apiRequest<{ badges: Record<string, string[]>; noDepoOff?: string[] }>('/api/badges');
    badges = r.badges;
    noDepoOff = new Set(r.noDepoOff ?? []);
    listeners.forEach((f) => f());
  } catch {
    loaded = false;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!loaded) void loadBadges();
  return () => void listeners.delete(listener);
}

if (typeof window !== 'undefined') window.addEventListener('badges:update', () => void loadBadges());

export const useBadges = (userId: string): string[] => useSyncExternalStore(subscribe, () => badges[userId] ?? NONE, () => NONE);

export const isNoDepoOff = (userId: string): boolean => noDepoOff.has(userId);

/**
 * Who a player sees on a support reply: "ADMIN" only when the admin account itself wrote it; replies from
 * support or mod staff and from zyp show as "Support". Admin-account replies are saved as "ADMIN Support".
 */
export const supportSenderLabel = (m: { senderRole: string; senderName?: string }): string =>
  m.senderRole !== 'admin' ? '' : m.senderName === 'ADMIN Support' ? 'ADMIN' : 'Support';
