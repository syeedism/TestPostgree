import { useEffect, useState } from 'react';

// Live "players right now" per game (distinct players with a bet in the last 15 minutes).
// One shared fetch for every tile on the page, refreshed each minute while someone is listening.
type Counts = Record<string, number>;
let counts: Counts = {};
let timer: number | undefined;
const listeners = new Set<(c: Counts) => void>();

async function refresh() {
  try {
    const r = await fetch('/api/games/players');
    if (!r.ok) return;
    const d = (await r.json()) as { players?: Counts };
    counts = d.players && typeof d.players === 'object' ? d.players : {};
    for (const l of listeners) l(counts);
  } catch {
    /* offline: keep the last counts */
  }
}

export function useGamePlayers(): Counts {
  const [c, setC] = useState<Counts>(counts);
  useEffect(() => {
    listeners.add(setC);
    if (listeners.size === 1) {
      void refresh();
      timer = window.setInterval(() => {
        if (document.visibilityState === 'visible') void refresh();
      }, 60_000);
    }
    return () => {
      listeners.delete(setC);
      if (!listeners.size && timer) {
        window.clearInterval(timer);
        timer = undefined;
      }
    };
  }, []);
  return c;
}
