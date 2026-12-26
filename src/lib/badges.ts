import { useSyncExternalStore } from 'react';
import { apiRequest } from './api';

/** Who carries which staff badge. One shared copy for every name on screen. */
let badges: Record<string, string[]> = {};
let loaded = false;
const listeners = new Set<() => void>();
const NONE: string[] = [];

export async function loadBadges(): Promise<void> {
  loaded = true;
  try {
    badges = (await apiRequest<{ badges: Record<string, string[]> }>('/api/badges')).badges;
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
