/**
 * Remembers which IP addresses each account used, so the admin can spot multi-accounting (several accounts on one
 * network) and the admin AI can answer "who else shares this IP". Kept in its own small table created on demand
 * (listed in tablesFilter so db:push never drops it). Writes are throttled and never block a request.
 */
import { createPool, isPostgresConfigured } from '../src/db/index.ts';

const TABLE_SQL = `CREATE TABLE IF NOT EXISTS "user_ip_log" (
  "user_id" text NOT NULL,
  "ip" text NOT NULL,
  "first_seen" bigint NOT NULL,
  "last_seen" bigint NOT NULL,
  "hits" integer NOT NULL DEFAULT 1,
  "user_agent" text,
  PRIMARY KEY ("user_id", "ip")
)`;
const INDEX_SQL = `CREATE INDEX IF NOT EXISTS "idx_user_ip_log_ip" ON "user_ip_log" ("ip")`;

export interface IpRow {
  userId: string;
  ip: string;
  firstSeen: number;
  lastSeen: number;
  hits: number;
  userAgent: string | null;
}

const memory = new Map<string, IpRow>();
const lastWrite = new Map<string, number>();
let ensured = false;

async function pool() {
  if (!isPostgresConfigured()) return null;
  const p = createPool();
  if (!ensured) {
    await p.query(TABLE_SQL);
    await p.query(INDEX_SQL);
    ensured = true;
  }
  return p;
}

function cleanIp(ip: string | undefined): string {
  return String(ip || '').replace(/^::ffff:/, '').trim().slice(0, 64);
}

/** Fire-and-forget. At most one write per account+IP every 30 minutes. */
export function recordUserIp(userId: string, rawIp: string | undefined, userAgent?: string): void {
  const ip = cleanIp(rawIp);
  if (!userId || !ip || ip === '127.0.0.1' || ip === '::1') return;
  const key = `${userId}|${ip}`;
  const now = Date.now();
  if (now - (lastWrite.get(key) || 0) < 30 * 60_000) return;
  lastWrite.set(key, now);
  if (lastWrite.size > 50_000) lastWrite.clear();
  const ua = userAgent ? userAgent.slice(0, 200) : null;
  void (async () => {
    try {
      const p = await pool();
      if (!p) {
        const cur = memory.get(key);
        memory.set(key, { userId, ip, firstSeen: cur?.firstSeen || now, lastSeen: now, hits: (cur?.hits || 0) + 1, userAgent: ua });
        return;
      }
      await p.query(
        `INSERT INTO user_ip_log (user_id, ip, first_seen, last_seen, hits, user_agent) VALUES ($1,$2,$3,$3,1,$4)
         ON CONFLICT (user_id, ip) DO UPDATE SET last_seen = $3, hits = user_ip_log.hits + 1, user_agent = COALESCE($4, user_ip_log.user_agent)`,
        [userId, ip, now, ua]
      );
    } catch (err) {
      console.warn('[ip-log] write failed:', err instanceof Error ? err.message : err);
    }
  })();
}

function toRow(r: Record<string, unknown>): IpRow {
  return {
    userId: String(r.user_id),
    ip: String(r.ip),
    firstSeen: Number(r.first_seen),
    lastSeen: Number(r.last_seen),
    hits: Number(r.hits),
    userAgent: (r.user_agent as string | null) ?? null,
  };
}

export async function ipsOfUser(userId: string): Promise<IpRow[]> {
  const p = await pool().catch(() => null);
  if (!p) return [...memory.values()].filter((r) => r.userId === userId);
  const res = await p.query('SELECT * FROM user_ip_log WHERE user_id = $1 ORDER BY last_seen DESC LIMIT 50', [userId]);
  return res.rows.map(toRow);
}

/** Every account seen on any of these IPs (including the account itself). */
export async function usersOnIps(ips: string[]): Promise<IpRow[]> {
  if (!ips.length) return [];
  const p = await pool().catch(() => null);
  if (!p) return [...memory.values()].filter((r) => ips.includes(r.ip));
  const res = await p.query('SELECT * FROM user_ip_log WHERE ip = ANY($1::text[]) ORDER BY last_seen DESC LIMIT 400', [ips]);
  return res.rows.map(toRow);
}

