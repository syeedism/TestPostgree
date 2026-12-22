import { useSyncExternalStore } from 'react';

// True while the HourDrop Studio page is open, so the app shell can hide the wins ticker and announcement above it.
let open = false;
const listeners = new Set<() => void>();

export function setStudioOpen(v: boolean) {
  if (open === v) return;
  open = v;
  listeners.forEach((l) => l());
}

export function useStudioOpen(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => open,
    () => false
  );
}
