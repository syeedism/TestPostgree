import { useSyncExternalStore } from 'react';

/** A true/false flag the app shell can follow, set by a page that wants the shell's extras hidden above it. */
function makeFlag() {
  let open = false;
  const listeners = new Set<() => void>();
  return {
    set(v: boolean) {
      if (open === v) return;
      open = v;
      listeners.forEach((l) => l());
    },
    use(): boolean {
      return useSyncExternalStore(
        (cb) => {
          listeners.add(cb);
          return () => listeners.delete(cb);
        },
        () => open,
        () => false
      );
    },
  };
}

// True while the HourDrop Studio page is open, so the app shell can hide the wins ticker and announcement above it.
const studio = makeFlag();
export const setStudioOpen = (v: boolean) => studio.set(v);
export const useStudioOpen = (): boolean => studio.use();

// True while the Sportsbook page is open, so it shows on its own: no maintenance notice, ticker or announcement above it.
const sportsbook = makeFlag();
export const setSportsbookOpen = (v: boolean) => sportsbook.set(v);
export const useSportsbookOpen = (): boolean => sportsbook.use();
