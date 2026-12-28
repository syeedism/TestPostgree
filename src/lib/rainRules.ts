import { useEffect, useSyncExternalStore } from 'react';
import { apiRequest } from './api';

export type RainKind = 'balance' | 'wager' | 'admin';

export interface RainJoinRule {
  minChatMessages: number;
  chatHours: number;
  minDepositUsd: number;
  depositDays: number;
  minWagerUsd: number;
  wagerDays: number;
}

export interface RainNeed {
  key: 'chat' | 'deposit' | 'wager';
  label: string;
  need: number;
  have: number;
  ok: boolean;
}

export interface RainJoinProgress {
  kind: RainKind;
  active: boolean;
  ok: boolean;
  needs: RainNeed[];
}

type ProgressMap = Partial<Record<RainKind, RainJoinProgress>>;

/** The signed-in player's progress on the admin's rain join rules, shared by every rain panel on the page. */
let progress: ProgressMap = {};
let forUser: string | null = null;
let timer: number | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());

export async function refreshRainRules(): Promise<void> {
  if (!forUser) return;
  try {
    const r = await apiRequest<{ progress: ProgressMap }>('/api/rain/rules/me');
    progress = r.progress || {};
  } catch {
    progress = {};
  }
  emit();
}

if (typeof window !== 'undefined') {
  window.addEventListener('rain-rules:updated', () => void refreshRainRules());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/** Keeps the player's progress fresh (every 30 s, on rule changes and when asked). */
export function useRainRuleProgress(userId: string | null | undefined): ProgressMap {
  useEffect(() => {
    const id = userId || null;
    if (id !== forUser) {
      forUser = id;
      progress = {};
      emit();
      if (id) void refreshRainRules();
    }
    if (!id) return;
    if (timer == null) timer = window.setInterval(() => void refreshRainRules(), 30_000);
    return () => {
      if (listeners.size <= 1 && timer != null) {
        window.clearInterval(timer);
        timer = null;
      }
    };
  }, [userId]);
  return useSyncExternalStore(subscribe, () => progress, () => progress);
}

export async function loadRainRulesForAdmin(): Promise<{ rules: Record<RainKind, RainJoinRule>; limits: { maxChatHours: number; maxWagerDays: number } }> {
  return apiRequest('/api/rain/rules');
}

export async function saveRainRule(kind: RainKind, rule: RainJoinRule): Promise<Record<RainKind, RainJoinRule>> {
  const r = await apiRequest<{ rules: Record<RainKind, RainJoinRule> }>('/api/admin/rain/rules', {
    method: 'POST',
    body: JSON.stringify({ kind, rule }),
  });
  return r.rules;
}
