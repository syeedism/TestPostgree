import { useSyncExternalStore } from 'react';
import { apiRequest } from './api';
import { BADGE_CATALOG, resolveBadge, type BadgeInfoOverride } from './badgeCatalog';

export type ResolvedBadge = ReturnType<typeof resolveBadge>;

/** The admin's names, perks and requirements on top of the catalog. One shared copy for every screen. */
let info: Record<string, BadgeInfoOverride> = {};
let resolved: ResolvedBadge[] = BADGE_CATALOG.map((b) => resolveBadge(b, undefined));
let byId = new Map(resolved.map((b) => [b.id, b]));
let loaded = false;
const listeners = new Set<() => void>();

function rebuild() {
  resolved = BADGE_CATALOG.map((b) => resolveBadge(b, info[b.id]));
  byId = new Map(resolved.map((b) => [b.id, b]));
  listeners.forEach((f) => f());
}

export async function loadBadgeInfo(): Promise<void> {
  loaded = true;
  try {
    info = (await apiRequest<{ info: Record<string, BadgeInfoOverride> }>('/api/badges/info')).info ?? {};
    rebuild();
  } catch {
    loaded = false;
  }
}

export async function saveBadgeInfo(badge: string, next: BadgeInfoOverride): Promise<void> {
  await apiRequest('/api/admin/badges/info', { method: 'POST', body: JSON.stringify({ badge, ...next }) });
  await loadBadgeInfo();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!loaded) void loadBadgeInfo();
  return () => void listeners.delete(listener);
}

if (typeof window !== 'undefined') window.addEventListener('badge-info:update', () => void loadBadgeInfo());

export const useBadgeCatalog = (): ResolvedBadge[] => useSyncExternalStore(subscribe, () => resolved, () => resolved);
export const useBadgeInfoRaw = (): Record<string, BadgeInfoOverride> => useSyncExternalStore(subscribe, () => info, () => info);
export function useBadgeDef(id: string): ResolvedBadge | undefined {
  return useSyncExternalStore(subscribe, () => byId.get(id), () => byId.get(id));
}
