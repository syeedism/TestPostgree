import { useSyncExternalStore } from 'react';
import { apiRequest } from './api';
import type { RainRound } from '../types';

export interface AdminRainRule {
  minBalanceUsd: number;
  minWagerUsd: number;
  lookbackDays: number;
  minOdd: number;
  maxJoiners: number;
  title: string;
}
export type AdminRainRound = RainRound & { adminRain: AdminRainRule; cancelled?: boolean };
export interface AdminRainSettings extends AdminRainRule {
  potUsd: number;
  durationMinutes: number;
}
export interface AdminRainState {
  current: AdminRainRound | null;
  history: AdminRainRound[];
  defaults?: AdminRainSettings;
}

/** One shared copy of the Admin Rain for the whole page, kept fresh by the server's live events. */
let state: AdminRainState = { current: null, history: [] };
let loaded = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());

export async function loadAdminRain(): Promise<void> {
  loaded = true;
  try {
    state = await apiRequest<AdminRainState>('/api/rain/admin');
    emit();
  } catch {
    loaded = false;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('admin-rain:state', (e) => {
    const d = (e as CustomEvent<AdminRainState>).detail;
    if (d) {
      state = { ...state, current: d.current, history: d.history };
      emit();
    }
  });
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  if (!loaded) void loadAdminRain();
  return () => void listeners.delete(fn);
}

export const useAdminRain = (): AdminRainState => useSyncExternalStore(subscribe, () => state, () => state);

/** Equal share each joiner would get if the rain ended now. Same rounding as the server. */
export function adminRainShare(potUsd: number, joiners: number): number {
  if (joiners <= 0 || potUsd <= 0) return 0;
  return Math.floor((potUsd / joiners) * 10_000) / 10_000;
}
