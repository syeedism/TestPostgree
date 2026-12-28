/**
 * Each player's own main switch for the floating Ox Originals window (in the sidebar). Kept on this device; on by
 * default. Off hides the floating button and closes the window.
 */
import { useSyncExternalStore } from 'react';

const KEY = 'hd.ox.enabled';
const listeners = new Set<() => void>();

export function isOxWindowEnabled(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== '0';
  } catch {
    return true;
  }
}

export function setOxWindowEnabled(on: boolean): void {
  try {
    window.localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    // Private mode: lasts for this visit only
  }
  for (const l of listeners) l();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) cb();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener('storage', onStorage);
  };
}

export function useOxWindowEnabled(): boolean {
  return useSyncExternalStore(subscribe, isOxWindowEnabled, () => true);
}
