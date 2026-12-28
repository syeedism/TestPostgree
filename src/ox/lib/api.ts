import { CURRENCY_MAP, CurrencyCode } from '../shared/catalog.ts';

export interface ClientUser {
  id: string;
  username: string;
  email: string;
  role: 'player' | 'admin';
  hostUserId?: string;
  createdAt: string;
}

export interface ClientWallet {
  balances: Record<CurrencyCode, number>;
  vault: Record<CurrencyCode, number>;
  activeCurrency: CurrencyCode;
}

export interface ClientSeedInfo {
  id: string;
  serverSeedHash: string;
  nextServerSeedHash: string;
  clientSeed: string;
  nonce: number;
  serverSeed?: string;
  revealed: boolean;
  createdAt: string;
  rotatedAt?: string;
}

export interface ClientBet {
  id: string;
  userId: string;
  username: string;
  game: string;
  currency: CurrencyCode;
  amount: number;
  multiplier: number;
  payout: number;
  profit: number;
  win: boolean;
  serverSeedHash: string;
  serverSeed?: string;
  clientSeed: string;
  nonce: number;
  payload: Record<string, unknown>;
  result: Record<string, unknown>;
  createdAt: string;
}

export interface ClientGameSession {
  id: string;
  userId: string;
  game: string;
  currency: CurrencyCode;
  betAmount: number;
  status: 'active' | 'won' | 'lost' | 'cashed_out';
  multiplier: number;
  payout: number;
  nonce: number;
  seedPairId: string;
  serverSeedHash: string;
  clientSeed: string;
  publicState: Record<string, unknown>;
}

export type BridgeMode = 'local' | 'rest' | 'postmessage';

/**
 * Floating-window Host Bridge state (kept strictly in memory).
 *
 * The mother site can connect in any of 3 zero-sign-in ways:
 *  1) postMessage RPC (`?bridge=postmessage&hostOrigin=https://your-site.com`)
 *     -> Every game action fires `OX_RPC_REQUEST` to window.parent, and the
 *        mother site replies with `OX_RPC_RESPONSE` using its own database,
 *        fairness seeds, and wallet ledger.
 *  2) Direct Host REST API (`?apiBase=https://your-site.com/api/originals&token=...`)
 *     -> Games call the mother site's mounted Express/HTTP router directly.
 *  3) Local Plugin Server (default preview fallback with zero login screen)
 *     -> Uses `/api/originals/*` anonymous guest session so all 31 games
 *        run immediately for testing and development.
 */
let memoryToken: string | null = null;
let configuredHostOrigin: string | null = null;
let configuredApiBase = '/api/originals';
let configuredBridgeMode: BridgeMode = 'local';

interface PendingRpc {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

const pendingRpcs = new Map<string, PendingRpc>();
let rpcSeq = 0;

export function setAuthToken(token: string | null) {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export function setHostOrigin(origin: string | null) {
  configuredHostOrigin = origin && origin.trim() ? origin.trim() : null;
}

export function getHostOrigin(): string | null {
  return configuredHostOrigin;
}

export function setApiBase(base: string | null) {
  if (!base || !base.trim()) {
    configuredApiBase = '/api/originals';
    return;
  }
  configuredApiBase = base.trim().replace(/\/+$/, '');
}

export function getApiBase(): string {
  return configuredApiBase;
}

export function setBridgeMode(mode: BridgeMode) {
  configuredBridgeMode = mode;
}

export function getBridgeMode(): BridgeMode {
  return configuredBridgeMode;
}

export function postToHost(type: string, payload?: Record<string, unknown>) {
  if (typeof window === 'undefined' || window.parent === window) return;
  const targetOrigin = configuredHostOrigin || '*';
  try {
    window.parent.postMessage({ source: 'ox-originals', type, payload }, targetOrigin);
  } catch {
    // Ignore cross-origin posting failure
  }
}

/**
 * Call this from the global `message` listener when the mother site replies
 * with `{ source: 'ox-host', type: 'OX_RPC_RESPONSE', id, ok, data, error }`.
 */
export function resolveHostRpc(msg: { id?: string; ok?: boolean; data?: unknown; error?: string }) {
  if (!msg.id) return;
  const entry = pendingRpcs.get(msg.id);
  if (!entry) return;
  pendingRpcs.delete(msg.id);
  clearTimeout(entry.timer);
  if (msg.ok === false) {
    entry.reject(new Error(msg.error || 'Host rejected request.'));
  } else {
    entry.resolve(msg.data ?? {});
  }
}

export async function rpcToHost<T>(
  path: string,
  method: string,
  body?: unknown,
  timeoutMs = 15000
): Promise<T> {
  if (typeof window === 'undefined' || window.parent === window) {
    throw new Error('Parent host window is not connected for postMessage bridge.');
  }
  const id = `ox_rpc_${Date.now()}_${++rpcSeq}`;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingRpcs.delete(id);
      reject(new Error('Host site did not respond to game request in time.'));
    }, timeoutMs);

    pendingRpcs.set(id, {
      resolve: (v) => resolve(v as T),
      reject,
      timer,
    });

    postToHost('OX_RPC_REQUEST', {
      id,
      path,
      method,
      body: body ?? null,
    });
  });
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();

  // Mode 1: Floating window postMessage RPC bridge to mother site
  if (configuredBridgeMode === 'postmessage') {
    let parsedBody: unknown = undefined;
    if (typeof options.body === 'string' && options.body) {
      try {
        parsedBody = JSON.parse(options.body);
      } catch {
        parsedBody = options.body;
      }
    }
    return rpcToHost<T>(path, method, parsedBody);
  }

  // Mode 2 & 3: Direct host REST endpoint (`apiBase`) or local plugin server (`/api/originals`)
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }
  const res = await fetch(`${configuredApiBase}${path}`, {
    ...options,
    headers,
    credentials: configuredBridgeMode === 'rest' ? 'include' : 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  // HourDrop's page sends a fresh session when this window asks for one
  if (res.status === 401) postToHost('OX_NEED_TOKEN');
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export function formatMoney(amount: number, currency: CurrencyCode = 'USD'): string {
  const meta = CURRENCY_MAP[currency] ?? CURRENCY_MAP.USD;
  const abs = Math.abs(amount);
  const digits = abs >= 1000 ? Math.min(meta.decimals, 2) : meta.decimals;
  const formatted = amount.toLocaleString('en-US', {
    minimumFractionDigits: Math.min(digits, currency === 'USD' || currency === 'USDT' || currency === 'USDC' ? 2 : 2),
    maximumFractionDigits: digits,
  });
  return `${meta.symbol}${formatted}`;
}

export function formatMultiplier(mult: number): string {
  if (mult >= 1000) return `${mult.toLocaleString('en-US', { maximumFractionDigits: 0 })}×`;
  if (mult >= 100) return `${mult.toFixed(1)}×`;
  return `${mult.toFixed(2)}×`;
}

export function shortHash(hash: string, len = 10): string {
  if (!hash) return '';
  if (hash.length <= len * 2) return hash;
  return `${hash.slice(0, len)}…${hash.slice(-6)}`;
}
