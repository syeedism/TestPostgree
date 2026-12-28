/**
 * Admin-set join rules for each rain (see rainJoinRulesCore.ts), plus the chat activity counter they need.
 * Two tables the server creates itself (listed in tablesFilter so db:push never drops them):
 *  - rain_join_rules: one row per rain kind with the admin's rule.
 *  - chat_activity: chat messages per player per hour, kept for 30 days. Kept apart from chat_messages so
 *    clearing the chat does not wipe anyone's activity.
 */
import type { Request, Response, Router } from 'express';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';
import type { UserRecord } from './types.ts';
import { getUserDepositedUsd, getUserQualifiedWagerUsd } from './store.ts';
import {
  countInWindow,
  evaluateRainJoin,
  hourBucket,
  isRainKind,
  MAX_CHAT_HOURS,
  MAX_WAGER_DAYS,
  RAIN_JOIN_RULE_DEFAULT,
  RAIN_KINDS,
  rainJoinBlockerText,
  ruleIsActive,
  sanitizeRainJoinRule,
  type RainJoinProgress,
  type RainJoinRule,
  type RainKind,
} from './rainJoinRulesCore.ts';

const TABLES_SQL = [
  `CREATE TABLE IF NOT EXISTS "rain_join_rules" (
    "kind" text PRIMARY KEY NOT NULL,
    "data" jsonb NOT NULL,
    "updated_at_ms" bigint NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "chat_activity" (
    "user_id" text NOT NULL,
    "hour" bigint NOT NULL,
    "count" integer NOT NULL DEFAULT 0,
    PRIMARY KEY ("user_id", "hour")
  )`,
];

const rules: Record<RainKind, RainJoinRule> = {
  balance: { ...RAIN_JOIN_RULE_DEFAULT },
  wager: { ...RAIN_JOIN_RULE_DEFAULT },
  admin: { ...RAIN_JOIN_RULE_DEFAULT },
};
const activity = new Map<string, Map<number, number>>();
let loading: Promise<void> | null = null;

export const getRainJoinRules = (): Record<RainKind, RainJoinRule> => ({ balance: { ...rules.balance }, wager: { ...rules.wager }, admin: { ...rules.admin } });

function bump(userId: string, hour: number, by: number) {
  let m = activity.get(userId);
  if (!m) activity.set(userId, (m = new Map()));
  m.set(hour, (m.get(hour) || 0) + by);
}

/** Reads the rules and the last 30 days of chat activity once after a restart. */
export function loadRainJoinRules(): Promise<void> {
  loading ??= (async () => {
    const p = isPostgresConfigured() ? createPool() : null;
    if (!p) return;
    for (const sql of TABLES_SQL) await p.query(sql);
    for (const r of (await p.query('SELECT kind, data FROM rain_join_rules')).rows) {
      const kind: unknown = r.kind;
      if (isRainKind(kind)) rules[kind] = sanitizeRainJoinRule(r.data);
    }
    const oldest = hourBucket(Date.now()) - MAX_CHAT_HOURS - 24;
    await p.query('DELETE FROM chat_activity WHERE hour < $1', [oldest]);
    let rows = (await p.query('SELECT user_id, hour, count FROM chat_activity')).rows;
    if (rows.length === 0) {
      // First run: start the counter from the chat messages already stored.
      await p.query(
        `INSERT INTO chat_activity (user_id, hour, count)
         SELECT user_id, floor(created_at_ms / 3600000)::bigint, count(*)::int FROM chat_messages
         WHERE type = 'user' AND is_admin = false AND created_at_ms >= $1
         GROUP BY 1, 2 ON CONFLICT DO NOTHING`,
        [oldest * 3_600_000]
      );
      rows = (await p.query('SELECT user_id, hour, count FROM chat_activity')).rows;
    }
    for (const r of rows) bump(r.user_id, Number(r.hour), Number(r.count));
  })().catch((err) => {
    loading = null;
    console.error('[rain-rules] could not load:', err);
  });
  return loading;
}

