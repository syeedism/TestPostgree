/** Whether HourDrop's own sportsbook is switched on (Admin > Platform > HourDrop Sportsbook), cached for a minute. */
import { useEffect, useState } from 'react';
import { apiRequest } from './api';

export interface HdSportsStatus {
  enabled: boolean;
  realMoney: boolean;
  liveBetting: boolean;
  /** Dark HourDrop colour filter over the Polygon Casinos sportsbook. */
  polygonDarkMask?: boolean;
  /** The same mask over SUPERGINALS (Polygon casino) game screens. */
  polygonCasinoDarkMask?: boolean;
  feed: 'sample' | 'the-odds-api';
  limits: { minStakeUsd: number; maxStakeUsd: number; maxPayoutUsd: number };
}

const OFF: HdSportsStatus = { enabled: false, realMoney: false, liveBetting: false, feed: 'sample', limits: { minStakeUsd: 0, maxStakeUsd: 0, maxPayoutUsd: 0 } };
let cache: { at: number; value: HdSportsStatus } | null = null;
let inflight: Promise<HdSportsStatus> | null = null;

export function fetchHdSportsStatus(): Promise<HdSportsStatus> {
  if (cache && Date.now() - cache.at < 60_000) return Promise.resolve(cache.value);
  inflight ??= apiRequest<HdSportsStatus>('/api/sports/status')
    .catch(() => OFF)
    .then((value) => {
      cache = { at: Date.now(), value };
      return value;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export function useHdSportsStatus(): HdSportsStatus | null {
  const [status, setStatus] = useState<HdSportsStatus | null>(cache?.value ?? null);
  useEffect(() => {
    let alive = true;
    void fetchHdSportsStatus().then((s) => alive && setStatus(s));
    return () => {
      alive = false;
    };
  }, []);
  return status;
}
