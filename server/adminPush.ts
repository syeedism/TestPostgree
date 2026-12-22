/**
 * Phone notifications for the native HourDrop Admin app.
 *
 * The admin app registers its Android (FCM) token and chooses which kinds of alerts it wants. Sending needs a
 * Firebase service account in the Render environment variable FCM_SERVICE_ACCOUNT_JSON; without it every send
 * is a harmless no-op, so the rest of the site is unaffected.
 */
import { telegramAdminAlert } from './telegramAdminBot.ts';
import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';

export type PushCategory = 'approvals' | 'kyc' | 'messages';
export type PushPrefs = Record<PushCategory, boolean>;
export const DEFAULT_PUSH_PREFS: PushPrefs = { approvals: true, kyc: true, messages: true };

const TABLE_SQL = `CREATE TABLE IF NOT EXISTS "admin_push_devices" (
  "token" text PRIMARY KEY NOT NULL,
  "prefs" jsonb NOT NULL,
  "updated_at" timestamp NOT NULL DEFAULT now()
)`;

let ensured = false;
const memory = new Map<string, PushPrefs>();
let loaded = false;
let app: App | null | undefined;

function pool() {
  return isPostgresConfigured() ? createPool() : null;
}

async function ensure() {
  const p = pool();
  if (!p || ensured) return p;
  await p.query(TABLE_SQL);
  ensured = true;
  return p;
}

async function loadAll() {
  if (loaded) return;
  const p = await ensure();
  if (p) {
    const res = await p.query('SELECT token, prefs FROM admin_push_devices');
    for (const r of res.rows) memory.set(r.token as string, { ...DEFAULT_PUSH_PREFS, ...(r.prefs as Partial<PushPrefs>) });
  }
  loaded = true;
}

export function sanitizePrefs(raw: unknown): PushPrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    approvals: r.approvals !== false,
    kyc: r.kyc !== false,
    messages: r.messages !== false,
  };
}

export async function registerAdminDevice(token: string, prefs: PushPrefs): Promise<void> {
  await loadAll();
  memory.set(token, prefs);
  const p = await ensure();
  if (p) {
    await p.query(
      `INSERT INTO admin_push_devices (token, prefs, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (token) DO UPDATE SET prefs = EXCLUDED.prefs, updated_at = now()`,
      [token, JSON.stringify(prefs)]
    );
  }
}

export async function unregisterAdminDevice(token: string): Promise<void> {
  await loadAll();
  memory.delete(token);
  const p = await ensure();
  if (p) await p.query('DELETE FROM admin_push_devices WHERE token = $1', [token]);
}

export async function getAdminDevicePrefs(token: string): Promise<PushPrefs | null> {
  await loadAll();
  return memory.get(token) ?? null;
}

export function isPushConfigured(): boolean {
  return Boolean(process.env.FCM_SERVICE_ACCOUNT_JSON);
}

function messagingApp(): App | null {
  if (app !== undefined) return app;
  try {
    const raw = process.env.FCM_SERVICE_ACCOUNT_JSON;
    app = raw ? (getApps().find((a) => a.name === 'admin-push') ?? initializeApp({ credential: cert(JSON.parse(raw)) }, 'admin-push')) : null;
  } catch (err) {
    console.error('[push] FCM_SERVICE_ACCOUNT_JSON is invalid:', (err as Error)?.message);
    app = null;
  }
  return app;
}

/** Fire-and-forget: never throws, never blocks the request that caused the alert. */
export function pushToAdmin(category: PushCategory, title: string, body: string, data: Record<string, string> = {}): void {
  telegramAdminAlert(category, title, body);
  void (async () => {
    try {
      const a = messagingApp();
      if (!a) return;
      await loadAll();
      const tokens = [...memory.entries()].filter(([, prefs]) => prefs[category]).map(([t]) => t);
      if (!tokens.length) return;
      const res = await getMessaging(a).sendEachForMulticast({
        tokens,
        notification: { title, body: body.slice(0, 180) },
        data: { category, ...data },
        android: { priority: 'high', notification: { channelId: 'admin-alerts' } },
      });
      // Drop tokens Google says are dead (app uninstalled).
      res.responses.forEach((r, i) => {
        const code = r.error?.code ?? '';
        if (!r.success && (code.includes('registration-token-not-registered') || code.includes('invalid-argument'))) {
          void unregisterAdminDevice(tokens[i]).catch(() => {});
        }
      });
    } catch (err) {
      console.error('[push] send failed:', (err as Error)?.message || err);
    }
  })();
}