/** IPs shared by two or more accounts, biggest groups first (for the platform-wide sweep). */
export async function sharedIpGroups(limit = 15): Promise<{ ip: string; userIds: string[]; lastSeen: number }[]> {
  const p = await pool().catch(() => null);
  if (!p) {
    const by = new Map<string, IpRow[]>();
    for (const r of memory.values()) by.set(r.ip, [...(by.get(r.ip) || []), r]);
    return [...by.entries()]
      .filter(([, v]) => v.length > 1)
      .map(([ip, v]) => ({ ip, userIds: v.map((x) => x.userId), lastSeen: Math.max(...v.map((x) => x.lastSeen)) }))
      .slice(0, limit);
  }
  const res = await p.query(
    `SELECT ip, array_agg(user_id) AS ids, MAX(last_seen) AS last_seen FROM user_ip_log
     GROUP BY ip HAVING COUNT(DISTINCT user_id) > 1 ORDER BY COUNT(DISTINCT user_id) DESC, MAX(last_seen) DESC LIMIT $1`,
    [limit]
  );
  return res.rows.map((r) => ({ ip: String(r.ip), userIds: (r.ids as string[]).slice(0, 12), lastSeen: Number(r.last_seen) }));
}

/** How many different accounts each IP has been seen with. Crowded IPs (VPN exits, carriers, cafes) are not evidence. */
export async function ipCrowd(ips: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!ips.length) return out;
  const p = await pool().catch(() => null);
  if (!p) {
    for (const ip of ips) out.set(ip, new Set([...memory.values()].filter((r) => r.ip === ip).map((r) => r.userId)).size);
    return out;
  }
  const res = await p.query('SELECT ip, COUNT(DISTINCT user_id) AS c FROM user_ip_log WHERE ip = ANY($1::text[]) GROUP BY ip', [ips]);
  for (const r of res.rows) out.set(String(r.ip), Number(r.c));
  return out;
}

/** Accounts seen with any of these exact browser/device signatures (user-agent strings). */
export async function usersByAgents(uas: string[]): Promise<IpRow[]> {
  if (!uas.length) return [];
  const p = await pool().catch(() => null);
  if (!p) return [...memory.values()].filter((r) => r.userAgent && uas.includes(r.userAgent));
  const res = await p.query('SELECT * FROM user_ip_log WHERE user_agent = ANY($1::text[]) ORDER BY last_seen DESC LIMIT 600', [uas]);
  return res.rows.map(toRow);
}

/** How many different accounts share each user-agent (a common phone model is shared by thousands; a rare one is a clue). */
export async function agentCrowd(uas: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!uas.length) return out;
  const p = await pool().catch(() => null);
  if (!p) {
    for (const ua of uas) out.set(ua, new Set([...memory.values()].filter((r) => r.userAgent === ua).map((r) => r.userId)).size);
    return out;
  }
  const res = await p.query('SELECT user_agent, COUNT(DISTINCT user_id) AS c FROM user_ip_log WHERE user_agent = ANY($1::text[]) GROUP BY user_agent', [uas]);
  for (const r of res.rows) out.set(String(r.user_agent), Number(r.c));
  return out;
}

/** Rare device signatures (2 to 6 accounts) for the platform-wide sweep. */
export async function agentGroups(limit = 40): Promise<{ ua: string; userIds: string[] }[]> {
  const p = await pool().catch(() => null);
  if (!p) {
    const by = new Map<string, Set<string>>();
    for (const r of memory.values()) if (r.userAgent) by.set(r.userAgent, (by.get(r.userAgent) || new Set()).add(r.userId));
    return [...by.entries()].filter(([, v]) => v.size >= 2 && v.size <= 6).slice(0, limit).map(([ua, v]) => ({ ua, userIds: [...v] }));
  }
  const res = await p.query(
    `SELECT user_agent, array_agg(DISTINCT user_id) AS ids FROM user_ip_log WHERE user_agent IS NOT NULL
     GROUP BY user_agent HAVING COUNT(DISTINCT user_id) BETWEEN 2 AND 6 ORDER BY MAX(last_seen) DESC LIMIT $1`,
    [limit]
  );
  return res.rows.map((r) => ({ ua: String(r.user_agent), userIds: (r.ids as string[]).slice(0, 8) }));
}
