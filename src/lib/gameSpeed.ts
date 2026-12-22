// Game speed (Slow to Lightning), saved in the browser. The Originals games use these helpers instead of the raw
// timers, so one setting speeds up or slows down every animation and delay.
import { useEffect, useState } from 'react';

export const SPEEDS = [
  { label: 'Slow', factor: 0.6 },
  { label: 'Normal', factor: 1 },
  { label: 'Fast', factor: 2.2 },
  { label: 'Turbo', factor: 5 },
  { label: 'Lightning', factor: 14 },
] as const;

const KEY = 'hd_game_speed';
let level = 1;
try {
  const n = Number(localStorage.getItem(KEY));
  if (Number.isInteger(n) && n >= 0 && n < SPEEDS.length) level = n;
} catch {
  /* storage blocked: stay on Normal */
}
const listeners = new Set<(n: number) => void>();

export const getGameSpeed = () => level;
export const speedFactor = () => SPEEDS[level].factor;

export function setGameSpeed(n: number) {
  level = Math.max(0, Math.min(SPEEDS.length - 1, Math.round(n)));
  try {
    localStorage.setItem(KEY, String(level));
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l(level));
}

export function useGameSpeed(): number {
  const [n, setN] = useState(level);
  useEffect(() => {
    listeners.add(setN);
    setN(level);
    return () => {
      listeners.delete(setN);
    };
  }, []);
  return n;
}

// A clock that runs at the chosen speed. Animations take "now" from it, so they all stretch or shrink together.
let lastReal = typeof performance !== 'undefined' ? performance.now() : 0;
let virtual = lastReal;
export function gNow(): number {
  const real = performance.now();
  virtual += (real - lastReal) * speedFactor();
  lastReal = real;
  return virtual;
}

export function gRaf(cb: (now: number) => void): number {
  return window.requestAnimationFrame(() => cb(gNow()));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function gTimeout(fn: (...a: any[]) => void, ms = 0): number {
  return window.setTimeout(fn, ms / speedFactor());
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function gInterval(fn: (...a: any[]) => void, ms = 0): number {
  return window.setInterval(fn, Math.max(8, ms / speedFactor()));
}