/** Counts one public chat message for this player. */
export function recordChatActivity(userId: string, now = Date.now()): void {
  const hour = hourBucket(now);
  bump(userId, hour, 1);
  const m = activity.get(userId)!;
  if (m.size > MAX_CHAT_HOURS + 48) for (const h of m.keys()) if (h < hour - MAX_CHAT_HOURS - 24) m.delete(h);
  const p = isPostgresConfigured() ? createPool() : null;
  if (p) {
    void p
      .query(
        'INSERT INTO chat_activity (user_id, hour, count) VALUES ($1, $2, 1) ON CONFLICT (user_id, hour) DO UPDATE SET count = chat_activity.count + 1',
        [userId, hour]
      )
      .catch((err) => console.error('[rain-rules] chat activity save failed:', err));
  }
}

export const chatMessagesInLast = (userId: string, hours: number, now = Date.now()) => countInWindow(activity.get(userId), hours, now);

export function rainJoinProgress(user: UserRecord, kind: RainKind, now = Date.now()): RainJoinProgress {
  const rule = rules[kind];
  if (!ruleIsActive(rule)) return { kind, active: false, ok: true, needs: [] };
  return evaluateRainJoin(
    kind,
    rule,
    {
      chatMessages: rule.minChatMessages > 0 ? chatMessagesInLast(user.id, rule.chatHours, now) : 0,
      depositedUsd: rule.minDepositUsd > 0 ? getUserDepositedUsd(user, rule.depositDays, now) : 0,
      wageredUsd: rule.minWagerUsd > 0 ? getUserQualifiedWagerUsd(user, 1, rule.wagerDays, now) : 0,
    },
    Boolean(user.rainBypassRequirements)
  );
}

/** Null when this player meets the admin's join rules for that rain, else one sentence saying what is missing. */
export function rainJoinRuleBlocker(user: UserRecord, kind: RainKind, now = Date.now()): string | null {
  return rainJoinBlockerText(rainJoinProgress(user, kind, now));
}

type Mw = (req: any, res: Response, next: () => void) => void;
type AuthedReq = Request & { authUser?: UserRecord };

export function registerRainJoinRuleRoutes(
  router: Router,
  deps: { requireAuth: Mw; requireAdmin: Mw; log: (admin: UserRecord, action: string, reason: string) => Promise<void>; onChange?: () => void }
): void {
  router.get('/rain/rules', async (_req: Request, res: Response) => {
    await loadRainJoinRules();
    res.json({ rules: getRainJoinRules(), limits: { maxChatHours: MAX_CHAT_HOURS, maxWagerDays: MAX_WAGER_DAYS } });
  });

  router.get('/rain/rules/me', deps.requireAuth, async (req: AuthedReq, res: Response) => {
    await loadRainJoinRules();
    const user = req.authUser!;
    res.json({
      progress: Object.fromEntries(RAIN_KINDS.map((k) => [k, rainJoinProgress(user, k)])) as Record<RainKind, RainJoinProgress>,
    });
  });

  router.post('/admin/rain/rules', deps.requireAdmin, async (req: AuthedReq, res: Response) => {
    const body = (req.body || {}) as { kind?: unknown; rule?: unknown };
    if (!isRainKind(body.kind)) return void res.status(400).json({ error: 'Pick Balance, Wager or Admin rain.' });
    await loadRainJoinRules();
    const rule = sanitizeRainJoinRule(body.rule);
    const p = isPostgresConfigured() ? createPool() : null;
    try {
      if (p) {
        await p.query(
          `INSERT INTO rain_join_rules (kind, data, updated_at_ms) VALUES ($1, $2, $3)
           ON CONFLICT (kind) DO UPDATE SET data = EXCLUDED.data, updated_at_ms = EXCLUDED.updated_at_ms`,
          [body.kind, JSON.stringify(rule), Date.now()]
        );
      }
    } catch (err) {
      console.error('[rain-rules] save failed:', err);
      return void res.status(500).json({ error: 'Could not save. Please try again.' });
    }
    rules[body.kind] = rule;
    await deps.log(
      req.authUser!,
      'SET_RAIN_JOIN_RULES',
      `${body.kind} rain: chat ${rule.minChatMessages}/${rule.chatHours}h · deposit $${rule.minDepositUsd}/${rule.depositDays || 'all'}d · wager $${rule.minWagerUsd}/${rule.wagerDays}d`
    );
    deps.onChange?.();
    res.json({ rules: getRainJoinRules() });
  });
}
