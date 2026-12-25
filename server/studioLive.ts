/**
 * HourDrop Studio's live engine, seen from this site.
 *
 * The studio lists every slot package it has at GET /api/v1/live/games. For those games this site keeps the wallet
 * and the provably fair seeds, and sends the studio only the round HMAC
 * (HMAC_SHA256(serverSeed, `${clientSeed}:${nonce}:0`), which never reveals the server seed). The studio plays the
 * round from it and returns the result. So a slot added to the studio is playable here with the HourDrop wallet
 * as soon as the studio is deployed, with no change on this site.
 *
 * The list is cached for a few minutes and the last good copy is kept if the studio is down, so a studio outage
 * never lets an unknown game in and never takes a known one away mid-session. Payouts are capped at the game's
 * listed max win and at MAX_LIVE_WIN_X.
 */
import crypto from 'node:crypto';

export interface StudioLiveGame {
  id: string;
  title: string;
  /** Biggest possible win, as a multiple of the bet */
  maxWin: number;
}

export interface StudioLiveRound {
  multiplier: number;
  round: Record<string, unknown>;
}

export interface StudioLiveClient {
  /** Games the studio offers right now (cached). Empty when the studio has never answered. */
  catalog(): Promise<StudioLiveGame[]>;
  evaluate(game: StudioLiveGame, roundHex: string, clientSeed: string, nonce: number): Promise<StudioLiveRound>;
}

/** Hard ceiling on any live-engine payout, whatever the studio lists */
export const MAX_LIVE_WIN_X = 50_000;
const CATALOG_TTL_MS = 5 * 60 * 1000;
const RETRY_AFTER_FAILURE_MS = 30 * 1000;
const CATALOG_TIMEOUT_MS = 4000;
const EVALUATE_TIMEOUT_MS = 10_000;
const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function createStudioLiveClient(opts: {
  baseUrl?: string;
  /** Ids this site plays with its own maths; the studio's copy of them is ignored */
  nativeIds?: readonly string[];
  secret?: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
}): StudioLiveClient {
  const base = (opts.baseUrl ?? '').trim().replace(/\/+$/, '');
  const native = new Set(opts.nativeIds ?? []);
  const secret = (opts.secret ?? '').trim();
  const doFetch = opts.fetchImpl ?? fetch;
  const now = opts.now ?? Date.now;
  let games: StudioLiveGame[] = [];
  let nextRefresh = 0;
  let inFlight: Promise<void> | null = null;

  const refresh = async () => {
    try {
      const res = await doFetch(`${base}/api/v1/live/games`, { signal: AbortSignal.timeout(CATALOG_TIMEOUT_MS) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as { games?: unknown };
      if (!Array.isArray(body.games)) throw new Error('No game list');
      const seen = new Set<string>();
      const list: StudioLiveGame[] = [];
      for (const raw of body.games.slice(0, 200)) {
        const g = (raw ?? {}) as Record<string, unknown>;
        const id = String(g.id ?? '');
        const maxWin = Number(g.maxWin);
        if (!ID_RE.test(id) || id.length > 40 || native.has(id) || seen.has(id)) continue;
        if (!Number.isFinite(maxWin) || maxWin <= 0) continue;
        seen.add(id);
        list.push({ id, title: String(g.title ?? id).slice(0, 60), maxWin: Math.min(maxWin, MAX_LIVE_WIN_X) });
      }
      games = list;
      nextRefresh = now() + CATALOG_TTL_MS;
    } catch (err) {
      // Keep the last good list; try again soon
      nextRefresh = now() + RETRY_AFTER_FAILURE_MS;
      console.warn('[studio-live] game list unavailable:', (err as Error)?.message);
    }
  };

  return {
    async catalog() {
      if (!base) return [];
      if (now() >= nextRefresh) {
        inFlight ??= refresh().finally(() => {
          inFlight = null;
        });
        await inFlight;
      }
      return games;
    },

    async evaluate(game, roundHex, clientSeed, nonce) {
      if (!base) throw new Error('HourDrop Studio is not connected.');
      const body = JSON.stringify({ gameId: game.id, roundHex, clientSeed, nonce });
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (secret) {
        const t = now();
        const v1 = crypto.createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
        headers['X-HourDrop-Signature-V2'] = `t=${t},v1=${v1}`;
      }
      let res: Response;
      try {
        res = await doFetch(`${base}/api/v1/live/evaluate`, {
          method: 'POST',
          headers,
          body,
          signal: AbortSignal.timeout(EVALUATE_TIMEOUT_MS),
        });
      } catch {
        throw new Error('HourDrop Studio is not answering. No bet was taken. Please try again.');
      }
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) throw new Error('HourDrop Studio could not play this round. No bet was taken.');
      const multiplier = Number(data.multiplier);
      const round = data.round;
      if (data.gameId !== game.id || !Number.isFinite(multiplier) || multiplier < 0 || !round || typeof round !== 'object') {
        throw new Error('HourDrop Studio sent an unusable round. No bet was taken.');
      }
      return { multiplier: Math.min(multiplier, game.maxWin, MAX_LIVE_WIN_X), round: round as Record<string, unknown> };
    },
  };
}
